function round3(v) {
  return Math.round(v * 1000) / 1000;
}

export function getDefaultG54(profile) {
  if (profile.type === 'lathe') {
    return { x: -110, y: 0, z: -180 };
  }
  return { x: -380, y: -200, z: -250 };
}

export function wcsToMcs(point, profile, setup = {}, seg = {}) {
  const g54 = { ...getDefaultG54(profile), ...(setup.g54 || {}) };
  const ws = { x: 0, y: 0, z: 0, ...(setup.workShift || {}) };
  const offsets = setup.toolOffsets || {};

  if (profile.type === 'lathe') {
    const off = offsets[String(seg.offset || seg.tool || 0)] || {};
    const gx = off.geomX ?? 0;
    const gz = off.geomZ ?? 0;
    const wx = off.wearX ?? 0;
    const wz = off.wearZ ?? 0;
    // Lathe X is diameter; machine X stroke is radial.
    return {
      x: round3(g54.x + ws.x + point.x / 2 + (gx + wx) / 2),
      y: 0,
      z: round3(g54.z + ws.z + point.z + gz + wz)
    };
  }

  const hOff = seg.lengthComp === 'G43' && seg.h > 0 ? (offsets[String(seg.h)]?.h ?? 0) : 0;
  return {
    x: round3(g54.x + ws.x + point.x),
    y: round3(g54.y + ws.y + point.y),
    z: round3(g54.z + ws.z + point.z + hOff)
  };
}

/**
 * Expands G00 non-linear (dogleg) moves and checks full-path soft limits (Overtravel).
 */
export function evaluateKinematics(segments, profile, setup = {}) {
  const outSegments = [];
  const overtravels = [];
  const limits = profile.stroke_min_max;
  const rapidRates = profile.rapid_rate;

  function checkPointLimits(mcsPt, seg) {
    for (const axis of profile.axes) {
      const key = axis.toLowerCase();
      const val = mcsPt[key];
      const [minLim, maxLim] = limits[axis];
      if (val < minLim - 1e-6) {
        overtravels.push({
          hazardId: 'HAZ-01',
          line: seg.line,
          nCode: seg.nCode,
          axis,
          direction: '-',
          limitMm: minLim,
          actualMm: val,
          excessMm: round3(minLim - val),
          message: `${axis}축 -오버트래블 (${val}mm < 한계 ${minLim}mm, 초과 ${round3(minLim - val)}mm)`
        });
      } else if (val > maxLim + 1e-6) {
        overtravels.push({
          hazardId: 'HAZ-01',
          line: seg.line,
          nCode: seg.nCode,
          axis,
          direction: '+',
          limitMm: maxLim,
          actualMm: val,
          excessMm: round3(val - maxLim),
          message: `${axis}축 +오버트래블 (${val}mm > 한계 ${maxLim}mm, 초과 ${round3(val - maxLim)}mm)`
        });
      }
    }
  }

  let subId = 1;
  for (const seg of segments) {
    if (seg.motion === 'TOOL_CHANGE' || seg.motion === 'G04') {
      const mcs = wcsToMcs(seg.to, profile, setup, seg);
      outSegments.push({ ...seg, id: subId++, mcsFrom: mcs, mcsTo: mcs });
      continue;
    }

    const mcsFrom = wcsToMcs(seg.from, profile, setup, seg);
    const mcsTo = wcsToMcs(seg.to, profile, setup, seg);

    // G00 non-linear dogleg interpolation (axes move at independent rapid rates)
    if (seg.motion === 'G00' && profile.g00_interpolation === 'non_linear' && !seg.isRefReturn) {
      const dx = Math.abs(mcsTo.x - mcsFrom.x);
      const dy = Math.abs(mcsTo.y - mcsFrom.y);
      const dz = Math.abs(mcsTo.z - mcsFrom.z);
      const tx = rapidRates.X ? dx / rapidRates.X : 0;
      const ty = rapidRates.Y ? dy / rapidRates.Y : 0;
      const tz = rapidRates.Z ? dz / rapidRates.Z : 0;
      const nonZero = [tx, ty, tz].filter((t) => t > 1e-9);
      const tMin = nonZero.length > 1 ? Math.min(...nonZero) : 0;
      const tMax = Math.max(tx, ty, tz);

      if (tMin > 0 && tMax - tMin > 1e-7) {
        const ratio = tMin / tMax;
        const midWcs = {
          x: round3(seg.from.x + (seg.to.x - seg.from.x) * (tx > 0 ? Math.min(1, tMin / tx) : 1)),
          y: round3(seg.from.y + (seg.to.y - seg.from.y) * (ty > 0 ? Math.min(1, tMin / ty) : 1)),
          z: round3(seg.from.z + (seg.to.z - seg.from.z) * (tz > 0 ? Math.min(1, tMin / tz) : 1))
        };
        const midMcs = wcsToMcs(midWcs, profile, setup, seg);
        checkPointLimits(mcsFrom, seg);
        checkPointLimits(midMcs, seg);
        checkPointLimits(mcsTo, seg);

        outSegments.push({
          ...seg,
          id: subId++,
          from: seg.from,
          to: midWcs,
          mcsFrom,
          mcsTo: midMcs,
          doglegPart: 1,
          doglegRatio: round3(ratio)
        });
        outSegments.push({
          ...seg,
          id: subId++,
          from: midWcs,
          to: seg.to,
          mcsFrom: midMcs,
          mcsTo,
          doglegPart: 2
        });
        continue;
      }
    }

    checkPointLimits(mcsFrom, seg);
    checkPointLimits(mcsTo, seg);
    outSegments.push({ ...seg, id: subId++, mcsFrom, mcsTo });
  }

  return { segments: outSegments, overtravels };
}
