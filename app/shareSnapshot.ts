import { bookAssetIds, type Book } from "./model.ts";
import { validBook } from "./recovery.ts";
export const shareLimit = 8 * 1024 * 1024;
export type ShareSnapshot = { book: Book; pageNumbers: number[]; images: Record<string,string>; whole: boolean };
const safeImage = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
export function selectedBook(source: Book, indexes: number[], whole: boolean, sanitize: (html:string)=>string) {
  const chosen = whole ? source.pages.map((_,i)=>i) : [...new Set(indexes)].sort((a,b)=>a-b);
  if (!chosen.length || chosen.length>500 || chosen.some(i=>!Number.isInteger(i)||i<0||i>=source.pages.length))
    throw Error("Choose at least one valid page (up to 500).");
  // Explicitly build a new record; no history, owner ID, adjacent pages or
  // private cover image/description in a selected-pages link.
  const book: Book = {
    id:"shared-book", title:source.title, description:whole ? source.description : "",
    cover:source.cover,color:source.color,paper:source.paper,kind:source.kind,
    status:"Active",created:0,opened:0,last:0,version:0,sample:false,
    mediaLayoutVersion:source.mediaLayoutVersion,
    pages:chosen.map((i)=>({...structuredClone(source.pages[i]),html:sanitize(source.pages[i].html)})),
  };
  if (whole && source.coverAsset) {
    book.coverAsset=source.coverAsset;
    book.coverFit=source.coverFit;
    book.coverPositionX=source.coverPositionX;
    book.coverPositionY=source.coverPositionY;
  }
  return {book,pageNumbers:chosen.map(i=>i+1),whole};
}
export async function buildShareSnapshot(source: Book,indexes:number[],whole:boolean,sanitize:(html:string)=>string,loadImage:(key:string)=>Promise<string>) {
  const part=selectedBook(source,indexes,whole,sanitize);
  const images:Record<string,string>=Object.create(null);
  let size=new TextEncoder().encode(JSON.stringify(part)).length;
  for (const key of bookAssetIds([part.book])) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(key)) throw Error("Invalid image reference.");
    const photo=await loadImage(key);
    if (!safeImage.test(photo)) throw Error("A shared photo is missing or unsupported.");
    size += photo.length;
    if(size>shareLimit-1024) throw Error("This share is too large (8 MB). Choose fewer pages or smaller photos.");
    images[key]=photo;
  }
  const result={...part,images};
  if(new TextEncoder().encode(JSON.stringify(result)).length>shareLimit-1024)
    throw Error("This share is too large (8 MB). Choose fewer pages.");
  return result;
}
export function validateShareSnapshot(raw:unknown,sanitize:(html:string)=>string): ShareSnapshot {
  const value=raw as ShareSnapshot;
  if(!value || !validBook(value.book) || !Array.isArray(value.pageNumbers) ||
    value.pageNumbers.length!==value.book.pages.length || value.pageNumbers.some(n=>!Number.isSafeInteger(n)||n<1) ||
    new Set(value.pageNumbers).size!==value.pageNumbers.length ||
    typeof value.whole!=="boolean" || !value.images || typeof value.images!=="object" ||
    value.book.pages.length>500) throw Error("This shared book is invalid.");
  // Reconstruct again, using only explicit selected content and its images.
  const safe=selectedBook(value.book,[],true,sanitize).book;
  if (!value.whole) { delete safe.coverAsset; delete safe.coverFit; delete safe.coverPositionX; delete safe.coverPositionY; safe.description=""; }
  const images:Record<string,string>=Object.create(null);
  for(const key of bookAssetIds([safe])) {
    if(!/^[a-zA-Z0-9_-]{1,100}$/.test(key) || typeof value.images[key]!=="string" || !safeImage.test(value.images[key])) throw Error("A shared photo is invalid.");
    images[key]=value.images[key];
  }
  return {book:safe,pageNumbers:[...value.pageNumbers],whole:value.whole,images};
}
