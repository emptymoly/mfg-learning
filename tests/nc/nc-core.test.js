import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateNC, getProfile, listProfiles, validateProfile } from '../../packages/nc-core/index.js';

test('1. Profiles: SKT160LC and F400 load and validate cleanly', () => {
  const list = listProfiles();
  assert.equal(list.length, 2);
  const skt = getProfile('wia-skt160lc');
  const f400 = getProfile('wia-f400');
  assert.equal(validateProfile(skt).valid, true);
  assert.equal(validateProfile(f400).valid, true);
  assert.deepEqual(skt.stroke_min_max.X, [-165, 0]);
  assert.deepEqual(skt.stroke_min_max.Z, [-530, 0]);
  assert.deepEqual(f400.stroke_min_max.X, [-762, 0]);
  assert.deepEqual(f400.stroke_min_max.Y, [-410, 0]);
  assert.deepEqual(f400.stroke_min_max.Z, [-510, 0]);
});

test('2. Lathe G71/G70 + G96/G50 + 0.001mm Metrology (diameter, arc R, groove)', () => {
  const gcode = `
    O0100
    G50 S2500
    T0101
    G96 S180 M03
    G00 X52. Z2.
    G71 U2.0 R0.5
    G71 P10 Q20 U0.4 W0.1 F0.25
    N10 G00 X30.
    G01 Z0. F0.15
    G01 Z-20.
    G02 X40. Z-25. R5.
    G01 Z-45.
    N20 G01 X50.
    T0303
    G00 X52. Z2.
    G70 P10 Q20
    T0505
    G97 S800 M03
    G00 X44. Z-35.
    G01 X34. F0.08
    G00 X52.
    M05
    M30
  `;
  const res = simulateNC({
    machineProfileId: 'wia-skt160lc',
    stock: { d: 50, l: 100, gripLength: 30, material: 'AL6061' },
    setup: {
      toolOffsets: {
        '1': { geomX: -10, geomZ: -20 },
        '3': { geomX: -10, geomZ: -20 },
        '5': { geomX: -10, geomZ: -20 }
      }
    },
    gcode
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.collisions.length, 0);
  assert.equal(res.overtravels.length, 0);
  // Check G96 + G50 RPM clamping (at X30, 1000*180/(pi*30)=1910 <= 2500)
  const cutSeg = res.segments.find((s) => s.canned === 'G70' && s.to.x === 30 && s.to.z === -20);
  assert.ok(cutSeg && cutSeg.rpm > 1800 && cutSeg.rpm <= 2500);

  // 0.001mm metrology checks (T05 4mm chuck-side groove at Z-35 cuts [-35, -31])
  assert.ok(Math.abs(res.metrology.measureDiameterAt(-10) - 30.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.measureDiameterAt(-40) - 40.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.measureDiameterAt(-33.0) - 34.0) <= 0.001);
  assert.equal(res.metrology.arcs[0].radiusMm, 5.0);
  assert.equal(res.metrology.grooves[0].widthMm, 4.0);
  assert.ok(res.cycleTimeSec > 0);
});

test('3. MCT G81/G83/G84+M29 + Pocket Contour + 0.001mm Metrology', () => {
  const gcode = `
    O0200
    G17 G40 G49 G80 G90
    T01 M06
    G54 G00 X15. Y15. S3000 M03
    G43 H01 Z50.
    G00 Z5.
    G01 Z-6. F200.
    G01 X35. Y15.
    G01 X35. Y35.
    G01 X15. Y35.
    G01 X15. Y15.
    G00 Z50.
    T03 M06
    G54 G00 X25. Y25. S1500 M03
    G43 H03 Z50.
    G98 G83 X25. Y25. Z-15. R3. Q5. F120.
    G80
    G00 Z50.
    M05
    M30
  `;
  const res = simulateNC({
    machineProfileId: 'wia-f400',
    stock: { x: 50, y: 50, z: 25, viseProtrusion: 8, material: 'AL6061' },
    setup: {
      toolOffsets: {
        '1': { h: 0, d: 0 },
        '3': { h: -12.785, d: 0 }
      },
      heightPresetterMounted: false
    },
    gcode
  });

  assert.equal(res.status, 'OK');
  assert.equal(res.collisions.length, 0);
  // Pocket depth at (15, 25) must be 6.000mm within 0.001mm
  assert.ok(Math.abs(res.metrology.measureDepthAt(15, 25) - 6.0) <= 0.001);
  // Pocket bounds: center 15..35 with Ø10 endmill (R5) => 10..40 => width 30.000mm
  assert.ok(Math.abs(res.metrology.pocketBounds.widthX - 30.0) <= 0.001);
  assert.ok(Math.abs(res.metrology.pocketBounds.widthY - 30.0) <= 0.001);
  // Drill hole at (25, 25) depth 15.000mm
  const hole = res.metrology.measureHoleAt(25, 25);
  assert.ok(hole && Math.abs(hole.depthMm - 15.0) <= 0.001);
});

test('4. Hazards HAZ-01 ~ HAZ-10 Detection (10/10)', () => {
  // HAZ-01: Overtravel (Lathe X < -165 MCS)
  const h01 = simulateNC({
    machineProfileId: 'wia-skt160lc',
    gcode: 'G00 X-150. Z10.'
  });
  assert.equal(h01.status, 'ALARM_OVERTRAVEL');
  assert.equal(h01.overtravels[0].hazardId, 'HAZ-01');

  // HAZ-02: G00 Rapid into Stock
  const h02 = simulateNC({
    machineProfileId: 'wia-skt160lc',
    gcode: 'T0101\nG97 S1000 M03\nG00 X20. Z-15.'
  });
  assert.ok(h02.collisions.some((c) => c.hazardId === 'HAZ-02'));

  // HAZ-03: Chuck / Jaw Collision (stock L=100, grip=30 -> chuckFaceZ=-70)
  const h03 = simulateNC({
    machineProfileId: 'wia-skt160lc',
    gcode: 'T0101\nG97 S1000 M03\nG00 X55. Z2.\nG01 X48. Z-78. F0.2'
  });
  assert.ok(h03.collisions.some((c) => c.hazardId === 'HAZ-03'));

  // HAZ-04: Turret <-> Tailstock Interference
  const h04 = simulateNC({
    machineProfileId: 'wia-skt160lc',
    setup: { tailstockActive: true },
    gcode: 'T0101\nG97 S1000 M03\nG00 X30. Z25.'
  });
  assert.ok(h04.collisions.some((c) => c.hazardId === 'HAZ-04'));

  // HAZ-05: MCT Tool/Holder <-> Vise Jaw
  const h05 = simulateNC({
    machineProfileId: 'wia-f400',
    gcode: 'T01 M06\nG54 G00 X25. Y-3. S3000 M03\nG43 H01 Z10.\nG01 Z-12. F200.'
  });
  assert.ok(h05.collisions.some((c) => c.hazardId === 'HAZ-05'));

  // HAZ-06: Lathe Missing Geometry Offset in AUTO
  const h06 = simulateNC({
    machineProfileId: 'wia-skt160lc',
    setup: { checkMissingOffsets: true, toolOffsets: { '1': { geomX: 0, geomZ: 0 } } },
    gcode: 'T0101\nG97 S1000 M03\nG00 X52. Z2.\nG01 X48. Z-10. F0.2'
  });
  assert.ok(h06.collisions.some((c) => c.hazardId === 'HAZ-06'));

  // HAZ-07: MCT Missing G43 H Length Offset
  const h07 = simulateNC({
    machineProfileId: 'wia-f400',
    setup: { checkMissingOffsets: true, toolOffsets: {} },
    gcode: 'T01 M06\nG54 G00 X25. Y25. S3000 M03\nG01 Z-5. F200.'
  });
  assert.ok(h07.collisions.some((c) => c.hazardId === 'HAZ-07'));

  // HAZ-08: MCT Height Presetter Not Removed
  const h08 = simulateNC({
    machineProfileId: 'wia-f400',
    setup: { heightPresetterMounted: true },
    gcode: 'T01 M06\nG54 G00 X25. Y25. S3000 M03\nG43 H01 Z30.'
  });
  assert.ok(h08.collisions.some((c) => c.hazardId === 'HAZ-08'));

  // HAZ-09: Spindle Stopped (M05) Cutting Entry
  const h09 = simulateNC({
    machineProfileId: 'wia-f400',
    gcode: 'T01 M06\nG54 G00 X25. Y25. Z5.\nG01 Z-5. F200.'
  });
  assert.ok(h09.collisions.some((c) => c.hazardId === 'HAZ-09'));

  // HAZ-10: L/D >= 3 Warning & Homing Order Error
  const h10 = simulateNC({
    machineProfileId: 'wia-skt160lc',
    stock: { d: 30, l: 150, gripLength: 30 }, // overhang 120 -> L/D = 4.0
    setup: { tailstockActive: false, homingSequence: ['Z', 'X'] },
    gcode: 'G00 X60. Z10.'
  });
  assert.ok(h10.warnings.some((w) => w.code === 'LD_TAILSTOCK'));
  assert.ok(h10.warnings.some((w) => w.code === 'HOMING_ORDER_ERROR'));
});
