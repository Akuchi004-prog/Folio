"use client";
import React,{useEffect,useState,useRef} from "react";
import { BookOpen, ChevronLeft, ChevronRight, Copy, Link2, LockKeyhole, ShieldCheck, X } from "lucide-react";
import { assets, type Book } from "./model";
import { cloud } from "./cloudConfig";
import { buildShareSnapshot,validateShareSnapshot,type ShareSnapshot } from "./shareSnapshot";
import { sanitizeShareWriting } from "./shareSanitize";
import { MotionPage } from "./writer";
type ShareRow={id:string;token:string;created_at:string;expires_at:string|null;revoked_at:string|null;protected:boolean;pages:number};
const shareLink=(token:string)=>window.location.origin+"/#share="+token;
const message=(e:unknown)=>typeof e==="object"&&e&&"message" in e?String(e.message):"Unable to connect. Try again.";
const photoData=async (id:string)=>{
  const item=await assets.get(id);
  if(!item) throw Error("A photo is missing from this device. Sync the book first.");
  return await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(item.blob);
  });
};

export function ShareBook({book,accountId,onClose}:{book:Book;accountId:string;onClose:()=>void}){
  const [whole,setWhole]=useState(true),[selected,setSelected]=useState<number[]>([0]),
    [password,setPassword]=useState(""),[expiry,setExpiry]=useState("never"),
    [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(""),
    [links,setLinks]=useState<ShareRow[]>([]),[created,setCreated]=useState(""),
    [confirmRevoke,setConfirmRevoke]=useState<string|null>(null);
  const alive=useRef(true);
  async function list(){
    if(!cloud)return;
    const {data,error}=await cloud.rpc("list_folio_shares",{p_book_id:book.id});
    if(error){if(alive.current)setFeedback("Sharing unavailable: "+error.message);return;}
    if(alive.current)setLinks(Array.isArray(data)?data:[]);
  }
  useEffect(()=>{alive.current=true;void list();return()=>{alive.current=false}},[book.id,accountId]);
  async function create(e:React.FormEvent){
    e.preventDefault();if(!cloud||busy)return;
    setBusy(true);setFeedback("");setCreated("");
    try{
      const {data: auth,error:authError}=await cloud.auth.getUser();
      if(authError||auth.user?.id!==accountId)throw Error("Sign in again to create a link.");
      const bytes=new TextEncoder().encode(password).length;
      if(password&&(bytes<8||bytes>72))throw Error("Use a link password of 8 to 72 bytes.");
      const snapshot=await buildShareSnapshot(book,selected,whole,sanitizeShareWriting,photoData);
      if(!alive.current)return;
      const {data,error}=await cloud.rpc("create_folio_share",{
        p_book_id:book.id,p_snapshot:snapshot,p_password:password,
        p_expires_at:expiry==="never"?null:new Date(Date.now()+Number(expiry)*86400000).toISOString(),
      });
      if(error)throw error;
      if(!data?.token)throw Error("No share link was returned.");
      if(alive.current){setCreated(shareLink(data.token));setPassword("");setFeedback("Link created. Anyone with it can read the selected pages.");await list();}
    }catch(e){if(alive.current)setFeedback(message(e));}finally{if(alive.current)setBusy(false);}
  }
  async function copy(value:string){
    try{await navigator.clipboard.writeText(value);setFeedback("Link copied.");}
    catch{setCreated(value);setFeedback("Copy the displayed link manually.");}
  }
  async function revoke(id:string){
    if(!cloud||busy||confirmRevoke!==id)return;
    setBusy(true);setFeedback("");
    try{
      const {data,error}=await cloud.rpc("revoke_folio_share",{p_id:id});
      if(error)throw error;
      if(data!==true){await list();throw Error("Link is already revoked or not owned by this account.");}
      // The server has confirmed its owner-scoped update. Reflect it immediately,
      // even if the subsequent list request temporarily fails.
      setLinks(rows=>rows.map(row=>row.id===id?{...row,revoked_at:new Date().toISOString()}:row));
      setCreated("");setConfirmRevoke(null);setFeedback("Link revoked. Recipients will lose online access.");await list();
    }catch(e){setFeedback(message(e));}finally{setBusy(false);}
  }
  return <section className="share-panel">
    <h2><Link2 size={24}/> Share {book.title}</h2>
    <p>Share a read-only snapshot. Later edits stay private unless you create a new link. Anyone with the link can open it, unless you set a password.</p>
    <form onSubmit={create}>
      <div className="share-mode"><button type="button" aria-pressed={whole} onClick={()=>setWhole(true)}>Whole book</button><button type="button" aria-pressed={!whole} onClick={()=>setWhole(false)}>Selected pages</button></div>
      {!whole&&<div className="share-pages" aria-label="Select pages">{book.pages.map((p,i)=><label key={p.id}><input type="checkbox" checked={selected.includes(i)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,i]:prev.filter(n=>n!==i))}/><span>Page {i+1}{p.title?" · "+p.title:""}</span></label>)}</div>}
      <label>Link expiry<select value={expiry} onChange={e=>setExpiry(e.target.value)}><option value="never">Never</option><option value="1">24 hours</option><option value="7">7 days</option><option value="30">30 days</option></select></label>
      <label>Optional link password<input type="password" autoComplete="new-password" placeholder="At least 8 characters" maxLength={72} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="primary w-full" disabled={busy||(!whole&&!selected.length)} type="submit">{busy?"Working…":"Create read-only link"}</button>
    </form>
    {created&&<div className="share-created"><input aria-label="Share link" value={created} readOnly onFocus={e=>e.currentTarget.select()}/><button onClick={()=>void copy(created)}><Copy size={17}/> Copy link</button></div>}
    {feedback&&<p className="share-feedback" role="status">{feedback}</p>}
    <h3>Manage links</h3>
    {!links.length&&<p>No active or previous links for this book.</p>}
    <div className="share-list">{links.map(l=>{
      const expired=!!l.expires_at&&Date.parse(l.expires_at)<=Date.now();
      const stopped=!!l.revoked_at||expired;
      return <article key={l.id}><div><strong>{l.pages} {l.pages===1?"page":"pages"} {l.protected?"· Password protected":""}</strong><small>{l.revoked_at?"Revoked":expired?"Expired":l.expires_at?"Expires "+new Date(l.expires_at).toLocaleDateString():"No expiry"}</small></div>{!stopped&&<div><button onClick={()=>void copy(shareLink(l.token))}>Copy</button>{confirmRevoke===l.id?<><button type="button" disabled={busy} onClick={()=>setConfirmRevoke(null)}>Cancel</button><button type="button" className="share-revoke-confirm" disabled={busy} onClick={()=>void revoke(l.id)}>{busy?"Revoking…":"Confirm revoke"}</button></>:<button type="button" disabled={busy} onClick={()=>setConfirmRevoke(l.id)}>Revoke</button>}</div>}</article>})}</div>
    <p className="share-note">Revocation blocks new online reads and closes an already-open reader at its next access check. Saved copies and screenshots cannot be retrieved.</p>
    <button onClick={onClose} className="profile-action">Done</button>
  </section>
}
export function SharedReader({token}:{token:string}){
  const [snapshot,setSnapshot]=useState<ShareSnapshot|null>(null),[status,setStatus]=useState("Loading…"),
    [password,setPassword]=useState(""),[needsPassword,setNeedsPassword]=useState(false),
    [index,setIndex]=useState(0),[busy,setBusy]=useState(false),[scale,setScale]=useState(1);
  const mounted=useRef(true),request=useRef(0),acceptedPassword=useRef(""),expiry=useRef<string|null>(null);
  const desk=useRef<HTMLDivElement>(null);
  const statusRpc=useRef<boolean|null>(null),checking=useRef(false);
  const lastVerified=useRef(0);
  function unavailable(text:string){
    request.current++;setSnapshot(null);setNeedsPassword(false);setBusy(false);
    expiry.current=null;setStatus(text);
  }
  async function load(pass:string,keep=false){
    if(!cloud||!(/^[0-9a-f]{64}$/.test(token))){setStatus("This link is unavailable.");return;}
    const id=++request.current;
    if(!keep)setBusy(true);
    try{
      const {data,error}=await cloud.rpc("read_folio_share",{p_token:token,p_password:pass});
      if(!mounted.current||id!==request.current)return;
      if(error)throw error;
      if(data?.status==="ok"){
        const snap=validateShareSnapshot(data.snapshot,sanitizeShareWriting);
        expiry.current=data.expires_at||null;acceptedPassword.current=pass;lastVerified.current=Date.now();
        setSnapshot(snap);setNeedsPassword(false);setStatus("");setIndex(i=>Math.min(i,snap.book.pages.length-1));
      }else{
        setSnapshot(null);
        setNeedsPassword(["password_required","wrong_password","locked"].includes(data?.status));
        setStatus(data?.status==="wrong_password"?"Incorrect password.":data?.status==="locked"?"Too many attempts. Try again in 5 minutes.":data?.status==="password_required"?"This link is password protected.":"This link has expired, been revoked, or is unavailable.");
      }
    }catch(e){if(mounted.current&&id===request.current){setSnapshot(null);setStatus("Unable to open the link. Check your connection and retry.");}}
    finally{if(mounted.current&&id===request.current)setBusy(false);}
  }
  useEffect(()=>{mounted.current=true;void load("");return()=>{mounted.current=false;request.current++}},[token]);
  useEffect(()=>{
    if(!snapshot||!cloud)return;
    let live=true;
    const check=async()=>{
      if(!live||checking.current||document.visibilityState==="hidden")return;
      if(expiry.current&&Date.parse(expiry.current)<=Date.now()){
        unavailable("This link has expired.");return;
      }
      if(!navigator.onLine){unavailable("Connect to the internet to verify access to this book.");return;}
      checking.current=true;
      try{
        if(statusRpc.current!==false){
          const {data,error}=await cloud.rpc("check_folio_share",{p_token:token}).abortSignal(AbortSignal.timeout(6500));
          if(!live||!mounted.current)return;
          if(error){
            // Projects with only migration 002 can still revoke immediately. Use
            // the original access-checked reader until the optional small RPC exists.
            if(error.code==="PGRST202"||error.code==="42883")statusRpc.current=false;
            else throw error;
          }else{
            statusRpc.current=true;
            if(data!==true)unavailable("This link has expired, been revoked, or is unavailable.");
            else lastVerified.current=Date.now();
            return;
          }
        }
        // Do not replace a rendered snapshot just to confirm the immutable link.
        const {data,error}=await cloud.rpc("read_folio_share",{p_token:token,p_password:acceptedPassword.current}).abortSignal(AbortSignal.timeout(10000));
        if(!live||!mounted.current)return;
        if(error)throw error;
        if(data?.status!=="ok")unavailable("This link has expired, been revoked, or is unavailable.");
        else lastVerified.current=Date.now();
      }catch{
        if(live&&mounted.current)unavailable("Unable to verify access. Check your connection and retry.");
      }finally{checking.current=false;}
    };
    const tick=()=>{
      if(expiry.current&&Date.parse(expiry.current)<=Date.now()){
        unavailable("This link has expired.");return;
      }
      const delay=statusRpc.current===false?15000:5000;
      if(Date.now()-lastVerified.current>=delay)void check();
    };
    const visible=()=>{if(document.visibilityState==="visible")void check();};
    const offline=()=>unavailable("Connect to the internet to verify access to this book.");
    const timer=window.setInterval(tick,1000);
    window.addEventListener("focus",visible);
    window.addEventListener("pageshow",visible);
    window.addEventListener("offline",offline);
    document.addEventListener("visibilitychange",visible);
    return()=>{live=false;checking.current=false;window.clearInterval(timer);window.removeEventListener("focus",visible);window.removeEventListener("pageshow",visible);window.removeEventListener("offline",offline);document.removeEventListener("visibilitychange",visible);};
  },[!!snapshot,token]);
  useEffect(()=>{
    const outer=desk.current;
    if(!outer)return;
    const size=()=>setScale(Math.min(1.12, Math.max(0.3,(outer.clientWidth-24)/460)));
    const ro=new ResizeObserver(size);ro.observe(outer);size();
    return()=>ro.disconnect();
  },[!!snapshot]);
  const page=snapshot?.book.pages[index];
  return <div className="shared-reader">
    <header><BookOpen size={27}/><span>Folio</span><span className="shared-badge"><ShieldCheck size={15}/> Read-only link</span></header>
    {snapshot&&page?<main>
      <div className="shared-title">{snapshot.book.coverAsset&&snapshot.images[snapshot.book.coverAsset]&&<img alt="Shared book cover" src={snapshot.images[snapshot.book.coverAsset]}/>}<div><h1>{snapshot.book.title}</h1><p>{snapshot.whole?"Shared book":"Selected pages"} · {snapshot.book.pages.length} {snapshot.book.pages.length===1?"page":"pages"}</p></div></div>
      <div className="shared-desk" ref={desk}><div className="shared-paper-stage" style={{width:460*scale,height:640*scale}}><div className="shared-paper" style={{transform:"scale("+scale+")",color:snapshot.book.color}}><MotionPage leaf={page} paper={page.paper} index={snapshot.pageNumbers[index]-1} mediaSources={snapshot.images}/></div></div></div>
      <footer><button disabled={!index} onClick={()=>setIndex(i=>Math.max(0,i-1))}><ChevronLeft/> Previous</button><span>{index+1} / {snapshot.book.pages.length}</span><button disabled={index>=snapshot.book.pages.length-1} onClick={()=>setIndex(i=>Math.min(snapshot.book.pages.length-1,i+1))}>Next <ChevronRight/></button></footer>
      <p className="share-note">This is a read-only snapshot. The owner's other pages and books aren't shared.</p>
    </main>:<main className="shared-locked"><LockKeyhole size={34}/><h1>{busy?"Opening shared book…":"Shared book"}</h1><p role="status">{status}</p>{needsPassword?<form onSubmit={e=>{e.preventDefault();void load(password)}}><label>Link password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} maxLength={72} required/></label><button type="submit" className="primary w-full" disabled={busy}>Unlock book</button></form>:!busy&&<button className="primary" onClick={()=>void load(acceptedPassword.current)}>Try again</button>}</main>}
  </div>
}
