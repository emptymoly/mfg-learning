import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateNC } from '../../packages/nc-core/index.js';

const OVERTRAVEL_CASES = [
  // 10 SKT160LC Lathe cases (default G54: X=-110, Z=-180; stroke X:[-165,0], Z:[-530,0])
  { id: 'OT-01', machine: 'wia-skt160lc', axis: 'X', gcode: 'N10 G00 X-120. Z10.' },
  { id: 'OT-02', machine: 'wia-skt160lc', axis: 'X', gcode: 'N20 G00 X240. Z10.' },
  { id: 'OT-03', machine: 'wia-skt160lc', axis: 'Z', gcode: 'N30 G00 X50. Z-360.' },
  { id: 'OT-04', machine: 'wia-skt160lc', axis: 'Z', gcode: 'N40 G00 X50. Z200.' },
  { id: 'OT-05', machine: 'wia-skt160lc', axis: 'X', gcode: 'N50 G01 X-115. Z-10. F0.2' },
  { id: 'OT-06', machine: 'wia-skt160lc', axis: 'Z', gcode: 'N60 G01 X40. Z-400. F0.2' },
  { id: 'OT-07', machine: 'wia-skt160lc', axis: 'X', gcode: 'N70 G00 X230. Z0.' },
  { id: 'OT-08', machine: 'wia-skt160lc', axis: 'Z', gcode: 'N80 G00 X60. Z185.' },
  { id: 'OT-09', machine: 'wia-skt160lc', axis: 'X', setup: { workShift: { x: -50, z: 0 } }, gcode: 'N90 G00 X-20. Z5.' },
  { id: 'OT-10', machine: 'wia-skt160lc', axis: 'Z', setup: { workShift: { x: 0, z: -200 } }, gcode: 'N100 G00 X50. Z-160.' },

  // 10 F400 MCT cases (default G54: X=-380, Y=-200, Z=-250; stroke X:[-762,0], Y:[-410,0], Z:[-510,0])
  { id: 'OT-11', machine: 'wia-f400', axis: 'X', gcode: 'N110 G54 G00 X-400. Y0. Z10.' },
  { id: 'OT-12', machine: 'wia-f400', axis: 'X', gcode: 'N120 G54 G00 X400. Y0. Z10.' },
  { id: 'OT-13', machine: 'wia-f400', axis: 'Y', gcode: 'N130 G54 G00 X0. Y-220. Z10.' },
  { id: 'OT-14', machine: 'wia-f400', axis: 'Y', gcode: 'N140 G54 G00 X0. Y210. Z10.' },
  { id: 'OT-15', machine: 'wia-f400', axis: 'Z', gcode: 'N150 G54 G00 X0. Y0. Z-270.' },
  { id: 'OT-16', machine: 'wia-f400', axis: 'Z', gcode: 'N160 G54 G00 X0. Y0. Z260.' },
  { id: 'OT-17', machine: 'wia-f400', axis: 'X', gcode: 'N170 G54 G01 X-390. Y10. Z-5. F200.' },
  { id: 'OT-18', machine: 'wia-f400', axis: 'Y', gcode: 'N180 G54 G01 X10. Y225. Z-5. F200.' },
  { id: 'OT-19', machine: 'wia-f400', axis: 'Z', setup: { toolOffsets: { '1': { h: -150 } } }, gcode: 'N190 G54 G43 H01 G00 Z-120.' },
  { id: 'OT-20', machine: 'wia-f400', axis: 'Z', setup: { toolOffsets: { '1': { h: 120 } } }, gcode: 'N200 G54 G43 H01 G00 Z150.' }
];

test('Overtravel Regression: 20/20 SKT160LC & F400 cases detected 100%', () => {
  for (const tc of OVERTRAVEL_CASES) {
    const res = simulateNC({
      machineProfileId: tc.machine,
      setup: tc.setup || {},
      gcode: tc.gcode
    });
    assert.equal(res.status, 'ALARM_OVERTRAVEL', `${tc.id} should trigger ALARM_OVERTRAVEL`);
    const hit = res.overtravels.find((o) => o.axis === tc.axis && o.hazardId === 'HAZ-01' && o.excessMm > 0);
    assert.ok(hit, `${tc.id} expected ${tc.axis}-axis HAZ-01 overtravel`);
  }
});
