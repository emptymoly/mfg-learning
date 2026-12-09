import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatheSetupFlow } from '../../packages/nc-lathe/lathe-setup.js';
import { createMctSetupFlow } from '../../packages/nc-mct/mct-setup.js';

test('Lathe SKT160LC Setup Flow: X->Z interlock, T01 -0.5 cut, T03/05 2-stage touch, T07 align', () => {
  const flow = createLatheSetupFlow({ d: 50, l: 100, gripLength: 30 });

  // Z before X must fail with HAZ-10
  const badZ = flow.homeAxis('Z');
  assert.equal(badZ.ok, false);
  assert.equal(badZ.alarm.code, 'HAZ-10');

  // Proper X -> Z homing
  assert.equal(flow.homeAxis('X').ok, true);
  assert.equal(flow.homeAxis('Z').ok, true);

  // T01 -0.5 OD & Face trial cuts
  const od = flow.performT01TrialCut('X', 0.5);
  assert.equal(od.ok, true);
  assert.equal(od.measuredX, 49.0);
  const face = flow.performT01TrialCut('Z', 0.5);
  assert.equal(face.ok, true);
  assert.equal(face.measuredZ, 99.5);
  assert.equal(flow.state.toolOffsets['1'].calibrated, true);

  // T03 & T05 2-stage touch (x100 -> x10)
  assert.equal(flow.performTwoStageTouch(3, 1, 10).ok, false); // wrong multiplier
  assert.equal(flow.performTwoStageTouch(3, 1, 100).ok, true);
  assert.equal(flow.performTwoStageTouch(3, 2, 10).ok, true);
  assert.equal(flow.performTwoStageTouch(5, 1, 100).ok, true);
  assert.equal(flow.performTwoStageTouch(5, 2, 10).ok, true);

  // T07 Thread align & wear offset
  assert.equal(flow.alignThreadTool(7).ok, true);
  const wear = flow.applyWearOffset(3, -0.02, 0);
  assert.equal(wear.wearX, -0.02);

  // All 6 checklist items complete
  assert.equal(flow.getChecklist().every((i) => i.done), true);
});

test('MCT F400 Setup Flow: T05 Accucenter R5, Presetter Z50, -50 +INPUT, Presetter removal, 10mm gauge', () => {
  const flow = createMctSetupFlow();

  // T05 Accucenter (Ø10, R5)
  const ax = flow.runAccucenter('X', -385);
  const ay = flow.runAccucenter('Y', -205);
  assert.equal(ax.g54Val, -380);
  assert.equal(ay.g54Val, -200);
  assert.equal(ax.absReadout, -5);

  // T01 Height Presetter 50mm -> G54 Z50.
  const z0 = flow.zeroZWithHeightPresetter(-200);
  assert.equal(z0.g54Z, -250);
  assert.equal(z0.t01H, 0);

  // T02, T03 (exam photo example: 37.215 - 50 = -12.785), T04
  assert.equal(flow.applyToolLengthMinus50(2, 37.0).h, -13.0);
  assert.equal(flow.applyToolLengthMinus50(3, 37.215).h, -12.785);
  assert.equal(flow.applyToolLengthMinus50(4, 41.5).h, -8.5);

  // Gauge block check MUST fail while height presetter is still mounted (HAZ-08)
  const blocked = flow.verify10mmGaugeBlock(1);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hazardId, 'HAZ-08');

  // Remove presetter -> 10mm gauge block passes
  flow.removeHeightPresetter();
  const okGauge = flow.verify10mmGaugeBlock(1);
  assert.equal(okGauge.ok, true);
  assert.equal(okGauge.clearanceMm, 10.0);

  // All 5 checklist items complete
  assert.equal(flow.getChecklist().every((i) => i.done), true);
});
