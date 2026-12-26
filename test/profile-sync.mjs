import { test } from "node:test";
import assert from "node:assert/strict";
import { profileEdit, syncProfile } from "../app/profileSync.ts";

function storage() {
  const data = new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
const identity = k => k;
const owner = "reader-id";
const image = "data:image/png;base64," + btoa("sample image");
function mock() {
  const metadata = {};
  const objects = new Map();
  const updates = [];
  const user = () => ({id:owner,user_metadata:{...metadata}});
  const client = {
    auth:{
      async getUser(){return {data:{user:user()},error:null}},
      async updateUser({data}){
        updates.push(data); Object.assign(metadata,data);
        return {data:{user:user()},error:null};
      },
    },
    storage:{from:bucket=>{
      assert.equal(bucket,"folio-media");
      return {
        async upload(path,blob,opts){assert.ok(path.startsWith(owner+"/avatar-"));assert.equal(opts.upsert,false);objects.set(path,blob);return {data:{path},error:null}},
        async download(path){assert.ok(path.startsWith(owner+"/avatar-"));return {data:objects.get(path),error:null}},
      };
    }},
  };
  return {client,metadata,objects,updates};
}
test("existing local name and avatar migrate once and appear on a second device",async()=>{
  const {client,metadata,objects,updates}=mock(), a=storage(), b=storage();
  a.setItem("reader","Goodluck");
  a.setItem("folio-profile-photo",image);
  assert.deepEqual(await syncProfile(client,owner,a,identity,()=>true),{name:"Goodluck",photo:image});
  assert.equal(metadata.folio_display_name,"Goodluck");
  assert.match(metadata.folio_avatar_id,/^avatar-/);
  assert.ok(!JSON.stringify(metadata).includes("base64"));
  assert.equal(objects.size,1);
  assert.deepEqual(await syncProfile(client,owner,b,identity,()=>true),{name:"Goodluck",photo:image});
  await syncProfile(client,owner,a,identity,()=>true);
  await syncProfile(client,owner,b,identity,()=>true);
  assert.equal(updates.length,1);
  assert.equal(objects.size,1);
});
test("explicit edits sync by field, including avatar removal; clean devices never replace an existing profile",async()=>{
  const {client,metadata,objects,updates}=mock(), a=storage(),b=storage();
  profileEdit(a,identity,"name","Goodluck",true);
  profileEdit(a,identity,"photo",image,true);
  await syncProfile(client,owner,a,identity,()=>true);
  await syncProfile(client,owner,b,identity,()=>true);
  profileEdit(b,identity,"name","New reader name",true);
  await syncProfile(client,owner,b,identity,()=>true);
  assert.deepEqual(updates.at(-1),{folio_display_name:"New reader name"});
  assert.equal(objects.size,1);
  assert.deepEqual(await syncProfile(client,owner,a,identity,()=>true),{name:"New reader name",photo:image});
  profileEdit(a,identity,"photo","",true);
  await syncProfile(client,owner,a,identity,()=>true);
  assert.equal(metadata.folio_avatar_id,"");
  assert.deepEqual(await syncProfile(client,owner,b,identity,()=>true),{name:"New reader name",photo:""});
});
test("profile upload rejects a different authenticated account and preserves local changes",async()=>{
  const {client,updates}=mock(),a=storage();
  profileEdit(a,identity,"name","Private",true);
  await assert.rejects(syncProfile(client,"someone-else",a,identity,()=>true),/Account changed/);
  assert.equal(updates.length,0);
  assert.equal(a.getItem("profile-dirty-name"),"yes");
});
test("an edit arriving while a sync is in flight stays dirty until the next sync",async()=>{
  const {client,metadata}=mock(),a=storage();
  profileEdit(a,identity,"name","First",true);
  const actual=client.auth.updateUser;
  client.auth.updateUser=async args=>{
    const result=await actual(args);
    profileEdit(a,identity,"name","Second",true);
    return result;
  };
  await syncProfile(client,owner,a,identity,()=>true);
  assert.equal(metadata.folio_display_name,"First");
  assert.equal(a.getItem("reader"),"Second");
  assert.equal(a.getItem("profile-dirty-name"),"yes");
  client.auth.updateUser=actual;
  await syncProfile(client,owner,a,identity,()=>true);
  assert.equal(metadata.folio_display_name,"Second");
  assert.equal(a.getItem("profile-dirty-name"),null);
});
