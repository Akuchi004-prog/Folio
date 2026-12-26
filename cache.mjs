import fs from "node:fs";
const files = [
  "/",
  ...fs
    .readdirSync("out", { recursive: true })
    .filter(
      (x) => /\.(woff2|js|css|webp|png|webmanifest)$/.test(x) && x !== "sw.js",
    )
    .map((x) => "/" + x),
];
fs.writeFileSync(
  "out/sw.js",
  `
const name='folio-${Date.now()}';
self.oninstall=e=>e.waitUntil(caches.open(name).then(c=>c.addAll(${JSON.stringify(files)})));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('folio-')&&k!==name).map(k=>caches.delete(k)))).then(()=>clients.claim()));
self.onfetch=e=>{
const url=new URL(e.request.url);
if(url.origin!==location.origin||e.request.method!=='GET')return;
// Prefer current HTML for online launches, while keeping the installed offline shell.
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).then(r=>{if(!r.ok)throw Error('navigation failed');return r;}).catch(()=>caches.open(name).then(c=>c.match('/'))));return;}
e.respondWith(caches.open(name).then(c=>c.match(url.pathname)).then(r=>r||fetch(e.request)));
}`,
);
