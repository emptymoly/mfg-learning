/**
 * Hyundai WIA SKT160LC (FANUC 0i-TF) Practical Setup Sequence State Machine.
 * Grounded in 과정평가형 컴퓨터응용가공산업기사 실기 절차.
 */

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

export function createLatheSetupFlow(initialStock = { d: 50, l: 100, gripLength: 30 }) {
  const state = {
    stock: { ...initialStock },
    homed: { X: false, Z: false },
    homingSequence: [],
    t01TrialCut: { odDone: false, faceDone: false, measuredX: initialStock.d, measuredZ: initialStock.l },
    relOrigin: { U: 0, W: 0 },
    workShift: { x: 0, z: 0 },
    toolOffsets: {
      '1': { geomX: 0, geomZ: 0, wearX: 0, wearZ: 0, calibrated: false },
      '3': { geomX: 0, geomZ: 0, wearX: 0, wearZ: 0, calibrated: false, touchStage: 0 },
      '5': { geomX: 0, geomZ: 0, wearX: 0, wearZ: 0, calibrated: false, touchStage: 0 },
      '7': { geomX: 0, geomZ: 0, wearX: 0, wearZ: 0, calibrated: false, visualAligned: false }
    },
    lastAlarm: null
  };

  function homeAxis(axis) {
    const ax = axis.toUpperCase();
    state.homingSequence.push(ax);
    if (ax === 'Z' && !state.homed.X) {
      state.lastAlarm = {
        code: 'HAZ-10',
        message: '원점 복귀 순서 오류: 선반은 X축 먼저 복귀 후 Z축 복귀해야 합니다.'
      };
      return { ok: false, alarm: state.lastAlarm };
    }
    state.homed[ax] = true;
    state.lastAlarm = null;
    return { ok: true, homed: { ...state.homed } };
  }

  function performT01TrialCut(axis, cutDepthMm = 0.5, currentMcs = { x: -85, z: -180 }) {
    if (!state.homed.X || !state.homed.Z) {
      return { ok: false, message: '원점 복귀(X → Z)를 먼저 완료하세요.' };
    }
    if (axis === 'X') {
      const nextDia = round3(state.stock.d - cutDepthMm * 2);
      state.t01TrialCut.odDone = true;
      state.t01TrialCut.measuredX = nextDia;
      state.relOrigin.U = 0;
      state.toolOffsets['1'].geomX = round3(currentMcs.x - nextDia / 2);
      return { ok: true, measuredX: nextDia, relU: 0 };
    }
    if (axis === 'Z') {
      const nextLen = round3(state.stock.l - cutDepthMm);
      state.t01TrialCut.faceDone = true;
      state.t01TrialCut.measuredZ = nextLen;
      state.relOrigin.W = 0;
      state.toolOffsets['1'].geomZ = round3(currentMcs.z);
      state.workShift.z = round3(-cutDepthMm);
      state.toolOffsets['1'].calibrated = state.t01TrialCut.odDone && state.t01TrialCut.faceDone;
      return { ok: true, measuredZ: nextLen, relW: 0, workShiftZ: state.workShift.z };
    }
    return { ok: false, message: `Unsupported axis: ${axis}` };
  }

  function performTwoStageTouch(toolNum, stage, mult) {
    const key = String(toolNum);
    const t = state.toolOffsets[key];
    if (!t) return { ok: false, message: `Unknown tool T0${toolNum}` };
    if (stage === 1 && mult !== 100) {
      return { ok: false, message: '1차 접근 터치는 배율 ×100에서 진행하세요.' };
    }
    if (stage === 2 && mult !== 10) {
      return { ok: false, message: '2차 정밀 터치는 기터치면 회피 후 배율 ×10에서 진행하세요.' };
    }
    t.touchStage = stage;
    if (stage === 2) {
      t.geomX = round3(-10 - Number(toolNum) * 0.5);
      t.geomZ = round3(-20 - Number(toolNum) * 0.3);
      t.calibrated = true;
    }
    return { ok: true, tool: key, stage, calibrated: t.calibrated };
  }

  function alignThreadTool(toolNum = 7) {
    const t = state.toolOffsets[String(toolNum)];
    if (!t) return { ok: false, message: 'T07 not found' };
    t.visualAligned = true;
    t.geomX = -12.4;
    t.geomZ = -21.8;
    t.calibrated = true;
    return { ok: true, tool: String(toolNum), geomX: t.geomX, geomZ: t.geomZ };
  }

  function applyWearOffset(toolNum, wearX = 0, wearZ = 0) {
    const t = state.toolOffsets[String(toolNum)];
    if (!t) return { ok: false, message: `Unknown tool T0${toolNum}` };
    t.wearX = round3(t.wearX + wearX);
    t.wearZ = round3(t.wearZ + wearZ);
    return { ok: true, wearX: t.wearX, wearZ: t.wearZ };
  }

  function getChecklist() {
    return [
      { id: 'home-x', label: '1. X축 원점 복귀 (먼저)', done: state.homed.X },
      { id: 'home-z', label: '2. Z축 원점 복귀 (나중)', done: state.homed.Z },
      { id: 't01-od', label: '3. T01 외경 -0.5 시삭 · U ORIGIN', done: state.t01TrialCut.odDone },
      { id: 't01-face', label: '4. T01 단면 -0.5 시삭 · W ORIGIN · WORK SHIFT', done: state.t01TrialCut.faceDone },
      { id: 't03-t05', label: '5. T03/T05 2단계 터치(×100→×10) 보정', done: state.toolOffsets['3'].calibrated && state.toolOffsets['5'].calibrated },
      { id: 't07', label: '6. T07 나사 바이트 단면 정렬 보정', done: state.toolOffsets['7'].calibrated }
    ];
  }

  return {
    state,
    homeAxis,
    performT01TrialCut,
    performTwoStageTouch,
    alignThreadTool,
    applyWearOffset,
    getChecklist
  };
}
