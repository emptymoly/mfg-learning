/**
 * FANUC G-code tokenizer (pure ESM, zero DOM/external dependencies).
 */

const WORD_RE = /([A-Za-z])\s*([+-]?(?:\d+\.?\d*|\.\d+))/g;

export function tokenizeLine(rawLine, lineNumber) {
  const comments = [];
  let cleaned = rawLine.replace(/\(([^)]*)\)/g, (_, c) => {
    comments.push(c.trim());
    return ' ';
  });
  const semiIdx = cleaned.indexOf(';');
  if (semiIdx !== -1) {
    comments.push(cleaned.slice(semiIdx + 1).trim());
    cleaned = cleaned.slice(0, semiIdx);
  }
  cleaned = cleaned.trim();
  if (!cleaned || cleaned === '%') {
    return { line: lineNumber, raw: rawLine, nCode: null, nNum: null, program: null, words: [], comments, empty: true };
  }

  const words = [];
  let nCode = null;
  let nNum = null;
  let program = null;

  WORD_RE.lastIndex = 0;
  let m;
  while ((m = WORD_RE.exec(cleaned)) !== null) {
    const letter = m[1].toUpperCase();
    const rawVal = m[2];
    const value = Number(rawVal);
    if (letter === 'N') {
      nCode = `N${rawVal}`;
      nNum = Math.trunc(value);
    } else if (letter === 'O') {
      program = `O${rawVal}`;
    } else {
      words.push({ letter, value, raw: rawVal });
    }
  }

  return {
    line: lineNumber,
    raw: rawLine,
    nCode,
    nNum,
    program,
    words,
    comments,
    empty: words.length === 0 && !program
  };
}

export function tokenizeProgram(gcodeText) {
  const lines = String(gcodeText ?? '').replace(/\r\n/g, '\n').split('\n');
  return lines.map((line, i) => tokenizeLine(line, i + 1));
}
