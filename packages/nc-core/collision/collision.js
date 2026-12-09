function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function sampleSegment(from, to, steps = 16) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
      z: from.z + (to.z - from.z) * t
    });
  }
  return pts;
}

/**
 * Checks all 10 machining hazards (HAZ-01 ~ HAZ-10) across rigid-body swept segments.
 */
export function evaluateCollisionsAndHazards(segments, profile, stock, setup = {}) {
  const collisions = [];
  const warnings = [];
  const isLathe = profile.type === 'lathe';
  const offsets = setup.toolOffsets || {};
  const seenKeys = new Set();

  function addCollision(item) {
    const key = `${item.hazardId}:${item.line}:${item.pair.join('-')}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    collisions.push({
      ...item,
      penetrationMm: round3(Math.max(0.001, item.penetrationMm ?? 0.1))
    });
  }

  // HAZ-10: Pre-run checks (Lathe L/D ratio & Homing order)
  if (isLathe) {
    const overhang = Math.max(0, (stock.l ?? 100) - (stock.gripLength ?? 30));
    const ld = round3(overhang / Math.max(stock.d ?? 50, 1));
    const steadyLim = profile.ld_thresholds?.steadyRestWarn ?? 6.0;
    const tailLim = profile.ld_thresholds?.tailstockWarn ?? 3.0;
    if (ld > steadyLim) {
      warnings.push({
        hazardId: 'HAZ-10',
        code: 'LD_STEADY_REST',
        line: 0,
        ld,
        message: `선반 돌출비 L/D = ${ld} (> ${steadyLim}): 방진구(Steady Rest) 필수 경고`
      });
    } else if (ld >= tailLim && !setup.tailstockActive) {
      warnings.push({
        hazardId: 'HAZ-10',
        code: 'LD_TAILSTOCK',
        line: 0,
        ld,
        message: `선반 돌출비 L/D = ${ld} (>= ${tailLim}): 심압대(Tailstock) 지지 필요`
      });
    }
    if (Array.isArray(setup.homingSequence) && setup.homingSequence.length >= 2) {
      const ix = setup.homingSequence.indexOf('X');
      const iz = setup.homingSequence.indexOf('Z');
      if (iz !== -1 && (ix === -1 || iz < ix)) {
        warnings.push({
          hazardId: 'HAZ-10',
          code: 'HOMING_ORDER_ERROR',
          line: 0,
          message: '원점 복귀 순서 오류: 선반은 X축 먼저 복귀 후 Z축 복귀해야 합니다.'
        });
      }
    }
  }

  // Track live remaining uncut envelope so G00 retracts or moves through already-cut air do not false-positive
  const stockR = isLathe ? (stock.d ?? 50) / 2 : 0;
  const stockL = isLathe ? (stock.l ?? 100) : (stock.z ?? 25);
  const chuckFaceZ = isLathe ? -Math.max(0, stockL - (stock.gripLength ?? 30)) : 0;
  const chuckOuterR = isLathe ? (profile.chuck?.outerDiameterMm ?? 254) / 2 : 0;

  // Lathe live 1mm-binned outer radius profile; MCT live machined depth list
  const latheBins = isLathe ? new Float64Array(Math.ceil(stockL) + 2).fill(stockR) : null;
  const mctCutHistory = !isLathe ? [] : null;

  function getLatheRemainingR(z) {
    if (z > 0 || z < -stockL) return 0;
    const idx = Math.min(latheBins.length - 1, Math.max(0, Math.round(-z)));
    return latheBins[idx];
  }

  function recordLatheCut(seg) {
    const pts = sampleSegment(seg.from, seg.to, 24);
    const toolMeta = profile.default_tools?.[String(seg.tool)];
    const grooveW = toolMeta?.type === 'groove' ? (toolMeta.widthMm ?? 3.0) : 0;
    for (const p of pts) {
      if (p.z > 0.01 || p.z < -stockL) continue;
      const r = Math.max(0, p.x / 2);
      const zMin = p.z - grooveW;
      const i0 = Math.max(0, Math.floor(-p.z));
      const i1 = Math.min(latheBins.length - 1, Math.ceil(-zMin));
      for (let idx = i0; idx <= i1; idx++) {
        if (r < latheBins[idx]) latheBins[idx] = r;
      }
    }
  }

  function getMctRemainingTopZ(x, y) {
    let topZ = 0;
    for (const c of mctCutHistory) {
      const dx = c.to.x - c.from.x;
      const dy = c.to.y - c.from.y;
      const lenSq = dx * dx + dy * dy;
      const t = lenSq < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - c.from.x) * dx + (y - c.from.y) * dy) / lenSq));
      const dist = Math.hypot(x - (c.from.x + t * dx), y - (c.from.y + t * dy));
      if (dist <= c.r + 0.05) {
        const zCut = lenSq < 1e-12 ? Math.min(c.from.z, c.to.z) : (c.from.z + t * (c.to.z - c.from.z));
        if (zCut < topZ) topZ = zCut;
      }
    }
    return topZ;
  }

  for (const seg of segments) {
    if (seg.motion === 'TOOL_CHANGE' || seg.motion === 'G04' || seg.isRefReturn) continue;

    const isRapid = seg.motion === 'G00';
    const isCut = seg.motion === 'G01' || seg.motion === 'G02' || seg.motion === 'G03';
    const pts = sampleSegment(seg.from, seg.to, 20);

    if (isLathe) {
      const toolKey = String(seg.offset || seg.tool || 0);
      const tOff = offsets[toolKey];
      const toolMeta = profile.default_tools?.[String(seg.tool)] || {};
      const overhang = toolMeta.overhangMm ?? 28;

      // HAZ-06: Missing Lathe Geometry Offset in AUTO
      if (setup.checkMissingOffsets && seg.tool > 0) {
        const missingGeom = !tOff || ((tOff.geomX ?? 0) === 0 && (tOff.geomZ ?? 0) === 0);
        if (missingGeom && (seg.to.z < 5 && Math.abs(seg.to.x) / 2 <= stockR + 5)) {
          addCollision({
            hazardId: 'HAZ-06',
            line: seg.line,
            nCode: seg.nCode,
            pair: [`T0${seg.tool}`, 'Stock'],
            penetrationMm: Math.max(1.0, stockR - Math.abs(seg.to.x) / 2 + 1),
            point: seg.to,
            message: `선반 공구 T0${seg.tool} 형상 보정(OFFSET) 누락(0.000) 상태로 가공 진입`
          });
        }
      }

      for (const p of pts) {
        const r = p.x / 2;
        const remR = getLatheRemainingR(p.z);
        const inRemainingStock = p.z <= -0.05 && p.z >= -stockL && r < remR - 0.05 && r >= -2;
        const isRetractMove = seg.to.x >= seg.from.x - 1e-6 && seg.to.z >= seg.from.z - 1e-6;

        // HAZ-02: G00 Rapid into Remaining Uncut Stock
        if (isRapid && !isRetractMove && inRemainingStock) {
          addCollision({
            hazardId: 'HAZ-02',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['Tool', 'Stock'],
            penetrationMm: Math.min(remR - r, -p.z),
            point: { x: round3(p.x), y: 0, z: round3(p.z) },
            message: `G00 급속이송 중 소재 침투 (X${round3(p.x)}, Z${round3(p.z)})`
          });
          break;
        }

        // HAZ-09: Spindle Stopped (M05) Cutting Entry
        if (isCut && seg.rpm === 0 && inRemainingStock) {
          addCollision({
            hazardId: 'HAZ-09',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['Tool', 'Stock'],
            penetrationMm: Math.min(remR - r, -p.z),
            point: { x: round3(p.x), y: 0, z: round3(p.z) },
            message: `스핀들 정지(M05, 0 RPM) 상태에서 절삭이송(${seg.motion}) 소재 접촉`
          });
          break;
        }

        // HAZ-03: Chuck / 3-Jaw Collision
        if (p.z < chuckFaceZ - 0.05 && r <= chuckOuterR) {
          addCollision({
            hazardId: 'HAZ-03',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['Tool/Holder', 'Chuck/Jaw'],
            penetrationMm: chuckFaceZ - p.z,
            point: { x: round3(p.x), y: 0, z: round3(p.z) },
            message: `척·3조(Jaw) 충돌 검출 (Z${round3(p.z)} < 척 전면 Z${round3(chuckFaceZ)})`
          });
          break;
        }

        // HAZ-04: Turret / Holder <-> Tailstock Interference
        if (setup.tailstockActive) {
          const quillR = (profile.tailstock?.quillDiameterMm ?? 75) / 2;
          // Tailstock cone/quill occupies z >= 2 and radial < quillR
          if (p.z >= 2 && r < quillR && p.z <= 120) {
            addCollision({
              hazardId: 'HAZ-04',
              line: seg.line,
              nCode: seg.nCode,
              pair: ['Turret/Holder', 'Tailstock'],
              penetrationMm: quillR - Math.max(0, r),
              point: { x: round3(p.x), y: 0, z: round3(p.z) },
              message: `터렛/홀더 ↔ 심압대 간섭 (X${round3(p.x)}, Z${round3(p.z)}, 퀼 반경 ${quillR}mm)`
            });
            break;
          }
          // Turret body overhang check near tailstock
          if (p.z >= -overhang && p.z <= 120 && r + overhang < quillR) {
            addCollision({
              hazardId: 'HAZ-04',
              line: seg.line,
              nCode: seg.nCode,
              pair: ['Turret', 'Tailstock'],
              penetrationMm: quillR - (r + overhang),
              point: { x: round3(p.x), y: 0, z: round3(p.z) },
              message: `터렛 본체 ↔ 심압대 간섭`
            });
            break;
          }
        }
      }
      if (isCut && seg.rpm > 0) recordLatheCut(seg);
    } else {
      // 3-Axis MCT Collision Checks
      const sx = stock.x ?? 50;
      const sy = stock.y ?? 50;
      const sz = stock.z ?? 25;
      const viseProt = stock.viseProtrusion ?? 8;
      const toolMeta = profile.default_tools?.[String(seg.tool)] || { diameterMm: 10, fluteLengthMm: 30 };
      const toolR = (toolMeta.diameterMm ?? 10) / 2;
      const fluteLen = toolMeta.fluteLengthMm ?? 30;
      const holderR = (profile.atc?.holderDiameterMm ?? 63) / 2;

      // HAZ-07: MCT Missing or Sign-Inverted G43 H Length Offset
      const hOff = seg.h > 0 ? (offsets[String(seg.h)]?.h ?? 0) : 0;
      const expectedH = offsets[String(seg.h || seg.tool)]?.expectedH;
      const missingH = setup.checkMissingOffsets && (seg.lengthComp !== 'G43' || seg.h === 0 || (expectedH !== undefined && Math.abs(hOff - expectedH) > 5));
      if (missingH && seg.to.z < 5) {
        const pen = expectedH !== undefined ? Math.abs(hOff - expectedH) : Math.max(5, -seg.to.z + 5);
        addCollision({
          hazardId: 'HAZ-07',
          line: seg.line,
          nCode: seg.nCode,
          pair: ['BT40 Holder/Tool', 'Stock/Vise'],
          penetrationMm: pen,
          point: seg.to,
          message: `MCT 길이 보정(G43 H) 누락 또는 오입력 (H${seg.h}=${hOff}mm)으로 Z 과침투`
        });
      }

      const presetter = profile.heightPresetter || { heightMm: 50, diameterMm: 50 };
      const preCx = sx / 2;
      const preCy = sy / 2;
      const preR = presetter.diameterMm / 2;

      for (const p of pts) {
        const inStockXY = p.x + toolR > 0 && p.x - toolR < sx && p.y + toolR > 0 && p.y - toolR < sy;
        const remTopZ = inStockXY ? getMctRemainingTopZ(p.x, p.y) : -sz;
        const inRemainingStock = inStockXY && p.z < remTopZ - 0.05 && p.z >= -sz;
        const isPureZRetract = Math.abs(seg.to.x - seg.from.x) < 1e-6 && Math.abs(seg.to.y - seg.from.y) < 1e-6 && seg.to.z > seg.from.z;

        // HAZ-08: Height Presetter Not Removed
        if (setup.heightPresetterMounted && p.z <= presetter.heightMm && p.z >= 0) {
          const dist = Math.hypot(p.x - preCx, p.y - preCy);
          if (dist < preR + toolR) {
            addCollision({
              hazardId: 'HAZ-08',
              line: seg.line,
              nCode: seg.nCode,
              pair: ['Tool', 'HeightPresetter'],
              penetrationMm: Math.min(presetter.heightMm - p.z, preR + toolR - dist),
              point: { x: round3(p.x), y: round3(p.y), z: round3(p.z) },
              message: `하이트프리세터(높이 ${presetter.heightMm}mm) 미제거 상태 이동 충돌`
            });
            break;
          }
        }

        // HAZ-02: G00 Rapid Penetration into Remaining Uncut Stock
        if (isRapid && !isPureZRetract && inRemainingStock) {
          addCollision({
            hazardId: 'HAZ-02',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['Tool', 'Stock'],
            penetrationMm: remTopZ - p.z,
            point: { x: round3(p.x), y: round3(p.y), z: round3(p.z) },
            message: `G00 급속이송 중 소재 침투 (X${round3(p.x)}, Y${round3(p.y)}, Z${round3(p.z)})`
          });
          break;
        }

        // HAZ-09: Spindle Stopped (M05) Cutting Entry
        if (isCut && seg.rpm === 0 && inRemainingStock) {
          addCollision({
            hazardId: 'HAZ-09',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['Tool', 'Stock'],
            penetrationMm: remTopZ - p.z,
            point: { x: round3(p.x), y: round3(p.y), z: round3(p.z) },
            message: `스핀들 정지(M05, 0 RPM) 상태에서 절삭이송(${seg.motion}) 소재 접촉`
          });
          break;
        }

        // HAZ-05: Holder / Tool <-> Vise Jaw or Holder <-> Stock Top
        const holderBottomZ = p.z + fluteLen;
        if (holderBottomZ < 0 && p.x + holderR > 0 && p.x - holderR < sx && p.y + holderR > 0 && p.y - holderR < sy) {
          addCollision({
            hazardId: 'HAZ-05',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['BT40 Holder', 'Stock'],
            penetrationMm: -holderBottomZ,
            point: { x: round3(p.x), y: round3(p.y), z: round3(p.z) },
            message: `BT40 홀더 ↔ 소재 상면 충돌 (유효 날장 ${fluteLen}mm 초과)`
          });
          break;
        }
        // Vise jaws sit outside y ∈ [0, sy] at z <= -viseProtrusion
        if (p.z <= -viseProt - 0.05 && (p.y - toolR < 0 || p.y + toolR > sy) && p.x + toolR > -20 && p.x - toolR < sx + 20) {
          addCollision({
            hazardId: 'HAZ-05',
            line: seg.line,
            nCode: seg.nCode,
            pair: ['Tool/Holder', 'Vise Jaw'],
            penetrationMm: (-viseProt) - p.z,
            point: { x: round3(p.x), y: round3(p.y), z: round3(p.z) },
            message: `공구/홀더 ↔ 바이스 조 충돌 (Z${round3(p.z)} <= 바이스 상면 Z-${viseProt})`
          });
          break;
        }
      }
      if (isCut && seg.rpm > 0) {
        mctCutHistory.push({ from: seg.from, to: seg.to, r: toolR });
      }
    }
  }

  return { collisions, warnings };
}
