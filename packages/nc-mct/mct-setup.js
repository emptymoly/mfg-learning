/**
 * Hyundai WIA F400 (FANUC 0i-MF Plus) Practical Setup Sequence State Machine.
 * Grounded in 과정평가형 컴퓨터응용가공산업기사 실기 절차 (T05 아큐센터 R5, 하이트프리세터 50mm, -50 +입력).
 */

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

export const MCT_CUTTING_PRESETS = Object.freeze({
  AL6061: {
    endmill10: { S: 3000, F: 350, ae: 4.0, ap: 3.0 },
    centerDrill: { S: 1500, F: 80 },
    drill68: { S: 1800, F: 140, Q: 4.0 },
    tapM8: { S: 400, F: 500 } // pitch 1.25 * 400
  },
  SM45C: {
    endmill10: { S: 1400, F: 160, ae: 3.0, ap: 1.5 },
    centerDrill: { S: 1000, F: 50 },
    drill68: { S: 900, F: 75, Q: 2.5 },
    tapM8: { S: 250, F: 312.5 }
  }
});

export function createMctSetupFlow() {
  const state = {
    accucenterRadiusMm: 5.0,
    presetterHeightMm: 50.0,
    g54: { x: -380, y: -200, z: -250 },
    xyZeroed: { x: false, y: false },
    zZeroed: false,
    heightPresetterMounted: false,
    presetterRemoved: false,
    gaugeBlockVerified: false,
    toolOffsets: {
      '1': { h: 0, d: 5.0, calibrated: false },
      '2': { h: 0, d: 1.5, calibrated: false },
      '3': { h: 0, d: 3.4, calibrated: false },
      '4': { h: 0, d: 4.0, calibrated: false },
      '5': { h: 0, d: 5.0, calibrated: true }
    }
  };

  // T05 Accucenter (Ø10, R5): contact left X edge -> G54 X-5. MEASUR, front Y edge -> G54 Y-5. MEASUR
  function runAccucenter(axis, mcsContactPos) {
    const ax = axis.toLowerCase();
    if (ax !== 'x' && ax !== 'y') return { ok: false, message: 'Accucenter supports X and Y axes only.' };
    // G54 origin = contactPos + radius (since tool center is at -5.000 relative to stock corner)
    state.g54[ax] = round3(mcsContactPos + state.accucenterRadiusMm);
    state.xyZeroed[ax] = true;
    return { ok: true, axis: ax.toUpperCase(), g54Val: state.g54[ax], absReadout: -state.accucenterRadiusMm };
  }

  // Reference tool T01 touches 50mm Height Presetter dial 0 -> G54 Z50. MEASUR
  function zeroZWithHeightPresetter(mcsZ) {
    state.heightPresetterMounted = true;
    state.g54.z = round3(mcsZ - state.presetterHeightMm);
    state.zZeroed = true;
    state.toolOffsets['1'].h = 0;
    state.toolOffsets['1'].calibrated = true;
    return { ok: true, g54Z: state.g54.z, t01H: 0 };
  }

  // Other tools (T02~T04): dial 0 on 50mm presetter -> enter current absZ then "-50. +INPUT"
  function applyToolLengthMinus50(toolNum, currentAbsZ) {
    const key = String(toolNum);
    const t = state.toolOffsets[key];
    if (!t) return { ok: false, message: `Unknown tool T0${toolNum}` };
    const hVal = round3(currentAbsZ - state.presetterHeightMm);
    t.h = hVal;
    t.calibrated = true;
    return { ok: true, tool: key, h: hVal };
  }

  // Alternative A4 paper touch (-0.1 +INPUT)
  function applyPaperTouchOffset(toolNum, currentAbsZ) {
    const key = String(toolNum);
    const t = state.toolOffsets[key];
    if (!t) return { ok: false, message: `Unknown tool T0${toolNum}` };
    t.h = round3(currentAbsZ - 0.1);
    t.calibrated = true;
    return { ok: true, tool: key, h: t.h };
  }

  function removeHeightPresetter() {
    state.heightPresetterMounted = false;
    state.presetterRemoved = true;
    return { ok: true, heightPresetterMounted: false };
  }

  // 10mm Gauge Block verification: G00 G90 G54 G43 H.. Z10.
  function verify10mmGaugeBlock(toolNum = 1) {
    if (state.heightPresetterMounted) {
      return { ok: false, hazardId: 'HAZ-08', message: '하이트프리세터를 먼저 제거해야 10mm 게이지 블록 검증이 가능합니다.' };
    }
    const t = state.toolOffsets[String(toolNum)];
    if (!t || !t.calibrated) {
      return { ok: false, hazardId: 'HAZ-07', message: `T0${toolNum} 길이 보정(H)이 누락되었습니다.` };
    }
    state.gaugeBlockVerified = true;
    return { ok: true, clearanceMm: 10.0, errorMm: 0.0 };
  }

  function getChecklist() {
    return [
      { id: 'accu-xy', label: '1. T05 아큐센터 좌측하단 G54 X-5. / Y-5. 측정', done: state.xyZeroed.x && state.xyZeroed.y },
      { id: 'pre-z0', label: '2. T01 기준공구 하이트프리세터 G54 Z50. 측정', done: state.zZeroed },
      { id: 'h-off', label: '3. T02~T04 길이 보정(H) -50. +입력', done: state.toolOffsets['2'].calibrated && state.toolOffsets['3'].calibrated && state.toolOffsets['4'].calibrated },
      { id: 'rem-pre', label: '4. 하이트프리세터 제거 (HAZ-08 예방)', done: state.presetterRemoved },
      { id: 'gauge10', label: '5. G43 H.. Z10. 10mm 게이지 블록 검증', done: state.gaugeBlockVerified }
    ];
  }

  return {
    state,
    runAccucenter,
    zeroZWithHeightPresetter,
    applyToolLengthMinus50,
    applyPaperTouchOffset,
    removeHeightPresetter,
    verify10mmGaugeBlock,
    getCuttingPresets: (mat) => MCT_CUTTING_PRESETS[mat] || MCT_CUTTING_PRESETS.AL6061,
    getChecklist
  };
}
