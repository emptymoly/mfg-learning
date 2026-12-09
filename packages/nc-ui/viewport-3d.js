import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LATHE_TOOL_GEOM, LATHE_CHUCK, MCT_PRESETTER } from './machine.js';

/**
 * 교육용 3D 뷰포트
 * - 선반: 45° 슬랜트 베드 · 유압 3조 척(소프트 조) · 12각 BMT 터렛 · 공구별 인서트 형상 · 심압대
 * - MCT : T홈 테이블 · 정밀 바이스(고정/이동 조, 평행대) · BT40 홀더 · 공구 5종 · 하이트프리세터 · 게이지 블록
 * - 실시간 절삭 소재(선반 회전 단면 / MCT Z-map), 칩, 충돌 표시, 툴패스, 확대경(loupe)
 *
 * 좌표 매핑
 *  선반: 작업 (X지름, Z) → 월드 (Z, r·u)   u = 터렛 방향(뒤쪽 위 60°)
 *  MCT : 작업 (X, Y, Z) → 월드 (X, Z, -Y)
 */

const U_ANGLE = (60 * Math.PI) / 180;
const U = new THREE.Vector3(0, Math.sin(U_ANGLE), -Math.cos(U_ANGLE));
const N_FRONT = new THREE.Vector3(1, 0, 0).cross(U).normalize();
const LOUPE_BG = new THREE.Color(0x3a4248);

/* ---------------- 재질 ---------------- */
function stripeTexture(base, line, n = 8, vertical = false) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 64, 64);
  g.fillStyle = line;
  for (let i = 0; i < n; i++) {
    if (vertical) g.fillRect((i * 64) / n, 0, 64 / n / 2.6, 64);
    else g.fillRect(0, (i * 64) / n, 64, 64 / n / 2.6);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeMaterials() {
  const helix = stripeTexture('#c9a227', '#7a5f10', 6, false);
  helix.rotation = 0.6;
  helix.repeat.set(1, 3);
  const drillHelix = stripeTexture('#5b6470', '#2a3038', 6, false);
  drillHelix.rotation = 0.5;
  drillHelix.repeat.set(1, 5);
  const tapThread = stripeTexture('#a9b2bd', '#3c434c', 10, false);
  tapThread.repeat.set(1, 4);
  const S = (o) => new THREE.MeshStandardMaterial(o);
  return {
    paint: S({ color: 0xe6e8e3, metalness: 0.05, roughness: 0.62 }),
    paintDark: S({ color: 0x3d4247, metalness: 0.2, roughness: 0.55 }),
    paintBlue: S({ color: 0x2f5b8f, metalness: 0.15, roughness: 0.5 }),
    cast: S({ color: 0x9aa1a6, metalness: 0.35, roughness: 0.58 }),
    steel: S({ color: 0xb8bfc6, metalness: 0.82, roughness: 0.3 }),
    steelDark: S({ color: 0x5c646c, metalness: 0.7, roughness: 0.38 }),
    chrome: S({ color: 0xeef1f4, metalness: 0.95, roughness: 0.12 }),
    blackOxide: S({ color: 0x24282c, metalness: 0.6, roughness: 0.4 }),
    jaw: S({ color: 0xa7adb3, metalness: 0.65, roughness: 0.34 }),
    stockRaw: S({ color: 0xc7ccd1, metalness: 0.55, roughness: 0.48, vertexColors: true }),
    stockBox: S({ color: 0xc9ced3, metalness: 0.5, roughness: 0.5, vertexColors: true, side: THREE.DoubleSide }),
    carbideGold: S({ color: 0xd8a72a, metalness: 0.8, roughness: 0.26 }),
    carbideGray: S({ color: 0x4a5058, metalness: 0.75, roughness: 0.28 }),
    carbideBlue: S({ color: 0x35507a, metalness: 0.75, roughness: 0.28 }),
    endmill: S({ map: helix, metalness: 0.75, roughness: 0.28 }),
    drill: S({ map: drillHelix, metalness: 0.7, roughness: 0.32 }),
    tap: S({ map: tapThread, metalness: 0.8, roughness: 0.3 }),
    finderRed: S({ color: 0xc9382e, metalness: 0.4, roughness: 0.4 }),
    coolant: S({ color: 0x1f6feb, metalness: 0.2, roughness: 0.45 }),
    coolantTip: S({ color: 0xf28c28, metalness: 0.1, roughness: 0.5 }),
    yellow: S({ color: 0xf2c230, metalness: 0.1, roughness: 0.5 }),
    gauge: S({ color: 0xdfe3e7, metalness: 0.9, roughness: 0.15 }),
    dialFace: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    needle: new THREE.MeshBasicMaterial({ color: 0xd92d20 }),
    glass: S({ color: 0xcfe3f2, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.18 }),
    crash: S({ color: 0xd92d20, emissive: 0xd92d20, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 }),
    chip: S({ color: 0xd7dbe0, metalness: 0.9, roughness: 0.25 })
  };
}

function cyl(rTop, rBot, h, mat, seg = 40) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
}
function box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}
function shadows(o) {
  o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}
function disposeTree(o) {
  o.traverse((c) => {
    if (c.geometry) c.geometry.dispose();
  });
}

/* ---------------- 선반 공구 ---------------- */
function insertShape(kind) {
  const s = new THREE.Shape();
  if (kind === 'C') { // CNMG 80°
    s.moveTo(0, 0); s.lineTo(9.5, 1.7); s.lineTo(12.5, 12.5); s.lineTo(1.7, 9.5); s.closePath();
  } else if (kind === 'V') { // VNMG 35°
    s.moveTo(0, 0); s.lineTo(14, 2.3); s.lineTo(16.5, 8.5); s.lineTo(4, 5); s.closePath();
  } else { // 60° 나사
    s.moveTo(0, 0); s.lineTo(4.6, 8); s.lineTo(-4.6, 8); s.closePath();
  }
  return s;
}

function buildLatheTool(n, MAT) {
  const g = new THREE.Group();
  const extr = (shape, mat, depth = 4.8) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 1 });
    geo.translate(0, 0, -depth / 2);
    return new THREE.Mesh(geo, mat);
  };
  if (n === 5) {
    const tip = box(4, 7, 4, MAT.carbideGold); tip.position.set(2, 3.5, 0);
    const blade = box(3.4, 24, 4, MAT.blackOxide); blade.position.set(2, 18, 0);
    const holder = box(22, 22, 20, MAT.steelDark); holder.position.set(8, 39, 0);
    g.add(tip, blade, holder);
  } else if (n === 7) {
    const ins = extr(insertShape('T'), MAT.carbideBlue, 3.2);
    const bar = box(10, 26, 10, MAT.blackOxide); bar.position.set(0, 20, 0);
    const holder = box(22, 22, 20, MAT.steelDark); holder.position.set(4, 42, 0);
    g.add(ins, bar, holder);
  } else {
    const ins = extr(insertShape(n === 3 ? 'V' : 'C'), n === 3 ? MAT.carbideGray : MAT.carbideGold);
    ins.position.z = 0;
    const clamp = box(9, 5, 8, MAT.blackOxide); clamp.position.set(8, 10, 0);
    const shank = box(20, 30, 20, MAT.steelDark); shank.position.set(12, 26, 0);
    const holder = box(26, 20, 26, MAT.steel); holder.position.set(14, 48, 0);
    g.add(ins, clamp, shank, holder);
  }
  // 쿨런트 노즐
  const noz = cyl(1.6, 2.2, 26, MAT.coolant, 12);
  noz.position.set(-6, 26, 14); noz.rotation.z = -0.35; noz.rotation.x = 0.35;
  const nozTip = cyl(1.0, 1.6, 5, MAT.coolantTip, 12);
  nozTip.position.set(-10.5, 13, 9.5); nozTip.rotation.copy(noz.rotation);
  g.add(noz, nozTip);
  return g;
}

/* ---------------- MCT 공구 ---------------- */
function buildMctTool(meta, MAT) {
  const g = new THREE.Group();
  const L = meta.lengthMm;
  const type = meta.type;
  const r = meta.diameterMm / 2;
  const gripTop = L - 42;
  const part = (mesh, y0, y1) => { mesh.position.y = (y0 + y1) / 2; g.add(mesh); return mesh; };
  const lower = new THREE.Group();
  g.add(lower);

  if (type === 'endmill') {
    const f = cyl(r, r, 30, MAT.endmill, 32); f.position.y = 15; lower.add(f);
    part(cyl(r, r, gripTop - 30, MAT.chrome, 32), 30, gripTop);
  } else if (type === 'center_drill') {
    const p = cyl(1.5, 1.5, 4, MAT.chrome, 20); p.position.y = 2; lower.add(p);
    const c = cyl(4, 1.5, 4, MAT.chrome, 24); c.position.y = 6; lower.add(c);
    part(cyl(4, 4, gripTop - 8, MAT.steel, 24), 8, gripTop);
  } else if (type === 'drill') {
    const tip = new THREE.Mesh(new THREE.ConeGeometry(r, r / Math.tan((59 * Math.PI) / 180), 24), MAT.steelDark);
    tip.rotation.x = Math.PI; tip.position.y = (r / Math.tan((59 * Math.PI) / 180)) / 2; lower.add(tip);
    const fl = cyl(r, r, 45, MAT.drill, 24); fl.position.y = 2 + 22.5; lower.add(fl);
    part(cyl(r, r, gripTop - 47, MAT.steelDark, 24), 47, gripTop);
  } else if (type === 'tap') {
    const lead = cyl(r, r * 0.72, 3, MAT.tap, 24); lead.position.y = 1.5; lower.add(lead);
    const th = cyl(r, r, 22, MAT.tap, 24); th.position.y = 14; lower.add(th);
    part(cyl(3.1, 3.1, gripTop - 25, MAT.steel, 20), 25, gripTop);
  } else if (type === 'accucenter') {
    const tipC = cyl(5, 5, 11, MAT.chrome, 32); tipC.position.y = 5.5; lower.add(tipC);
    const ring = cyl(5.05, 5.05, 1.2, MAT.finderRed, 32); ring.position.y = 9.5; lower.add(ring);
    part(cyl(3.2, 3.2, 4, MAT.steelDark, 20), 11, 15);
    part(cyl(5, 5, 14, MAT.chrome, 32), 15, 29);
    part(cyl(10, 10, gripTop - 29, MAT.chrome, 32), 29, gripTop);
  }
  // BT40 홀더 (콜릿척) + 플랜지 + 주축
  part(cyl(17, 21, 14, MAT.steel, 40), gripTop, gripTop + 14);
  part(cyl(21, 26, 26, MAT.steel, 40), gripTop + 14, L - 2);
  part(cyl(31.75, 31.75, 6, MAT.steelDark, 48), L - 2, L + 4);
  part(cyl(28, 28, 3, MAT.blackOxide, 48), L + 4, L + 7);
  part(cyl(31.75, 31.75, 6, MAT.steelDark, 48), L + 7, L + 13);
  part(cyl(52, 52, 50, MAT.paintDark, 48), L + 13, L + 63);
  part(cyl(58, 58, 8, MAT.steel, 48), L + 13, L + 21);
  const head = box(240, 300, 300, MAT.paint); head.position.set(0, L + 63 + 150, -90); g.add(head);
  const headDark = box(242, 40, 302, MAT.paintDark); headDark.position.set(0, L + 83, -90); g.add(headDark);
  // 쿨런트 노즐 2개
  for (const s of [-1, 1]) {
    const nz = cyl(2.2, 2.6, 40, MAT.coolant, 12);
    nz.position.set(s * 44, L + 6, 24); nz.rotation.z = s * 0.55; g.add(nz);
    const nt = cyl(1.4, 2.2, 6, MAT.coolantTip, 12);
    nt.position.set(s * 33, L - 12, 24); nt.rotation.z = s * 0.55; g.add(nt);
  }
  g.userData.lower = lower;
  return g;
}

/* ---------------- 소재 메시 ---------------- */
function buildLatheStockGeometry(stock) {
  const pts = [];
  const n = stock.r.length;
  let last = -1;
  for (let i = n - 1; i >= 0; i--) if (stock.r[i] > 0.05) { last = i; break; }
  if (last < 0) return null;
  const zAt = (i) => stock.zMin + i * stock.dz;
  const r0 = Math.max(0.001, stock.r[0]);
  const rLast = Math.max(0.001, stock.r[last]);
  const zEnd = zAt(last);

  // Back flat cap (split corner vertex so normals stay 100% flat)
  pts.push(new THREE.Vector2(0.001, zAt(0)));
  pts.push(new THREE.Vector2(r0, zAt(0)));
  pts.push(new THREE.Vector2(r0, zAt(0)));

  for (let i = 1; i <= last; i++) {
    const prev = stock.r[i - 1];
    const next = i < last ? stock.r[i + 1] : -1;
    const cur = stock.r[i];
    if (i === last || Math.abs(cur - prev) > 1e-4 || Math.abs(cur - next) > 1e-4) {
      if (Math.abs(cur - prev) > 0.02) {
        // Sharp 90-degree shoulder: duplicate corner vertices to break smooth normal averaging
        const rp = Math.max(0.001, prev);
        const rc = Math.max(0.001, cur);
        const zStep = zAt(i);
        pts.push(new THREE.Vector2(rp, zStep));
        pts.push(new THREE.Vector2(rp, zStep));
        pts.push(new THREE.Vector2(rc, zStep));
        pts.push(new THREE.Vector2(rc, zStep));
      } else {
        pts.push(new THREE.Vector2(Math.max(0.001, cur), zAt(i)));
      }
    }
  }

  // Front flat face: duplicate rim vertex so cylinder normal and flat end-face normal never blend
  pts.push(new THREE.Vector2(rLast, zEnd));
  pts.push(new THREE.Vector2(0.001, zEnd));

  const geo = new THREE.LatheGeometry(pts, 96);
  geo.rotateZ(-Math.PI / 2);
  // 가공면(새로 깎인 면) 밝게, 원소재 무광
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getY(i), pos.getZ(i));
    const z = pos.getX(i);
    const machined = r < stock.R0 - 0.004 || z < zEnd - 0.004 && r < stock.R0 - 0.004;
    const face = Math.abs(z - zEnd) < 0.002 && r <= rLast + 0.002;
    const c = machined ? [0.94, 0.95, 0.97] : face ? [0.82, 0.84, 0.86] : [0.74, 0.76, 0.78];
    col.set(c, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildMctStockGeometry(S) {
  const { gx, gy, cell, grid, sx, sy, sz } = S;
  const W = gx + 1;
  const h = (ix, iy) => grid[iy * W + ix];
  const pos = [];
  const col = [];
  const pushV = (x, y, z, c) => { pos.push(x, z, -y); col.push(c[0], c[1], c[2]); };
  const raw = [0.76, 0.78, 0.8];
  const cut = (z) => (z < -0.01 ? [0.93, 0.94, 0.96] : raw);
  for (let iy = 0; iy < gy; iy++) {
    for (let ix = 0; ix < gx; ix++) {
      const x0 = ix * cell, x1 = (ix + 1) * cell, y0 = iy * cell, y1 = (iy + 1) * cell;
      const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix + 1, iy + 1), d = h(ix, iy + 1);
      pushV(x0, y0, a, cut(a)); pushV(x1, y0, b, cut(b)); pushV(x1, y1, c, cut(c));
      pushV(x0, y0, a, cut(a)); pushV(x1, y1, c, cut(c)); pushV(x0, y1, d, cut(d));
    }
  }
  const side = [0.7, 0.72, 0.75];
  const quad = (p, q, r, s) => { for (const v of [p, q, r, p, r, s]) pushV(v[0], v[1], v[2], side); };
  for (let ix = 0; ix < gx; ix++) {
    const x0 = ix * cell, x1 = (ix + 1) * cell;
    quad([x0, 0, -sz], [x1, 0, -sz], [x1, 0, h(ix + 1, 0)], [x0, 0, h(ix, 0)]);
    quad([x1, sy, -sz], [x0, sy, -sz], [x0, sy, h(ix, gy)], [x1, sy, h(ix + 1, gy)]);
  }
  for (let iy = 0; iy < gy; iy++) {
    const y0 = iy * cell, y1 = (iy + 1) * cell;
    quad([0, y1, -sz], [0, y0, -sz], [0, y0, h(0, iy)], [0, y1, h(0, iy + 1)]);
    quad([sx, y0, -sz], [sx, y1, -sz], [sx, y1, h(gx, iy + 1)], [sx, y0, h(gx, iy)]);
  }
  quad([0, sy, -sz], [sx, sy, -sz], [sx, 0, -sz], [0, 0, -sz]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/* ---------------- 뷰포트 ---------------- */
export function createViewport3D(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfe3e1);

  // 밝은 스튜디오 환경광 (금속이 검게 보이지 않도록)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  env.background = new THREE.Color(0xc9cfcf);
  const lightPanel = (w, h, c, p, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    m.position.set(...p); m.lookAt(...look); env.add(m);
  };
  lightPanel(30, 30, 0xffffff, [0, 12, 0], [0, 0, 0]);
  lightPanel(20, 10, 0xf2f4f5, [14, 4, 12], [0, 0, 0]);
  lightPanel(20, 10, 0xb8c4cc, [-14, 2, -12], [0, 0, 0]);
  scene.environment = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9399, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(220, 380, 260);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 10, far: 1400 });
  key.shadow.bias = -0.0004;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe6eef5, 0.5);
  rim.position.set(-300, 200, -260);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 1, 6000);
  const ortho = new THREE.OrthographicCamera(-100, 100, 60, -60, -4000, 4000);
  let activeCam = camera;
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true;
  const orthoControls = new OrbitControls(ortho, canvas);
  orthoControls.enableRotate = false;
  orthoControls.screenSpacePanning = true;
  orthoControls.enabled = false;

  const loupeCam = new THREE.OrthographicCamera(-5, 5, 3.5, -3.5, -2000, 2000);

  const MAT = makeMaterials();
  const root = new THREE.Group();
  scene.add(root);

  let kind = null;
  let refs = {};
  let lastLatheVersion = -1;
  let lastMctVersion = -1;
  let lastMctBuild = 0;
  let lastLatheBuild = 0;
  let toolNum = null;
  let spinAngle = 0;
  let dispTip = null;
  const chips = [];
  let pathKey = '';
  let loupeVisible = false;
  let loupeMode = 'front';
  let viewName = 'work';

  function clear() {
    for (const c of [...root.children]) { root.remove(c); disposeTree(c); }
    refs = {};
    chips.length = 0;
    lastLatheVersion = -1;
    lastMctVersion = -1;
    toolNum = null;
    dispTip = null;
    pathKey = '';
  }

  /* ---------- 선반 정적 장면 ---------- */
  function buildLathe(profile) {
    clear();
    kind = 'lathe';
    const floorY = -260;

    // 베드 · 칩 팬 · 후면 커버
    const bed = new THREE.Group();
    const slant = box(900, 60, 260, MAT.cast);
    slant.position.copy(U.clone().multiplyScalar(-40)).add(new THREE.Vector3(-40, -150, -150));
    slant.rotation.x = -(Math.PI / 2 - U_ANGLE);
    const pan = box(900, 20, 300, MAT.paintDark); pan.position.set(-40, floorY + 40, 40);
    const back = box(900, 520, 12, MAT.paint); back.position.set(-40, 40, -330);
    const left = box(12, 520, 420, MAT.paint); left.position.set(-470, 40, -110);
    const right = box(12, 520, 420, MAT.paint); right.position.set(400, 40, -110);
    // 슬랜트 안내면 (Z축 레일 2줄)
    for (const k of [0, 1]) {
      const rail = box(820, 14, 22, MAT.steel);
      rail.position.copy(U.clone().multiplyScalar(150 + k * 90)).add(new THREE.Vector3(-20, 0, 0));
      rail.position.add(new THREE.Vector3(0, -40, -40));
      rail.rotation.x = -(Math.PI / 2 - U_ANGLE);
      bed.add(rail);
    }
    bed.add(slant, pan, back, left, right);
    root.add(shadows(bed));
    refs.enclosure = [back, left, right];

    // 주축대
    const head = box(160, 300, 320, MAT.paint); head.position.set(-300, 20, -60);
    const headTrim = box(162, 30, 322, MAT.paintBlue); headTrim.position.set(-300, 150, -60);
    root.add(shadows(head), shadows(headTrim));

    // 회전부: 스핀들 노즈 + 척 + 조 + 물린 소재
    const spin = new THREE.Group();
    const nose = cyl(70, 70, 30, MAT.steelDark, 48); nose.rotation.z = Math.PI / 2; nose.position.x = -215;
    const body = cyl(LATHE_CHUCK.bodyR, LATHE_CHUCK.bodyR, 90, MAT.steel, 64); body.rotation.z = Math.PI / 2; body.position.x = -155;
    const face = cyl(LATHE_CHUCK.bodyR - 4, LATHE_CHUCK.bodyR, 8, MAT.chrome, 64); face.rotation.z = Math.PI / 2; face.position.x = -106;
    const bore = cyl(22, 22, 2, MAT.blackOxide, 32); bore.rotation.z = Math.PI / 2; bore.position.x = -101.5;
    spin.add(nose, body, face, bore);
    for (let k = 0; k < 3; k++) {
      const holder = new THREE.Group();
      holder.rotation.x = (k * 2 * Math.PI) / 3;
      const slot = box(8, 74, 26, MAT.blackOxide); slot.position.set(-101, 62, 0);
      const master = box(16, 40, 24, MAT.steelDark); master.position.set(-94, 82, 0);
      const soft = box(30, LATHE_CHUCK.jawOuterR - 25, 22, MAT.jaw);
      soft.position.set(-85, 25 + (LATHE_CHUCK.jawOuterR - 25) / 2, 0);
      const step = box(10, 10, 22, MAT.jaw); step.position.set(-95, LATHE_CHUCK.jawOuterR + 5, 0);
      for (const dy of [12, 28]) {
        const bolt = cyl(3.4, 3.4, 3, MAT.blackOxide, 16); bolt.rotation.z = Math.PI / 2; bolt.position.set(-69.5, 25 + dy, 0);
        holder.add(bolt);
      }
      holder.add(slot, master, soft, step);
      spin.add(holder);
    }
    const grip = cyl(profile.default_stock.d / 2, profile.default_stock.d / 2, 30, MAT.stockRaw, 64);
    grip.material = new THREE.MeshStandardMaterial({ color: 0xbfc4c9, metalness: 0.55, roughness: 0.48 });
    grip.rotation.z = Math.PI / 2; grip.position.x = -85;
    spin.add(grip);
    root.add(shadows(spin));
    refs.spin = spin;

    // 심압대 (후퇴 상태)
    const tail = new THREE.Group();
    const tb = box(150, 170, 180, MAT.paint); tb.position.set(330, -10, -40);
    const quill = cyl(37, 37, 70, MAT.steel, 40); quill.rotation.z = Math.PI / 2; quill.position.set(220, 0, 0);
    const center = new THREE.Mesh(new THREE.ConeGeometry(18, 34, 32), MAT.chrome); center.rotation.z = Math.PI / 2; center.position.set(168, 0, 0);
    tail.add(tb, quill, center);
    root.add(shadows(tail));

    // 터렛 (이동부) — 원점 = 활성 공구 날끝
    const turret = new THREE.Group();
    turret.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), U);
    const disk = new THREE.Group();
    disk.position.set(40, 135, 0);
    const d12 = cyl(92, 92, 70, MAT.steel, 12); d12.rotation.z = Math.PI / 2; disk.add(d12);
    const cap = cyl(60, 70, 16, MAT.paintDark, 48); cap.rotation.z = Math.PI / 2; cap.position.x = 43; disk.add(cap);
    for (let k = 0; k < 12; k++) {
      const st = new THREE.Group(); st.rotation.x = (k * Math.PI) / 6;
      const blk = box(52, 24, 40, MAT.steelDark); blk.position.set(0, -96, 0);
      st.add(blk); disk.add(st);
    }
    turret.add(disk);
    const slide = box(150, 40, 230, MAT.paint); slide.position.set(40, 135, -150); turret.add(slide);
    const carriage = box(220, 60, 300, MAT.paintDark); carriage.position.set(40, 250, -40); turret.add(carriage);
    root.add(shadows(turret));
    refs.turret = turret;
    refs.disk = disk;
    refs.toolSlot = new THREE.Group();
    turret.add(refs.toolSlot);

    refs.stockMesh = null;
    refs.chipGroup = new THREE.Group(); root.add(refs.chipGroup);
    refs.pathGroup = new THREE.Group(); root.add(refs.pathGroup);
    refs.crash = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 24), MAT.crash); refs.crash.visible = false; root.add(refs.crash);
    setView(viewName, true);
  }

  /* ---------- MCT 정적 장면 ---------- */
  function buildMct(profile) {
    clear();
    kind = 'mct';
    const st = profile.default_stock;
    const sx = st.x, sy = st.y, sz = st.z;
    const cx = sx / 2;
    const cz = -sy / 2;

    // 테이블 + T홈
    const table = new THREE.Group();
    const top = box(900, 60, 410, MAT.cast); top.position.set(cx, -115, cz);
    table.add(top);
    for (const k of [-1, 0, 1]) {
      const slot = box(902, 14, 18, MAT.blackOxide); slot.position.set(cx, -91, cz + k * 125);
      table.add(slot);
    }
    const saddle = box(700, 120, 520, MAT.paintDark); saddle.position.set(cx, -205, cz);
    const base = box(1100, 120, 900, MAT.paint); base.position.set(cx, -325, cz - 120);
    const column = box(520, 900, 300, MAT.paint); column.position.set(cx, 260, cz - 470);
    const colTrim = box(522, 40, 302, MAT.paintBlue); colTrim.position.set(cx, 690, cz - 470);
    table.add(saddle, base, column, colTrim);
    root.add(shadows(table));

    // 바이스 (이동 조 = 앞쪽, 고정 조 = 뒤쪽)
    const vise = new THREE.Group();
    const vb = box(180, 40, 320, MAT.paintBlue); vb.position.set(cx, -65, -(sy / 2));
    const bed = box(150, 6, 300, MAT.steel); bed.position.set(cx, -48, -(sy / 2));
    const fixed = box(180, 37, 40, MAT.paintBlue); fixed.position.set(cx, -26.5, -(sy + 20));
    const fixedPlate = box(150, 34, 10, MAT.steelDark); fixedPlate.position.set(cx, -27, -(sy + 5));
    const mov = box(180, 37, 40, MAT.paintBlue); mov.position.set(cx, -26.5, 20);
    const movPlate = box(150, 34, 10, MAT.steelDark); movPlate.position.set(cx, -27, 5);
    const screw = cyl(9, 9, 80, MAT.steel, 24); screw.rotation.x = Math.PI / 2; screw.position.set(cx, -55, 80);
    const handleHub = cyl(14, 14, 16, MAT.blackOxide, 24); handleHub.rotation.x = Math.PI / 2; handleHub.position.set(cx, -55, 125);
    const handle = box(120, 10, 10, MAT.steel); handle.position.set(cx, -55, 134);
    vise.add(vb, bed, fixed, fixedPlate, mov, movPlate, screw, handleHub, handle);
    for (const y of [3, sy - 9]) {
      const par = box(sx + 40, 20, 6, MAT.chrome); par.position.set(cx, -35, -(y + 3));
      vise.add(par);
    }
    root.add(shadows(vise));

    refs.stockMesh = null;
    refs.stockDims = { sx, sy, sz };

    // 하이트프리세터 (소재 중앙)
    const pre = new THREE.Group();
    pre.position.set(cx, 0, cz);
    const pb = cyl(MCT_PRESETTER.bodyR, MCT_PRESETTER.bodyR, 10, MAT.blackOxide, 48); pb.position.y = 5;
    const pbody = cyl(21, 21, 34, MAT.chrome, 48); pbody.position.y = 27;
    const plunger = cyl(MCT_PRESETTER.padR, MCT_PRESETTER.padR, 7, MAT.steelDark, 40);
    const dialBox = cyl(16, 16, 9, MAT.yellow, 40); dialBox.rotation.x = Math.PI / 2; dialBox.position.set(0, 27, 25);
    const dialFace = new THREE.Mesh(new THREE.CircleGeometry(13.5, 48), MAT.dialFace); dialFace.position.set(0, 27, 29.6);
    const ticks = new THREE.Group();
    for (let i = 0; i < 50; i++) {
      const a = (i / 50) * Math.PI * 2;
      const t = box(0.5, i % 5 === 0 ? 3 : 1.6, 0.2, MAT.blackOxide);
      t.position.set(Math.sin(a) * 11.6, 27 + Math.cos(a) * 11.6, 29.8);
      t.rotation.z = -a;
      ticks.add(t);
    }
    const needlePivot = new THREE.Group(); needlePivot.position.set(0, 27, 30);
    const needle = box(0.8, 11, 0.3, MAT.needle); needle.position.y = 4.5; needlePivot.add(needle);
    pre.add(pb, pbody, plunger, dialBox, dialFace, ticks, needlePivot);
    pre.visible = false;
    root.add(shadows(pre));
    refs.presetter = pre;
    refs.plunger = plunger;
    refs.needle = needlePivot;

    // 10mm 게이지 블록
    const gb = box(9, 10, 35, MAT.gauge); gb.visible = false; root.add(shadows(gb));
    refs.gauge = gb;

    refs.head = new THREE.Group();
    root.add(refs.head);
    refs.chipGroup = new THREE.Group(); root.add(refs.chipGroup);
    refs.pathGroup = new THREE.Group(); root.add(refs.pathGroup);
    refs.crash = new THREE.Mesh(new THREE.SphereGeometry(4, 24, 24), MAT.crash); refs.crash.visible = false; root.add(refs.crash);
    setView(viewName, true);
  }

  /* ---------- 좌표 변환 ---------- */
  function latheWorld(x, z) {
    const r = x / 2;
    return new THREE.Vector3(z, 0, 0).add(U.clone().multiplyScalar(r));
  }
  function mctWorld(p) { return new THREE.Vector3(p.x, p.z, -p.y); }

  /* ---------- 카메라 ---------- */
  function setView(name, instant = false) {
    viewName = name;
    const isL = kind === 'lathe';
    let target, offset;
    if (isL) {
      if (name === 'full') { target = new THREE.Vector3(-60, 40, -40); offset = new THREE.Vector3(260, 300, 820); }
      else if (name === 'front') { target = new THREE.Vector3(-25, 15, -8); offset = N_FRONT.clone().multiplyScalar(500); }
      else if (name === 'top') { target = new THREE.Vector3(-25, 0, 0); offset = new THREE.Vector3(0, 600, 1); }
      else { target = new THREE.Vector3(-28, 18, -10); offset = new THREE.Vector3(150, 120, 300); }
    } else {
      const d = refs.stockDims || { sx: 50, sy: 50 };
      if (name === 'full') { target = new THREE.Vector3(d.sx / 2, 80, -d.sy / 2 - 80); offset = new THREE.Vector3(520, 420, 1000); }
      else if (name === 'front') { target = new THREE.Vector3(d.sx / 2, 20, -d.sy / 2); offset = new THREE.Vector3(0, 0, 600); }
      else if (name === 'top') { target = new THREE.Vector3(d.sx / 2, 0, -d.sy / 2); offset = new THREE.Vector3(0, 600, 1); }
      else { target = new THREE.Vector3(d.sx / 2, 22, -d.sy / 2); offset = new THREE.Vector3(150, 125, 230); }
    }
    const ortho2 = name === 'front' || name === 'top';
    activeCam = ortho2 ? ortho : camera;
    controls.enabled = !ortho2;
    orthoControls.enabled = ortho2;
    const c = ortho2 ? orthoControls : controls;
    const cam = ortho2 ? ortho : camera;
    c.target.copy(target);
    cam.position.copy(target).add(offset);
    if (ortho2) {
      cam.up.copy(isL && name === 'front' ? U : (name === 'top' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0)));
      ortho.zoom = 1;
      ortho.userData.half = isL ? 55 : 60;
    } else {
      cam.up.set(0, 1, 0);
    }
    cam.lookAt(target);
    c.update();
    if (instant) resize();
  }

  function resize() {
    const host = canvas.parentElement;
    const w = host.clientWidth || 800;
    const h = host.clientHeight || 500;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    const half = ortho.userData.half || 60;
    ortho.left = -half * camera.aspect; ortho.right = half * camera.aspect;
    ortho.top = half; ortho.bottom = -half;
    ortho.updateProjectionMatrix();
    return { w, h };
  }

  /* ---------- 공구 ---------- */
  function ensureLatheTool(n) {
    if (toolNum === n) return;
    toolNum = n;
    for (const c of [...refs.toolSlot.children]) { refs.toolSlot.remove(c); disposeTree(c); }
    const t = shadows(buildLatheTool(n, MAT));
    refs.toolSlot.add(t);
    refs.disk.rotation.x = ((n - 1) * Math.PI) / 6;
  }

  function ensureMctTool(n, meta) {
    if (toolNum === n) return;
    toolNum = n;
    for (const c of [...refs.head.children]) { refs.head.remove(c); disposeTree(c); }
    const t = shadows(buildMctTool(meta, MAT));
    refs.head.add(t);
    refs.headTool = t;
  }

  /* ---------- 칩 ---------- */
  const chipGeo = new THREE.TorusGeometry(0.9, 0.18, 4, 10, Math.PI * 1.4);
  function spawnChips(pos, count, dir) {
    for (let i = 0; i < count; i++) {
      if (chips.length > 140) {
        const old = chips.shift();
        refs.chipGroup.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(chipGeo, MAT.chip);
      mesh.position.copy(pos);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const v = new THREE.Vector3((Math.random() - 0.5) * 60, 30 + Math.random() * 50, 40 + Math.random() * 40);
      if (dir) v.add(dir);
      refs.chipGroup.add(mesh);
      chips.push({ mesh, v, life: 1.4 + Math.random() * 0.6 });
    }
  }
  function updateChips(dt) {
    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i];
      c.v.y -= 260 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      c.mesh.rotation.x += dt * 9;
      c.life -= dt;
      if (c.life <= 0) { refs.chipGroup.remove(c.mesh); chips.splice(i, 1); }
    }
  }

  /* ---------- 툴패스 ---------- */
  function updatePath(path) {
    const key = path ? `${path.id}:${path.segments.length}` : '';
    if (key !== pathKey) {
      pathKey = key;
      for (const c of [...refs.pathGroup.children]) { refs.pathGroup.remove(c); disposeTree(c); }
      refs.pathLines = [];
      if (!path) return;
      for (const s of path.segments) {
        if (s.motion === 'TOOL_CHANGE' || s.motion === 'G04') { refs.pathLines.push(null); continue; }
        const pts = [];
        const N = s.arc ? 16 : 1;
        for (let k = 0; k <= N; k++) {
          const p = path.pointAt(s, k / N);
          pts.push(kind === 'lathe' ? latheWorld(p.x, p.z) : mctWorld(p));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const rapid = s.motion === 'G00';
        const mat = rapid
          ? new THREE.LineDashedMaterial({ color: 0x1f6feb, dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.35 })
          : new THREE.LineBasicMaterial({ color: 0x138a52, transparent: true, opacity: 0.35 });
        const line = new THREE.Line(geo, mat);
        if (rapid) line.computeLineDistances();
        refs.pathGroup.add(line);
        refs.pathLines.push(line);
      }
    }
    if (path && refs.pathLines) {
      refs.pathLines.forEach((ln, i) => {
        if (!ln) return;
        const done = i <= path.upTo;
        ln.material.opacity = done ? 0.95 : 0.22;
      });
    }
  }

  /* ---------- 프레임 ---------- */
  let lastT = performance.now();
  let crashPulse = 0;

  function frame(s) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const { w, h } = resize();
    if (!kind) return;
    const c = controls.enabled ? controls : orthoControls;
    c.update();

    // 표시용 날끝 위치 (부드러운 추종)
    const tgt = s.tip;
    if (!dispTip || s.snap) dispTip = { ...tgt };
    else {
      const k = Math.min(1, dt * 12);
      const far = Math.hypot(tgt.x - dispTip.x, (tgt.y ?? 0) - (dispTip.y ?? 0), tgt.z - dispTip.z) > 40;
      const kk = far ? Math.min(1, dt * 4) : k;
      dispTip.x += (tgt.x - dispTip.x) * kk;
      dispTip.y = (dispTip.y ?? 0) + ((tgt.y ?? 0) - (dispTip.y ?? 0)) * kk;
      dispTip.z += (tgt.z - dispTip.z) * kk;
      if (Math.abs(tgt.x - dispTip.x) < 0.0005) dispTip.x = tgt.x;
      if (Math.abs((tgt.y ?? 0) - dispTip.y) < 0.0005) dispTip.y = tgt.y ?? 0;
      if (Math.abs(tgt.z - dispTip.z) < 0.0005) dispTip.z = tgt.z;
    }

    spinAngle += (s.rpm / 60) * Math.PI * 2 * dt * 0.12;

    let tipWorld;
    if (kind === 'lathe') {
      ensureLatheTool(s.tool);
      // 터렛 기준점 = T01 날끝 → 공구별 날끝 차이를 반영
      const g = LATHE_TOOL_GEOM[s.tool] || LATHE_TOOL_GEOM[1];
      tipWorld = latheWorld(dispTip.x, dispTip.z);
      refs.turret.position.copy(tipWorld);
      refs.toolSlot.position.set(0, 0, 0);
      refs.disk.position.set(40 - g.dz, 135 - g.dx / 2, 0);
      refs.spin.rotation.x = spinAngle;

      if (s.latheStock && (s.latheStock.version !== lastLatheVersion) && (now - lastLatheBuild > 45 || !refs.stockMesh)) {
        lastLatheVersion = s.latheStock.version;
        lastLatheBuild = now;
        const geo = buildLatheStockGeometry(s.latheStock);
        if (refs.stockMesh) { root.remove(refs.stockMesh); refs.stockMesh.geometry.dispose(); refs.stockMesh = null; }
        if (geo) {
          refs.stockMesh = new THREE.Mesh(geo, MAT.stockRaw);
          refs.stockMesh.castShadow = true; refs.stockMesh.receiveShadow = true;
          root.add(refs.stockMesh);
        }
      }
      if (refs.stockMesh) refs.stockMesh.rotation.x = spinAngle;
      if (refs.enclosure) refs.enclosure.forEach((m) => { m.visible = viewName === 'full'; });
    } else {
      const meta = s.toolMeta;
      ensureMctTool(s.tool, meta);
      tipWorld = mctWorld(dispTip);
      refs.head.position.copy(tipWorld);
      if (refs.headTool) {
        const lower = refs.headTool.userData.lower;
        if (meta.type === 'accucenter') {
          const f = s.finder || { state: 'free', ecc: 0.4 };
          if (f.state === 'kicked') {
            const dir = f.face === 'X' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
            lower.position.copy(dir.multiplyScalar(1.6));
          } else {
            const e = s.rpm > 0 ? f.ecc : 0.4;
            lower.position.set(Math.cos(spinAngle * 3) * e, 0, Math.sin(spinAngle * 3) * e);
          }
          lower.rotation.y = 0;
        } else {
          lower.position.set(0, 0, 0);
          lower.rotation.y = spinAngle * 2;
        }
      }
      if (s.mctStock && s.mctStock.version !== lastMctVersion && (now - lastMctBuild > 60 || !refs.stockMesh)) {
        lastMctVersion = s.mctStock.version;
        lastMctBuild = now;
        if (refs.stockMesh) { root.remove(refs.stockMesh); refs.stockMesh.geometry.dispose(); }
        refs.stockMesh = new THREE.Mesh(buildMctStockGeometry(s.mctStock), MAT.stockBox);
        refs.stockMesh.castShadow = true; refs.stockMesh.receiveShadow = true;
        root.add(refs.stockMesh);
      }
      refs.presetter.visible = !!s.presetter;
      if (s.presetter) {
        const press = s.presetterDial === null || s.presetterDial === undefined ? 0 : Math.max(0, s.presetterDial + 1);
        const top = MCT_PRESETTER.freeTop - press;
        refs.plunger.position.y = top - 3.5;
        const reading = s.presetterDial === null || s.presetterDial === undefined ? -1 : s.presetterDial;
        refs.needle.rotation.z = -reading * Math.PI * 2;
      }
      const gb = refs.gauge;
      if (s.gauge) {
        gb.visible = true;
        const d = refs.stockDims;
        const ph = Math.min(1, s.gauge.phase);
        const blocked = s.gauge.result === 'tight';
        const travel = blocked ? 0.35 : 1;
        gb.position.set(d.sx / 2 - 40 + 40 * Math.min(ph, travel), 5, -d.sy / 2);
      } else gb.visible = false;
    }

    // 칩
    if (s.cutting && s.rpm > 0) spawnChips(tipWorld, kind === 'lathe' ? 2 : 3);
    updateChips(dt);

    // 툴패스
    updatePath(s.path);

    // 충돌
    if (s.crashPoint) {
      crashPulse += dt * 6;
      refs.crash.visible = true;
      const p = kind === 'lathe' ? latheWorld(s.crashPoint.x, s.crashPoint.z) : mctWorld(s.crashPoint);
      refs.crash.position.copy(p);
      refs.crash.scale.setScalar(1 + Math.sin(crashPulse) * 0.35);
    } else refs.crash.visible = false;

    // 본 렌더
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, activeCam);

    // 확대경
    loupeVisible = !!s.loupe;
    if (s.loupe) {
      const lw = Math.min(300, Math.floor(w * 0.32));
      const lh = Math.floor(lw * 0.68);
      const lx = w - lw - 14;
      const ly = 14;
      const half = s.loupe.half || 4;
      loupeCam.left = -half * (lw / lh); loupeCam.right = half * (lw / lh);
      loupeCam.top = half; loupeCam.bottom = -half;
      const focus = tipWorld.clone();
      if (s.loupe.focus) {
        const f = s.loupe.focus;
        focus.copy(kind === 'lathe' ? latheWorld(f.x, f.z) : mctWorld(f));
      }
      let dir;
      let up = new THREE.Vector3(0, 1, 0);
      if (kind === 'lathe') { dir = N_FRONT.clone(); up = U.clone(); }
      else if (s.loupe.view === 'side') dir = new THREE.Vector3(-1, 0, 0);
      else dir = new THREE.Vector3(0, 0, 1);
      loupeCam.position.copy(focus).addScaledVector(dir, 600);
      loupeCam.up.copy(up);
      loupeCam.lookAt(focus);
      loupeCam.updateProjectionMatrix();
      const hiddenChips = refs.chipGroup.visible;
      refs.chipGroup.visible = false;
      const bg = scene.background;
      scene.background = LOUPE_BG;
      renderer.setScissorTest(true);
      renderer.setScissor(lx, ly, lw, lh);
      renderer.setViewport(lx, ly, lw, lh);
      renderer.render(scene, loupeCam);
      renderer.setScissorTest(false);
      scene.background = bg;
      refs.chipGroup.visible = hiddenChips;
      s.loupeRect = { x: lx, y: ly, w: lw, h: lh };
    }
  }

  return {
    buildFor(profile) { if (profile.type === 'lathe') buildLathe(profile); else buildMct(profile); },
    setView,
    frame,
    get view() { return viewName; },
    get loupeVisible() { return loupeVisible; },
    resetTool() { toolNum = null; },
    debug() { return { cam: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov, aspect: camera.aspect }; }
  };
}
