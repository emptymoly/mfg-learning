function round3(v) {
  return Math.round(v * 1000) / 1000;
}

const K_MAT = Object.freeze({
  AL6061: 1.0,
  SM45C: 2.4,
  SUS304: 3.1
});

function distPointToSegment2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return { dist: Math.hypot(px - ax, py - ay), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), t };
}

function evalLatheArcRadiusAtZ(seg, z) {
  const r0 = seg.from.x / 2;
  const z0 = seg.from.z;
  const r1 = seg.to.x / 2;
  const z1 = seg.to.z;
  const R = Math.abs(seg.arc?.r ?? 0);
  if (R <= 1e-6) {
    const t = Math.abs(z1 - z0) < 1e-9 ? 0.5 : (z - z0) / (z1 - z0);
    return r0 + t * (r1 - r0);
  }
  const dz = z1 - z0;
  const dr = r1 - r0;
  const chord = Math.hypot(dz, dr);
  if (chord < 1e-9 || chord > 2 * R + 1e-6) {
    const t = Math.abs(dz) < 1e-9 ? 0.5 : (z - z0) / dz;
    return r0 + t * dr;
  }
  const mx = (z0 + z1) / 2;
  const my = (r0 + r1) / 2;
  const h = Math.sqrt(Math.max(0, R * R - (chord / 2) ** 2));
  const nx = -dr / chord;
  const ny = dz / chord;
  // G02 (CW in XZ) vs G03 (CCW in XZ) center selection
  const sign = seg.motion === 'G02' ? -1 : 1;
  const cz = mx + sign * h * nx;
  const cr = my + sign * h * ny;
  const inside = R * R - (z - cz) ** 2;
  if (inside < 0) return Math.min(r0, r1);
  const root = Math.sqrt(inside);
  const cand1 = cr + root;
  const cand2 = cr - root;
  const midR = (r0 + r1) / 2;
  return Math.abs(cand1 - midR) < Math.abs(cand2 - midR) ? cand1 : cand2;
}

/**
 * Render-separated 0.001mm analytical metrology, cycle time, and virtual load calculator.
 */
export function evaluateMetrology(segments, profile, stock, setup = {}, options = {}) {
  const isLathe = profile.type === 'lathe';
  const kMat = K_MAT[stock.material] ?? 1.0;
  const pMax = profile.spindlePowerKw ?? 11.0;
  const rapidRates = profile.rapid_rate;
  const upToSegIdx = Number.isFinite(options.upToSegIdx) ? options.upToSegIdx : segments.length - 1;

  let cycleTimeSec = 0;
  const enrichedSegments = [];

  for (const seg of segments) {
    let durationSec = 0;
    let mrr = 0;
    let loadPct = 8.0; // idle spindle load %

    if (seg.motion === 'TOOL_CHANGE') {
      durationSec = isLathe ? (profile.turret?.indexTimeSec ?? 0.15) : (profile.atc?.changeTimeSec ?? 3.6);
    } else if (seg.motion === 'G04') {
      durationSec = seg.dwellSec ?? 0;
    } else {
      const dx = isLathe ? (seg.to.x - seg.from.x) / 2 : (seg.to.x - seg.from.x);
      const dy = seg.to.y - seg.from.y;
      const dz = seg.to.z - seg.from.z;
      const dist = Math.hypot(dx, dy, dz);

      if (seg.motion === 'G00') {
        const tx = rapidRates.X ? Math.abs(dx) / (rapidRates.X / 60) : 0;
        const ty = rapidRates.Y ? Math.abs(dy) / (rapidRates.Y / 60) : 0;
        const tz = rapidRates.Z ? Math.abs(dz) / (rapidRates.Z / 60) : 0;
        durationSec = Math.max(tx, ty, tz);
      } else {
        let feedMmPerMin = seg.feed || 100;
        if (isLathe && seg.feedMode === 'G99' && seg.rpm > 0) {
          feedMmPerMin = seg.feed * seg.rpm;
        } else if (!isLathe && seg.feedMode === 'G95' && seg.rpm > 0) {
          feedMmPerMin = seg.feed * seg.rpm;
        }
        durationSec = feedMmPerMin > 0 ? dist / (feedMmPerMin / 60) : 0;

        // Virtual MRR & Load%
        const ap = isLathe ? Math.max(0.5, Math.abs(dx) || 1.5) : Math.max(0.5, Math.abs(dz) || 2.0);
        const ae = isLathe ? (seg.feed || 0.2) : ((profile.default_tools?.[String(seg.tool)]?.diameterMm ?? 10) * 0.5);
        mrr = round3((ap * ae * feedMmPerMin) / 1000);
        loadPct = round3(Math.min(120, 8.0 + kMat * (mrr / pMax) * 100));
      }
    }

    cycleTimeSec += durationSec;
    enrichedSegments.push({
      ...seg,
      durationSec: round3(durationSec),
      mrr,
      loadPct
    });
  }

  if (isLathe) {
    const stockR = (stock.d ?? 50) / 2;
    const stockL = stock.l ?? 100;
    const activeSegs = upToSegIdx < 0 ? [] : enrichedSegments.slice(0, upToSegIdx + 1);
    const cutSegs = activeSegs.filter(
      (s) => (s.motion === 'G01' || s.motion === 'G02' || s.motion === 'G03') && s.rpm > 0
    );

    const arcs = [];
    const grooves = [];
    for (const s of cutSegs) {
      if ((s.motion === 'G02' || s.motion === 'G03') && s.arc?.r) {
        arcs.push({
          line: s.line,
          motion: s.motion,
          radiusMm: round3(Math.abs(s.arc.r)),
          zStart: s.from.z,
          zEnd: s.to.z
        });
      }
      const toolMeta = profile.default_tools?.[String(s.tool)];
      if (toolMeta?.type === 'groove' && Math.abs(s.to.z - s.from.z) < 0.05 && s.to.x < s.from.x) {
        const widthMm = toolMeta.widthMm ?? 4.0;
        // Chuck-side left edge reference (refSide==='chuck'): cuts [Z, Z + widthMm]
        const zMin = toolMeta.refSide === 'chuck' ? s.to.z : (s.to.z - widthMm);
        const zMax = toolMeta.refSide === 'chuck' ? (s.to.z + widthMm) : s.to.z;
        grooves.push({
          line: s.line,
          zCenter: round3((zMin + zMax) / 2),
          zMin: round3(zMin),
          zMax: round3(zMax),
          widthMm: round3(widthMm),
          bottomDiameterMm: round3(s.to.x),
          depthMm: round3((s.from.x - s.to.x) / 2)
        });
      }
    }

    function radiusAt(z) {
      let minR = stockR;
      for (const s of cutSegs) {
        const toolMeta = profile.default_tools?.[String(s.tool)];
        if (toolMeta?.type === 'groove' && Math.abs(s.to.z - s.from.z) < 0.05 && s.to.x < s.from.x) {
          const w = toolMeta.widthMm ?? 4.0;
          const gzMin = toolMeta.refSide === 'chuck' ? s.to.z : (s.to.z - w);
          const gzMax = toolMeta.refSide === 'chuck' ? (s.to.z + w) : s.to.z;
          if (z >= gzMin - 1e-6 && z <= gzMax + 1e-6) {
            minR = Math.min(minR, s.to.x / 2);
          }
          continue;
        }
        const zMin = Math.min(s.from.z, s.to.z);
        const zMax = Math.max(s.from.z, s.to.z);
        if (z >= zMin - 1e-6 && z <= zMax + 1e-6) {
          if (Math.abs(zMax - zMin) < 1e-6) {
            minR = Math.min(minR, Math.min(s.from.x, s.to.x) / 2);
          } else if (s.motion === 'G02' || s.motion === 'G03') {
            minR = Math.min(minR, evalLatheArcRadiusAtZ(s, z));
          } else {
            const t = (z - s.from.z) / (s.to.z - s.from.z);
            const r = (s.from.x + t * (s.to.x - s.from.x)) / 2;
            minR = Math.min(minR, r);
          }
        }
      }
      return Math.max(0, minR);
    }

    function measureDiameterAt(z) {
      return round3(radiusAt(z) * 2);
    }

    // Build sampled 2D profile for 3D LatheGeometry visualization
    const profilePoints = [];
    const sampleCount = Math.max(100, Math.round(stockL * 2));
    for (let i = 0; i <= sampleCount; i++) {
      const z = round3(-stockL + (stockL * i) / sampleCount);
      profilePoints.push({ z, r: round3(radiusAt(z)) });
    }

    return {
      segments: enrichedSegments,
      cycleTimeSec: round3(cycleTimeSec),
      metrology: {
        type: 'lathe-2d-analytical',
        profile: profilePoints,
        arcs,
        grooves,
        measureDiameterAt,
        measureLength: (z1, z2) => round3(Math.abs(z2 - z1))
      }
    };
  }

  // 3-Axis MCT 2.5D Analytical Feature & Z-map Kernel
  const sx = stock.x ?? 50;
  const sy = stock.y ?? 50;
  const sz = stock.z ?? 25;
  const offsets = setup.toolOffsets || {};
  const activeSegs = upToSegIdx < 0 ? [] : enrichedSegments.slice(0, upToSegIdx + 1);
  const cutSegs = activeSegs.filter(
    (s) => (s.motion === 'G01' || s.motion === 'G02' || s.motion === 'G03') && s.rpm > 0
  );

  const holes = [];
  let minCutX = Infinity;
  let maxCutX = -Infinity;
  let minCutY = Infinity;
  let maxCutY = -Infinity;
  let deepestZ = 0;

  for (const s of cutSegs) {
    const toolMeta = profile.default_tools?.[String(s.tool)] || { diameterMm: 10 };
    const dOff = s.cutterComp !== 'G40' && s.d > 0 ? (offsets[String(s.d)]?.d ?? 0) : 0;
    const effR = Math.max(0.5, (toolMeta.diameterMm ?? 10) / 2 + dOff);

    if (s.canned === 'G81' || s.canned === 'G83' || s.canned === 'G84') {
      if (s.to.z < 0) {
        const existing = holes.find((h) => Math.hypot(h.x - s.to.x, h.y - s.to.y) < 0.01);
        const depth = round3(-s.to.z);
        if (existing) {
          existing.depthMm = Math.max(existing.depthMm, depth);
        } else {
          holes.push({
            x: round3(s.to.x),
            y: round3(s.to.y),
            depthMm: depth,
            diameterMm: round3(effR * 2),
            cycle: s.canned
          });
        }
      }
    } else if (s.from.z < 0 || s.to.z < 0) {
      minCutX = Math.min(minCutX, s.from.x - effR, s.to.x - effR);
      maxCutX = Math.max(maxCutX, s.from.x + effR, s.to.x + effR);
      minCutY = Math.min(minCutY, s.from.y - effR, s.to.y - effR);
      maxCutY = Math.max(maxCutY, s.from.y + effR, s.to.y + effR);
    }
    deepestZ = Math.min(deepestZ, s.from.z, s.to.z);
  }

  function measureDepthAt(x, y) {
    let minZ = 0;
    for (const s of cutSegs) {
      const toolMeta = profile.default_tools?.[String(s.tool)] || { diameterMm: 10 };
      const dOff = s.cutterComp !== 'G40' && s.d > 0 ? (offsets[String(s.d)]?.d ?? 0) : 0;
      const effR = Math.max(0.5, (toolMeta.diameterMm ?? 10) / 2 + dOff);
      const { dist, t } = distPointToSegment2D(x, y, s.from.x, s.from.y, s.to.x, s.to.y);
      if (dist <= effR + 1e-6) {
        const isVertical = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) < 1e-6;
        const zAtT = isVertical ? Math.min(s.from.z, s.to.z) : (s.from.z + t * (s.to.z - s.from.z));
        if (zAtT < minZ) minZ = zAtT;
      }
    }
    return round3(Math.min(sz, Math.max(0, -minZ)));
  }

  // Sampled Z-map grid for 3D visualization (1mm pitch)
  const gx = Math.min(80, Math.max(20, Math.round(sx)));
  const gy = Math.min(80, Math.max(20, Math.round(sy)));
  const zMap = [];
  for (let iy = 0; iy <= gy; iy++) {
    const row = [];
    const y = (sy * iy) / gy;
    for (let ix = 0; ix <= gx; ix++) {
      const x = (sx * ix) / gx;
      row.push(round3(-measureDepthAt(x, y)));
    }
    zMap.push(row);
  }

  return {
    segments: enrichedSegments,
    cycleTimeSec: round3(cycleTimeSec),
    metrology: {
      type: 'mct-2.5d-analytical',
      holes,
      pocketBounds: minCutX < Infinity ? {
        minX: round3(minCutX),
        maxX: round3(maxCutX),
        minY: round3(minCutY),
        maxY: round3(maxCutY),
        widthX: round3(maxCutX - minCutX),
        widthY: round3(maxCutY - minCutY),
        maxDepthMm: round3(-deepestZ)
      } : null,
      zMap: { gx, gy, sx, sy, sz, grid: zMap },
      measureDepthAt,
      measureHoleAt: (x, y) => holes.find((h) => Math.hypot(h.x - x, h.y - y) < 0.05) || null
    }
  };
}
