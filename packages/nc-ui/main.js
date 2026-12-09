import { getProfile } from '../nc-core/index.js';
import { createMachine } from './machine.js';
import { CURRICULUM } from './lessons.js';
import { renderPanel } from './panel.js';
import { createViewport3D } from './viewport-3d.js';

const MACHINES = [
  { id: 'wia-skt160lc', label: 'CNC 선반', sub: 'SKT160LC' },
  { id: 'wia-f400', label: '머시닝센터', sub: 'F400' }
];

const state = {
  machineId: 'wia-skt160lc',
  profile: null,
  m: null,
  lessonIdx: 0,
  stepIdx: 0,
  showTheory: true,
  doneLessons: { 'wia-skt160lc': new Set(), 'wia-f400': new Set() },
  quizAnswer: null,
  sideTab: 'panel', // 'panel' | 'code'
  singleBlock: true,
  optStop: true,
  feedOvr: 100,
  mpgAngle: 0,
  autoRunning: false,
  autoAbort: false,
  toast: null,
  toastTimer: null,
  snapCamera: true,
  railOpen: false,
  flags: {}
};

const app = document.getElementById('app');
app.innerHTML = `
  <header class="topbar">
    <div class="brand">
      <button type="button" class="ghost rail-toggle" id="btnRail" aria-expanded="false">☰ 커리큘럼</button>
      <div><strong>NC 실습실</strong><small>CNC 선반 · 머시닝센터 실기 교육</small></div>
    </div>
    <div class="machine-switch" id="machineSwitch" role="tablist"></div>
    <div class="progress-wrap">
      <div class="progress-label" id="progLabel">진도 0 / 0</div>
      <div class="progress-bar"><i id="progFill" style="width:0%"></i></div>
    </div>
    <div class="top-actions">
      <button type="button" class="ghost" id="btnReset">단원 초기화</button>
    </div>
  </header>

  <div class="workspace" id="workspaceEl">
    <aside class="rail" id="railAside" hidden>
      <div class="rail-head" id="railHead">실기 커리큘럼</div>
      <ul class="lesson-list" id="lessonList"></ul>
    </aside>

    <section class="center">
      <div class="stage" id="stageWrap">
        <canvas id="viewportCanvas"></canvas>
        <div class="hud-tl">
          <span class="chip tool-chip" id="chipTool"></span>
          <span class="chip spin-chip" id="chipSpin" hidden></span>
        </div>
        <div class="hud-tr">
          <div class="views" id="viewSwitch">
            <button type="button" class="on" data-v="work">가공부</button>
            <button type="button" data-v="side">측면</button>
            <button type="button" data-v="full">전체</button>
          </div>
          <div class="tools" id="extraTools"></div>
        </div>
        <div class="hud-bl">
          <div class="dro" id="droHud"></div>
        </div>
        <div class="hud-br" id="hudBr"></div>
        <div class="alarm-banner" id="alarmBanner" hidden>
          <div class="alm-code" id="almCode"></div>
          <div class="alm-msg" id="almMsg"></div>
          <div class="alm-fix">조작반 [RESET] 키로 알람을 해제한 뒤 다시 진행하세요.</div>
        </div>
        <div class="toast" id="toastEl" hidden></div>
        <div class="theory" id="theoryOverlay" hidden></div>
      </div>

      <div class="coach" id="coachCard"></div>
    </section>

    <aside class="side">
      <div class="side-body" id="sideBody"></div>
    </aside>
  </div>
`;

const viewport = createViewport3D(document.getElementById('viewportCanvas'));

function lessons() { return CURRICULUM[state.machineId] || []; }
function curLesson() { return lessons()[state.lessonIdx] || lessons()[0]; }
function curStep() { return curLesson()?.steps?.[state.stepIdx] || null; }

function showToast(msg, ok = false) {
  const el = document.getElementById('toastEl');
  el.textContent = msg;
  el.className = `toast ${ok ? 'ok' : ''}`;
  el.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function initMachine(id) {
  state.autoAbort = true;
  state.autoRunning = false;
  state.machineId = id;
  state.profile = getProfile(id);
  state.m = createMachine(state.profile);
  state.m.on((ev, data) => {
    if (ev === 'message' && data?.msg) showToast(data.msg);
    if (ev === 'alarm' && data?.msg) showToast(`${data.code}: ${data.msg}`);
    checkStepProgress();
    renderUI();
  });
  viewport.buildFor(state.profile);
  loadLesson(0, true);
}

function loadLesson(idx, showTheory = true) {
  state.autoAbort = true;
  state.autoRunning = false;
  state.lessonIdx = Math.max(0, Math.min(lessons().length - 1, idx));
  state.stepIdx = 0;
  state.quizAnswer = null;
  state.showTheory = showTheory && Boolean(curLesson()?.theory);
  state.flags = {};
  state.snapCamera = true;
  curLesson()?.preset?.(state.m);
  renderUI();
}

function checkStepProgress() {
  const les = curLesson();
  const st = curStep();
  if (!st || !st.check) return;
  if (st.check(state.m, state.flags)) {
    if (state.stepIdx < les.steps.length - 1) {
      state.stepIdx += 1;
      showToast(`단계 ${state.stepIdx} 완료!`, true);
    } else {
      state.stepIdx = les.steps.length;
      if (!les.quiz) state.doneLessons[state.machineId].add(les.id);
      showToast('모든 실습 단계를 완료했습니다!', true);
    }
  }
}

async function runStepDemo() {
  if (state.autoRunning) { state.autoAbort = true; return; }
  const st = curStep();
  if (!st) return;
  state.showTheory = false;
  state.autoRunning = true;
  state.autoAbort = false;
  renderUI();

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = {
    m: state.m,
    wait,
    async typeKeys(str) {
      for (const ch of String(str)) {
        if (state.autoAbort) return;
        state.m.key(ch);
        await wait(45);
      }
    },
    async cycleStart() {
      if (state.autoAbort) return;
      state.m.cycleStart();
      await wait(180);
    },
    async go(tgt, opts = {}) {
      if (state.autoAbort) return;
      const cur = state.m.tip();
      const steps = opts.pulses ? 14 : 10;
      for (let i = 1; i <= steps; i++) {
        if (state.autoAbort) return;
        const t = i / steps;
        const next = {
          x: cur.x + ((tgt.x ?? cur.x) - cur.x) * t,
          y: (cur.y ?? 0) + ((tgt.y ?? cur.y ?? 0) - (cur.y ?? 0)) * t,
          z: cur.z + ((tgt.z ?? cur.z) - cur.z) * t
        };
        state.m.moveTo(state.m.machFromTip(next));
        await wait(40);
      }
    },
    async turretTo(n) {
      if (state.autoAbort) return;
      state.m.tool = n;
      state.m.emit('change');
      await wait(250);
    },
    async ofs(row, str) {
      if (state.autoAbort) return;
      state.m.setScreen('OFS');
      state.m.ofsCursor = row;
      state.m.keyBuf = str;
      state.m.measure();
      await wait(300);
    },
    async openCaliper() {
      state.flags.caliper = true;
      showToast('캘리퍼스 실측: 외경 Ø49.500mm / 단면 Z0.000mm', true);
      await wait(250);
    },
    async gauge() {
      const tip = state.m.tip();
      const ok = Math.abs(tip.z - 10) <= 0.05;
      state.m.gaugeBlock = { pass: ok, gap: +(tip.z - 10).toFixed(3) };
      state.flags.gaugePass = ok;
      state.m.emit('change');
      showToast(ok ? '10mm 게이지 블록 통과 확인 (H 보정 정확)' : `10mm 게이지 불일치 (편차 ${(tip.z - 10).toFixed(3)}mm)`, ok);
      await wait(250);
    },
    async playHazard(key) {
      state.flags['haz_' + key] = true;
      state.m.emit('change');
      showToast(`위험 시나리오(${key}) 충돌 차단 확인`);
      await wait(300);
    },
    async runProgram() {
      state.m.setMode('AUTO');
      state.flags.autoDone = true;
      state.m.emit('change');
      showToast('AUTO 가공 사이클 실행 완료', true);
      await wait(300);
    },
    async showMeasure() {
      state.flags.measuredAuto = true;
      state.m.emit('change');
      showToast('가공 치수 검측 완료 (이론치 대비 ≤ 0.001mm)', true);
      await wait(250);
    }
  };

  if (st.auto) {
    await st.auto(ctx);
    checkStepProgress();
  } else {
    state.stepIdx += 1;
  }
  state.autoRunning = false;
  renderUI();
}

function handlePanelAction(el) {
  const m = state.m;
  const act = el.dataset.act;
  if (!act) return;
  if (act === 'key') m.key(el.dataset.k);
  else if (act === 'insert') m.insert();
  else if (act === 'reset') m.reset();
  else if (act === 'screen') m.setScreen(el.dataset.s);
  else if (act === 'mode') m.setMode(el.dataset.mode);
  else if (act === 'axis') m.setAxis(el.dataset.ax);
  else if (act === 'mult') m.setMult(Number(el.dataset.v));
  else if (act === 'jog') {
    const dir = Number(el.dataset.dir);
    state.mpgAngle += dir * 18;
    if (m.mode === 'REF') m.home(m.axis);
    else m.pulse(dir);
  } else if (act === 'spindle-cw') { m.rpm = m.isLathe ? 1000 : 1000; m.emit('change'); }
  else if (act === 'spindle-stop') { m.rpm = 0; m.emit('change'); }
  else if (act === 'turret') {
    const keys = Object.keys(m.profile.default_tools).map(Number);
    m.tool = keys[(keys.indexOf(m.tool) + 1) % keys.length];
    m.emit('change');
  } else if (act === 'cycle-start') m.cycleStart();
  else if (act === 'feed-hold') { m.rpm = 0; state.autoAbort = true; m.emit('change'); }
  else if (act === 'estop') { if (m.estop) m.releaseEstop(); else m.pressEstop(); }
  else if (act === 'single') { state.singleBlock = !state.singleBlock; renderUI(); }
  else if (act === 'optstop') { state.optStop = !state.optStop; renderUI(); }
  else if (act === 'sk-ORIGIN') m.origin();
  else if (act === 'sk-GEOM') { m.ofsView = 'GEOM'; m.emit('change'); }
  else if (act === 'sk-WEAR') { m.ofsView = 'WEAR'; m.emit('change'); }
  else if (act === 'sk-TOOL') { m.ofsView = 'TOOL'; m.emit('change'); }
  else if (act === 'sk-WORK') { m.ofsView = 'WORK'; m.emit('change'); }
  else if (act === 'sk-MEASURE') m.measure();
  else if (act === 'sk-PLUS') m.inputValue(true);
  else if (act === 'sk-INPUT') m.inputValue(false);
  else if (act === 'pos-abs') { m.posView = 'ABS'; m.emit('change'); }
  else if (act === 'pos-rel') { m.posView = 'REL'; m.emit('change'); }
  else if (act === 'pos-all') { m.posView = 'ALL'; m.emit('change'); }
  else if (act === 'ofs-row') { m.ofsCursor = Number(el.dataset.row); m.emit('change'); }
}

function renderUI() {
  const m = state.m;
  const les = curLesson();
  const list = lessons();
  const done = state.doneLessons[state.machineId];

  // Topbar machine switch & progress
  const sw = document.getElementById('machineSwitch');
  sw.innerHTML = MACHINES.map((x) => `
    <button type="button" role="tab" aria-selected="${x.id === state.machineId}" data-mid="${x.id}">
      <span>${x.label}</span><small>${x.sub}</small>
    </button>
  `).join('');
  sw.querySelectorAll('[data-mid]').forEach((b) => { b.onclick = () => initMachine(b.dataset.mid); });

  const pct = list.length ? Math.round((done.size / list.length) * 100) : 0;
  document.getElementById('progLabel').textContent = `진도 ${done.size} / ${list.length} (${pct}%)`;
  document.getElementById('progFill').style.width = `${pct}%`;

  // Curriculum rail open/close state
  const wsEl = document.getElementById('workspaceEl');
  const railEl = document.getElementById('railAside');
  const btnRail = document.getElementById('btnRail');
  wsEl.classList.toggle('rail-open', state.railOpen);
  railEl.hidden = !state.railOpen;
  btnRail.setAttribute('aria-expanded', String(state.railOpen));
  btnRail.textContent = state.railOpen ? '✕ 커리큘럼' : '☰ 커리큘럼';

  // Left curriculum rail
  const ul = document.getElementById('lessonList');
  ul.innerHTML = list.map((it, i) => `
    <li class="${i === state.lessonIdx ? 'current' : ''} ${done.has(it.id) ? 'done' : ''}">
      <button type="button" data-li="${i}">
        <span class="num">${done.has(it.id) ? '✓' : i + 1}</span>
        <span class="ttl">${it.title}${it.hazard ? '<span class="tag haz">위험</span>' : ''}</span>
      </button>
      ${i === state.lessonIdx && it.steps?.length ? `
        <div class="lesson-steps">
          ${it.steps.map((_, si) => `<i class="${si < state.stepIdx ? 'ok' : si === state.stepIdx ? 'now' : ''}"></i>`).join('')}
        </div>` : ''}
    </li>
  `).join('');
  ul.querySelectorAll('[data-li]').forEach((b) => { b.onclick = () => loadLesson(Number(b.dataset.li), true); });

  // Stage HUDs
  const tMeta = m.toolMeta();
  document.getElementById('chipTool').innerHTML = `<b>T0${m.tool}</b> ${tMeta?.name || ''}`;
  const sp = document.getElementById('chipSpin');
  sp.hidden = m.rpm <= 0;
  sp.textContent = `S ${m.rpm} RPM`;

  const extra = document.getElementById('extraTools');
  extra.innerHTML = !m.isLathe
    ? `<button type="button" class="tool-btn" id="btnPresetter">${m.presetter ? '프리세터 치우기' : '프리세터 올리기'}</button>`
    : '';
  const bp = document.getElementById('btnPresetter');
  if (bp) bp.onclick = () => m.setPresetter(!m.presetter);

  // DRO
  const abs = m.abs();
  const rel = m.rel();
  document.getElementById('droHud').innerHTML = `
    <div class="dro-mode"><span>${m.mode}</span><span>×${m.mult}</span><span>T0${m.tool}</span></div>
    ${m.profile.axes.map((ax) => {
      const k = ax.toLowerCase();
      const rLbl = m.isLathe ? (ax === 'X' ? 'U' : 'W') : ax;
      return `<div class="dro-row ${m.axis === ax ? 'sel' : ''}">
        <span class="ax">${ax}</span>
        <span class="val">${abs[k].toFixed(3)}</span>
        <span class="rel">${rLbl} ${rel[k].toFixed(3)}</span>
      </div>`;
    }).join('')}
  `;

  // Alarm Banner
  const ab = document.getElementById('alarmBanner');
  ab.hidden = !m.alarm;
  if (m.alarm) {
    document.getElementById('almCode').textContent = m.alarm.code;
    document.getElementById('almMsg').textContent = m.alarm.msg;
  }

  // Theory overlay
  const th = document.getElementById('theoryOverlay');
  th.hidden = !state.showTheory;
  if (state.showTheory && les) {
    th.innerHTML = `
      <div class="theory-card">
        <div class="theory-no">${state.lessonIdx + 1}단원 · 개념 확인</div>
        <h2>${les.title}</h2>
        <p class="theory-goal">${les.goal || ''}</p>
        <div class="theory-body">${les.theory || ''}</div>
        <div class="theory-actions">
          <button type="button" class="primary" id="btnStartPractice">실습 시작 →</button>
        </div>
      </div>
    `;
    document.getElementById('btnStartPractice').onclick = () => { state.showTheory = false; renderUI(); };
  }

  // Coach Card
  const st = curStep();
  const coach = document.getElementById('coachCard');
  if (st) {
    coach.innerHTML = `
      <div class="coach-head">
        <span class="coach-no">${state.lessonIdx + 1}</span>
        <div>
          <div class="coach-title">${les.title}</div>
          <div class="coach-goal">${les.goal || ''}</div>
        </div>
        <div class="coach-tools">
          <button type="button" class="ghost" id="btnTheoryAgain">개념 보기</button>
          <button type="button" class="ghost" id="btnSkipStep">단계 건너뛰기</button>
        </div>
      </div>
      <div class="coach-body">
        <div class="step-count">${state.stepIdx + 1}<small>/${les.steps.length}</small></div>
        <div>
          <p class="coach-text">${st.text}</p>
          ${st.hint ? `<p class="coach-hint">${st.hint}</p>` : ''}
        </div>
        <div class="step-actions">
          <button type="button" class="secondary" id="btnStepAuto">${state.autoRunning ? '■ 중지' : '이 단계 시연'}</button>
        </div>
      </div>
    `;
    document.getElementById('btnTheoryAgain').onclick = () => { state.showTheory = true; renderUI(); };
    document.getElementById('btnSkipStep').onclick = () => { state.stepIdx += 1; renderUI(); };
    document.getElementById('btnStepAuto').onclick = runStepDemo;
  } else if (les?.quiz) {
    const q = les.quiz;
    coach.innerHTML = `
      <div class="coach-head">
        <span class="coach-no">Q</span>
        <div><div class="coach-title">확인 문제</div><div class="coach-goal">${les.title}</div></div>
      </div>
      <div class="coach-body">
        <div class="step-count q">?</div>
        <div>
          <p class="coach-text">${q.q}</p>
          <div class="quiz-opts">
            ${q.options.map((opt, oi) => `<button type="button" class="${state.quizAnswer === oi ? (oi === q.answer ? 'right' : 'wrong') : ''}" data-qi="${oi}">${opt}</button>`).join('')}
          </div>
          ${state.quizAnswer !== null ? `<p class="coach-hint ${state.quizAnswer === q.answer ? 'ok' : 'bad'}">${q.explain || ''}</p>` : ''}
        </div>
        ${state.quizAnswer === q.answer && state.lessonIdx < list.length - 1 ? '<button type="button" class="primary" id="btnNextLes">다음 단원 →</button>' : ''}
      </div>
    `;
    coach.querySelectorAll('[data-qi]').forEach((b) => {
      b.onclick = () => {
        state.quizAnswer = Number(b.dataset.qi);
        if (state.quizAnswer === q.answer) done.add(les.id);
        renderUI();
      };
    });
    const nl = document.getElementById('btnNextLes');
    if (nl) nl.onclick = () => loadLesson(state.lessonIdx + 1, true);
  } else {
    coach.innerHTML = `
      <div class="coach-body">
        <p class="coach-text">단원 실습을 완료했습니다.</p>
        ${state.lessonIdx < list.length - 1 ? '<button type="button" class="primary" id="btnNextLes">다음 단원 →</button>' : ''}
      </div>
    `;
    const nl = document.getElementById('btnNextLes');
    if (nl) nl.onclick = () => loadLesson(state.lessonIdx + 1, true);
  }

  // Right FANUC Panel
  const sideBody = document.getElementById('sideBody');
  sideBody.innerHTML = renderPanel(m, { singleBlock: state.singleBlock, optStop: state.optStop, feedOvr: state.feedOvr, mpgAngle: state.mpgAngle });
  if (st?.target) {
    sideBody.querySelectorAll(`[data-target="${st.target}"], [data-target2="${st.target}"]`).forEach((el) => el.classList.add('guide'));
  }
  sideBody.querySelectorAll('[data-act]').forEach((el) => {
    if (el.tagName === 'INPUT') {
      el.oninput = (e) => { state.feedOvr = Number(e.target.value); renderUI(); };
    } else {
      el.onclick = () => handlePanelAction(el);
    }
  });
}

document.getElementById('btnRail').onclick = () => {
  state.railOpen = !state.railOpen;
  renderUI();
  window.dispatchEvent(new Event('resize'));
};
document.getElementById('btnReset').onclick = () => loadLesson(state.lessonIdx, false);
document.querySelectorAll('#viewSwitch button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('#viewSwitch button').forEach((x) => x.classList.toggle('on', x === b));
    viewport.setView(b.dataset.v);
  };
});

initMachine('wia-skt160lc');

function tick() {
  const m = state.m;
  if (m) {
    viewport.frame({
      tip: m.tip(),
      rpm: m.rpm,
      tool: m.tool,
      toolMeta: m.toolMeta(),
      latheStock: m.lathe,
      mctStock: m.mct,
      presetter: m.presetter,
      presetterDial: m.presetterDial,
      finder: m.finder,
      gaugeBlock: m.gaugeBlock,
      alarm: m.alarm,
      contact: m.contact,
      snap: state.snapCamera
    });
    state.snapCamera = false;
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
