import {
  Scene, PerspectiveCamera, WebGLRenderer, Group, Mesh, BoxGeometry, PlaneGeometry, RingGeometry, CircleGeometry,
  MeshStandardMaterial, MeshBasicMaterial, HemisphereLight, DirectionalLight, TextureLoader, SRGBColorSpace,
  Vector3, Vector2, Quaternion, Matrix4, Raycaster, Ray, CanvasTexture, RepeatWrapping, DoubleSide,
} from "three";
import { USDZExporter } from "three/examples/jsm/exporters/USDZExporter.js";

const $ = (id) => document.getElementById(id);
const W = 0.32, H = 0.45, D = 0.01, GAP0 = 0.08, STEP = 0.01, DEPTH_STEP = 0.015, MIN_MARK = 0.3, B_H = 1.5, EYE_SNAP = 0.15;
const BASE = [["b", "B", 11178842], ["rocket", "Rocket", 9024762], ["a", "A", 6198488], ["nightsky", "Night sky", 9110728], ["waterfall", "Waterfall", 7624013], ["ancients", "Ancients", 8184468], ["c", "C", 3892217], ["voyager", "Voyager", 7638240], ["pyramids", "Pyramids", 6487814], ["blackhole", "Black hole", 11092111], ["carina", "Webb", 5684024], ["jungle", "Jungle", 7172825], ["astroup", "Astronaut", 8916965], ["kodama", "Kodama", 11322999], ["spyfam", "Spy x Family", 8794205], ["mountain", "Mountain", 7339144], ["mononoke", "Mononoke", 11388446], ["newspace", "New adventure", 6366456]]
  .map(([key, name, id]) => ({ key, name, link: "https://displate.com/displate/" + id, thumb: `img/${key}.jpg`, full: `img/full/${key}.jpg` }));
const OUTLINE = { key: "outline", name: "B outline", outline: true, thumb: "img/b.jpg" };
const KEY = "poster-ar-custom", DRAFT = "poster-ar-draft", SHARE_CACHE = "poster-ar-share";

const UA = navigator.userAgent;
const IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const QUICKLOOK = new URLSearchParams(location.search).has("ios") || (IOS && (() => { const a = document.createElement("a"); return !!(a.relList && a.relList.supports && a.relList.supports("ar")) || /CriOS\/|EdgiOS\/|FxiOS\//.test(UA); })());
const readLS = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? d; } catch (e) { return d; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
let custom = readLS(KEY, []);
const lib = () => [OUTLINE, ...BASE, ...custom.map((c) => ({ ...c, thumb: c.img, full: c.img, own: true }))];

const S = { session: null, sim: false, walls: [], items: [], pick: null, sel: null, drag: null, lastTap: null, nextId: 1, hitSource: null, sheet: false,
  floorY: null, marks: [], marking: true, active: null, center: null, camPos: new Vector3(), flashUntil: 0,
  tracking: false, bWall: null, bSeen: 0 };
window.__S = S;

let renderer, scene, camera, reticle, guide = null, markGroup, simStage = null;
const loader = new TextureLoader();
const texCache = new Map();
const UP = new Vector3(0, 1, 0);
const edgeMat = new MeshStandardMaterial({ color: 0x2e2e30, metalness: 0.6, roughness: 0.4 });
const orangeMat = new MeshBasicMaterial({ color: 0xf97316 });
const whiteMat = new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide });
const pickMat = new MeshBasicMaterial({ transparent: true, opacity: 0.02, depthWrite: false });
const boxG = new BoxGeometry(W, H, D);
let gridMat;

function tex(url) {
  if (!texCache.has(url)) { const t = loader.load(url); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; texCache.set(url, t); }
  return texCache.get(url);
}
function bars(w, h, t, mat, z) {
  const g = new Group();
  for (const [x, y, bw, bh] of [[0, h / 2 - t / 2, w, t], [0, -h / 2 + t / 2, w, t], [-w / 2 + t / 2, 0, t, h], [w / 2 - t / 2, 0, t, h]]) {
    const m = new Mesh(new BoxGeometry(bw, bh, 0.003), mat); m.position.set(x, y, 0); g.add(m);
  }
  g.position.z = z; return g;
}
function dotTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"); x.fillStyle = "rgba(255,255,255,0.95)"; x.beginPath(); x.arc(32, 32, 3.2, 0, Math.PI * 2); x.fill();
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; return t;
}

function initThree() {
  renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.xr.enabled = true;
  scene = new Scene();
  camera = new PerspectiveCamera(60, innerWidth / innerHeight, 0.01, 30);
  scene.add(new HemisphereLight(0xffffff, 0x8a7a6a, 2.2));
  const dl = new DirectionalLight(0xffffff, 1.0); dl.position.set(0.5, 1, 1); scene.add(dl);
  reticle = new Group();
  reticle.add(new Mesh(new RingGeometry(0.05, 0.062, 40), whiteMat));
  reticle.add(new Mesh(new CircleGeometry(0.008, 16), whiteMat));
  reticle.visible = false; scene.add(reticle);
  markGroup = new Group(); scene.add(markGroup);
  const gt = dotTexture(); gt.repeat.set(3 / 0.15, 2.6 / 0.15);
  gridMat = new MeshBasicMaterial({ map: gt, transparent: true, opacity: 0, depthWrite: false });
  addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
}

function basis(n) {
  const z = n.clone(); z.y = 0; if (z.lengthSq() < 1e-6) return null; z.normalize();
  const x = new Vector3().crossVectors(UP, z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, UP.clone(), z));
}
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const refSpace = () => renderer.xr.getReferenceSpace();
const v3 = (p) => new Vector3(p.x, p.y, p.z);

function hitPlane(ray, origin, n) {
  const den = ray.direction.dot(n); if (Math.abs(den) < 1e-4) return null;
  const t = origin.clone().sub(ray.origin).dot(n) / den;
  return t > 0 ? { t, point: ray.origin.clone().addScaledVector(ray.direction, t) } : null;
}
const floorHit = (ray) => (S.floorY == null || ray.direction.y > -0.05 ? null : hitPlane(ray, new Vector3(0, S.floorY, 0), UP));
const wallHit = (ray, w) => (ray.direction.dot(w.n) > -0.1 ? null : hitPlane(ray, w.group.position, w.n));
const toLocal = (w, p) => { w.group.updateMatrixWorld(true); return w.group.worldToLocal(p.clone()); };

function markDot(p) {
  const m = new Mesh(new CircleGeometry(0.022, 24), orangeMat); m.quaternion.copy(FLAT); m.position.copy(p).y += 0.002; markGroup.add(m);
}
function clearMarks() { markGroup.clear(); S.marks = []; }
function addMark(p, frame) {
  if (S.marks.length === 1 && p.distanceTo(S.marks[0]) < MIN_MARK) { flash("Tap a bit further along the wall"); return; }
  S.marks.push(p.clone()); markDot(p);
  if (S.marks.length < 2) { ui(); return; }
  const [p1, p2] = S.marks, d = p2.clone().sub(p1); d.y = 0;
  const line = new Mesh(new BoxGeometry(d.length(), 0.006, 0.006), orangeMat);
  line.position.copy(p1.clone().add(p2).multiplyScalar(0.5)).y += 0.004; line.rotation.y = -Math.atan2(d.z, d.x); markGroup.add(line);
  const n = new Vector3().crossVectors(UP, d).normalize();
  const mid = p1.clone().add(p2).multiplyScalar(0.5);
  if (n.dot(S.camPos.clone().sub(mid)) < 0) n.negate();
  const w = makeWall(new Vector3(mid.x, S.floorY, mid.z), n, frame);
  S.active = w; S.marking = false; S.flashUntil = performance.now() + 2200;
  flash("Wall marked. Pick a poster and double-tap the wall"); ui();
}
function makeWall(base, n, frame) {
  const w = { id: S.nextId++, n: n.clone(), base: base.clone(), depth: 0, anchor: null, group: new Group() };
  w.group.quaternion.copy(basis(n)); scene.add(w.group); placeWall(w); S.walls.push(w);
  const grid = new Mesh(new PlaneGeometry(3, 2.6), gridMat); grid.position.set(0, 1.3, 0.004); w.group.add(grid); w.grid = grid;
  if (frame && frame.createAnchor && !S.sim) {
    try {
      const q = w.group.quaternion, b = w.base;
      frame.createAnchor(new XRRigidTransform({ x: b.x, y: b.y, z: b.z }, { x: q.x, y: q.y, z: q.z, w: q.w }), refSpace()).then((a) => { w.anchor = a; }).catch(() => {});
    } catch (e) { /* anchors are optional */ }
  }
  return w;
}
function seeB(p, axis, tracked) {
  const n = axis.clone(); n.y = 0; if (n.lengthSq() < 0.25) return; n.normalize();
  if (n.dot(S.camPos.clone().sub(p)) < 0) n.negate();
  const base = new Vector3(p.x, p.y - B_H, p.z);
  if (S.floorY == null) S.floorY = base.y;
  let w = S.bWall;
  if (!w) {
    w = S.bWall = makeWall(base, n, null);
    const g = new Group(); g.add(bars(W + 0.024, H + 0.024, 0.008, orangeMat, 0.004));
    const hit = new Mesh(new PlaneGeometry(W, H), pickMat); hit.position.z = 0.005; g.add(hit);
    w.group.add(g);
    const it = { id: S.nextId++, key: "b", name: "B", fixed: true, outline: false, wall: w, u: 0, v: B_H, g, sel: new Group(), rel: null };
    S.items.push(it); update(it);
  } else if (tracked) {
    w.n.lerp(n, 0.25).normalize(); w.base.lerp(base, 0.25);
    w.group.quaternion.copy(basis(w.n)); placeWall(w);
  }
  if (tracked) S.bSeen = performance.now();
}
function lookingAtB() {
  const w = S.bWall; if (!w || !S.center || performance.now() - S.bSeen > 400) return false;
  const h = wallHit(S.center, w); return !!h && Math.abs(toLocal(w, h.point).x) < 1.2;
}
function placeWall(w) { w.group.position.copy(w.base).addScaledVector(w.n, w.depth); w.group.updateMatrixWorld(true); }

const byId = (id) => S.items.find((i) => i.id === id);
const peers = (it) => S.items.filter((o) => o !== it && o.wall === it.wall);
const placed = () => S.items.filter((i) => !i.fixed);
function nearest(it) { let b = null, bd = 1e9; for (const o of peers(it)) { const d = Math.hypot(o.u - it.u, o.v - it.v); if (d < bd) { bd = d; b = o; } } return b ? { o: b, d: bd } : null; }
const SH = { start: -1, centre: 0, end: 1 };
const vertical = (dir) => dir === "above" || dir === "below";
const cm = (m) => Math.round(m * 100);

function apply(it) {
  const r = it.rel; if (!r) return;
  const R = byId(r.ref); if (!R || R.wall !== it.wall) { it.rel = null; return; }
  if (vertical(r.dir)) { it.v = R.v + (r.dir === "above" ? 1 : -1) * (H + r.gap); it.u = R.u + SH[r.by] * W / 2; }
  else { it.u = R.u + (r.dir === "right" ? 1 : -1) * (W + r.gap); it.v = R.v - SH[r.by] * H / 2; }
}
function update(it, seen = new Set()) {
  if (seen.has(it.id)) return; seen.add(it.id);
  it.g.position.set(it.u, it.v, 0);
  for (const d of S.items) if (d.rel && d.rel.ref === it.id) { apply(d); update(d, seen); }
}
function relate(it, R, dir, by, gap) {
  for (let x = R; x && x.rel; x = byId(x.rel.ref)) if (x.rel.ref === it.id) { x.rel = null; break; }
  it.rel = { ref: R.id, dir, by, gap }; apply(it); update(it);
}
function autoDir(it, R) { const du = it.u - R.u, dv = it.v - R.v; return Math.abs(dv) >= Math.abs(du) ? (dv > 0 ? "above" : "below") : (du > 0 ? "right" : "left"); }
function root(it) { let x = it; const seen = new Set(); while (x.rel && !seen.has(x.id)) { seen.add(x.id); x = byId(x.rel.ref) || x; if (!x.rel) break; } return x; }

function itemMesh(p) {
  const g = new Group();
  if (p.outline) {
    g.add(bars(W, H, 0.012, orangeMat, 0.003));
    const hit = new Mesh(new PlaneGeometry(W, H), pickMat); hit.position.z = 0.004; g.add(hit);
  } else {
    const m = new Mesh(boxG, [edgeMat, edgeMat, edgeMat, edgeMat, new MeshStandardMaterial({ map: tex(p.full), roughness: 0.55, metalness: 0 }), edgeMat]);
    m.position.z = D / 2; g.add(m);
  }
  const sel = bars(W + 0.03, H + 0.03, 0.006, p.outline ? whiteMat : orangeMat, 0.013); sel.visible = false; g.add(sel);
  return { g, sel };
}
function addItem(p, w, u, v, note = "") {
  const { g, sel } = itemMesh(p); w.group.add(g);
  const it = { id: S.nextId++, key: p.key, name: p.name, outline: !!p.outline, wall: w, u, v, g, sel, rel: null };
  S.items.push(it);
  const nb = nearest(it);
  if (nb && nb.d < 0.75) relate(it, nb.o, autoDir(it, nb.o), "centre", GAP0); else update(it);
  if (!it.rel && Math.abs(v - B_H) < EYE_SNAP) { it.v = B_H; update(it); note = " · level with B"; }
  select(it); flash(`${p.name} placed${it.rel && byId(it.rel.ref).fixed ? " next to B" : note}`);
}
function removeItem(it) {
  it.wall.group.remove(it.g);
  for (const d of S.items) if (d.rel && d.rel.ref === it.id) d.rel = null;
  S.items = S.items.filter((x) => x !== it);
  if (S.sel === it) select(null); else ui();
}

function pickItem(ray) {
  const rc = new Raycaster(ray.origin, ray.direction, 0, 20);
  const hits = rc.intersectObjects(S.items.map((i) => i.g), true);
  if (!hits.length) return null;
  let o = hits[0].object; while (o && !S.items.find((i) => i.g === o)) o = o.parent;
  return S.items.find((i) => i.g === o) || null;
}

function placeAt(ray) {
  const p = lib().find((x) => x.key === S.pick);
  if (!p) { hint("Pick a poster in the strip first", 1800); return; }
  const w = S.active, h = w && wallHit(ray, w);
  if (!h) { hint("Tap on the marked wall", 1800); return; }
  const L = toLocal(w, h.point);
  addItem(p, w, L.x, L.y);
}

function down(ray, src) {
  if (!ray) return;
  const it = pickItem(ray);
  if (!it || it.fixed) { S.drag = null; return; }
  const h = hitPlane(ray, it.wall.group.position, it.wall.n); if (!h) return;
  const L = toLocal(it.wall, h.point);
  S.drag = { it, src, off: new Vector2(it.u - L.x, it.v - L.y), start: new Vector2(L.x, L.y), moved: false };
}
function move(ray) {
  const d = S.drag; if (!d || !ray) return;
  const h = hitPlane(ray, d.it.wall.group.position, d.it.wall.n); if (!h) return;
  const L = toLocal(d.it.wall, h.point);
  if (!d.moved && Math.hypot(L.x - d.start.x, L.y - d.start.y) > 0.015) { d.moved = true; d.it.rel = null; if (S.sel !== d.it) select(d.it); }
  if (!d.moved) return;
  let nu = L.x + d.off.x, nv = L.y + d.off.y;
  for (const o of peers(d.it)) { if (Math.abs(nu - o.u) < 0.03) nu = o.u; if (Math.abs(nv - o.v) < 0.03) nv = o.v; }
  if (Math.abs(nv - B_H) < 0.03) nv = B_H;
  d.it.u = nu; d.it.v = nv; update(d.it); drawGuide(); hintDefault();
}
function up(ray, xy, frame) {
  ripple(xy);
  const d = S.drag; S.drag = null;
  if (d) { if (!d.moved) { if (S.sel === d.it) openSheet(true); else select(d.it); } ui(); return; }
  if (!ray) return;
  if (S.marking) {
    if (S.floorY == null) { hint("Still looking for the floor: point at it and move the phone slowly", 2200); return; }
    const h = floorHit(ray); if (!h) { hint("Tap on the floor, where it meets the wall", 1800); return; }
    addMark(h.point, frame); return;
  }
  const now = performance.now(), lt = S.lastTap;
  if (lt && now - lt.t < 420 && Math.hypot(xy.x - lt.x, xy.y - lt.y) < 70) { S.lastTap = null; placeAt(ray); return; }
  S.lastTap = { t: now, x: xy.x, y: xy.y };
  if (S.sheet) openSheet(false); else if (S.sel) select(null);
}

function select(it) {
  S.sel = it;
  for (const i of S.items) i.sel.visible = i === it;
  if (!it) openSheet(false);
  drawGuide(); ui();
}
function drawGuide() {
  if (guide) { guide.parent && guide.parent.remove(guide); guide = null; }
  const it = S.sel; if (!it || !it.rel) return;
  const R = byId(it.rel.ref); if (!R) return;
  const a = new Vector2(R.u, R.v), b = new Vector2(it.u, it.v), len = a.distanceTo(b); if (len < 0.01) return;
  guide = new Group();
  const dir = b.clone().sub(a).normalize();
  for (let s = 0; s < len; s += 0.035) {
    const l = Math.min(0.02, len - s), m = new Mesh(new BoxGeometry(l, 0.004, 0.002), orangeMat);
    const c = a.clone().addScaledVector(dir, s + l / 2); m.position.set(c.x, c.y, 0.014); m.rotation.z = Math.atan2(dir.y, dir.x); guide.add(m);
  }
  it.wall.group.add(guide);
}
function gapMid() {
  const it = S.sel; if (!it || !it.rel) return null;
  const R = byId(it.rel.ref); if (!R) return null;
  it.wall.group.updateMatrixWorld(true);
  return it.wall.group.localToWorld(new Vector3((it.u + R.u) / 2, (it.v + R.v) / 2, 0.015));
}
function screenOf(p) {
  const xc = renderer.xr.isPresenting ? renderer.xr.getCamera() : null;
  const cam = xc && xc.cameras && xc.cameras.length ? xc.cameras[0] : camera;
  const v = p.clone().project(cam);
  return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, ok: v.z < 1 && v.z > -1 };
}
window.__proj = (x, y, z) => screenOf(new Vector3(x, y, z));

function onFrame(t, frame) {
  if (frame && !S.sim) {
    const ref = refSpace(), vp = frame.getViewerPose(ref);
    if (vp) {
      S.camPos.copy(v3(vp.transform.position));
      const o = vp.transform.orientation;
      S.center = new Ray(S.camPos.clone(), new Vector3(0, 0, -1).applyQuaternion(new Quaternion(o.x, o.y, o.z, o.w)));
    }
    if (S.hitSource) {
      for (const r of frame.getHitTestResults(S.hitSource)) {
        const pose = r.getPose(ref); if (!pose) continue;
        const p = v3(pose.transform.position), q = pose.transform.orientation;
        const n = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w));
        if (n.y > 0.9 && p.y < S.camPos.y - 0.8) { if (S.floorY == null || p.y < S.floorY - 0.03) S.floorY = p.y; else if (Math.abs(p.y - S.floorY) < 0.03) S.floorY = S.floorY * 0.9 + p.y * 0.1; break; }
      }
    }
    if (S.tracking && frame.getImageTrackingResults) {
      for (const r of frame.getImageTrackingResults()) {
        if (r.index !== 0) continue;
        const pose = frame.getPose(r.imageSpace, ref); if (!pose) continue;
        const ax = new Vector3(), ay = new Vector3(), az = new Vector3();
        new Matrix4().fromArray(pose.transform.matrix).extractBasis(ax, ay, az);
        seeB(v3(pose.transform.position), Math.abs(az.y) < Math.abs(ay.y) ? az : ay, r.trackingState === "tracked");
      }
    }
    for (const w of S.walls) {
      if (w.anchor && frame.trackedAnchors && frame.trackedAnchors.has(w.anchor)) {
        const ap = frame.getPose(w.anchor.anchorSpace, ref); if (ap) { w.base.copy(v3(ap.transform.position)); placeWall(w); }
      }
    }
    if (S.drag && S.drag.src) { const r = rayFrom(frame, S.drag.src.targetRaySpace); if (r) move(r); }
  }
  if (S.active !== S.bWall && !S.marks.length && lookingAtB()) {
    S.active = S.bWall; S.marking = false; S.flashUntil = performance.now() + 1500;
    flash("Found your B. Its wall is ready"); ui();
  }
  reticle.visible = false;
  if (S.center) {
    if (S.marking) { const h = floorHit(S.center); if (h) { reticle.visible = true; reticle.position.copy(h.point).y += 0.003; reticle.quaternion.copy(FLAT); } }
    else if (S.active) { const h = wallHit(S.center, S.active); if (h) { reticle.visible = true; reticle.position.copy(h.point).addScaledVector(S.active.n, 0.004); reticle.quaternion.copy(S.active.group.quaternion); } }
  }
  const left = S.flashUntil - performance.now();
  gridMat.opacity = left > 0 ? Math.min(1, left / 600) * 0.55 : 0;
  status();
  const gm = gapMid(), tag = $("gapTag");
  if (gm) { const s = screenOf(gm); tag.hidden = !s.ok; tag.style.transform = `translate(${s.x}px,${s.y}px) translate(8px,-50%)`; tag.textContent = `${cm(S.sel.rel.gap)} cm`; }
  else tag.hidden = true;
  renderer.render(scene, camera);
}
function rayFrom(frame, space) {
  const p = frame.getPose(space, refSpace()); if (!p) return null;
  const o = p.transform.position, q = p.transform.orientation;
  return new Ray(new Vector3(o.x, o.y, o.z), new Vector3(0, 0, -1).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)));
}
const axesXY = (src) => { const a = src.gamepad && src.gamepad.axes; return a && a.length >= 2 ? { x: (a[0] + 1) / 2 * innerWidth, y: (a[1] + 1) / 2 * innerHeight } : { x: innerWidth / 2, y: innerHeight / 2 }; };

let lastStatus = "";
function status() {
  const n = placed().length, onB = S.active && S.active === S.bWall;
  let txt, ok;
  if (S.marking) { ok = S.floorY != null; txt = ok ? `Floor found · mark the wall ${S.marks.length}/2` : (S.tracking ? "Looking for B or the floor…" : "Looking for the floor…"); }
  else { ok = true; const w = onB ? "B found" : "Wall marked"; txt = n ? `${w} · ${n} placed` : w; }
  const key = txt + ok; if (key === lastStatus) return; lastStatus = key;
  $("stText").textContent = txt; $("stDot").className = "dot" + (ok ? " ok" : "");
  if (!S.sel) hintDefault();
}
let hintTimer = null, hintHold = false;
function hint(t, ms) { $("hint").textContent = t; clearTimeout(hintTimer); hintHold = !!ms; if (ms) hintTimer = setTimeout(() => { hintHold = false; hintDefault(); }, ms); }
function hintDefault() {
  if (hintHold) return;
  const set = (t) => { $("hint").textContent = t; };
  if (S.marking) {
    if (S.floorY == null) return set(S.tracking ? "Point at your B, or at the floor, and move the phone slowly" : "Point the camera at the floor and move the phone slowly");
    if (!S.marks.length) return set(S.tracking ? "Point at your B, or tap the floor right where it meets the wall" : "Tap the floor right where it meets the wall");
    return set("Now tap another spot along the bottom of the wall, a step away");
  }
  if (S.sel) return set(`${S.sel.name} · centre ${cm(S.sel.v)} cm up · drag, or tap it again`);
  const p = lib().find((x) => x.key === S.pick);
  if (!p) return set("Pick a poster below");
  set(`${p.name} selected · double-tap ${S.active === S.bWall ? "next to B" : "the wall"}`);
}
function flash(t) { hint(t, 1800); }
function ripple(xy) {
  const r = document.createElement("div"); r.className = "ripple"; r.style.left = xy.x + "px"; r.style.top = xy.y + "px";
  $("ar").append(r); setTimeout(() => r.remove(), 650);
}

function byLabels(dir) { return vertical(dir) ? ["Half left", "Centred", "Half right"] : ["Half up", "Middle", "Half down"]; }
function ensureRel(it) {
  if (it.rel) return true;
  const nb = nearest(it); if (!nb) { flash("Place another poster first"); return false; }
  relate(it, nb.o, autoDir(it, nb.o), "centre", GAP0); return true;
}
function ui() {
  const it = S.sel;
  $("bar").hidden = !it;
  $("arMark").setAttribute("aria-pressed", String(S.marking));
  if (it) {
    const dir = it.rel ? it.rel.dir : "below", labels = byLabels(dir);
    document.querySelectorAll("#bar [data-by]").forEach((b, i) => {
      b.setAttribute("aria-label", labels[i]); b.setAttribute("aria-pressed", String(!!it.rel && it.rel.by === b.dataset.by));
      b.querySelector("svg").style.transform = vertical(dir) ? "" : "rotate(90deg)";
    });
    $("gapVal").textContent = it.rel ? `${cm(it.rel.gap)} cm` : "Free";
  }
  renderSheet(); hintDefault();
  document.querySelectorAll("#strip .tile").forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.key === S.pick)));
}
function openSheet(on) { S.sheet = on && !!S.sel; $("sheet").hidden = !S.sheet; $("bar").classList.toggle("under", S.sheet); $("ar").classList.toggle("sheet-open", S.sheet); renderSheet(); }
function renderSheet() {
  const it = S.sel; if (!S.sheet || !it) return;
  $("shName").textContent = it.name;
  $("shThumb").src = lib().find((x) => x.key === it.key)?.thumb || "";
  const R = it.rel ? byId(it.rel.ref) : null;
  $("shSub").textContent = (R ? `${it.rel.dir[0].toUpperCase() + it.rel.dir.slice(1)} ${R.name}, ${byLabels(it.rel.dir)[["start", "centre", "end"].indexOf(it.rel.by)].toLowerCase()}, ${cm(it.rel.gap)} cm gap` : "Free · drag it, or line it up below");
  const chips = $("shRefs"); chips.textContent = "";
  const ps = peers(it);
  if (!ps.length) { const s = document.createElement("span"); s.className = "muted"; s.textContent = "Nothing else on this wall yet"; chips.append(s); }
  for (const o of ps) {
    const b = document.createElement("button"); b.className = "chip"; b.textContent = o.name;
    b.setAttribute("aria-pressed", String(!!R && R === o));
    b.addEventListener("click", () => { relate(it, o, it.rel ? it.rel.dir : autoDir(it, o), it.rel ? it.rel.by : "centre", it.rel ? it.rel.gap : GAP0); drawGuide(); ui(); });
    chips.append(b);
  }
  document.querySelectorAll("#sheet [data-dir]").forEach((b) => b.setAttribute("aria-pressed", String(!!it.rel && it.rel.dir === b.dataset.dir)));
  const labels = byLabels(it.rel ? it.rel.dir : "below");
  document.querySelectorAll("#sheet [data-sby]").forEach((b, i) => { b.textContent = labels[i]; b.setAttribute("aria-pressed", String(!!it.rel && it.rel.by === b.dataset.sby)); });
  $("shGap").textContent = it.rel ? `${cm(it.rel.gap)} cm` : "–";
  $("shHeight").textContent = `${cm(it.v)} cm`;
  const fromB = root(it).fixed; $("shHMinus").disabled = $("shHPlus").disabled = fromB;
  $("shHNote").textContent = fromB ? "set by B" : "from the floor";
  $("shDepth").hidden = !it.outline;
}
function after(it) { apply(it); update(it); drawGuide(); ui(); }
function setBy(by) { const it = S.sel; if (!it || !ensureRel(it)) return; it.rel.by = by; after(it); }
function setDir(dir) { const it = S.sel; if (!it || !ensureRel(it)) return; it.rel.dir = dir; after(it); }
function gapBy(d) { const it = S.sel; if (!it || !ensureRel(it)) return; it.rel.gap = Math.max(0, Math.min(0.6, Math.round((it.rel.gap + d) * 100) / 100)); after(it); }
function heightBy(d) { const it = S.sel; if (!it) return; const r = root(it); if (r.fixed) { flash("Its height follows B. Change the gap or line-up instead"); return; } r.v = Math.round((r.v + d) * 100) / 100; update(r); drawGuide(); ui(); }
function depthBy(d) { const it = S.sel; if (!it) return; it.wall.depth += d; placeWall(it.wall); flash(d < 0 ? "Wall pushed back 1.5 cm" : "Wall brought forward 1.5 cm"); }
function remark() { clearMarks(); S.marking = true; S.active = null; select(null); flash("Tap the floor where it meets the wall, at two spots"); }

function buildStrip() {
  const s = $("strip"); s.textContent = "";
  const add = document.createElement("button"); add.className = "tile add"; add.setAttribute("aria-label", "Add a poster");
  add.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  add.addEventListener("click", () => { exitAR(); setTimeout(() => $("addCard").scrollIntoView({ behavior: "smooth" }), 300); });
  s.append(add);
  for (const p of lib()) {
    const b = document.createElement("button"); b.className = "tile" + (p.outline ? " outline" : ""); b.dataset.key = p.key;
    const im = document.createElement("img"); im.src = p.thumb; im.alt = "";
    const t = document.createElement("span"); t.textContent = p.name;
    b.append(im, t);
    b.addEventListener("click", () => { S.pick = S.pick === p.key ? null : p.key; ui(); });
    s.append(b);
  }
}

async function startAR() {
  const ar = $("ar");
  buildStrip(); ar.hidden = false; document.body.classList.add("in-ar");
  try {
    const bImg = await fetch("img/full/b.jpg").then((r) => r.blob()).then((b) => createImageBitmap(b)).catch(() => null);
    const opt = { requiredFeatures: ["hit-test", "dom-overlay"], optionalFeatures: ["anchors"], domOverlay: { root: ar } };
    if (bImg) { opt.optionalFeatures.push("image-tracking"); opt.trackedImages = [{ image: bImg, widthInMeters: W }]; }
    const s = await navigator.xr.requestSession("immersive-ar", opt);
    S.session = s;
    S.tracking = !!bImg && (s.enabledFeatures ? s.enabledFeatures.includes("image-tracking") : typeof s.getTrackedImageScores === "function");
    if (S.tracking) s.getTrackedImageScores().then((sc) => { if (sc[0] !== "trackable") { S.tracking = false; flash("Chrome can't recognise B's picture. Mark the wall from the floor"); } }).catch(() => {});
    renderer.xr.setReferenceSpaceType("local");
    await renderer.xr.setSession(s);
    const vs = await s.requestReferenceSpace("viewer");
    S.hitSource = await s.requestHitTestSource({ space: vs });
    s.addEventListener("selectstart", (e) => down(rayFrom(e.frame, e.inputSource.targetRaySpace), e.inputSource));
    s.addEventListener("select", (e) => up(rayFrom(e.frame, e.inputSource.targetRaySpace), axesXY(e.inputSource), e.frame));
    s.addEventListener("selectend", (e) => { if (S.drag && S.drag.src === e.inputSource) S.drag = null; });
    s.addEventListener("end", resetAR);
    renderer.setAnimationLoop(onFrame);
    ui();
  } catch (e) {
    resetAR();
    showWarn("The AR camera couldn't start (" + (e && e.message ? e.message : "unknown error") + "). Check that Google Play Services for AR is installed and up to date.");
  }
}
function startSim() {
  S.sim = true; buildStrip();
  $("ar").hidden = false; $("ar").classList.add("sim"); document.body.classList.add("in-ar");
  $("simHost").append(renderer.domElement);
  camera.position.set(0, 1.5, 0); camera.lookAt(0, 0.8, -2); camera.updateMatrixWorld(true);
  S.camPos.copy(camera.position); S.floorY = 0;
  simStage = new Group();
  const wall = new Mesh(new PlaneGeometry(6, 2.6), new MeshBasicMaterial({ color: 0xd9d3ca })); wall.position.set(0, 1.3, -2.01);
  const floor = new Mesh(new PlaneGeometry(6, 4), new MeshBasicMaterial({ color: 0xb08a5e })); floor.quaternion.copy(FLAT); floor.position.set(0, -0.001, 0);
  simStage.add(wall, floor); scene.add(simStage);
  const fakeB = new URLSearchParams(location.search).has("simb");
  if (fakeB) {
    const bp = new Mesh(new PlaneGeometry(W, H), new MeshBasicMaterial({ map: tex("img/full/b.jpg") })); bp.position.set(0.3, B_H, -1.999); simStage.add(bp);
    S.tracking = true;
  }
  const ray = (e) => { const r = new Raycaster(); r.setFromCamera(new Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera); return r.ray.clone(); };
  const el = renderer.domElement;
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); down(ray(e), null); });
  el.addEventListener("pointermove", (e) => { if (S.drag) move(ray(e)); });
  el.addEventListener("pointerup", (e) => up(ray(e), { x: e.clientX, y: e.clientY }, null));
  S.center = new Ray(camera.position.clone(), camera.getWorldDirection(new Vector3()));
  renderer.setAnimationLoop((t) => { if (fakeB) seeB(new Vector3(0.3, B_H, -1.999), new Vector3(0, 0, 1), true); onFrame(t, null); });
  ui();
}
function exitAR() { if (S.session) S.session.end(); else resetAR(); }
function resetAR() {
  renderer.setAnimationLoop(null);
  for (const w of S.walls) scene.remove(w.group);
  clearMarks();
  if (simStage) { scene.remove(simStage); simStage = null; }
  Object.assign(S, { session: null, walls: [], items: [], sel: null, drag: null, lastTap: null, hitSource: null, sheet: false, floorY: null, marking: true, active: null, center: null, flashUntil: 0, tracking: false, bWall: null, bSeen: 0 });
  if (S.sim) { S.sim = false; renderer.domElement.remove(); $("ar").classList.remove("sim"); }
  $("ar").hidden = true; $("ar").classList.remove("sheet-open"); $("sheet").hidden = true; $("bar").hidden = true; document.body.classList.remove("in-ar");
  lastStatus = "";
}
function showWarn(t) { $("support").textContent = t; $("support").hidden = false; }

function wireAR() {
  const ar = $("ar");
  ar.addEventListener("beforexrselect", (e) => { if (e.target.closest && e.target.closest(".ui")) e.preventDefault(); });
  $("arClose").addEventListener("click", exitAR);
  $("arUndo").addEventListener("click", () => {
    if (S.marking && S.marks.length) { clearMarks(); ui(); return; }
    const it = placed().pop(); if (it) { removeItem(it); flash(`${it.name} removed`); }
  });
  $("arMark").addEventListener("click", remark);
  document.querySelectorAll("#bar [data-by]").forEach((b) => b.addEventListener("click", () => setBy(b.dataset.by)));
  $("gapMinus").addEventListener("click", () => gapBy(-STEP)); $("gapPlus").addEventListener("click", () => gapBy(STEP));
  $("barMore").addEventListener("click", () => openSheet(!S.sheet));
  document.querySelectorAll("#sheet [data-dir]").forEach((b) => b.addEventListener("click", () => setDir(b.dataset.dir)));
  document.querySelectorAll("#sheet [data-sby]").forEach((b) => b.addEventListener("click", () => setBy(b.dataset.sby)));
  $("shGapMinus").addEventListener("click", () => gapBy(-STEP)); $("shGapPlus").addEventListener("click", () => gapBy(STEP));
  $("shHMinus").addEventListener("click", () => heightBy(-STEP)); $("shHPlus").addEventListener("click", () => heightBy(STEP));
  $("shBigger").addEventListener("click", () => depthBy(-DEPTH_STEP)); $("shSmaller").addEventListener("click", () => depthBy(DEPTH_STEP));
  $("shRemove").addEventListener("click", () => { const it = S.sel; if (it) { removeItem(it); flash(`${it.name} removed`); } });
  $("shDone").addEventListener("click", () => openSheet(false));
}

/* ---------- iPhone: Apple's AR viewer, one poster at a time ---------- */
const usdzCache = new Map();
async function usdzFor(p) {
  if (usdzCache.has(p.key)) return usdzCache.get(p.key);
  const t = await loader.loadAsync(p.full); t.colorSpace = SRGBColorSpace;
  const g = new Group();
  const plate = new Mesh(new BoxGeometry(W, H, 0.006), edgeMat); plate.position.z = 0.003;
  const face = new Mesh(new PlaneGeometry(W, H), new MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0 })); face.position.z = 0.0065;
  g.add(plate, face);
  const data = await new USDZExporter().parseAsync(g, { quickLookCompatible: true, maxTextureSize: 1024, ar: { anchoring: { type: "plane" }, planeAnchoring: { alignment: "vertical" } } });
  const url = URL.createObjectURL(new Blob([data], { type: "model/vnd.usdz+zip" }));
  usdzCache.set(p.key, url); return url;
}
async function onMyWall(p, btn) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = "Opening…";
  try {
    const url = await usdzFor(p);
    const a = document.createElement("a"); a.rel = "ar"; a.href = url + "#allowsContentScaling=0";
    a.download = (p.name.replace(/[^\p{L}\p{N} _-]/gu, "") || "poster") + ".usdz";
    a.append(document.createElement("img")); a.style.display = "none"; document.body.append(a); a.click(); a.remove();
  } catch (e) { btn.textContent = "Try again"; setTimeout(() => { btn.textContent = label; }, 2500); return; }
  finally { btn.disabled = false; }
  btn.textContent = label;
}

/* ---------- home page: library and adding posters ---------- */
let sureT = null;
function renderLib() {
  const g = $("grid"); g.textContent = "";
  for (const p of lib().filter((x) => !x.outline)) {
    const cell = document.createElement("div"); cell.className = "cell";
    const card = document.createElement("div"); card.className = "lt";
    const im = document.createElement("img"); im.src = p.thumb; im.alt = "";
    const t = document.createElement("span"); t.textContent = p.name;
    card.append(im, t);
    if (QUICKLOOK) { const q = document.createElement("button"); q.className = "ql"; q.textContent = "On my wall"; q.addEventListener("click", () => onMyWall(p, q)); card.append(q); }
    if (p.link && p.link.startsWith("https://")) { const a = document.createElement("a"); a.href = p.link; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Displate ↗"; card.append(a); }
    cell.append(card);
    if (p.own) {
      const d = document.createElement("button"); d.className = "del"; d.textContent = "×"; d.setAttribute("aria-label", "Delete " + p.name);
      d.addEventListener("click", () => {
        if (!d.classList.contains("sure")) { d.classList.add("sure"); d.textContent = "Delete?"; clearTimeout(sureT); sureT = setTimeout(renderLib, 3000); return; }
        custom = custom.filter((c) => c.key !== p.key); writeLS(KEY, custom); renderLib();
      });
      cell.append(d);
    }
    g.append(cell);
  }
}
const msg = (t) => { $("aMsg").textContent = t; };
const cv = $("cv"), ctx = cv.getContext("2d");
let crop = null, cdrag = null;
const coverScale = (im) => Math.max(cv.width / im.width, cv.height / im.height);
function drawCrop() {
  const s = coverScale(crop.im) * crop.z, w = crop.im.width * s, h = crop.im.height * s;
  crop.x = Math.min((w - cv.width) / 2, Math.max(-(w - cv.width) / 2, crop.x));
  crop.y = Math.min((h - cv.height) / 2, Math.max(-(h - cv.height) / 2, crop.y));
  ctx.fillStyle = "#ddd"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(crop.im, (cv.width - w) / 2 + crop.x, (cv.height - h) / 2 + crop.y, w, h);
}
function loadPicture(blob) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob), im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); crop = { im, z: 1, x: 0, y: 0 }; $("zoom").value = "1"; $("crop").hidden = false; drawCrop(); res(); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("bad image")); };
    im.src = u;
  });
}
const linkOk = (v) => /^https:\/\/(www\.)?displate\.com\//i.test(v);
const findLink = (t) => { const m = String(t || "").match(/https:\/\/(?:www\.)?displate\.com\/[^\s"'<>]+/i); return m ? m[0] : ""; };
const cleanTitle = (t) => String(t || "").replace(/\s*[|–—-]\s*displate.*$/i, "").replace(/\s+by\s+.+$/i, "").trim().slice(0, 30);
const saveDraft = () => writeLS(DRAFT, { link: $("aLink").value.trim(), title: $("aTitle").value.trim() });
const syncDl = () => { $("openDl").disabled = !linkOk($("aLink").value.trim()); };
function wireAdd() {
  $("cropbox").addEventListener("pointerdown", (e) => { if (!crop) return; cdrag = { x: e.clientX, y: e.clientY, cx: crop.x, cy: crop.y }; $("cropbox").setPointerCapture(e.pointerId); });
  $("cropbox").addEventListener("pointermove", (e) => { if (!cdrag) return; const k = cv.width / $("cropbox").clientWidth; crop.x = cdrag.cx + (e.clientX - cdrag.x) * k; crop.y = cdrag.cy + (e.clientY - cdrag.y) * k; drawCrop(); });
  const endDrag = () => { cdrag = null; };
  $("cropbox").addEventListener("pointerup", endDrag); $("cropbox").addEventListener("pointercancel", endDrag);
  $("zoom").addEventListener("input", () => { if (!crop) return; crop.z = +$("zoom").value; drawCrop(); });
  $("aLink").addEventListener("input", () => { syncDl(); saveDraft(); });
  $("aTitle").addEventListener("input", saveDraft);
  $("pick").addEventListener("click", () => $("aFile").click());
  $("aFile").addEventListener("change", async () => { const f = $("aFile").files[0]; if (!f) return; try { await loadPicture(f); msg("Picture ready. Line it up, add a title, then Add poster."); } catch (e) { msg("That file isn't a usable picture."); } });
  $("openDl").addEventListener("click", () => { saveDraft(); window.open($("aLink").value.trim(), "_blank", "noopener"); msg("On Displate, long-press the poster picture → Share image → Poster AR."); });
  $("copyFlag").addEventListener("click", async () => {
    const t = "chrome://flags/#webxr-incubations";
    try { await navigator.clipboard.writeText(t); $("copyFlag").textContent = "Copied"; } catch (e) { $("copyFlag").textContent = "Copy failed: type it in"; }
    setTimeout(() => { $("copyFlag").textContent = "Copy"; }, 2500);
  });
  $("aGo").addEventListener("click", () => {
    const name = $("aTitle").value.trim(), link = $("aLink").value.trim();
    if (!crop) return msg("Add a picture first: From your photos, or share it from Displate.");
    if (!name) return msg("Add a title.");
    if (link && !linkOk(link)) return msg("That isn't a Displate link. Leave it empty or paste one from displate.com.");
    const p = { key: "own-" + Date.now(), name, link, img: cv.toDataURL("image/jpeg", 0.85) }; custom.push(p);
    if (!writeLS(KEY, custom)) { custom.pop(); return msg("This app's storage on your phone is full. Delete one of your posters first."); }
    crop = null; $("crop").hidden = true; $("aFile").value = ""; $("aTitle").value = ""; $("aLink").value = ""; syncDl(); localStorage.removeItem(DRAFT);
    msg("Added. It's in the camera's poster strip."); renderLib();
  });
}
async function takeShared() {
  const q = new URLSearchParams(location.search); if (!q.has("shared")) return;
  history.replaceState(null, "", location.pathname);
  try {
    const c = await caches.open(SHARE_CACHE);
    const meta = await c.match("meta").then((r) => (r ? r.json() : {})).catch(() => ({}));
    const img = await c.match("image").then((r) => (r ? r.blob() : null));
    await c.delete("meta"); await c.delete("image");
    const link = findLink(meta.url) || findLink(meta.text); if (link && !$("aLink").value) $("aLink").value = link;
    if (!$("aTitle").value && meta.title) $("aTitle").value = cleanTitle(meta.title);
    syncDl(); saveDraft(); $("addCard").scrollIntoView({ block: "start" });
    if (img && img.size) { await loadPicture(img); msg($("aTitle").value ? "Picture ready. Line it up, then Add poster." : "Picture ready. Add a title, then Add poster."); }
    else msg(link ? "Link received. Now long-press the poster picture on Displate → Share image → Poster AR." : "Nothing usable was shared. Share the poster picture itself.");
  } catch (e) { msg("Couldn't read what was shared. Try again, or download the picture and use From your photos."); }
}

async function main() {
  initThree(); wireAR(); wireAdd(); renderLib();
  if (QUICKLOOK) { document.body.classList.add("ios"); $("iosCard").hidden = false; $("sub").textContent = "See any of these posters on your own wall at real size (32 × 45 cm)."; }
  { const d = readLS(DRAFT, {}); if (d.link) $("aLink").value = d.link; if (d.title) $("aTitle").value = d.title; syncDl(); }
  const sim = new URLSearchParams(location.search).has("sim");
  const ok = !!navigator.xr && await navigator.xr.isSessionSupported("immersive-ar").catch(() => false);
  if (ok) $("start").addEventListener("click", startAR);
  else {
    $("start").addEventListener("click", startSim);
    $("start").textContent = "Open preview";
    if (!QUICKLOOK) showWarn("This browser can't open the AR camera, so the button opens a preview with a pretend wall. On your phone, open this page in Chrome.");
  }
  if (sim) startSim();
  takeShared();
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || local) && window.top === window) navigator.serviceWorker.register("sw.js").catch(() => {});
}
main();
