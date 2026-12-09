/**
 * 수동 조작 가상 장비 (선반 SKT160LC / MCT F400)
 * - 기계좌표(터렛 기준점 / 스핀들 게이지라인)를 단일 정본으로 보관
 * - 날끝 작업좌표, 절대(ABS)·상대(REL)·기계(MACHINE) 좌표를 실제 FANUC 규칙대로 계산
 * - MPG·JOG·REF·MDI 동작, 접촉/절삭/충돌/오버트래블 판정
 */
import {
  createLatheStock, latheOverlap, latheSweep, latheFaceZ,
  createMctStock, mctHeightAt
} from './sim/cut-models.js';

const r3 = (v) => Math.round(v * 1000) / 1000;

/* 선반: 기계원점에서 T01 날끝 작업좌표 = (X160, Z180) */
const LATHE_HOME_TIP = { x: 160, z: 180 };
/* 공구별 날끝 위치 차이(터렛 기준점 대비) — 형상 보정값이 공구마다 달라지는 이유 */
export const LATHE_TOOL_GEOM = {
  1: { dx: 0, dz: 0 },
  3: { dx: 4.2, dz: -2.6 },
  5: { dx: -7.4, dz: 3.8 },
  7: { dx: 6.0, dz: -4.4 }
};
export const LATHE_CHUCK = { faceZ: -70, jawOuterR: 64, jawBackZ: -100, bodyR: 105 };

/* MCT: 소재 좌측·앞·윗면 모서리의 기계좌표 (게이지라인 기준) */
export const MCT_STOCK_ORIGIN = { x: -420, y: -230, z: -400 };
export const MCT_PRESETTER = { bodyR: 25, padR: 15, freeTop: 51, zeroTop: 50 };

export function createMachine(profile) {
  const isLathe = profile.type === 'lathe';
  const tools = profile.default_tools;
  const listeners = new Set();

  const m = {
    profile,
    isLathe,
    estop: true,
    mode: 'REF',
    homed: isLathe ? { X: false, Z: false } : { X: false, Y: false, Z: false },
    homeSeq: [],
    axis: 'X',
    mult: 100,
    rpm: 0,
    tool: isLathe ? 1 : 5,
    mach: isLathe ? { x: -40, z: -60 } : { x: -300, y: -150, z: -220 },
    relOrigin: { x: 0, y: 0, z: 0 },
    alarm: null,
    message: '',
    keyBuf: '',
    mdiProg: '',
    screen: 'POS',
    posView: 'ALL',
    ofsView: isLathe ? 'GEOM' : 'TOOL',
    ofsCursor: 1,
    g43: null,
    // 선반 보정
    geom: { 1: { x: null, z: null }, 3: { x: null, z: null }, 5: { x: null, z: null }, 7: { x: null, z: null } },
    wear: { 1: { x: 0, z: 0 }, 3: { x: 0, z: 0 }, 5: { x: 0, z: 0 }, 7: { x: 0, z: 0 } },
    // MCT 보정
    g54: { x: 0, y: 0, z: 0 },
    g54Set: { x: false, y: false, z: false },
    H: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    D: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    hSet: {},
    // 소재/부속
    lathe: isLathe ? createLatheStock({ d: profile.default_stock.d, protrude: profile.default_stock.l - profile.default_stock.gripLength }) : null,
    mct: isLathe ? null : createMctStock(profile.default_stock),
    presetter: false,
    presetterDial: null,
    gaugeBlock: null,
    finder: { state: 'free', ecc: 0.4 },
    contact: null,
    touches: [],
    flags: {}
  };

  /* ---------- 좌표 계산 ---------- */
  m.toolMeta = (n = m.tool) => tools[String(n)];
  m.toolLen = (n = m.tool) => tools[String(n)]?.lengthMm ?? 75;

  m.tip = () => {
    if (isLathe) {
      const g = LATHE_TOOL_GEOM[m.tool] || LATHE_TOOL_GEOM[1];
      return { x: r3(m.mach.x + LATHE_HOME_TIP.x + g.dx), y: 0, z: r3(m.mach.z + LATHE_HOME_TIP.z + g.dz) };
    }
    return {
      x: r3(m.mach.x - MCT_STOCK_ORIGIN.x),
      y: r3(m.mach.y - MCT_STOCK_ORIGIN.y),
      z: r3(m.mach.z - MCT_STOCK_ORIGIN.z - m.toolLen())
    };
  };

  m.machFromTip = (tip, toolNum = m.tool) => {
    if (isLathe) {
      const g = LATHE_TOOL_GEOM[toolNum] || LATHE_TOOL_GEOM[1];
      return { x: r3(tip.x - LATHE_HOME_TIP.x - g.dx), z: r3(tip.z - LATHE_HOME_TIP.z - g.dz) };
    }
    return {
      x: r3(tip.x + MCT_STOCK_ORIGIN.x),
      y: r3(tip.y + MCT_STOCK_ORIGIN.y),
      z: r3(tip.z + MCT_STOCK_ORIGIN.z + m.toolLen(toolNum))
    };
  };

  m.abs = () => {
    if (isLathe) {
      const g = m.geom[m.tool] || { x: null, z: null };
      const w = m.wear[m.tool] || { x: 0, z: 0 };
      return {
        x: r3(m.mach.x - (g.x ?? 0) - w.x),
        y: 0,
        z: r3(m.mach.z - (g.z ?? 0) - w.z)
      };
    }
    const h = m.g43 ? (m.H[m.g43] ?? 0) : 0;
    return { x: r3(m.mach.x - m.g54.x), y: r3(m.mach.y - m.g54.y), z: r3(m.mach.z - m.g54.z - h) };
  };

  m.rel = () => {
    const a = m.abs();
    return { x: r3(a.x - m.relOrigin.x), y: r3(a.y - m.relOrigin.y), z: r3(a.z - m.relOrigin.z) };
  };

  /* ---------- 이벤트 ---------- */
  m.on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const emit = (type, data = {}) => { for (const fn of listeners) fn(type, data); };

  m.setAlarm = (code, msg) => {
    m.alarm = { code, msg };
    m.rpm = 0;
    emit('alarm', m.alarm);
  };
  m.say = (msg) => { m.message = msg; emit('message', { msg }); };

  /* ---------- 물리 판정 ---------- */
  function strokeCheck(mach) {
    const s = profile.stroke_min_max;
    for (const ax of profile.axes) {
      const v = mach[ax.toLowerCase()];
      const [lo, hi] = s[ax];
      if (v < lo - 1e-6 || v > hi + 1e-6) {
        return { axis: ax, excess: r3(v < lo ? lo - v : v - hi) };
      }
    }
    return null;
  }

  function latheCheck(from, to) {
    const L = m.lathe;
    // 척·조 충돌
    if (to.z < LATHE_CHUCK.faceZ + 0.5 && to.x / 2 < LATHE_CHUCK.jawOuterR) {
      return { alarm: ['HAZ-03', `척 조(Jaw) 충돌 — 날끝 Z${to.z.toFixed(1)}가 척 물림부(Z${LATHE_CHUCK.faceZ})를 넘었습니다.`] };
    }
    const depth = latheOverlap(L, m.tool, to.x, to.z);
    if (depth > 1e-6) {
      if (m.rpm <= 0) {
        return { alarm: ['HAZ-09', '주축이 정지한 상태에서 공구가 소재에 닿았습니다. 주축을 회전시킨 뒤 접근하세요.'] };
      }
      if (depth > 2.6) {
        return { alarm: ['HAZ-02', `과다 절입 ${depth.toFixed(2)}mm — 한 번에 너무 깊이 들어갔습니다. 배율을 낮춰 조금씩 접근하세요.`] };
      }
    }
    return { depth };
  }

  function mctCheck(to) {
    const meta = m.toolMeta();
    const r = (meta?.diameterMm ?? 10) / 2;
    const tip = to;
    const S = m.mct;
    // 바이스 조
    const jawX0 = S.sx / 2 - 75;
    const jawX1 = S.sx / 2 + 75;
    const inJawX = tip.x + r > jawX0 && tip.x - r < jawX1;
    if (tip.z < -8 && inJawX && ((tip.y - r < 0 && tip.y + r > -18) || (tip.y + r > S.sy && tip.y - r < S.sy + 18))) {
      return { alarm: ['HAZ-05', '공구가 바이스 조(Jaw)에 부딪혔습니다. 바이스 높이(소재 돌출 8mm)를 확인하세요.'] };
    }
    // 하이트프리세터
    if (m.presetter) {
      const d = Math.hypot(tip.x - S.sx / 2, tip.y - S.sy / 2);
      if (d < MCT_PRESETTER.bodyR + r && tip.z < MCT_PRESETTER.zeroTop - 4) {
        return { alarm: ['HAZ-08', '하이트프리세터와 충돌했습니다. 프리세터를 치우지 않았거나 너무 빠르게 내렸습니다.'] };
      }
      if (d < MCT_PRESETTER.padR + r * 0.6 && tip.z < MCT_PRESETTER.freeTop) {
        const press = MCT_PRESETTER.freeTop - tip.z;
        if (press > 3) return { alarm: ['HAZ-08', `프리세터 과압 ${press.toFixed(2)}mm — 다이얼이 0을 크게 지났습니다.`] };
      }
    }
    // 소재
    if (tip.z < 0) {
      const inX = tip.x > -r && tip.x < S.sx + r;
      const inY = tip.y > -r && tip.y < S.sy + r;
      if (inX && inY) {
        const overL = r + tip.x;
        const overR = r - (tip.x - S.sx);
        const overF = r + tip.y;
        const overB = r - (tip.y - S.sy);
        const centerInside = tip.x >= 0 && tip.x <= S.sx && tip.y >= 0 && tip.y <= S.sy;
        const top = mctHeightAt(S, Math.min(S.sx, Math.max(0, tip.x)), Math.min(S.sy, Math.max(0, tip.y))) ?? 0;
        if (tip.z >= top) return { ov: 0 };
        const ov = centerInside ? 99 : Math.min(overL, overR, overF, overB);
        if (meta.type === 'accucenter') {
          if (m.rpm <= 0) return { alarm: ['HAZ-09', '아큐센터는 주축을 회전(약 1000rpm)시킨 상태에서 접근해야 합니다.'] };
          if (ov > 0.35) return { alarm: ['CRASH', `아큐센터를 ${ov.toFixed(2)}mm 과진입시켜 파손했습니다. 어긋나는 순간 멈추세요.`] };
          return { ov };
        }
        return { alarm: ['HAZ-02', `공구(T0${m.tool})가 소재에 충돌했습니다. 셋업 중에는 소재를 깎지 않습니다.`] };
      }
    }
    return { ov: -1 };
  }

  function updateFinder(tip) {
    const S = m.mct;
    if (m.toolMeta().type !== 'accucenter' || m.rpm <= 0) { m.finder = { state: 'free', ecc: 0.4 }; return; }
    if (tip.z >= 0) { m.finder = { state: m.finder.state === 'kicked' ? 'free' : m.finder.state, ecc: 0.4 }; return; }
    const r = 5;
    const dL = -tip.x;
    const dF = -tip.y;
    const inY = tip.y > 0 && tip.y < S.sy;
    const inX = tip.x > 0 && tip.x < S.sx;
    let d = Infinity;
    let face = null;
    if (inY && dL > 0) { d = dL; face = 'X'; }
    if (inX && dF > 0 && dF < d) { d = dF; face = 'Y'; }
    if (!face) { m.finder = { state: 'free', ecc: 0.4 }; return; }
    const ecc = Math.max(0, Math.min(0.4, d - r));
    if (d - r <= 0.0005) {
      if (m.finder.state !== 'kicked') emit('kick', { face, d });
      m.finder = { state: 'kicked', ecc: 0, face, d };
    } else {
      m.finder = { state: ecc < 0.4 ? 'touching' : 'free', ecc, face, d };
    }
  }

  function updatePresetter(tip) {
    if (!m.presetter || isLathe) { m.presetterDial = null; return; }
    const S = m.mct;
    const d = Math.hypot(tip.x - S.sx / 2, tip.y - S.sy / 2);
    if (d < MCT_PRESETTER.padR && tip.z < MCT_PRESETTER.freeTop) {
      m.presetterDial = r3(tip.z - MCT_PRESETTER.zeroTop) * -1;
    } else {
      m.presetterDial = null;
    }
  }

  /** 기계좌표로 이동 (경로 서브스텝 판정). 성공 시 true */
  m.moveTo = (target, { silent = false } = {}) => {
    if (m.alarm) { m.say('알람 상태입니다. RESET을 누른 뒤 원인을 해결하세요.'); return false; }
    const ot = strokeCheck(target);
    if (ot) {
      m.setAlarm('HAZ-01', `${ot.axis}축 오버트래블 — 이동 한계를 ${ot.excess}mm 넘었습니다.`);
      return false;
    }
    const fromMach = { ...m.mach };
    const fromTip = m.tip();
    const steps = Math.max(1, Math.ceil(Math.hypot(
      (target.x ?? 0) - (fromMach.x ?? 0), (target.y ?? 0) - (fromMach.y ?? 0), (target.z ?? 0) - (fromMach.z ?? 0)
    ) / 0.2));
    let lastOk = { ...fromMach };
    let cutDepth = 0;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const mm = {};
      for (const key of Object.keys(target)) mm[key] = r3(fromMach[key] + (target[key] - fromMach[key]) * t);
      m.mach = mm;
      const tip = m.tip();
      if (isLathe) {
        const res = latheCheck(fromTip, tip);
        if (res.alarm) { m.mach = lastOk; m.setAlarm(...res.alarm); return false; }
        if (res.depth > 1e-6) {
          m.mach = lastOk;
          const a = m.tip();
          m.mach = mm;
          cutDepth = Math.max(cutDepth, latheSweep(m.lathe, m.tool, a, tip));
          const faceZ = latheFaceZ(m.lathe);
          m.contact = { surface: tip.z < faceZ - 0.25 ? 'OD' : 'FACE', at: performance.now(), x: tip.x, z: tip.z };
          m.touches.push({ tool: m.tool, mult: m.mult, surface: m.contact.surface, x: tip.x, z: tip.z });
        }
      } else {
        const res = mctCheck(tip);
        if (res.alarm) { m.mach = lastOk; m.setAlarm(...res.alarm); return false; }
      }
      lastOk = mm;
    }
    if (!isLathe) {
      const tip = m.tip();
      updateFinder(tip);
      updatePresetter(tip);
    }
    if (cutDepth > 0) emit('cut', { depth: cutDepth });
    if (!silent) emit('move', {});
    return true;
  };

  /* ---------- 조작반 동작 ---------- */
  m.setMode = (mode) => { m.mode = mode; emit('change'); };
  m.setAxis = (ax) => { m.axis = ax; emit('change'); };
  m.setMult = (v) => { m.mult = v; emit('change'); };

  m.releaseEstop = () => {
    m.estop = false;
    m.say('비상정지 해제 — 유압·윤활 준비 완료(STANDBY).');
    emit('change');
  };
  m.pressEstop = () => {
    m.estop = true;
    m.rpm = 0;
    m.setAlarm('EMG', '비상정지(E-STOP) — 모든 축과 주축이 멈췄습니다. 해제 후 RESET 하세요.');
  };
  m.reset = () => {
    if (m.estop) { m.say('E-STOP이 눌려 있습니다. 먼저 비상정지를 해제하세요.'); return; }
    m.alarm = null;
    m.keyBuf = '';
    m.say('RESET — 알람 해제');
    emit('change');
  };

  m.pulse = (dir) => {
    if (m.estop) { m.say('E-STOP 상태에서는 움직일 수 없습니다.'); return false; }
    if (m.mode !== 'HANDLE' && m.mode !== 'JOG') { m.say('MPG 핸들은 HANDLE 모드에서만 동작합니다. MODE를 HANDLE로 바꾸세요.'); emit('hint', { target: 'mode-HANDLE' }); return false; }
    const homedAll = Object.values(m.homed).every(Boolean);
    if (!homedAll) { m.say('먼저 REF 모드에서 원점 복귀를 완료하세요.'); return false; }
    const key = m.axis.toLowerCase();
    const step = m.mode === 'JOG' ? 1.0 : m.mult * 0.001;
    const target = { ...m.mach, [key]: r3(m.mach[key] + dir * step) };
    return m.moveTo(target);
  };

  m.home = (ax) => {
    if (m.estop) { m.say('E-STOP을 먼저 해제하세요.'); return false; }
    if (m.mode !== 'REF') { m.say('원점 복귀는 REF(ZERO RETURN) 모드에서 합니다.'); emit('hint', { target: 'mode-REF' }); return false; }
    if (m.alarm) { m.say('알람을 RESET 하세요.'); return false; }
    const order = profile.homingOrder;
    const first = order[0];
    if (ax !== first && !m.homed[first]) {
      m.homeSeq.push(ax);
      const why = isLathe
        ? 'Z축을 먼저 복귀하면 터렛이 척·심압대 쪽으로 움직이며 간섭할 수 있습니다. X축 먼저!'
        : 'X·Y를 먼저 움직이면 공구가 바이스·소재 위를 낮은 높이로 지나갑니다. Z축을 먼저 올리세요!';
      m.setAlarm('HAZ-10', `원점 복귀 순서 오류 — ${why}`);
      return false;
    }
    m.homeSeq.push(ax);
    const target = { ...m.mach, [ax.toLowerCase()]: 0 };
    m.mach = target;
    m.homed[ax] = true;
    emit('move', {});
    m.say(`${ax}축 원점 복귀 완료`);
    return true;
  };

  /* ---------- 키 입력 · MDI ---------- */
  m.key = (k) => {
    if (k === 'CAN') m.keyBuf = m.keyBuf.slice(0, -1);
    else if (k === 'EOB') m.keyBuf += ';';
    else m.keyBuf += k;
    emit('change');
  };

  m.insert = () => {
    if (m.mode !== 'MDI' || m.screen !== 'PROG') {
      m.say('MDI 모드에서 PROG 화면을 연 뒤 INSERT 하세요.');
      emit('hint', { target: m.mode !== 'MDI' ? 'mode-MDI' : 'fn-PROG' });
      return;
    }
    let txt = m.keyBuf.trim();
    if (!txt) return;
    if (!txt.endsWith(';')) txt += ';';
    m.mdiProg += txt;
    m.keyBuf = '';
    emit('change');
  };

  function parseWords(block) {
    const words = [];
    const re = /([A-Z])\s*(-?\d*\.?\d*)/g;
    let mt;
    while ((mt = re.exec(block.toUpperCase()))) {
      if (mt[2] === '' || mt[2] === '-') continue;
      words.push({ l: mt[1], v: Number(mt[2]) });
    }
    return words;
  }

  m.cycleStart = () => {
    if (m.estop) { m.say('E-STOP 상태입니다.'); return { ran: false }; }
    if (m.alarm) { m.say('알람을 먼저 RESET 하세요.'); return { ran: false }; }
    if (m.mode !== 'MDI') return { ran: false, needAuto: m.mode === 'AUTO' };
    if (!m.mdiProg) { m.say('실행할 MDI 프로그램이 없습니다. 키 입력 → EOB → INSERT 순서로 넣으세요.'); return { ran: false }; }
    const blocks = m.mdiProg.split(';').map((b) => b.trim()).filter(Boolean);
    const ran = [];
    for (const b of blocks) {
      const w = parseWords(b);
      const get = (l) => w.find((x) => x.l === l)?.v;
      const gs = w.filter((x) => x.l === 'G').map((x) => x.v);
      const ms = w.filter((x) => x.l === 'M').map((x) => x.v);
      const t = get('T');
      if (t !== undefined) {
        if (isLathe) {
          const tn = Math.floor(t / 100) || t;
          if (!LATHE_TOOL_GEOM[tn]) { m.setAlarm('PS', `T${t} — 터렛에 없는 공구입니다.`); return { ran: false }; }
          const tip = m.tip();
          if (tip.x < 70 && tip.z < 20) { m.setAlarm('HAZ-04', '공구 교환 전 안전거리(X70·Z20 이상)로 후퇴하지 않았습니다. 터렛 회전 시 소재와 부딪힐 수 있습니다.'); return { ran: false }; }
          m.tool = tn;
        } else if (ms.includes(6)) {
          if (!tools[String(t)]) { m.setAlarm('PS', `T${t} — 매거진에 없는 공구입니다.`); return { ran: false }; }
          m.mach = { ...m.mach, z: 0 };
          m.tool = t;
          m.g43 = null;
        } else {
          m.nextTool = t;
        }
        ran.push(`T${t}`);
      }
      if (!isLathe && ms.includes(6) && t === undefined && m.nextTool) {
        m.mach = { ...m.mach, z: 0 };
        m.tool = m.nextTool;
        m.g43 = null;
      }
      const s = get('S');
      if (s !== undefined) m.sCmd = Math.min(s, profile.max_rpm);
      if (ms.includes(3) || ms.includes(4)) { m.rpm = m.sCmd || 500; ran.push(`주축 ${m.rpm}rpm`); }
      if (ms.includes(5)) { m.rpm = 0; ran.push('주축 정지'); }
      if (gs.includes(49)) m.g43 = null;
      const h = get('H');
      if (gs.includes(43)) {
        if (h === undefined) { m.setAlarm('PS', 'G43에는 H 번호가 필요합니다.'); return { ran: false }; }
        m.g43 = h;
      }
      const hasMove = ['X', 'Y', 'Z', 'U', 'W'].some((l) => get(l) !== undefined);
      if (hasMove) {
        const a = m.abs();
        const tgt = { ...a };
        if (get('X') !== undefined) tgt.x = get('X');
        if (get('Y') !== undefined) tgt.y = get('Y');
        if (get('Z') !== undefined) tgt.z = get('Z');
        if (get('U') !== undefined) tgt.x = a.x + get('U');
        if (get('W') !== undefined) tgt.z = a.z + get('W');
        const target = { ...m.mach };
        target.x = r3(m.mach.x + (tgt.x - a.x));
        if (!isLathe) target.y = r3(m.mach.y + (tgt.y - a.y));
        target.z = r3(m.mach.z + (tgt.z - a.z));
        if (!m.moveTo(target)) return { ran: false };
        ran.push('이동');
      }
    }
    m.mdiProg = '';
    m.say(`MDI 실행 완료 — ${ran.join(', ') || '모달 설정'}`);
    emit('move', {});
    return { ran: true };
  };

  /* ---------- 좌표·보정 화면 ---------- */
  m.setScreen = (s) => { m.screen = s; emit('change'); };

  /** POS 화면: 축 문자 입력 후 [ORIGIN] → 상대좌표 0 */
  m.origin = () => {
    const ch = m.keyBuf.trim().toUpperCase();
    const map = isLathe ? { U: 'x', W: 'z', X: 'x', Z: 'z' } : { X: 'x', Y: 'y', Z: 'z' };
    const key = map[ch];
    if (!key) { m.say(isLathe ? 'U 또는 W 키를 먼저 누른 뒤 [ORIGIN]을 누르세요.' : 'X/Y/Z 키를 먼저 누른 뒤 [ORIGIN]을 누르세요.'); return false; }
    m.relOrigin[key] = m.abs()[key];
    m.keyBuf = '';
    m.say(`상대좌표 ${isLathe ? (key === 'x' ? 'U' : 'W') : ch} = 0.000 (ORIGIN)`);
    emit('origin', { axis: key });
    emit('change');
    return true;
  };

  function parseAxisValue() {
    const mt = m.keyBuf.trim().toUpperCase().match(/^([XYZ])\s*(-?\d*\.?\d+)\.?$/);
    if (!mt) return null;
    return { axis: mt[1].toLowerCase(), value: Number(mt[2]) };
  }

  /** OFS/SET [측정] */
  m.measure = () => {
    if (m.screen !== 'OFS') { m.say('OFS/SET 화면에서 [측정]을 사용합니다.'); emit('hint', { target: 'fn-OFS' }); return false; }
    const p = parseAxisValue();
    if (!p) { m.say('예) X49.5 또는 Z0. 처럼 축 문자와 값을 입력한 뒤 [측정]'); return false; }
    if (isLathe) {
      if (m.ofsView !== 'GEOM') { m.say('[형상] 화면에서 측정 입력합니다.'); return false; }
      const row = m.ofsCursor;
      if (row !== m.tool) { m.say(`커서가 G0${row}에 있지만 현재 공구는 T0${m.tool}입니다. 현재 공구 번호 행에서 측정하세요.`); return false; }
      m.geom[row][p.axis] = r3(m.mach[p.axis] - p.value);
      m.keyBuf = '';
      emit('offset', { tool: row, axis: p.axis, value: p.value });
      m.say(`G0${row} 형상 ${p.axis.toUpperCase()} = ${m.geom[row][p.axis].toFixed(3)} (측정 ${p.value})`);
    } else {
      if (m.ofsView !== 'WORK') { m.say('[좌표계] 화면(G54)에서 측정 입력합니다.'); return false; }
      m.g54[p.axis] = r3(m.mach[p.axis] - p.value);
      m.g54Set[p.axis] = true;
      m.keyBuf = '';
      emit('offset', { g54: p.axis, value: p.value });
      m.say(`G54 ${p.axis.toUpperCase()} = ${m.g54[p.axis].toFixed(3)} (${p.axis.toUpperCase()}${p.value} 측정)`);
    }
    emit('change');
    return true;
  };

  function numBuf() {
    const v = Number(m.keyBuf.trim().replace(/^[A-Z]/i, ''));
    return Number.isFinite(v) && m.keyBuf.trim() !== '' ? v : null;
  }

  /** OFS/SET [입력] (값 덮어쓰기) / [+입력] (기존 값에 더하기) */
  m.inputValue = (plus = false) => {
    if (m.screen !== 'OFS') { m.say('OFS/SET 화면에서 입력합니다.'); return false; }
    const v = numBuf();
    if (v === null) { m.say('숫자를 먼저 입력하세요.'); return false; }
    const row = m.ofsCursor;
    if (isLathe) {
      const tab = m.ofsView === 'GEOM' ? m.geom : m.wear;
      const ax = m.keyBuf.trim().toUpperCase().startsWith('Z') ? 'z' : 'x';
      tab[row][ax] = r3((plus ? tab[row][ax] ?? 0 : 0) + v);
    } else if (m.ofsView === 'TOOL') {
      const col = m.ofsCol || 'H';
      const tab = col === 'H' ? m.H : m.D;
      tab[row] = r3((plus ? tab[row] : 0) + v);
      if (col === 'H') m.hSet[row] = true;
      emit('offset', { tool: row, col, value: tab[row], plus });
    } else {
      const p = parseAxisValue();
      if (p) { m.g54[p.axis] = r3((plus ? m.g54[p.axis] : 0) + p.value); }
    }
    m.keyBuf = '';
    m.say(plus ? `+입력 완료 (${v >= 0 ? '+' : ''}${v})` : `입력 완료 (${v})`);
    emit('change');
    return true;
  };

  /* ---------- 부속 ---------- */
  m.setPresetter = (on) => {
    m.presetter = on;
    if (!on) m.presetterDial = null;
    emit('change');
  };

  m.loadState = (s) => {
    Object.assign(m, s);
    if (!isLathe) {
      const tip = m.tip();
      updateFinder(tip);
      updatePresetter(tip);
    }
    emit('move', {});
    emit('change');
  };

  m.freshStock = () => {
    if (isLathe) m.lathe = createLatheStock({ d: profile.default_stock.d, protrude: profile.default_stock.l - profile.default_stock.gripLength });
    else m.mct = createMctStock(profile.default_stock);
  };

  m.emit = emit;
  return m;
}
