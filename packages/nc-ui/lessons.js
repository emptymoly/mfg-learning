/**
 * 실기 교육 커리큘럼 — 개념 → 직접 조작(단계별 자동 판정) → 확인 문제
 * 각 단계: text(할 일), hint(조작 힌트), target(강조할 버튼), check(m, f), auto(ctx)
 * 근거: 과정평가형 컴퓨터응용가공산업기사 실기 절차, SKT160LC 수업 자료(초기 가공·공구 보정)
 */
import { latheSweep, latheFaceZ, latheRadiusAt } from './sim/cut-models.js';

const near = (a, b, tol) => Math.abs(a - b) <= tol;
const tip = (m) => m.tip();

/* ---------------- 공통 프리셋 도우미 ---------------- */
function base(m, { mode = 'HANDLE', rpm = 0, tool, tipAt, axis = 'X', mult = 100 } = {}) {
  m.loadState({
    estop: false, alarm: null, mode, rpm, axis, mult, keyBuf: '', mdiProg: '', screen: 'POS', g43: null,
    homed: m.isLathe ? { X: true, Z: true } : { X: true, Y: true, Z: true },
    contact: null, touches: [], presetter: false, presetterDial: null, gaugeBlock: null
  });
  if (tool) m.tool = tool;
  if (tipAt) m.mach = m.machFromTip({ y: 0, ...tipAt });
  m.loadState({});
}

function latheCuts(m, { od = false, face = false } = {}) {
  m.freshStock();
  if (od) latheSweep(m.lathe, 1, { x: 49.5, z: 3 }, { x: 49.5, z: -30 });
  if (face) latheSweep(m.lathe, 1, { x: 54, z: -0.5 }, { x: -0.4, z: -0.5 });
}

function latheT01Offsets(m) {
  // T01 기준: 외경 Ø49.5에서 X측정, 단면(Z-0.5)에서 Z0 측정
  const save = { tool: m.tool, mach: { ...m.mach } };
  m.tool = 1;
  m.mach = m.machFromTip({ x: 49.5, y: 0, z: -0.5 }, 1);
  m.geom[1] = { x: +(m.mach.x - 49.5).toFixed(3), z: +(m.mach.z - 0).toFixed(3) };
  m.tool = save.tool; m.mach = save.mach;
}

function latheToolOffset(m, n) {
  const save = { tool: m.tool, mach: { ...m.mach } };
  m.tool = n;
  m.mach = m.machFromTip({ x: 49.5, y: 0, z: -0.5 }, n);
  m.geom[n] = { x: +(m.mach.x - 49.5).toFixed(3), z: +(m.mach.z).toFixed(3) };
  m.tool = save.tool; m.mach = save.mach;
}

const touched = (m, tool, surface, mult) =>
  m.touches.some((t) => t.tool === tool && t.surface === surface && (mult === undefined || t.mult === mult));

/* ---------------- 자동 시연 도우미 ---------------- */
async function autoTouchMeasure(ctx, n) {
  const { m } = ctx;
  await ctx.go({ x: 70, z: 30 });
  await ctx.turretTo(n);
  await ctx.go({ x: 56, z: -12 });
  m.setMult(100); m.setAxis('X');
  await ctx.go({ x: 49.49, z: -12 }, { pulses: true });
  await ctx.go({ x: 49.7, z: -12 });
  m.setMult(10);
  await ctx.go({ x: 49.7, z: -9 });
  await ctx.go({ x: 49.498, z: -9 }, { pulses: true });
  await ctx.ofs(n, 'X49.5');
  await ctx.go({ x: 54, z: -9 });
  await ctx.go({ x: 54, z: 3 });
  await ctx.go({ x: 30, z: 3 });
  m.setMult(100); m.setAxis('Z');
  await ctx.go({ x: 30, z: -0.51 }, { pulses: true });
  await ctx.go({ x: 30, z: -0.2 });
  m.setMult(10);
  await ctx.go({ x: 26, z: -0.2 });
  await ctx.go({ x: 26, z: -0.502 }, { pulses: true });
  await ctx.ofs(n, 'Z0');
  await ctx.go({ x: 26, z: 5 });
  await ctx.go({ x: 70, z: 30 });
}

/* ================================================================ */
/*  CNC 선반 SKT160LC                                                */
/* ================================================================ */
const LATHE = [
  {
    id: 'l-home',
    title: '전원 투입과 원점 복귀',
    goal: '비상정지를 풀고 X축 → Z축 순서로 기계 원점에 복귀한다.',
    theory: `
      <p><b>기계 원점</b>은 장비 제작사가 정한 고정 기준점입니다. 전원을 켠 직후에는 컨트롤러가 현재 위치를 확신하지 못하므로 반드시 원점 복귀(REF / ZERO RETURN)를 먼저 합니다.</p>
      <p>선반은 <b>X축을 먼저</b> 올립니다. Z축을 먼저 움직이면 터렛이 척·심압대 쪽으로 이동하면서 낮은 높이에 있던 공구가 부딪힐 수 있습니다.</p>
      <ul><li>E-STOP 해제 → 유압·윤활 준비(STANDBY)</li><li>MODE: REF</li><li>X+ 복귀 → Z+ 복귀</li></ul>`,
    preset(m) {
      m.freshStock();
      m.loadState({ estop: true, alarm: null, mode: 'JOG', rpm: 0, tool: 1, homed: { X: false, Z: false }, homeSeq: [], axis: 'Z', mult: 100, screen: 'POS', touches: [] });
      m.mach = { x: -60, z: -150 };
      m.loadState({});
    },
    steps: [
      { text: '조작반 오른쪽 아래 노란 E-STOP 버튼을 눌러 비상정지를 해제하세요.', hint: '빨간 버섯 버튼을 한 번 클릭', target: 'estop', check: (m) => !m.estop, auto: (c) => c.m.releaseEstop() },
      { text: 'MODE 선택에서 REF(원점 복귀)를 고르세요.', hint: 'MODE 줄의 REF', target: 'mode-REF', check: (m) => m.mode === 'REF', auto: (c) => c.m.setMode('REF') },
      { text: '축 선택을 X로 두고 [+] 버튼을 눌러 X축부터 원점 복귀하세요.', hint: 'AXIS X → [+]. Z를 먼저 누르면 순서 오류 알람이 납니다.', target: 'jog-plus', check: (m) => m.homed.X, auto: (c) => { c.m.setAxis('X'); c.m.home('X'); } },
      { text: '이제 축 선택을 Z로 바꾸고 [+]로 Z축 원점 복귀를 완료하세요.', hint: 'AXIS Z → [+]', target: 'axis-Z', check: (m) => m.homed.Z, auto: (c) => { c.m.setAxis('Z'); c.m.home('Z'); } }
    ],
    quiz: { q: 'CNC 선반에서 원점 복귀 순서로 옳은 것은?', options: ['Z축 → X축', 'X축 → Z축', '두 축 동시', '순서 상관없음'], answer: 1, explain: 'X축을 먼저 올려 공구를 소재·척에서 멀리 떨어뜨린 뒤 Z축을 복귀합니다.' }
  },
  {
    id: 'l-mdi',
    title: 'MDI로 주축 회전',
    goal: 'MDI 모드에서 G97 S1000 M03을 입력하고 실행한다.',
    theory: `
      <p><b>MDI</b>(Manual Data Input)는 한두 줄의 명령을 바로 입력해 실행하는 모드입니다. 셋업 중 주축 회전, 공구 교환에 씁니다.</p>
      <ul><li><b>G97</b> 회전수 일정 제어 — S1000은 1000rpm</li><li><b>G96</b> 절삭 속도 일정 제어 — 지름이 작아질수록 회전수 상승 (G50으로 최고 회전수 제한)</li><li><b>M03</b> 정회전, <b>M05</b> 주축 정지</li></ul>
      <p>입력 순서: 키 입력 → <b>EOB</b>(;) → <b>INSERT</b> → <b>CYCLE START</b></p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'REF', rpm: 0, tool: 1, tipAt: { x: 160, z: 180 } });
    },
    steps: [
      { text: 'MODE를 MDI로 바꾸세요.', hint: 'MODE 줄의 MDI', target: 'mode-MDI', check: (m) => m.mode === 'MDI', auto: (c) => c.m.setMode('MDI') },
      { text: '키패드의 PROG를 눌러 MDI 프로그램 화면을 여세요.', hint: '기능 키 PROG', target: 'fn-PROG', check: (m) => m.screen === 'PROG', auto: (c) => c.m.setScreen('PROG') },
      { text: 'G97 S1000 M3 을 입력하고 EOB → INSERT로 등록하세요.', hint: 'G 9 7 S 1 0 0 0 M 3 → EOB → INSERT', target: 'key-INSERT', check: (m) => /G97.*S1000.*M0?3/.test(m.mdiProg), auto: async (c) => { await c.typeKeys('G97S1000M3'); c.m.key('EOB'); c.m.insert(); } },
      { text: 'CYCLE START를 눌러 주축을 1000rpm으로 정회전시키세요.', hint: '초록색 CYCLE START', target: 'cycle-start', check: (m) => m.rpm >= 900, auto: (c) => c.cycleStart() }
    ],
    quiz: { q: 'G97 S1000 M03의 의미로 옳은 것은?', options: ['절삭속도 1000m/min 정회전', '1000rpm 일정 회전수로 정회전', '최고 회전수 1000rpm 제한', '1000rpm 역회전'], answer: 1, explain: 'G97은 회전수 일정 제어, S1000은 1000rpm, M03은 정회전입니다.' }
  },
  {
    id: 'l-od',
    title: 'T01 외경 시삭 · U 기준',
    goal: '외경에 접촉 → U 원점 → X -0.5 절입 → Z-30까지 시삭 → U 원점',
    theory: `
      <p>공작물 좌표를 정하려면 공구 날끝이 <b>실제로 어디에 닿는지</b> 알아야 합니다. 원소재 표면은 고르지 않으므로 살짝 깎아(시삭) 기준면을 만든 뒤 지름을 실측합니다.</p>
      <p>선반 X값은 <b>지름</b>입니다. X를 -0.5 이동하면 반지름으로는 0.25mm 깎여 지름이 0.5mm 줄어듭니다.</p>
      <ul><li>×100 = 한 칸 0.1mm, ×10 = 0.01mm, ×1 = 0.001mm</li><li>접근은 ×100, 절입은 ×10</li><li>상대좌표 U/W는 "여기를 0으로" 표시해 두는 자</li></ul>`,
    preset(m) {
      latheCuts(m, {});
      base(m, { mode: 'HANDLE', rpm: 1000, tool: 1, tipAt: { x: 56, z: -8 }, axis: 'X', mult: 100 });
    },
    steps: [
      { text: 'HANDLE 모드 · X축 · ×100으로 MPG를 (-)로 돌려 외경에 닿게 하세요. 칩이 튀면 접촉입니다.', hint: 'MPG [-]를 길게 누르면 연속 이송. 확대경에서 간격을 확인하세요.', target: 'mpg-minus', check: (m) => touched(m, 1, 'OD'), auto: (c) => c.go({ x: 49.99, z: -8 }, { pulses: true }) },
      { text: '축을 Z로 바꾸고 (+) 방향으로 소재 밖(Z+1 이상)까지 빼세요.', hint: 'AXIS Z → MPG [+]', target: 'axis-Z', check: (m) => touched(m, 1, 'OD') && tip(m).z >= 1, auto: (c) => { c.m.setAxis('Z'); return c.go({ x: c.m.tip().x, z: 2 }); } },
      { text: 'POS 화면에서 U 키 → 소프트키 [ORIGIN]을 눌러 상대좌표 U를 0으로 만드세요.', hint: '키패드 U → LCD 아래 [ORIGIN]', target: 'sk-ORIGIN', check: (m) => Math.abs(m.rel().x) < 0.0005 && tip(m).x < 50.01, auto: (c) => { c.m.setScreen('POS'); c.m.key('U'); c.m.origin(); } },
      { text: '배율을 ×10으로 바꾸고 X축을 U -0.500까지 내리세요 (지름 0.5 절입).', hint: '×10 → AXIS X → MPG [-] 50칸', target: 'mult-10', check: (m) => m.mult === 10 && near(m.rel().x, -0.5, 0.006), auto: (c) => { c.m.setMult(10); c.m.setAxis('X'); return c.go({ x: c.m.tip().x - 0.5, z: c.m.tip().z }, { pulses: true }); } },
      { text: 'Z축 (-)로 Z-30까지 외경을 깎으세요.', hint: 'AXIS Z → MPG [-] 길게 누르기', target: 'mpg-minus', check: (m) => tip(m).z <= -29.5 && latheRadiusAt(m.lathe, -20) <= tip(m).x / 2 + 0.003, auto: (c) => { c.m.setAxis('Z'); return c.go({ x: c.m.tip().x, z: -30 }); } },
      { text: 'Z축 (+)로 소재 밖(Z+1 이상)까지 빼세요. X는 움직이지 않습니다.', hint: 'X를 건드리면 깎은 지름이 달라집니다', target: 'mpg-plus', check: (m) => tip(m).z >= 1 && latheRadiusAt(m.lathe, -20) < 24.9, auto: (c) => c.go({ x: c.m.tip().x, z: 2 }) },
      { text: '다시 U → [ORIGIN]으로 깎인 지름을 U 0.000 기준으로 잡으세요.', hint: '키패드 U → [ORIGIN]', target: 'sk-ORIGIN', check: (m) => Math.abs(m.rel().x) < 0.0005 && tip(m).x < 49.6, auto: (c) => { c.m.setScreen('POS'); c.m.key('U'); c.m.origin(); } }
    ],
    quiz: { q: 'Ø50 소재를 X -0.5 절입해 외경 시삭하면 지름은?', options: ['Ø49.0', 'Ø49.5', 'Ø49.75', 'Ø50.5'], answer: 1, explain: '선반 X는 지름값입니다. 지름이 0.5mm 줄어 Ø49.5가 됩니다.' }
  },
  {
    id: 'l-face',
    title: 'T01 단면 시삭 · W 기준',
    goal: '단면 접촉 → W 원점 → Z -0.5 → 중심까지 단면 절삭 → W 원점',
    theory: `
      <p>Z 기준은 소재 끝 단면입니다. 단면을 0.5mm 깎아 평평한 면을 만들고 이 면을 Z0으로 씁니다.</p>
      <p>단면 절삭은 X를 <b>중심(X0)</b>까지 내려야 가운데 꼭지가 남지 않습니다. 너무 내리면(X 음수 방향) <b>오버트래블</b> 알람이 납니다.</p>`,
    preset(m) {
      latheCuts(m, { od: true });
      base(m, { mode: 'HANDLE', rpm: 1000, tool: 1, tipAt: { x: 40, z: 4 }, axis: 'Z', mult: 100 });
      m.relOrigin.x = m.abs().x - (40 - 49.5);
    },
    steps: [
      { text: 'Z축 · ×100으로 (-) 이동해 단면에 닿게 하세요.', hint: 'MPG [-] 길게 → 칩이 튀면 멈춤', target: 'mpg-minus', check: (m) => touched(m, 1, 'FACE'), auto: (c) => c.go({ x: 40, z: -0.01 }, { pulses: true }) },
      { text: '축을 X로 바꾸고 (+)로 소재 밖(X52 이상)까지 빼세요.', hint: 'AXIS X → MPG [+]', target: 'axis-X', check: (m) => touched(m, 1, 'FACE') && tip(m).x >= 52, auto: (c) => { c.m.setAxis('X'); return c.go({ x: 53, z: c.m.tip().z }); } },
      { text: 'W 키 → [ORIGIN]으로 상대좌표 W를 0으로 만드세요.', hint: '키패드 W → [ORIGIN]', target: 'sk-ORIGIN', check: (m) => Math.abs(m.rel().z) < 0.0005 && tip(m).z > -0.05, auto: (c) => { c.m.setScreen('POS'); c.m.key('W'); c.m.origin(); } },
      { text: '×10으로 바꾸고 Z축을 W -0.500까지 이동하세요.', hint: '×10 → AXIS Z → MPG [-] 50칸', target: 'mult-10', check: (m) => m.mult === 10 && near(m.rel().z, -0.5, 0.006), auto: (c) => { c.m.setMult(10); c.m.setAxis('Z'); return c.go({ x: c.m.tip().x, z: c.m.tip().z - 0.5 }, { pulses: true }); } },
      { text: 'X축 (-)로 중심(X0 부근)까지 단면을 깎으세요.', hint: 'AXIS X → MPG [-] 길게. X가 -5 아래로 가면 오버트래블', target: 'mpg-minus', check: (m) => latheFaceZ(m.lathe) <= -0.45 && tip(m).x <= 1, auto: (c) => { c.m.setAxis('X'); return c.go({ x: 0, z: c.m.tip().z }); } },
      { text: 'X축 (+)로 소재 밖(X52 이상)까지 빼세요.', hint: 'Z는 그대로', target: 'mpg-plus', check: (m) => tip(m).x >= 52 && latheFaceZ(m.lathe) <= -0.45, auto: (c) => c.go({ x: 53, z: c.m.tip().z }) },
      { text: 'W → [ORIGIN]으로 깎은 단면을 W 0.000 기준으로 잡으세요.', hint: '키패드 W → [ORIGIN]', target: 'sk-ORIGIN', check: (m) => Math.abs(m.rel().z) < 0.0005 && tip(m).z < -0.45, auto: (c) => { c.m.setScreen('POS'); c.m.key('W'); c.m.origin(); } }
    ],
    quiz: { q: '단면 시삭에서 X를 중심까지 내리는 이유는?', options: ['공구 수명을 늘리려고', '가운데 꼭지(센터)가 남지 않게', '오버트래블을 확인하려고', '지름을 줄이려고'], answer: 1, explain: '중심까지 깎지 않으면 단면 가운데 꼭지가 남아 Z 기준면이 되지 못합니다.' }
  },
  {
    id: 'l-measure',
    title: '실측과 T01 형상 보정',
    goal: '주축 정지 → 캘리퍼스 실측 → U0 W0 복귀 → OFS 형상 G01에 X·Z 측정 입력',
    theory: `
      <p>형상 보정(OFFSET)은 "이 공구 날끝이 기계좌표 어디에 있을 때 공작물 기준이 되는가"를 컨트롤러에 알려 주는 값입니다.</p>
      <p>FANUC 방식: 공구를 기준 위치에 두고 <b>OFS/SET → 형상</b>에서 실측값을 <code>X49.5</code>처럼 입력 후 <b>[측정]</b>. 컨트롤러가 기계좌표와의 차이를 계산해 저장합니다.</p>
      <p>보정값이 0(누락)인 채로 AUTO를 돌리면 공구가 엉뚱한 위치로 가서 충돌합니다.</p>`,
    preset(m) {
      latheCuts(m, { od: true, face: true });
      base(m, { mode: 'HANDLE', rpm: 1000, tool: 1, tipAt: { x: 64, z: 12 }, axis: 'X', mult: 100 });
      m.geom[1] = { x: null, z: null };
      const a = m.abs();
      m.relOrigin = { x: a.x - (64 - 49.5), y: 0, z: a.z - (12 + 0.5) };
    },
    steps: [
      { text: '측정 전에 주축을 정지하세요. 조작반 SPINDLE [STOP]을 누릅니다.', hint: '회전 중 측정은 매우 위험합니다', target: 'spindle-stop', check: (m) => m.rpm === 0, auto: (c) => { c.m.rpm = 0; c.m.emit('change'); } },
      { text: '화면 위 [캘리퍼스 측정]을 눌러 깎은 지름과 단면을 실측하세요.', hint: '측정값 Ø49.500을 기억하세요', target: 'tool-caliper', check: (m, f) => f.caliper, auto: (c) => c.openCaliper() },
      { text: 'HANDLE로 상대좌표 U 0.000, W 0.000 위치로 날끝을 되돌리세요.', hint: '×100으로 가까이 → ×10/×1로 정확히. POS 화면의 U·W가 0이 되면 완료', target: 'mpg-minus', check: (m) => Math.abs(m.rel().x) < 0.002 && Math.abs(m.rel().z) < 0.002, auto: (c) => c.go({ x: 49.5, z: -0.5 }) },
      { text: 'OFS/SET → [형상] 화면을 열고 커서를 G01 행에 두세요.', hint: '키패드 OFS/SET → 표에서 01 행 클릭', target: 'fn-OFS', check: (m) => m.screen === 'OFS' && m.ofsView === 'GEOM' && m.ofsCursor === 1, auto: (c) => { c.m.setScreen('OFS'); c.m.ofsView = 'GEOM'; c.m.ofsCursor = 1; c.m.emit('change'); } },
      { text: 'X49.5 를 입력하고 [측정]을 누르세요.', hint: 'X 4 9 . 5 → [측정]', target: 'sk-MEASURE', check: (m) => m.geom[1].x !== null && near(m.abs().x, 49.5, 0.01), auto: (c) => c.ofs(1, 'X49.5') },
      { text: 'Z0 을 입력하고 [측정]을 누르세요.', hint: 'Z 0 → [측정]', target: 'sk-MEASURE', check: (m) => m.geom[1].z !== null && near(m.abs().z, 0, 0.01), auto: (c) => c.ofs(1, 'Z0') }
    ],
    quiz: { q: '실측 지름이 Ø49.52인데 X49.5로 측정 입력하면?', options: ['아무 영향 없음', '가공 지름이 0.02 크게 나온다', '가공 지름이 0.02 작게 나온다', '알람이 난다'], answer: 1, explain: '컨트롤러는 날끝이 Ø49.5라고 믿으므로 실제로는 0.02 바깥을 깎습니다. 그래서 실측값을 그대로 입력하고, 남은 오차는 마모(WEAR) 보정으로 잡습니다.' }
  },
  {
    id: 'l-tools',
    title: 'T03 · T05 · T07 보정 (2단 터치)',
    goal: '나머지 공구는 깎지 않고 ×100 1차 터치 → ×10 2차 터치로 보정한다.',
    theory: `
      <p>기준면이 이미 만들어졌으므로 나머지 공구는 <b>더 깎지 않고</b> 닿기만 해서 보정합니다.</p>
      <ol><li>×100으로 1차 터치 → 1칸 후퇴</li><li>이미 닿은 자리를 피해 조금 옆으로 이동</li><li>×10으로 2차 정밀 터치 → OFS [측정]</li></ol>
      <p><b>T05 홈 바이트</b>는 척쪽(왼쪽) 날끝이 기준입니다. <b>T07 나사 바이트</b>는 끝이 뾰족해 단면에 닿게 할 수 없으므로 단면 모서리와 V자를 눈으로 맞춰 Z를 정합니다.</p>`,
    preset(m) {
      latheCuts(m, { od: true, face: true });
      base(m, { mode: 'HANDLE', rpm: 1000, tool: 1, tipAt: { x: 70, z: 30 }, axis: 'X', mult: 100 });
      latheT01Offsets(m);
      for (const n of [3, 5, 7]) m.geom[n] = { x: null, z: null };
    },
    steps: [
      { text: '안전거리(X70·Z30)에서 [터렛 회전]으로 T03 정삭 바이트를 불러오세요.', hint: '조작반 TURRET 버튼 (공구 교환 전 안전거리 필수)', target: 'turret', check: (m) => m.tool === 3, auto: (c) => c.turretTo(3) },
      { text: '[X 1차] Z-12 부근으로 이동 후 X축 ×100으로 외경에 닿게 하세요.', hint: 'Z- 이동 → AXIS X → MPG [-]', target: 'mpg-minus', check: (m) => m.tool === 3 && touched(m, 3, 'OD', 100), auto: async (c) => { await c.go({ x: 56, z: -12 }); c.m.setMult(100); await c.go({ x: 49.49, z: -12 }, { pulses: true }); } },
      { text: '[X 2차] X+ 1칸 후퇴 → Z+로 조금 옮기고 → ×10으로 다시 닿게 하세요.', hint: '기터치 자리를 피해야 정확합니다', target: 'mult-10', check: (m) => touched(m, 3, 'OD', 10), auto: async (c) => { await c.go({ x: 49.7, z: -12 }); c.m.setMult(10); await c.go({ x: 49.7, z: -9 }); await c.go({ x: 49.488, z: -9 }, { pulses: true }); } },
      { text: 'OFS/SET → 형상 G03 행에서 X49.5 [측정]', hint: '커서를 03 행에 두고 입력', target: 'sk-MEASURE', check: (m) => m.geom[3].x !== null, auto: (c) => c.ofs(3, 'X49.5') },
      { text: '[Z] X+로 빼고 단면 앞으로 이동 → Z축 ×100 1차 → ×10 2차로 단면에 닿게 하세요.', hint: '단면은 이미 Z0 기준면입니다', target: 'mpg-minus', check: (m) => touched(m, 3, 'FACE', 10), auto: async (c) => { await c.go({ x: 54, z: -9 }); await c.go({ x: 54, z: 3 }); await c.go({ x: 30, z: 3 }); c.m.setMult(100); c.m.setAxis('Z'); await c.go({ x: 30, z: -0.51 }, { pulses: true }); await c.go({ x: 30, z: -0.2 }); c.m.setMult(10); await c.go({ x: 26, z: -0.2 }); await c.go({ x: 26, z: -0.502 }, { pulses: true }); } },
      { text: 'OFS/SET → 형상 G03 행에서 Z0 [측정]', hint: 'Z 0 → [측정]', target: 'sk-MEASURE', check: (m) => m.geom[3].z !== null, auto: (c) => c.ofs(3, 'Z0') },
      { text: 'T05 홈 바이트도 같은 방법으로 X·Z 보정하세요. (직접 하거나 [이 단계 자동])', hint: '척쪽 날끝 기준 — 폭 4mm', target: 'turret', check: (m) => m.geom[5].x !== null && m.geom[5].z !== null, auto: (c) => autoTouchMeasure(c, 5) },
      { text: 'T07 나사 바이트: X는 외경 2단 터치, Z는 단면 모서리와 V자를 확대경으로 맞춘 뒤 [측정]하세요.', hint: '확대경에서 날끝 V의 꼭지점과 단면 모서리를 일치', target: 'turret', check: (m) => m.geom[7].x !== null && m.geom[7].z !== null, auto: async (c) => { await c.go({ x: 70, z: 30 }); await c.turretTo(7); await c.go({ x: 56, z: -12 }); c.m.setMult(100); c.m.setAxis('X'); await c.go({ x: 49.49, z: -12 }, { pulses: true }); await c.go({ x: 49.7, z: -12 }); c.m.setMult(10); await c.go({ x: 49.7, z: -8 }); await c.go({ x: 49.49, z: -8 }, { pulses: true }); await c.ofs(7, 'X49.5'); await c.go({ x: 52, z: -8 }); await c.go({ x: 52, z: -0.5 }); await c.ofs(7, 'Z0'); await c.go({ x: 70, z: 30 }); } }
    ],
    quiz: { q: 'T03·T05 보정에서 2차 터치를 1차 자리와 다른 곳에서 하는 이유는?', options: ['칩이 쌓여서', '1차 터치로 생긴 미세 흔적 때문에 값이 달라져서', '공구가 뜨거워서', '오버트래블 방지'], answer: 1, explain: '1차 터치로 아주 얇게 깎인 자리는 기준 지름보다 작습니다. 기터치면을 피해야 정확한 값이 나옵니다.' }
  },
  {
    id: 'l-hazard',
    kind: 'hazard',
    title: '사고 체험 — 왜 지켜야 하는가',
    goal: '보정 누락·G00 오입력·척 충돌이 실제로 어떤 결과를 내는지 본다.',
    theory: `
      <p>시험장에서 가장 많이 나는 사고는 <b>보정 누락</b>과 <b>급속이송(G00) 오입력</b>입니다. 실제 장비라면 공구 파손, 척 손상, 소재 이탈로 이어집니다.</p>
      <p>아래 사고 카드를 하나씩 재생해 보고, 원인과 예방 수칙을 확인하세요.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'AUTO', rpm: 0, tool: 1, tipAt: { x: 60, z: 50 } });
      latheT01Offsets(m);
    },
    hazards: ['missingOffset', 'hazard'],
    steps: [
      { text: '사고 카드 ① T01 보정 누락을 재생하세요.', hint: '오른쪽 패널의 사고 카드', target: 'haz-missingOffset', check: (m, f) => f.haz_missingOffset, auto: (c) => c.playHazard('missingOffset') },
      { text: '사고 카드 ② G00 급속 침투 + 척 충돌을 재생하세요.', hint: '오른쪽 패널의 사고 카드', target: 'haz-hazard', check: (m, f) => f.haz_hazard, auto: (c) => c.playHazard('hazard') }
    ],
    quiz: { q: '절삭 이송 구간에 G01 대신 G00을 쓰면?', options: ['가공이 빨라질 뿐 문제없다', '급속으로 소재에 파고들어 공구가 파손된다', '알람 없이 정지한다', '이송 속도 F가 무시될 뿐이다'], answer: 1, explain: 'G00은 절삭 이송이 아니라 최대 속도 위치결정입니다. 소재 안으로 G00을 지령하면 공구가 그대로 박힙니다.' }
  },
  {
    id: 'l-auto',
    kind: 'auto',
    title: '자동 가공과 치수 검측',
    goal: 'G71/G70 황·정삭과 홈 가공을 실행하고 0.001mm 단위로 검측한다.',
    theory: `
      <p>셋업이 끝나면 <b>AUTO</b> 모드에서 프로그램을 실행합니다. 처음에는 <b>SINGLE BLOCK</b>을 켜고 한 블록씩 확인하는 습관을 들입니다.</p>
      <ul><li><b>G71</b> 외경 황삭 사이클 → <b>G70</b> 정삭</li><li>T05 홈 바이트로 4mm 홈</li><li>가공 후 외경·R·홈을 측정해 마모(WEAR) 보정으로 치수를 맞춤</li></ul>
      <p>오른쪽 코드 창에서 값을 바꿔 다시 돌려 볼 수 있습니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'AUTO', rpm: 0, tool: 1, tipAt: { x: 60, z: 50 } });
      latheT01Offsets(m);
      for (const n of [3, 5, 7]) latheToolOffset(m, n);
    },
    steps: [
      { text: 'MODE를 AUTO로 두고 CYCLE START를 눌러 가공하세요. (속도는 아래 이송 배율로 조절)', hint: '초록색 CYCLE START', target: 'cycle-start', check: (m, f) => f.autoDone, auto: (c) => c.runProgram() },
      { text: '[검측] 탭에서 외경·R·홈 치수를 확인하세요.', hint: '오른쪽 패널 [검측]', target: 'tab-measure', check: (m, f) => f.measuredAuto, auto: (c) => c.showMeasure() }
    ],
    quiz: { q: '가공 후 외경이 Ø30.03으로 나왔다(목표 Ø30.00). 다음 조치는?', options: ['형상 보정 X를 -0.03', '마모 보정 X에 -0.03 입력', '프로그램 X값을 29.97로 수정', '그대로 둔다'], answer: 1, explain: '형상은 셋업 기준이므로 그대로 두고, 치수 오차는 마모(WEAR) 보정 X에 -0.03을 넣어 맞춥니다.' }
  }
];

/* ================================================================ */
/*  3축 MCT F400                                                      */
/* ================================================================ */
const MCT = [
  {
    id: 'm-home',
    title: '전원 투입과 원점 복귀',
    goal: '비상정지 해제 후 Z축 → X축 → Y축 순서로 원점 복귀한다.',
    theory: `
      <p>머시닝센터는 <b>Z축을 먼저</b> 올립니다. 공구가 낮게 내려온 상태에서 X·Y를 먼저 움직이면 바이스·소재·클램프를 긁고 지나갑니다.</p>
      <ul><li>E-STOP 해제 → MODE: REF</li><li>Z+ → X+ → Y+</li></ul>`,
    preset(m) {
      m.freshStock();
      m.loadState({ estop: true, alarm: null, mode: 'JOG', rpm: 0, tool: 5, homed: { X: false, Y: false, Z: false }, homeSeq: [], axis: 'X', mult: 100, screen: 'POS', touches: [], presetter: false });
      m.mach = { x: -360, y: -200, z: -260 };
      m.loadState({});
    },
    steps: [
      { text: 'E-STOP 버튼을 눌러 비상정지를 해제하세요.', hint: '빨간 버섯 버튼', target: 'estop', check: (m) => !m.estop, auto: (c) => c.m.releaseEstop() },
      { text: 'MODE를 REF로 바꾸세요.', hint: 'MODE 줄의 REF', target: 'mode-REF', check: (m) => m.mode === 'REF', auto: (c) => c.m.setMode('REF') },
      { text: '축 선택 Z → [+]로 Z축부터 원점 복귀하세요.', hint: 'X를 먼저 누르면 순서 오류 알람', target: 'axis-Z', check: (m) => m.homed.Z, auto: (c) => { c.m.setAxis('Z'); c.m.home('Z'); } },
      { text: 'X축과 Y축도 [+]로 원점 복귀하세요.', hint: 'AXIS X → [+], AXIS Y → [+]', target: 'jog-plus', check: (m) => m.homed.X && m.homed.Y, auto: (c) => { c.m.setAxis('X'); c.m.home('X'); c.m.setAxis('Y'); c.m.home('Y'); } }
    ],
    quiz: { q: '머시닝센터에서 Z축을 먼저 원점 복귀하는 이유는?', options: ['Z축이 가장 무거워서', '공구가 바이스·소재 위를 낮게 지나가지 않도록', 'ATC 때문에', '규칙일 뿐 이유는 없다'], answer: 1, explain: '공구를 먼저 위로 올려야 X·Y 이동 중 충돌이 없습니다.' }
  },
  {
    id: 'm-mdi',
    title: 'MDI 공구 교환과 주축 회전',
    goal: 'T05 M06으로 아큐센터를 장착하고 S1000 M03으로 회전시킨다.',
    theory: `
      <p><b>M06</b>은 자동 공구 교환(ATC)입니다. F400은 공구 교환 시 Z가 원점으로 올라갑니다.</p>
      <p>아큐센터(에지 파인더)는 <b>약 1000rpm</b>으로 회전시켜야 편심 동작을 볼 수 있습니다. 너무 빠르면 파손됩니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'REF', rpm: 0, tool: 1 });
      m.mach = { x: 0, y: 0, z: 0 };
      m.loadState({});
    },
    steps: [
      { text: 'MODE를 MDI로, 키패드 PROG로 MDI 화면을 여세요.', hint: 'MODE MDI → PROG', target: 'mode-MDI', check: (m) => m.mode === 'MDI' && m.screen === 'PROG', auto: (c) => { c.m.setMode('MDI'); c.m.setScreen('PROG'); } },
      { text: 'T05 M06 입력 → EOB → INSERT, 이어서 S1000 M3 입력 → EOB → INSERT', hint: '두 블록을 차례로 INSERT', target: 'key-INSERT', check: (m) => /T0?5\s*M0?6/.test(m.mdiProg) && /S1000\s*M0?3/.test(m.mdiProg), auto: async (c) => { await c.typeKeys('T05M06'); c.m.key('EOB'); c.m.insert(); await c.typeKeys('S1000M3'); c.m.key('EOB'); c.m.insert(); } },
      { text: 'CYCLE START로 실행하세요.', hint: '초록색 CYCLE START', target: 'cycle-start', check: (m) => m.tool === 5 && m.rpm >= 900, auto: (c) => c.cycleStart() }
    ],
    quiz: { q: '아큐센터를 사용할 때 적당한 회전수는?', options: ['0rpm (정지)', '약 1000rpm', '5000rpm 이상', '최고 회전수'], answer: 1, explain: '아큐센터는 보통 500~1000rpm 범위에서 사용합니다. 정지 상태로는 편심이 보이지 않고, 고속은 파손 위험이 있습니다.' }
  },
  {
    id: 'm-x',
    title: '아큐센터로 X 원점 (G54 X)',
    goal: '소재 왼쪽 면에 접근해 어긋나는 순간 멈추고 G54에 X-5. 측정 입력',
    theory: `
      <p>아큐센터는 아래·위 두 토막이 스프링으로 연결되어 있습니다. 회전하면 아래 토막이 흔들리다가(편심), 소재 면에 닿으면 점점 바로 서고, 중심이 면에서 정확히 반지름만큼 떨어진 순간 <b>툭 어긋납니다</b>.</p>
      <p>이 순간 주축 중심은 소재 면에서 반지름 5mm 바깥(왼쪽)에 있습니다. 그래서 <b>X-5.</b> 를 입력하고 [측정]합니다. X0으로 넣으면 원점이 5mm 틀어집니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'HANDLE', rpm: 1000, tool: 5, tipAt: { x: -14, y: 25, z: 12 }, axis: 'Z', mult: 100 });
      m.g54 = { x: 0, y: 0, z: 0 }; m.g54Set = { x: false, y: false, z: false };
    },
    steps: [
      { text: 'Z축 ×100으로 내려 아큐센터 끝이 소재 윗면보다 5mm쯤 아래(Z-3 ~ -8)에 오게 하세요.', hint: '소재 왼쪽 바깥에서 내리므로 닿지 않습니다', target: 'mpg-minus', check: (m) => tip(m).z <= -3 && tip(m).z >= -9 && tip(m).x < -5, auto: (c) => c.go({ x: -14, y: 25, z: -5 }) },
      { text: '축을 X로 바꾸고 (+)로 접근하세요. 흔들림(편심)이 줄어들기 시작하면 멈춥니다.', hint: '확대경에서 아래 토막의 흔들림을 보세요', target: 'axis-X', check: (m) => m.finder.state === 'touching' || m.finder.state === 'kicked', auto: (c) => { c.m.setAxis('X'); return c.go({ x: -5.2, y: 25, z: -5 }, { pulses: true }); } },
      { text: '×10 → ×1로 한 칸씩 이동해 아래 토막이 툭 어긋나는 순간 멈추세요.', hint: '어긋남 = 중심이 면에서 정확히 5mm', target: 'mult-1', check: (m) => m.finder.state === 'kicked' && m.finder.face === 'X', auto: async (c) => { c.m.setMult(10); await c.go({ x: -5.02, y: 25, z: -5 }, { pulses: true }); c.m.setMult(1); await c.go({ x: -5.0, y: 25, z: -5 }, { pulses: true }); } },
      { text: 'OFS/SET → [좌표계] 화면을 여세요.', hint: 'OFS/SET → 소프트키 [좌표계]', target: 'sk-WORK', check: (m) => m.screen === 'OFS' && m.ofsView === 'WORK', auto: (c) => { c.m.setScreen('OFS'); c.m.ofsView = 'WORK'; c.m.emit('change'); } },
      { text: 'G54에 X-5. 입력 → [측정]', hint: 'X - 5 . → [측정]', target: 'sk-MEASURE', check: (m) => m.g54Set.x && near(m.abs().x, tip(m).x, 0.011), auto: (c) => c.ofs(0, 'X-5.') },
      { text: 'Z축 (+)로 소재 위 안전높이(Z10 이상)까지 올리세요.', hint: 'AXIS Z → MPG [+]', target: 'mpg-plus', check: (m) => m.g54Set.x && tip(m).z >= 10, auto: (c) => { c.m.setAxis('Z'); return c.go({ x: c.m.tip().x, y: 25, z: 12 }); } }
    ],
    quiz: { q: 'Ø10 아큐센터로 왼쪽 면을 찾았을 때 G54 X에 입력하는 값은?', options: ['X0.', 'X5.', 'X-5.', 'X-10.'], answer: 2, explain: '주축 중심이 면보다 반지름 5mm 왼쪽(-)에 있으므로 X-5.를 측정 입력합니다.' }
  },
  {
    id: 'm-y',
    title: '아큐센터로 Y 원점 (G54 Y)',
    goal: '소재 앞면에서 같은 방법으로 Y-5. 측정 입력',
    theory: `<p>X와 같은 원리입니다. 앞면(작업자 쪽)에서 Y+ 방향으로 접근하고, 어긋나는 순간 <b>Y-5.</b> [측정]. 끝나면 Z를 안전높이로 올립니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'HANDLE', rpm: 1000, tool: 5, tipAt: { x: 25, y: -14, z: 12 }, axis: 'Z', mult: 100 });
      m.g54Set = { x: true, y: false, z: false };
      m.g54 = { x: -420, y: 0, z: 0 };
    },
    steps: [
      { text: 'Z축을 내려 Z-3 ~ -8 높이에 두세요.', hint: '앞면 바깥에서 내립니다', target: 'mpg-minus', check: (m) => tip(m).z <= -3 && tip(m).z >= -9 && tip(m).y < -5, auto: (c) => c.go({ x: 25, y: -14, z: -5 }) },
      { text: '축 Y → (+)로 앞면에 접근, 흔들림이 줄면 멈추세요.', hint: '확대경 확인', target: 'axis-Y', check: (m) => m.finder.state === 'touching' || m.finder.state === 'kicked', auto: (c) => { c.m.setAxis('Y'); return c.go({ x: 25, y: -5.2, z: -5 }, { pulses: true }); } },
      { text: '×10 → ×1로 어긋나는 순간까지 접근하세요.', hint: '툭 어긋나면 멈춤', target: 'mult-1', check: (m) => m.finder.state === 'kicked' && m.finder.face === 'Y', auto: async (c) => { c.m.setMult(10); await c.go({ x: 25, y: -5.02, z: -5 }, { pulses: true }); c.m.setMult(1); await c.go({ x: 25, y: -5.0, z: -5 }, { pulses: true }); } },
      { text: 'OFS/SET [좌표계]에서 Y-5. [측정]', hint: 'Y - 5 . → [측정]', target: 'sk-MEASURE', check: (m) => m.g54Set.y && near(m.abs().y, tip(m).y, 0.011), auto: async (c) => { c.m.setScreen('OFS'); c.m.ofsView = 'WORK'; await c.ofs(0, 'Y-5.'); } },
      { text: 'Z+로 안전높이까지 올리고 주축을 정지하세요 (SPINDLE STOP).', hint: 'Z10 이상 → STOP', target: 'spindle-stop', check: (m) => m.g54Set.y && tip(m).z >= 10 && m.rpm === 0, auto: async (c) => { c.m.setAxis('Z'); await c.go({ x: 25, y: c.m.tip().y, z: 12 }); c.m.rpm = 0; c.m.emit('change'); } }
    ],
    quiz: { q: 'Y 원점을 찾을 때 아큐센터가 접근하는 방향은?', options: ['위에서 아래로(Z-)', '앞면 쪽에서 Y+ 방향', '오른쪽에서 X- 방향', '뒤쪽에서 Y- 방향'], answer: 1, explain: '좌측 하단(앞쪽)을 X0 Y0으로 잡으므로 앞면에서 Y+ 방향으로 접근합니다.' }
  },
  {
    id: 'm-z',
    title: '하이트프리세터로 Z 원점 (G54 Z50.)',
    goal: 'T01 기준 공구로 50mm 프리세터 다이얼을 0에 맞추고 G54 Z50. 측정',
    theory: `
      <p>하이트프리세터는 높이 <b>50.00mm</b> 기준 블록입니다. 공구로 위를 눌러 다이얼 바늘이 <b>0</b>을 가리키면 날끝이 소재 윗면에서 정확히 50mm 위에 있습니다.</p>
      <p>그래서 G54 Z에 <b>Z50.</b>을 [측정] 입력합니다. 이 공구(T01)가 길이 보정의 기준 공구(H01 = 0)가 됩니다.</p>
      <p>주축은 반드시 <b>정지</b> 상태에서 누릅니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'HANDLE', rpm: 0, tool: 1, tipAt: { x: 25, y: 25, z: 70 }, axis: 'Z', mult: 100 });
      m.g54 = { x: -420, y: -230, z: 0 }; m.g54Set = { x: true, y: true, z: false };
    },
    steps: [
      { text: '화면 위 [프리세터 놓기]로 하이트프리세터를 소재 윗면 중앙에 올려놓으세요.', hint: '공구는 소재 중앙 위에 있습니다', target: 'tool-presetter', check: (m) => m.presetter, auto: (c) => c.m.setPresetter(true) },
      { text: 'Z축 ×100으로 천천히 내려 다이얼 바늘이 움직이기 시작할 때까지 누르세요.', hint: '오른쪽 아래 다이얼 표시를 보세요', target: 'mpg-minus', check: (m) => m.presetterDial !== null && m.presetterDial > -0.95, auto: (c) => c.go({ x: 25, y: 25, z: 50.3 }, { pulses: true }) },
      { text: '×10 → ×1로 다이얼을 0.00에 정확히 맞추세요.', hint: '지나치면 (+)로 되돌림', target: 'mult-10', check: (m) => m.presetterDial !== null && Math.abs(m.presetterDial) <= 0.005, auto: async (c) => { c.m.setMult(10); await c.go({ x: 25, y: 25, z: 50.0 }, { pulses: true }); } },
      { text: 'OFS/SET [좌표계]에서 Z50. 입력 → [측정]', hint: 'Z 5 0 . → [측정]', target: 'sk-MEASURE', check: (m) => m.g54Set.z && near(m.abs().z, 50, 0.01), auto: async (c) => { c.m.setScreen('OFS'); c.m.ofsView = 'WORK'; await c.ofs(0, 'Z50.'); } },
      { text: 'Z+로 올려 공구를 프리세터에서 떼세요 (Z60 이상).', hint: 'AXIS Z → MPG [+]', target: 'mpg-plus', check: (m) => m.g54Set.z && tip(m).z >= 60, auto: (c) => c.go({ x: 25, y: 25, z: 62 }) }
    ],
    quiz: { q: '프리세터 다이얼이 0일 때 기준 공구 날끝의 높이는?', options: ['소재 윗면(Z0)', '소재 윗면 위 50mm', '테이블 윗면 위 50mm', '기계 원점'], answer: 1, explain: '프리세터 높이 50mm만큼 위이므로 Z50.으로 측정 입력합니다.' }
  },
  {
    id: 'm-h',
    title: '공구 길이 보정 H (-50. +입력)',
    goal: 'T03 드릴을 프리세터 0에 맞추고 H03 = 현재 Z - 50',
    theory: `
      <p>공구마다 길이가 다릅니다. 기준 공구(T01)보다 긴 만큼(또는 짧은 만큼)을 <b>H 번호</b>에 저장하고 <code>G43 H03</code>으로 불러 씁니다.</p>
      <ol><li>T03을 프리세터 다이얼 0에 맞춤</li><li>POS 절대 Z값(예: 60.000)을 확인 → OFS [보정] H03에 그 값을 [입력]</li><li><b>-50.</b> 입력 → <b>[+입력]</b> → H03 = 10.000</li></ol>
      <p>-50 을 빠뜨리면 공구가 50mm 더 내려가 충돌합니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'HANDLE', rpm: 0, tool: 3, tipAt: { x: 25, y: 25, z: 72 }, axis: 'Z', mult: 100 });
      m.g54Set = { x: true, y: true, z: true };
      m.g54 = { x: -420, y: -230, z: -400 + 75 + 0 };
      m.H = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; m.hSet = { 1: true };
      m.setPresetter(true);
    },
    steps: [
      { text: 'T03 드릴로 프리세터를 눌러 다이얼을 0.00에 맞추세요.', hint: '×100 → ×10 → ×1', target: 'mpg-minus', check: (m) => m.tool === 3 && m.presetterDial !== null && Math.abs(m.presetterDial) <= 0.005, auto: async (c) => { await c.go({ x: 25, y: 25, z: 50.3 }, { pulses: true }); c.m.setMult(10); await c.go({ x: 25, y: 25, z: 50 }, { pulses: true }); } },
      { text: 'OFS/SET → [보정] 화면에서 H 열의 003 행을 선택하세요.', hint: '표의 003 / H 칸 클릭', target: 'fn-OFS', check: (m) => m.screen === 'OFS' && m.ofsView === 'TOOL' && m.ofsCursor === 3 && (m.ofsCol || 'H') === 'H', auto: (c) => { c.m.setScreen('OFS'); c.m.ofsView = 'TOOL'; c.m.ofsCursor = 3; c.m.ofsCol = 'H'; c.m.emit('change'); } },
      { text: 'POS 절대좌표 Z값을 그대로 입력 → [입력]', hint: '화면 아래 "ABS Z" 값을 참고', target: 'sk-INPUT', check: (m) => m.hSet[3] && near(m.H[3], 50 + m.toolLen(3) - m.toolLen(1), 0.011), auto: async (c) => { const z = c.m.abs().z.toFixed(3); await c.typeKeys(z); c.m.inputValue(false); } },
      { text: '-50. 입력 → [+입력] 으로 H03 = 현재 Z - 50 을 만드세요.', hint: '- 5 0 . → [+입력]', target: 'sk-PLUS', check: (m) => near(m.H[3], m.toolLen(3) - m.toolLen(1), 0.011), auto: async (c) => { await c.typeKeys('-50.'); c.m.inputValue(true); } },
      { text: 'T02 센터드릴 · T04 탭도 같은 방법으로 H를 넣으세요. (직접 하거나 [이 단계 자동])', hint: 'MDI T02 M06 → 프리세터 0 → H02', target: 'key-INSERT', check: (m) => near(m.H[2], m.toolLen(2) - m.toolLen(1), 0.011) && near(m.H[4], m.toolLen(4) - m.toolLen(1), 0.011), auto: async (c) => { for (const n of [2, 4]) { c.m.tool = n; c.m.mach = c.m.machFromTip({ x: 25, y: 25, z: 62 }, n); c.m.emit('move'); await c.go({ x: 25, y: 25, z: 50 }); c.m.H[n] = +(c.m.toolLen(n) - c.m.toolLen(1)).toFixed(3); c.m.hSet[n] = true; c.m.emit('change'); await c.wait(300); await c.go({ x: 25, y: 25, z: 62 }); } } }
    ],
    quiz: { q: 'T03을 프리세터 0에 맞췄을 때 절대 Z가 60.000이었다. H03은?', options: ['60.000', '-60.000', '10.000', '-10.000'], answer: 2, explain: '60.000 - 50 = 10.000. 기준 공구보다 10mm 긴 공구입니다.' }
  },
  {
    id: 'm-verify',
    title: '프리세터 제거 · 10mm 게이지 검증',
    goal: '프리세터를 치우고 G43 H03 Z10.으로 이동해 10mm 블록이 꼭 맞는지 확인',
    theory: `
      <p>보정이 끝나면 반드시 <b>프리세터를 치웁니다</b>. 프리세터를 둔 채 가공을 시작하는 것이 MCT 실기 최다 사고입니다.</p>
      <p>검증: <code>G00 G90 G54 G43 H03 Z10.</code> 으로 날끝을 소재 위 10mm에 두고 10mm 게이지 블록이 <b>살짝 스치며</b> 들어가면 정상입니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'HANDLE', rpm: 0, tool: 3, tipAt: { x: 25, y: 25, z: 62 }, axis: 'Z', mult: 100 });
      m.g54Set = { x: true, y: true, z: true };
      m.g54 = { x: -420, y: -230, z: -325 };
      for (const n of [1, 2, 3, 4, 5]) { m.H[n] = +(m.toolLen(n) - m.toolLen(1)).toFixed(3); m.hSet[n] = true; }
      m.setPresetter(true);
    },
    steps: [
      { text: '화면 위 [프리세터 치우기]로 하이트프리세터를 내려놓으세요.', hint: '가장 많이 잊는 단계', target: 'tool-presetter', check: (m) => !m.presetter, auto: (c) => c.m.setPresetter(false) },
      { text: 'MDI에서 G00 G90 G54 G43 H03 Z10. 입력 → INSERT → CYCLE START', hint: 'MODE MDI → PROG → 입력', target: 'cycle-start', check: (m) => m.g43 === 3 && near(m.abs().z, 10, 0.01), auto: async (c) => { c.m.setMode('MDI'); c.m.setScreen('PROG'); await c.typeKeys('G00G90G54G43H03Z10.'); c.m.key('EOB'); c.m.insert(); await c.cycleStart(); } },
      { text: '화면 위 [게이지 블록]을 눌러 10mm 블록을 날끝 아래로 밀어 넣어 보세요.', hint: '꼭 맞게 들어가면 H03이 정확합니다', target: 'tool-gauge', check: (m, f) => f.gaugePass, auto: (c) => c.gauge() }
    ],
    quiz: { q: 'G43 H03 Z10.에서 10mm 블록이 들어가지 않는다. 가장 먼저 의심할 것은?', options: ['주축 회전수', 'H03 값(또는 부호)', 'G54 X값', '이송 속도'], answer: 1, explain: '높이 문제이므로 공구 길이 보정 H03 값과 부호, 그리고 G54 Z를 먼저 확인합니다.' }
  },
  {
    id: 'm-hazard',
    kind: 'hazard',
    title: '사고 체험 — 프리세터 · H 누락',
    goal: 'MCT 최다 사고 두 가지를 재생하고 원인을 이해한다.',
    theory: `<p>프리세터 미제거(HAZ-08)와 G43 H 누락(HAZ-07)은 순식간에 공구와 홀더를 부숩니다. 카드를 재생해 보고 예방 수칙을 확인하세요.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'AUTO', rpm: 0, tool: 1, tipAt: { x: 25, y: 25, z: 100 } });
    },
    hazards: ['presetterCrash', 'missingH'],
    steps: [
      { text: '사고 카드 ① 프리세터 미제거를 재생하세요.', hint: '오른쪽 패널의 사고 카드', target: 'haz-presetterCrash', check: (m, f) => f.haz_presetterCrash, auto: (c) => c.playHazard('presetterCrash') },
      { text: '사고 카드 ② G43 H 누락 + 바이스 충돌을 재생하세요.', hint: '오른쪽 패널의 사고 카드', target: 'haz-missingH', check: (m, f) => f.haz_missingH, auto: (c) => c.playHazard('missingH') }
    ],
    quiz: { q: 'CYCLE START 직전 반드시 확인할 것으로 가장 알맞은 것은?', options: ['조명 밝기', '프리세터·게이지 등 소재 위 물건 제거와 G43 H 확인', '쿨런트 색', '프로그램 번호'], answer: 1, explain: '소재 위 측정 도구 제거와 길이 보정 지령 확인이 기본 안전 점검입니다.' }
  },
  {
    id: 'm-auto',
    kind: 'auto',
    title: '자동 가공과 치수 검측',
    goal: '포켓(T01)과 G83 펙 드릴(T03)을 가공하고 깊이·폭을 검측한다.',
    theory: `
      <p><b>G83</b> 펙 드릴은 Q값(5mm)만큼 뚫고 빠졌다가 다시 들어가며 칩을 배출합니다. 깊은 구멍에서 드릴 부러짐을 막습니다.</p>
      <p>포켓은 엔드밀로 Z-6까지 내려 사각 경로를 돕니다. 오른쪽 코드 창에서 값을 바꿔 다시 실행해 볼 수 있습니다.</p>`,
    preset(m) {
      m.freshStock();
      base(m, { mode: 'AUTO', rpm: 0, tool: 1, tipAt: { x: 0, y: 0, z: 100 } });
      m.g54Set = { x: true, y: true, z: true };
      m.g54 = { x: -420, y: -230, z: -325 };
      for (const n of [1, 2, 3, 4, 5]) { m.H[n] = +(m.toolLen(n) - m.toolLen(1)).toFixed(3); m.hSet[n] = true; }
    },
    steps: [
      { text: 'AUTO 모드에서 CYCLE START를 눌러 가공하세요.', hint: '초록색 CYCLE START', target: 'cycle-start', check: (m, f) => f.autoDone, auto: (c) => c.runProgram() },
      { text: '[검측] 탭에서 포켓 깊이·폭과 홀 깊이를 확인하세요.', hint: '오른쪽 패널 [검측]', target: 'tab-measure', check: (m, f) => f.measuredAuto, auto: (c) => c.showMeasure() }
    ],
    quiz: { q: 'G83 X25. Y25. Z-15. R3. Q5. 에서 Q5.의 의미는?', options: ['구멍 깊이 5mm', '1회 절입량 5mm', 'R점 높이 5mm', '드웰 5초'], answer: 1, explain: 'Q는 펙 드릴의 1회 절입량입니다. 5mm씩 뚫고 빠지며 칩을 배출합니다.' }
  }
];

export const CURRICULUM = { 'wia-skt160lc': LATHE, 'wia-f400': MCT };
