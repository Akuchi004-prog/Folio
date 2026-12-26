import { test } from "node:test";
import assert from "node:assert/strict";
import { book,page,id } from "../app/model.ts";
import { buildShareSnapshot,validateShareSnapshot,selectedBook } from "../app/shareSnapshot.ts";
const img="data:image/png;base64,AA==";
function fixture(){
 const b=book("My book",1,"Ruled");b.description="Private description";b.coverAsset="cover";b.pages.push(page("Blank"));
 b.pages.forEach((p,i)=>{p.title="Page "+(i+1);p.html="Secret "+(i+1);p.photos=[{id:"photo-"+i,x:10,y:10,w:110,angle:0,frame:false,caption:"Photo "+i}];});
 return b;
}
test("selected-page sharing exposes only selected pages and their photos, not facing page or custom cover",async()=>{
 const b=fixture(),loads=[];
 const snap=await buildShareSnapshot(b,[1],false,s=>s,async key=>{loads.push(key);return img});
 assert.deepEqual(snap.pageNumbers,[2]);
 assert.equal(snap.book.pages.length,1);
 assert.equal(snap.book.pages[0].html,"Secret 2");
 assert.deepEqual(loads,["photo-1"]);
 assert.equal(snap.book.description,"");
 assert.equal(snap.book.coverAsset,undefined);
 assert.ok(!JSON.stringify(snap).includes("Secret 1"));
 assert.ok(!JSON.stringify(snap).includes("Secret 3"));
 assert.equal(b.pages.length,3);
 const safe=validateShareSnapshot({...snap,images:{...snap.images,"photo-0":img}},s=>s);
 assert.deepEqual(Object.keys(safe.images),["photo-1"]);
});
test("whole-book snapshot includes all pages and cover, but not the owner's ID or live library state",async()=>{
 const b=fixture(),snap=await buildShareSnapshot(b,[],true,s=>s,async()=>img);
 assert.deepEqual(snap.pageNumbers,[1,2,3]);
 assert.deepEqual(Object.keys(snap.images),["cover","photo-0","photo-1","photo-2"]);
 assert.equal(snap.book.id,"shared-book");
 assert.equal(snap.book.version,0);
 assert.equal(snap.book.description,"Private description");
 assert.ok(!JSON.stringify(snap).includes(b.id));
});
test("snapshot selection rejects invalid indexes, missing media, and oversized shares",async()=>{
 const b=fixture();
 assert.throws(()=>selectedBook(b,[3],false,s=>s),/valid page/);
 await assert.rejects(buildShareSnapshot(b,[1],false,s=>s,async()=>""),/missing/);
 await assert.rejects(buildShareSnapshot(b,[1],false,s=>s,async()=>"data:image/png;base64,"+"A".repeat(8*1024*1024)),/too large/);
});
