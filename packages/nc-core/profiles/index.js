import skt160lc from './wia-skt160lc.json' with { type: 'json' };
import f400 from './wia-f400.json' with { type: 'json' };

const PROFILES = Object.freeze({
  [skt160lc.id]: skt160lc,
  [f400.id]: f400
});

const REQUIRED_FIELDS = [
  'id', 'name', 'type', 'controller', 'axes',
  'stroke_min_max', 'machine_zero', 'ref_point',
  'rapid_rate', 'g00_interpolation', 'max_rpm'
];

export function validateProfile(profile) {
  const errors = [];
  if (!profile || typeof profile !== 'object') {
    return { valid: false, errors: ['Profile must be an object'] };
  }
  for (const field of REQUIRED_FIELDS) {
    if (!(field in profile)) errors.push(`Missing required field: ${field}`);
  }
  if (profile.type !== 'lathe' && profile.type !== 'mct') {
    errors.push(`Unsupported machine type: ${profile.type}`);
  }
  if (Array.isArray(profile.axes)) {
    for (const ax of profile.axes) {
      const lim = profile.stroke_min_max?.[ax];
      if (!Array.isArray(lim) || lim.length !== 2 || lim[0] >= lim[1]) {
        errors.push(`Invalid stroke_min_max for axis ${ax}`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function getProfile(id) {
  const p = PROFILES[id];
  if (!p) throw new Error(`Unknown machine profile: ${id}`);
  return structuredClone(p);
}

export function listProfiles() {
  return Object.values(PROFILES).map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    controller: p.controller
  }));
}
