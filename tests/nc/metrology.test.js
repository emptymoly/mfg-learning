import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateNC } from '../../packages/nc-core/index.js';

test('Metrology Regression: SKT160LC Lathe OD, Step Length, Arc R, Groove <= 0.001mm', () => {
  const gcode = `
    O0301
    G50 S2500
    T0101
    G96 S180 M03
    G00 X52. Z2.
    G71 U2.0 R0.5
    G71 P10 Q20 U0.4 W0.1 F0.25
    N10 G00 X28.
    G01 Z0. F0.15
    G01 Z-18.
    G02 X38. Z-23. R5.
    G01 Z-48.
    N20 G01 X50.
    T0303
    G00 X52. Z2.
    G70 P10 Q20
    T0505
    G97 S800 M03
    G00 X42. Z-36.
    G01 X32. F0.08
    G00 X52.
    M05
    M30
  `;
  const res = simulateNC({
    machineProfileId: 'wia-skt160lc',
    stock: { d: 50, l: 100, gripLength: 30, material: 'AL6061' },
    setup: { toolOffsets: { '1': { geomX: -10, geomZ: -20 }, '3': { geomX: -10, geomZ: -20 }, '5': { geomX: -10, geomZ: -20 } } },
    gcode
  });

  assert.equal(res.status, 'OK');
  assert.ok(Math.abs(res.metrology.measureDiameterAt(-10) - 28.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.measureDiameterAt(-42) - 38.0) <= 0.001);
  // T05 4mm chuck-side groove at Z-36 cuts [-36, -32]
  assert.ok(Math.abs(res.metrology.measureDiameterAt(-34.0) - 32.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.measureLength(0, -18) - 18.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.arcs[0].radiusMm - 5.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.grooves[0].widthMm - 4.0) <= 0.001);

  // Verify real-time incremental cutting (upToSegIdx: -1 must remain uncut Ø50)
  const raw = simulateNC({
    machineProfileId: 'wia-skt160lc',
    stock: { d: 50, l: 100, gripLength: 30, material: 'AL6061' },
    setup: { toolOffsets: { '1': { geomX: -10, geomZ: -20 } } },
    upToSegIdx: -1,
    gcode
  });
  assert.equal(raw.metrology.measureDiameterAt(-10), 50.0);
});

test('Metrology Regression: F400 MCT Pocket Width/Depth & G83 Drill Depth <= 0.001mm', () => {
  const gcode = `
    O0302
    G17 G40 G49 G80 G90
    T01 M06
    G54 G00 X12. Y12. S3000 M03
    G43 H01 Z50.
    G00 Z5.
    G01 Z-7.25 F200.
    G01 X38. Y12.
    G01 X38. Y38.
    G01 X12. Y38.
    G01 X12. Y12.
    G00 Z50.
    T03 M06
    G54 G00 X25. Y25. S1500 M03
    G43 H03 Z50.
    G98 G83 X25. Y25. Z-18.5 R3. Q4. F120.
    G80
    G00 Z50.
    M05
    M30
  `;
  const res = simulateNC({
    machineProfileId: 'wia-f400',
    stock: { x: 50, y: 50, z: 25, viseProtrusion: 8, material: 'SM45C' },
    setup: { toolOffsets: { '1': { h: 0 }, '3': { h: -12.785 } }, heightPresetterMounted: false },
    gcode
  });

  assert.equal(res.status, 'OK');
  assert.ok(Math.abs(res.metrology.measureDepthAt(12, 25) - 7.25) <= 0.001);
  // 12..38 center + Ø10 endmill (R5) = 7..43 => width 36.000mm
  assert.ok(Math.abs(res.metrology.pocketBounds.widthX - 36.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.pocketBounds.widthY - 36.0) <= 0.001);
  const hole = res.metrology.measureHoleAt(25, 25);
  assert.ok(hole && Math.abs(hole.depthMm - 18.5) <= 0.001);
});
