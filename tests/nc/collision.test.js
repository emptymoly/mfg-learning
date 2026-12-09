import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateNC } from '../../packages/nc-core/index.js';

test('Collision Regression: All 10 Intentional Hazards (HAZ-01 ~ HAZ-10) Detected 100%', () => {
  const cases = [
    {
      id: 'HAZ-01',
      run: () => simulateNC({ machineProfileId: 'wia-skt160lc', gcode: 'N10 G00 X-140. Z5.' }),
      assertFn: (r) => assert.ok(r.overtravels.some((o) => o.hazardId === 'HAZ-01' && o.nCode === 'N10'))
    },
    {
      id: 'HAZ-02',
      run: () => simulateNC({ machineProfileId: 'wia-skt160lc', gcode: 'T0101\nG97 S1000 M03\nN20 G00 X20. Z-15.' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-02' && c.nCode === 'N20'))
    },
    {
      id: 'HAZ-03',
      run: () => simulateNC({ machineProfileId: 'wia-skt160lc', gcode: 'T0101\nG97 S1000 M03\nG00 X54. Z2.\nN30 G01 X46. Z-78. F0.2' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-03' && c.nCode === 'N30'))
    },
    {
      id: 'HAZ-04',
      run: () => simulateNC({ machineProfileId: 'wia-skt160lc', setup: { tailstockActive: true }, gcode: 'T0101\nG97 S1000 M03\nN40 G00 X24. Z30.' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-04' && c.nCode === 'N40'))
    },
    {
      id: 'HAZ-05',
      run: () => simulateNC({ machineProfileId: 'wia-f400', gcode: 'T01 M06\nG54 G00 X25. Y-3. S3000 M03\nG43 H01 Z10.\nN50 G01 Z-12. F200.' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-05' && c.nCode === 'N50'))
    },
    {
      id: 'HAZ-06',
      run: () => simulateNC({ machineProfileId: 'wia-skt160lc', setup: { checkMissingOffsets: true, toolOffsets: { '1': { geomX: 0, geomZ: 0 } } }, gcode: 'T0101\nG97 S1000 M03\nG00 X52. Z2.\nN60 G01 X48. Z-10. F0.2' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-06' && c.nCode === 'N60'))
    },
    {
      id: 'HAZ-07',
      run: () => simulateNC({ machineProfileId: 'wia-f400', setup: { checkMissingOffsets: true, toolOffsets: {} }, gcode: 'T01 M06\nG54 G00 X25. Y25. S3000 M03\nN70 G01 Z-5. F200.' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-07' && c.nCode === 'N70'))
    },
    {
      id: 'HAZ-08',
      run: () => simulateNC({ machineProfileId: 'wia-f400', setup: { heightPresetterMounted: true }, gcode: 'T01 M06\nG54 G00 X25. Y25. S3000 M03\nN80 G43 H01 Z25.' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-08' && c.nCode === 'N80'))
    },
    {
      id: 'HAZ-09',
      run: () => simulateNC({ machineProfileId: 'wia-f400', gcode: 'T01 M06\nG54 G00 X25. Y25. Z5.\nN90 G01 Z-4. F200.' }),
      assertFn: (r) => assert.ok(r.collisions.some((c) => c.hazardId === 'HAZ-09' && c.nCode === 'N90'))
    },
    {
      id: 'HAZ-10',
      run: () => simulateNC({ machineProfileId: 'wia-skt160lc', stock: { d: 25, l: 210, gripLength: 30 }, setup: { homingSequence: ['Z', 'X'] }, gcode: 'G00 X50. Z10.' }),
      assertFn: (r) => {
        assert.ok(r.warnings.some((w) => w.code === 'LD_STEADY_REST'));
        assert.ok(r.warnings.some((w) => w.code === 'HOMING_ORDER_ERROR'));
      }
    }
  ];

  for (const tc of cases) {
    const res = tc.run();
    tc.assertFn(res);
  }
});
