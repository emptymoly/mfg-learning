import { tokenizeProgram } from './tokenizer.js';

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function getWord(words, letter) {
  const w = words.find((x) => x.letter === letter);
  return w ? w.value : undefined;
}

function getWords(words, letter) {
  return words.filter((x) => x.letter === letter).map((x) => x.value);
}

function computeLatheRpm(modal, diameterMm, maxRpm) {
  if (modal.spindleState === 'M05') return 0;
  if (modal.spindleMode === 'G96') {
    const d = Math.max(Math.abs(diameterMm), 1);
    const raw = (1000 * modal.vc) / (Math.PI * d);
    return Math.round(Math.min(raw, modal.spindleClamp, maxRpm));
  }
  return Math.round(Math.min(modal.rpm, maxRpm));
}

function evaluateProfileXAtZ(contour, z) {
  // Contour is a list of { x, z } points from startZ (higher) to endZ (lower).
  let minX = Infinity;
  for (let i = 0; i < contour.length; i++) {
    const p = contour[i];
    if (i === 0) {
      if (Math.abs(z - p.z) < 1e-6) minX = Math.min(minX, p.x);
      continue;
    }
    const a = contour[i - 1];
    const b = p;
    const zMin = Math.min(a.z, b.z);
    const zMax = Math.max(a.z, b.z);
    if (z >= zMin - 1e-6 && z <= zMax + 1e-6) {
      if (Math.abs(b.z - a.z) < 1e-6) {
        minX = Math.min(minX, Math.min(a.x, b.x));
      } else {
        const t = (z - a.z) / (b.z - a.z);
        const x = a.x + t * (b.x - a.x);
        minX = Math.min(minX, x);
      }
    }
  }
  return minX;
}

function findStopZForPassX(contour, passX) {
  // Find the deepest Z (most negative) where contour X <= passX (monotonic turning profile).
  if (contour.length === 0) return 0;
  let stopZ = contour[0].z;
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1];
    const b = contour[i];
    if (a.x <= passX + 1e-6 && b.x <= passX + 1e-6) {
      stopZ = Math.min(stopZ, a.z, b.z);
    } else if ((a.x <= passX && b.x > passX) || (a.x > passX && b.x <= passX)) {
      const t = (passX - a.x) / (b.x - a.x);
      const zInt = a.z + t * (b.z - a.z);
      stopZ = Math.min(stopZ, zInt);
      if (b.x > passX) break;
    } else {
      break;
    }
  }
  return round3(stopZ);
}

/**
 * Parses FANUC 0i-TF (lathe) and 0i-MF Plus (MCT) programs into standardized CL segments.
 */
export function parseFanucProgram(gcodeText, profile, options = {}) {
  const isLathe = profile.type === 'lathe';
  const tokens = tokenizeProgram(gcodeText);
  const warnings = [];
  const segments = [];
  let segId = 1;

  const startPos = options.startPos
    ? { x: options.startPos.x ?? 0, y: options.startPos.y ?? 0, z: options.startPos.z ?? 0 }
    : isLathe
      ? { x: (options.stock?.d ?? 50) + 10, y: 0, z: 50 }
      : { x: 0, y: 0, z: 100 };

  const modal = {
    motion: 'G00',
    plane: isLathe ? 'G18' : 'G17',
    distance: 'G90',
    feedMode: isLathe ? 'G99' : 'G94',
    spindleMode: 'G97',
    spindleClamp: profile.max_rpm,
    spindleState: 'M05',
    wcs: 'G54',
    cutterComp: 'G40',
    lengthComp: 'G49',
    returnMode: 'G98',
    cannedCycle: 'G80',
    cannedR: 5,
    cannedZ: 0,
    cannedQ: 2,
    rigidTap: false,
    coolant: 'M09',
    tool: 0,
    offset: 0,
    h: 0,
    d: 0,
    rpm: 0,
    vc: 0,
    feed: 0
  };

  let pos = { ...startPos };
  let pendingG71 = null;
  let pendingG76 = null;
  let programName = null;

  // Build N-number lookup for G70/G71 P..Q contour blocks
  const nIndexMap = new Map();
  tokens.forEach((tok, idx) => {
    if (tok.nNum !== null && !nIndexMap.has(tok.nNum)) {
      nIndexMap.set(tok.nNum, idx);
    }
  });

  function pushSegment(lineTok, motion, to, extra = {}) {
    const from = { ...pos };
    const next = { x: round3(to.x), y: round3(to.y), z: round3(to.z) };
    const rpm = isLathe
      ? computeLatheRpm(modal, Math.max(from.x, next.x), profile.max_rpm)
      : (modal.spindleState === 'M05' ? 0 : Math.min(modal.rpm, profile.max_rpm));

    segments.push({
      id: segId++,
      line: lineTok.line,
      nCode: lineTok.nCode || `L${lineTok.line}`,
      motion,
      from,
      to: next,
      plane: modal.plane,
      wcs: modal.wcs,
      cutterComp: modal.cutterComp,
      lengthComp: modal.lengthComp,
      tool: modal.tool,
      offset: modal.offset,
      h: modal.h,
      d: modal.d,
      rpm,
      spindleState: modal.spindleState,
      feed: extra.feed ?? modal.feed,
      feedMode: modal.feedMode,
      arc: extra.arc ?? null,
      dwellSec: extra.dwellSec ?? 0,
      toolChange: extra.toolChange ?? false,
      canned: extra.canned ?? null,
      isRefReturn: extra.isRefReturn ?? false
    });
    pos = next;
  }

  function extractContour(pNum, qNum) {
    const startIdx = nIndexMap.get(pNum);
    const endIdx = nIndexMap.get(qNum);
    if (startIdx === undefined || endIdx === undefined || endIdx < startIdx) return [];
    const pts = [];
    let cx = pos.x;
    let cz = pos.z;
    let cmotion = 'G01';
    for (let i = startIdx; i <= endIdx; i++) {
      const t = tokens[i];
      if (t.empty) continue;
      const gs = getWords(t.words, 'G');
      for (const g of gs) {
        if (g === 0) cmotion = 'G00';
        else if (g === 1) cmotion = 'G01';
        else if (g === 2) cmotion = 'G02';
        else if (g === 3) cmotion = 'G03';
      }
      const x = getWord(t.words, 'X');
      const z = getWord(t.words, 'Z');
      const u = getWord(t.words, 'U');
      const w = getWord(t.words, 'W');
      const r = getWord(t.words, 'R');
      const f = getWord(t.words, 'F');
      if (x !== undefined) cx = x;
      if (u !== undefined) cx = round3(cx + u);
      if (z !== undefined) cz = z;
      if (w !== undefined) cz = round3(cz + w);
      pts.push({ tok: t, motion: cmotion, x: cx, z: cz, r, f });
    }
    return pts;
  }

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.program) programName = tok.program;
    if (tok.empty) continue;

    const gCodes = getWords(tok.words, 'G');
    const mCodes = getWords(tok.words, 'M');

    // Tool & Offset words
    const tWord = tok.words.find((w) => w.letter === 'T');
    if (tWord) {
      if (isLathe) {
        const rawT = tWord.raw.replace(/\./g, '').padStart(4, '0');
        const toolNum = Number(rawT.slice(0, 2));
        const offNum = Number(rawT.slice(2, 4));
        const changed = toolNum !== modal.tool;
        modal.tool = toolNum;
        modal.offset = offNum;
        if (changed) {
          pushSegment(tok, 'TOOL_CHANGE', pos, { toolChange: true });
        }
      } else {
        modal.tool = Math.trunc(tWord.value);
      }
    }

    const hVal = getWord(tok.words, 'H');
    if (hVal !== undefined) modal.h = Math.trunc(hVal);
    const dVal = getWord(tok.words, 'D');
    if (dVal !== undefined) modal.d = Math.trunc(dVal);
    const fVal = getWord(tok.words, 'F');
    if (fVal !== undefined) modal.feed = fVal;

    // M-codes
    let hasToolChangeM06 = false;
    for (const m of mCodes) {
      if (m === 3) modal.spindleState = 'M03';
      else if (m === 4) modal.spindleState = 'M04';
      else if (m === 5) modal.spindleState = 'M05';
      else if (m === 6) hasToolChangeM06 = true;
      else if (m === 8) modal.coolant = 'M08';
      else if (m === 9) modal.coolant = 'M09';
      else if (m === 29) modal.rigidTap = true;
    }

    // S-word (check if G50 clamp on same block)
    const sVal = getWord(tok.words, 'S');
    if (sVal !== undefined) {
      if (gCodes.includes(50)) {
        modal.spindleClamp = sVal;
      } else if (gCodes.includes(96) || (modal.spindleMode === 'G96' && !gCodes.includes(97))) {
        modal.vc = sVal;
      } else {
        modal.rpm = sVal;
      }
    }

    if (hasToolChangeM06) {
      pushSegment(tok, 'TOOL_CHANGE', pos, { toolChange: true });
    }

    // Process G-codes
    let isG28 = false;
    let isG04 = false;
    let isG70 = false;
    let isG71 = false;
    let isG76 = false;
    let explicitMotion = null;

    for (const g of gCodes) {
      if (g === 0) { modal.motion = 'G00'; explicitMotion = 'G00'; }
      else if (g === 1) { modal.motion = 'G01'; explicitMotion = 'G01'; }
      else if (g === 2) { modal.motion = 'G02'; explicitMotion = 'G02'; }
      else if (g === 3) { modal.motion = 'G03'; explicitMotion = 'G03'; }
      else if (g === 4) isG04 = true;
      else if (g === 5.1) { /* AICC G05.1 Q1 accepted */ }
      else if (g === 17) modal.plane = 'G17';
      else if (g === 18) modal.plane = 'G18';
      else if (g === 19) modal.plane = 'G19';
      else if (g === 28) isG28 = true;
      else if (g === 40) modal.cutterComp = 'G40';
      else if (g === 41) modal.cutterComp = 'G41';
      else if (g === 42) modal.cutterComp = 'G42';
      else if (g === 43) modal.lengthComp = 'G43';
      else if (g === 49) { modal.lengthComp = 'G49'; modal.h = 0; }
      else if (g === 50) { /* handled above */ }
      else if (g >= 54 && g <= 59) modal.wcs = `G${g}`;
      else if (g === 70) isG70 = true;
      else if (g === 71) isG71 = true;
      else if (g === 76) isG76 = true;
      else if (g === 80) { modal.cannedCycle = 'G80'; modal.rigidTap = false; }
      else if (g === 81) modal.cannedCycle = 'G81';
      else if (g === 83) modal.cannedCycle = 'G83';
      else if (g === 84) modal.cannedCycle = 'G84';
      else if (g === 90) modal.distance = 'G90';
      else if (g === 91) modal.distance = 'G91';
      else if (g === 94) modal.feedMode = 'G94';
      else if (g === 95) modal.feedMode = 'G95';
      else if (g === 96) modal.spindleMode = 'G96';
      else if (g === 97) modal.spindleMode = 'G97';
      else if (g === 98) { if (isLathe) modal.feedMode = 'G98'; else modal.returnMode = 'G98'; }
      else if (g === 99) { if (isLathe) modal.feedMode = 'G99'; else modal.returnMode = 'G99'; }
    }

    // G04 Dwell
    if (isG04) {
      const pVal = getWord(tok.words, 'P');
      const xDwell = getWord(tok.words, 'X');
      const dwellSec = xDwell !== undefined ? xDwell : (pVal !== undefined ? pVal / 1000 : 0);
      pushSegment(tok, 'G04', pos, { dwellSec });
      continue;
    }

    // G28 Reference Return
    if (isG28) {
      const hasX = getWord(tok.words, 'X') !== undefined || getWord(tok.words, 'U') !== undefined;
      const hasY = getWord(tok.words, 'Y') !== undefined || getWord(tok.words, 'V') !== undefined;
      const hasZ = getWord(tok.words, 'Z') !== undefined || getWord(tok.words, 'W') !== undefined;
      const refTarget = {
        x: hasX ? (isLathe ? (options.stock?.d ?? 50) + 60 : 0) : pos.x,
        y: hasY ? 0 : pos.y,
        z: hasZ ? (isLathe ? 100 : 120) : pos.z
      };
      pushSegment(tok, 'G00', refTarget, { isRefReturn: true });
      continue;
    }

    // Lathe G71 Roughing Cycle
    if (isG71 && isLathe) {
      const pVal = getWord(tok.words, 'P');
      const qVal = getWord(tok.words, 'Q');
      if (pVal === undefined) {
        pendingG71 = {
          doc: Math.abs(getWord(tok.words, 'U') ?? 1.5),
          retract: Math.abs(getWord(tok.words, 'R') ?? 0.5)
        };
      } else {
        const doc = pendingG71?.doc ?? 1.5;
        const retract = pendingG71?.retract ?? 0.5;
        const ux = getWord(tok.words, 'U') ?? 0;
        const wz = getWord(tok.words, 'W') ?? 0;
        const contour = extractContour(Math.trunc(pVal), Math.trunc(qVal));
        const startX = pos.x;
        const startZ = pos.z;
        if (contour.length >= 2) {
          const minContourX = Math.min(...contour.map((c) => c.x)) + ux;
          let curX = startX - doc * 2; // U is radial depth of cut, diameter steps by 2*doc
          if (curX < minContourX) curX = minContourX;
          while (curX >= minContourX - 1e-6) {
            const stopZ = findStopZForPassX(contour, curX - ux) + wz;
            pushSegment(tok, 'G00', { x: curX, y: 0, z: startZ }, { canned: 'G71' });
            pushSegment(tok, 'G01', { x: curX, y: 0, z: stopZ }, { canned: 'G71' });
            pushSegment(tok, 'G00', { x: curX + retract * 2, y: 0, z: stopZ + retract }, { canned: 'G71' });
            pushSegment(tok, 'G00', { x: curX + retract * 2, y: 0, z: startZ }, { canned: 'G71' });
            if (Math.abs(curX - minContourX) < 1e-6) break;
            curX = Math.max(minContourX, round3(curX - doc * 2));
          }
          pushSegment(tok, 'G00', { x: startX, y: 0, z: startZ }, { canned: 'G71' });
        }
        pendingG71 = null;
      }
      continue;
    }

    // Lathe G70 Finishing Cycle
    if (isG70 && isLathe) {
      const pVal = getWord(tok.words, 'P');
      const qVal = getWord(tok.words, 'Q');
      if (pVal !== undefined && qVal !== undefined) {
        const contour = extractContour(Math.trunc(pVal), Math.trunc(qVal));
        const returnPos = { ...pos };
        for (const pt of contour) {
          const arc = (pt.motion === 'G02' || pt.motion === 'G03') && pt.r !== undefined ? { r: pt.r } : null;
          pushSegment(pt.tok, pt.motion, { x: pt.x, y: 0, z: pt.z }, { canned: 'G70', arc, feed: pt.f ?? modal.feed });
        }
        pushSegment(tok, 'G00', returnPos, { canned: 'G70' });
      }
      continue;
    }

    // Lathe G76 Threading Cycle
    if (isG76 && isLathe) {
      const xMinor = getWord(tok.words, 'X');
      const zEnd = getWord(tok.words, 'Z');
      if (xMinor === undefined) {
        pendingG76 = {
          p: getWord(tok.words, 'P') ?? 20060,
          minDocMm: (getWord(tok.words, 'Q') ?? 100) / 1000,
          finishMm: getWord(tok.words, 'R') ?? 0.05
        };
      } else {
        const depthMm = (getWord(tok.words, 'P') ?? 974) / 1000;
        const firstDocMm = (getWord(tok.words, 'Q') ?? 300) / 1000;
        const pitch = getWord(tok.words, 'F') ?? 1.5;
        const majorD = round3(xMinor + depthMm * 2);
        const startX = pos.x;
        const startZ = pos.z;
        const passes = Math.max(2, Math.ceil(depthMm / Math.max(firstDocMm, 0.1)));
        for (let k = 1; k <= passes; k++) {
          const frac = Math.sqrt(k / passes);
          const passD = round3(majorD - 2 * depthMm * frac);
          pushSegment(tok, 'G00', { x: passD, y: 0, z: startZ }, { canned: 'G76', feed: pitch });
          pushSegment(tok, 'G01', { x: passD, y: 0, z: zEnd }, { canned: 'G76', feed: pitch });
          pushSegment(tok, 'G00', { x: startX, y: 0, z: zEnd }, { canned: 'G76' });
          pushSegment(tok, 'G00', { x: startX, y: 0, z: startZ }, { canned: 'G76' });
        }
        pendingG76 = null;
      }
      continue;
    }

    // Coordinates on block
    const xW = getWord(tok.words, 'X');
    const yW = getWord(tok.words, 'Y');
    const zW = getWord(tok.words, 'Z');
    const uW = getWord(tok.words, 'U');
    const wW = getWord(tok.words, 'W');
    const rW = getWord(tok.words, 'R');
    const qW = getWord(tok.words, 'Q');
    const iW = getWord(tok.words, 'I');
    const jW = getWord(tok.words, 'J');
    const kW = getWord(tok.words, 'K');

    const hasAxisMove = [xW, yW, zW, uW, wW].some((v) => v !== undefined);

    // MCT Canned Cycles (G81, G83, G84)
    if (!isLathe && modal.cannedCycle !== 'G80' && hasAxisMove) {
      if (rW !== undefined) modal.cannedR = rW;
      if (zW !== undefined) modal.cannedZ = modal.distance === 'G91' ? round3(pos.z + zW) : zW;
      if (qW !== undefined) modal.cannedQ = Math.abs(qW);

      const targetX = xW !== undefined ? (modal.distance === 'G91' ? round3(pos.x + xW) : xW) : pos.x;
      const targetY = yW !== undefined ? (modal.distance === 'G91' ? round3(pos.y + yW) : yW) : pos.y;
      const initZ = pos.z;
      const rPlane = modal.cannedR;
      const bottomZ = modal.cannedZ;
      const retZ = modal.returnMode === 'G98' ? Math.max(initZ, rPlane) : rPlane;

      pushSegment(tok, 'G00', { x: targetX, y: targetY, z: initZ }, { canned: modal.cannedCycle });
      pushSegment(tok, 'G00', { x: targetX, y: targetY, z: rPlane }, { canned: modal.cannedCycle });

      if (modal.cannedCycle === 'G83') {
        const peck = Math.max(modal.cannedQ, 0.5);
        let curZ = rPlane;
        while (curZ > bottomZ + 1e-6) {
          const nextZ = Math.max(bottomZ, round3(curZ - peck));
          pushSegment(tok, 'G01', { x: targetX, y: targetY, z: nextZ }, { canned: 'G83' });
          pushSegment(tok, 'G00', { x: targetX, y: targetY, z: rPlane }, { canned: 'G83' });
          if (nextZ > bottomZ) {
            pushSegment(tok, 'G00', { x: targetX, y: targetY, z: Math.min(rPlane, nextZ + 1) }, { canned: 'G83' });
          }
          curZ = nextZ;
        }
      } else {
        // G81 or G84
        pushSegment(tok, 'G01', { x: targetX, y: targetY, z: bottomZ }, { canned: modal.cannedCycle });
        const retractMotion = modal.cannedCycle === 'G84' ? 'G01' : 'G00';
        pushSegment(tok, retractMotion, { x: targetX, y: targetY, z: retZ }, { canned: modal.cannedCycle });
      }
      if (pos.z !== retZ) {
        pushSegment(tok, 'G00', { x: targetX, y: targetY, z: retZ }, { canned: modal.cannedCycle });
      }
      continue;
    }

    // Standard Motion (G00 / G01 / G02 / G03)
    if (hasAxisMove) {
      let nextX = pos.x;
      let nextY = pos.y;
      let nextZ = pos.z;

      if (isLathe) {
        if (xW !== undefined) nextX = modal.distance === 'G91' ? pos.x + xW : xW;
        if (uW !== undefined) nextX = pos.x + uW;
        if (zW !== undefined) nextZ = modal.distance === 'G91' ? pos.z + zW : zW;
        if (wW !== undefined) nextZ = pos.z + wW;
      } else {
        if (xW !== undefined) nextX = modal.distance === 'G91' ? pos.x + xW : xW;
        if (yW !== undefined) nextY = modal.distance === 'G91' ? pos.y + yW : yW;
        if (zW !== undefined) nextZ = modal.distance === 'G91' ? pos.z + zW : zW;
      }

      const motion = explicitMotion ?? modal.motion;
      const arc = (motion === 'G02' || motion === 'G03')
        ? { r: rW ?? null, i: iW ?? null, j: jW ?? null, k: kW ?? null }
        : null;

      pushSegment(tok, motion, { x: nextX, y: nextY, z: nextZ }, { arc });
    }
  }

  return {
    programName,
    segments,
    warnings,
    finalModal: modal
  };
}
