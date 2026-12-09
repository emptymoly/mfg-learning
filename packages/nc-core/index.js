import { getProfile, listProfiles, validateProfile } from './profiles/index.js';
import { tokenizeProgram } from './parser/tokenizer.js';
import { parseFanucProgram } from './parser/fanuc-parser.js';
import { evaluateKinematics, getDefaultG54, wcsToMcs } from './kinematics/kinematics.js';
import { evaluateCollisionsAndHazards } from './collision/collision.js';
import { evaluateMetrology } from './metrology/metrology.js';

/**
 * Runs the full 7-stage NC simulation pipeline on pure JS (zero DOM/Three.js dependency).
 */
export function simulateNC(input) {
  const profile = getProfile(input.machineProfileId);
  const stock = { ...profile.default_stock, ...(input.stock || {}) };
  const setup = input.setup || {};
  const gcode = input.gcode || '';

  // Stage 1-3: Tokenize, Modal Machine, Canned Cycle Expansion
  const parsed = parseFanucProgram(gcode, profile, { stock, startPos: input.startPos });

  // Stage 4: Kinematics (WCS -> MCS, G00 dogleg) & Overtravel Check
  const kin = evaluateKinematics(parsed.segments, profile, setup);

  // Stage 5-6: Rigid-body Continuous Collision & 10-Hazard Check
  const col = evaluateCollisionsAndHazards(kin.segments, profile, stock, setup);

  // Stage 7: Render-Separated 0.001mm Metrology, Cycle Time & Virtual Load
  // Supports real-time incremental cutting via input.upToSegIdx
  const met = evaluateMetrology(kin.segments, profile, stock, setup, { upToSegIdx: input.upToSegIdx });

  const warnings = [...parsed.warnings, ...col.warnings];
  let status = 'OK';
  if (kin.overtravels.length > 0) status = 'ALARM_OVERTRAVEL';
  else if (col.collisions.length > 0) status = 'ALARM_COLLISION';
  else if (warnings.some((w) => w.code === 'HOMING_ORDER_ERROR')) status = 'ALARM_INTERLOCK';

  return {
    status,
    profile: { id: profile.id, name: profile.name, type: profile.type, controller: profile.controller },
    programName: parsed.programName,
    stock,
    warnings,
    overtravels: kin.overtravels,
    collisions: col.collisions,
    segments: met.segments,
    metrology: met.metrology,
    cycleTimeSec: met.cycleTimeSec
  };
}

export {
  getProfile,
  listProfiles,
  validateProfile,
  tokenizeProgram,
  parseFanucProgram,
  evaluateKinematics,
  getDefaultG54,
  wcsToMcs,
  evaluateCollisionsAndHazards,
  evaluateMetrology
};
