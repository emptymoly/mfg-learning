/**
 * 실시간 절삭 모델 (렌더 분리, 순수 JS)
 * - 선반: z축 샘플링 반경 프로파일 r(z) — 공구 날끝 풋프린트로 깎음
 * - MCT : XY 격자 Z-map — 공구 형상(평엔드밀·드릴 원뿔)으로 깎음
 * 수동(HANDLE) 시삭과 AUTO 재생 모두 같은 모델을 사용한다.
 */

const LATHE_DZ = 0.1;

/** 공구별 선반 절삭 풋프린트 (날끝 기준 z 범위) */
export const LATHE_FOOTPRINT = {
  1: { z0: 0, z1: 6, label: '황삭 CNMG' },
  3: { z0: 0, z1: 4, label: '정삭 VNMG' },
  5: { z0: 0, z1: 4, label: '홈 4mm (척쪽 날끝)' },
  7: { z0: -0.8, z1: 0.8, label: '나사 60°', vee: true }
};

export function createLatheStock({ d = 50, protrude = 70 } = {}) {
  const zMin = -protrude;
  const zMax = 3;
  const n = Math.round((zMax - zMin) / LATHE_DZ) + 1;
  const r = new Float32Array(n);
  const R = d / 2;
  for (let i = 0; i < n; i++) {
    const z = zMin + i * LATHE_DZ;
    r[i] = z <= 1e-6 ? R : 0;
  }
  return { zMin, zMax, dz: LATHE_DZ, r, R0: R, version: 0 };
}

export function latheRadiusAt(stock, z) {
  const i = Math.round((z - stock.zMin) / stock.dz);
  if (i < 0) return stock.R0;
  if (i >= stock.r.length) return 0;
  return stock.r[i];
}

export function latheFaceZ(stock) {
  for (let i = stock.r.length - 1; i >= 0; i--) {
    if (stock.r[i] > 0.05) return stock.zMin + i * stock.dz;
  }
  return stock.zMin;
}

/** 날끝 (xDia, z)에서 공구가 차지하는 영역과 소재의 겹침 → 깊이(mm, 반경) */
export function latheOverlap(stock, tool, xDia, z) {
  const fp = LATHE_FOOTPRINT[tool] || LATHE_FOOTPRINT[1];
  const rt = xDia / 2;
  let radial = -Infinity;
  let zTop = -Infinity;
  const i0 = Math.max(0, Math.floor((z + fp.z0 - stock.zMin) / stock.dz));
  const i1 = Math.min(stock.r.length - 1, Math.ceil((z + fp.z1 - stock.zMin) / stock.dz));
  for (let i = i0; i <= i1; i++) {
    const zi = stock.zMin + i * stock.dz;
    const rr = fp.vee ? rt + Math.abs(zi - z) * 1.732 : rt;
    const d = stock.r[i] - rr;
    if (stock.r[i] > 0 && d > radial) radial = d;
    if (stock.r[i] > 0 && d > 1e-6 && zi > zTop) zTop = zi;
  }
  if (radial <= 1e-6) return radial;
  /* 절입 깊이 = 반경 방향 · 축 방향 중 작은 값 (단면 0.5 절입과 외경 0.5 절입 모두 허용) */
  const axial = zTop - (z + fp.z0) + stock.dz;
  return Math.min(radial, Math.max(0, axial));
}

/** 날끝 위치에서 절삭 적용. 반환: 제거한 최대 깊이(mm) */
export function latheCut(stock, tool, xDia, z) {
  const fp = LATHE_FOOTPRINT[tool] || LATHE_FOOTPRINT[1];
  const rt = Math.max(0, xDia / 2);
  let removed = 0;
  const i0 = Math.max(0, Math.floor((z + fp.z0 - stock.zMin) / stock.dz));
  const i1 = Math.min(stock.r.length - 1, Math.ceil((z + fp.z1 - stock.zMin) / stock.dz));
  for (let i = i0; i <= i1; i++) {
    const zi = stock.zMin + i * stock.dz;
    if (zi < z + fp.z0 - 1e-9 || zi > z + fp.z1 + 1e-9) continue;
    const rr = fp.vee ? rt + Math.abs(zi - z) * 1.732 : rt;
    if (stock.r[i] > rr + 1e-6) {
      removed = Math.max(removed, stock.r[i] - rr);
      stock.r[i] = rr < 0.05 ? 0 : rr;
    }
  }
  if (removed > 0) stock.version++;
  return removed;
}

/** from→to 직선 이동을 0.05mm 서브스텝으로 쓸며 절삭 */
export function latheSweep(stock, tool, from, to) {
  const len = Math.hypot((to.x - from.x) / 2, to.z - from.z);
  const n = Math.max(1, Math.ceil(len / 0.05));
  let removed = 0;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    removed = Math.max(removed, latheCut(stock, tool, from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t));
  }
  return removed;
}

/* ---------------- MCT Z-map ---------------- */

export function createMctStock({ x = 50, y = 50, z = 25 } = {}, cell = 0.5) {
  const gx = Math.round(x / cell);
  const gy = Math.round(y / cell);
  const grid = new Float32Array((gx + 1) * (gy + 1));
  return { sx: x, sy: y, sz: z, gx, gy, cell, grid, version: 0 };
}

export function mctHeightAt(stock, x, y) {
  const ix = Math.round(x / stock.cell);
  const iy = Math.round(y / stock.cell);
  if (ix < 0 || iy < 0 || ix > stock.gx || iy > stock.gy) return null;
  return stock.grid[iy * (stock.gx + 1) + ix];
}

/** 공구 형상별 날끝 기준 높이 함수 (반경 거리 d → 날 하단 z 오프셋) */
function toolBottom(toolType, radius, d) {
  if (d > radius) return Infinity;
  if (toolType === 'drill') return d / Math.tan((59 * Math.PI) / 180);
  if (toolType === 'center_drill') return d * 1.732 * 0.5;
  if (toolType === 'tap') return d > radius * 0.85 ? 0.6 : 0;
  return 0;
}

export function mctCut(stock, toolMeta, x, y, z) {
  const radius = (toolMeta?.diameterMm ?? 10) / 2;
  const type = toolMeta?.type ?? 'endmill';
  if (type === 'accucenter') return 0;
  let removed = 0;
  const ix0 = Math.max(0, Math.floor((x - radius) / stock.cell));
  const ix1 = Math.min(stock.gx, Math.ceil((x + radius) / stock.cell));
  const iy0 = Math.max(0, Math.floor((y - radius) / stock.cell));
  const iy1 = Math.min(stock.gy, Math.ceil((y + radius) / stock.cell));
  for (let iy = iy0; iy <= iy1; iy++) {
    for (let ix = ix0; ix <= ix1; ix++) {
      const d = Math.hypot(ix * stock.cell - x, iy * stock.cell - y);
      const zb = z + toolBottom(type, radius, d);
      if (!Number.isFinite(zb)) continue;
      const k = iy * (stock.gx + 1) + ix;
      const floor = Math.max(-stock.sz, zb);
      if (stock.grid[k] > floor + 1e-6) {
        removed = Math.max(removed, stock.grid[k] - floor);
        stock.grid[k] = floor;
      }
    }
  }
  if (removed > 0) stock.version++;
  return removed;
}

export function mctSweep(stock, toolMeta, from, to) {
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const n = Math.max(1, Math.ceil(len / (stock.cell * 0.8)));
  let removed = 0;
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    removed = Math.max(removed, mctCut(stock, toolMeta,
      from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, from.z + (to.z - from.z) * t));
  }
  return removed;
}

/* ---------------- 원호 보간 (AUTO 재생용) ---------------- */

/** 세그먼트 위의 t(0..1) 위치. 선반은 (z, x/2) 평면, MCT는 XY 평면 원호 */
export function pointOnSegment(seg, t, isLathe) {
  const f = seg.from;
  const e = seg.to;
  const lin = { x: f.x + (e.x - f.x) * t, y: f.y + (e.y - f.y) * t, z: f.z + (e.z - f.z) * t };
  if (!seg.arc || (seg.motion !== 'G02' && seg.motion !== 'G03')) return lin;

  if (isLathe) {
    const R = Math.abs(seg.arc.r ?? 0);
    if (!R) return lin;
    const z0 = f.z, r0 = f.x / 2, z1 = e.z, r1 = e.x / 2;
    const dz = z1 - z0, dr = r1 - r0;
    const chord = Math.hypot(dz, dr);
    if (chord < 1e-9 || chord > 2 * R + 1e-6) return lin;
    const h = Math.sqrt(Math.max(0, R * R - (chord / 2) ** 2));
    const sign = seg.motion === 'G02' ? -1 : 1;
    const cz = (z0 + z1) / 2 + sign * h * (-dr / chord);
    const cr = (r0 + r1) / 2 + sign * h * (dz / chord);
    const a0 = Math.atan2(r0 - cr, z0 - cz);
    let a1 = Math.atan2(r1 - cr, z1 - cz);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const a = a0 + da * t;
    return { x: (cr + R * Math.sin(a)) * 2, y: 0, z: cz + R * Math.cos(a) };
  }

  let cx, cy, R;
  if (seg.arc.i != null || seg.arc.j != null) {
    cx = f.x + (seg.arc.i ?? 0);
    cy = f.y + (seg.arc.j ?? 0);
    R = Math.hypot(f.x - cx, f.y - cy);
  } else {
    R = Math.abs(seg.arc.r ?? 0);
    const dx = e.x - f.x, dy = e.y - f.y;
    const chord = Math.hypot(dx, dy);
    if (!R || chord < 1e-9 || chord > 2 * R + 1e-6) return lin;
    const h = Math.sqrt(Math.max(0, R * R - (chord / 2) ** 2));
    const side = seg.motion === 'G02' ? 1 : -1;
    cx = (f.x + e.x) / 2 + side * h * (dy / chord);
    cy = (f.y + e.y) / 2 + side * h * (-dx / chord);
  }
  const a0 = Math.atan2(f.y - cy, f.x - cx);
  let a1 = Math.atan2(e.y - cy, e.x - cx);
  let da = a1 - a0;
  if (seg.motion === 'G02' && da > 0) da -= 2 * Math.PI;
  if (seg.motion === 'G03' && da < 0) da += 2 * Math.PI;
  const a = a0 + da * t;
  return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), z: lin.z };
}
