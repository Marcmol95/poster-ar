const CACHE="poster-ar-v3",SHARE="poster-ar-share";
const FILES=["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "lib/model-viewer.min.js", "models/a.glb", "models/ancients.glb", "models/astroup.glb", "models/b.glb", "models/blackhole.glb", "models/c.glb", "models/carina.glb", "models/custom.glb", "models/jungle.glb", "models/kodama.glb", "models/mononoke.glb", "models/mountain.glb", "models/newspace.glb", "models/nightsky.glb", "models/pyramids.glb", "models/rocket.glb", "models/spyfam.glb", "models/voyager.glb", "models/waterfall.glb", "img/a.jpg", "img/ancients.jpg", "img/astroup.jpg", "img/b.jpg", "img/blackhole.jpg", "img/c.jpg", "img/carina.jpg", "img/jungle.jpg", "img/kodama.jpg", "img/mononoke.jpg", "img/mountain.jpg", "img/newspace.jpg", "img/nightsky.jpg", "img/pyramids.jpg", "img/rocket.jpg", "img/spyfam.jpg", "img/voyager.jpg", "img/waterfall.jpg", "img/full/a.jpg", "img/full/ancients.jpg", "img/full/astroup.jpg", "img/full/b.jpg", "img/full/blackhole.jpg", "img/full/c.jpg", "img/full/carina.jpg", "img/full/jungle.jpg", "img/full/kodama.jpg", "img/full/mononoke.jpg", "img/full/mountain.jpg", "img/full/newspace.jpg", "img/full/nightsky.jpg", "img/full/pyramids.jpg", "img/full/rocket.jpg", "img/full/spyfam.jpg", "img/full/voyager.jpg", "img/full/waterfall.jpg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!==SHARE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method==="POST"&&u.pathname.endsWith("/share")){
    e.respondWith((async()=>{
      const fd=await e.request.formData(),c=await caches.open(SHARE);
      const img=fd.getAll("image").find(f=>f&&f.size);
      if(img)await c.put("image",new Response(img,{headers:{"content-type":img.type||"image/jpeg"}}));else await c.delete("image");
      await c.put("meta",new Response(JSON.stringify({title:fd.get("title")||"",text:fd.get("text")||"",url:fd.get("url")||""}),{headers:{"content-type":"application/json"}}));
      return Response.redirect(new URL("./?shared=1",self.registration.scope).href,303);
    })());
    return;
  }
  if(e.request.method!=="GET")return;
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});
