/**
 * FANUC 0i 조작반 (NC 유닛 LCD + MDI 키패드 + 기계 조작반 MOP)
 * 모든 버튼은 data-act / data-target 속성으로 식별되어 학습 단계 강조(guide)에 쓰인다.
 */

const f3 = (v) => (v === null || v === undefined ? '   ----  ' : (v >= 0 ? ' ' : '') + v.toFixed(3));
const pad = (s, n) => String(s).padStart(n, ' ');

function lcdPos(m, run) {
  const L = m.isLathe;
  const a = m.abs();
  const r = m.rel();
  const mc = m.mach;
  const axes = L ? [['X', 'U', 'x'], ['Z', 'W', 'z']] : [['X', 'X', 'x'], ['Y', 'Y', 'y'], ['Z', 'Z', 'z']];
  const rows = axes.map(([abs, rel, k]) => `
    <div class="lp-row"><span class="lp-ax">${rel}</span><span class="lp-v">${f3(r[k])}</span><span class="lp-ax">${abs}</span><span class="lp-v">${f3(a[k])}</span><span class="lp-ax dim">${abs}</span><span class="lp-v dim">${f3(mc[k])}</span></div>`).join('');
  const dtg = run?.dtg ? axes.map(([abs, , k]) => `${abs}${f3(run.dtg[k])}`).join(' ') : '';
  return `
    <div class="lcd-title"><span>현재 위치 (종합)</span><span>O${run ? run.prog : '0000'} N${pad(run?.line ?? 0, 4).replace(/ /g, '0')}</span></div>
    <div class="lp-head"><span>(상대)</span><span>(절대)</span><span>(기계)</span></div>
    ${rows}
    <div class="lp-foot">
      <span>F ${run?.feed ?? 0}</span><span>S ${m.rpm}</span><span>T${String(m.tool).padStart(2, '0')}${L ? String(m.tool).padStart(2, '0') : ''}</span>${!L && m.g43 ? `<span>G43 H${String(m.g43).padStart(2, '0')}</span>` : ''}
    </div>
    ${dtg ? `<div class="lp-dtg">잔여 ${dtg}</div>` : ''}`;
}

function lcdProg(m, run) {
  if (m.mode === 'MDI') {
    const lines = m.mdiProg.split(';').filter(Boolean);
    return `
      <div class="lcd-title"><span>프로그램 (MDI)</span><span>O0000</span></div>
      <div class="lprog">
        <div>O0000;</div>
        ${lines.map((l) => `<div>${l};</div>`).join('')}
        <div class="lprog-end">%</div>
      </div>`;
  }
  const code = run?.code || [];
  const cur = run?.line ?? 0;
  const start = Math.max(0, cur - 4);
  return `
    <div class="lcd-title"><span>프로그램 (${m.mode})</span><span>${run?.prog ? 'O' + run.prog : ''}</span></div>
    <div class="lprog">${code.slice(start, start + 9).map((l, i) => `<div class="${start + i + 1 === cur ? 'cur' : ''}">${l.replace(/</g, '&lt;')}</div>`).join('')}</div>`;
}

function lcdOfs(m) {
  if (m.isLathe) {
    const tab = m.ofsView === 'GEOM' ? m.geom : m.wear;
    const rows = [1, 3, 5, 7].map((n) => `
      <div class="lo-row ${m.ofsCursor === n ? 'cur' : ''}" data-act="ofs-row" data-row="${n}" data-target="ofs-row-${n}">
        <span>G0${String(n).padStart(2, '0')}</span><span>${f3(tab[n].x)}</span><span>${f3(tab[n].z)}</span><span>${n === 5 ? '0.200' : n === 7 ? '0.100' : n === 3 ? '0.400' : '0.800'}</span><span>${n === 5 ? 8 : 3}</span>
      </div>`).join('');
    return `
      <div class="lcd-title"><span>공구 보정 / ${m.ofsView === 'GEOM' ? '형상' : '마모'}</span><span>T${String(m.tool).padStart(2, '0')}</span></div>
      <div class="lo-head"><span>번호</span><span>X축</span><span>Z축</span><span>반경</span><span>TIP</span></div>
      ${rows}
      <div class="lp-foot"><span>상대 U${f3(m.rel().x)}</span><span>W${f3(m.rel().z)}</span></div>`;
  }
  if (m.ofsView === 'WORK') {
    const rows = ['x', 'y', 'z'].map((k) => `
      <div class="lo-row"><span>${k.toUpperCase()}</span><span>${m.g54Set[k] ? f3(m.g54[k]) : f3(0)}</span><span class="dim">${m.g54Set[k] ? '측정됨' : ''}</span></div>`).join('');
    return `
      <div class="lcd-title"><span>워크 좌표계 설정</span><span>G54</span></div>
      <div class="lo-head"><span>(G54)</span><span>값</span><span></span></div>
      ${rows}
      <div class="lp-foot"><span>기계 X${f3(m.mach.x)}</span><span>Y${f3(m.mach.y)}</span><span>Z${f3(m.mach.z)}</span></div>`;
  }
  const col = m.ofsCol || 'H';
  const rows = [1, 2, 3, 4, 5].map((n) => `
    <div class="lo-row ${m.ofsCursor === n ? 'cur' : ''}">
      <span>${String(n).padStart(3, '0')}</span>
      <span class="cell ${m.ofsCursor === n && col === 'H' ? 'sel' : ''}" data-act="ofs-cell" data-row="${n}" data-col="H">${f3(m.H[n])}</span>
      <span class="cell ${m.ofsCursor === n && col === 'D' ? 'sel' : ''}" data-act="ofs-cell" data-row="${n}" data-col="D">${f3(m.D[n])}</span>
    </div>`).join('');
  return `
    <div class="lcd-title"><span>공구 보정 (길이 H / 경 D)</span><span>T${String(m.tool).padStart(2, '0')}</span></div>
    <div class="lo-head"><span>번호</span><span>형상(H)</span><span>형상(D)</span></div>
    ${rows}
    <div class="lp-foot"><span>절대 Z${f3(m.abs().z)}</span></div>`;
}

function lcdAlarm(m) {
  return `
    <div class="lcd-title"><span>알람 메시지</span><span></span></div>
    <div class="lalarm">${m.alarm ? `<b>${m.alarm.code}</b> ${m.alarm.msg}` : '알람 없음'}</div>`;
}

function softkeys(m) {
  if (m.screen === 'POS') return [['절대', 'pos-abs'], ['상대', 'pos-rel'], ['종합', 'pos-all'], ['ORIGIN', 'sk-ORIGIN'], ['', '']];
  if (m.screen === 'OFS') {
    if (m.isLathe) return [['형상', 'sk-GEOM'], ['마모', 'sk-WEAR'], ['측정', 'sk-MEASURE'], ['+입력', 'sk-PLUS'], ['입력', 'sk-INPUT']];
    return [['보정', 'sk-TOOL'], ['좌표계', 'sk-WORK'], ['측정', 'sk-MEASURE'], ['+입력', 'sk-PLUS'], ['입력', 'sk-INPUT']];
  }
  if (m.screen === 'PROG') return [['프로그램', ''], ['MDI', ''], ['', ''], ['', ''], ['', '']];
  return [['알람', ''], ['', ''], ['', ''], ['', ''], ['', '']];
}

export function renderPanel(m, ui) {
  const L = m.isLathe;
  const run = ui.run;
  const screen = m.alarm && m.screen !== 'ALARM' ? m.screen : m.screen;
  const lcd = screen === 'POS' ? lcdPos(m, run) : screen === 'PROG' ? lcdProg(m, run) : screen === 'OFS' ? lcdOfs(m) : lcdAlarm(m);
  const sk = softkeys(m);
  const addr = L
    ? ['O', 'N', 'G', 'X', 'Z', 'U', 'W', 'F', 'M', 'S', 'T', 'R']
    : ['O', 'N', 'G', 'X', 'Y', 'Z', 'H', 'D', 'M', 'S', 'T', 'R'];
  const keyBtn = (k, cls = '') => `<button type="button" class="k ${cls}" data-act="key" data-k="${k}" data-target="key-${k}">${k}</button>`;
  const modes = ['EDIT', 'AUTO', 'MDI', 'HANDLE', 'JOG', 'REF'];
  const modeLabel = { EDIT: '편집', AUTO: '자동', MDI: 'MDI', HANDLE: '핸들', JOG: '조그', REF: '원점' };
  const axes = m.profile.axes;

  return `
  <div class="fanuc">
    <div class="nc-unit">
      <div class="lcd-col">
        <div class="lcd ${m.alarm ? 'has-alarm' : ''}">
          ${lcd}
          <div class="lcd-status">
            <span class="st-mode">${m.mode}</span>
            <span class="st-buf">&gt;${m.keyBuf}<i class="caret"></i></span>
            ${m.alarm ? '<span class="st-alm">ALM</span>' : ''}
          </div>
        </div>
        <div class="softkeys">
          ${sk.map(([label, act]) => `<button type="button" class="sk" ${act ? `data-act="${act}" data-target="${act}"` : 'disabled'}>${label}</button>`).join('')}
        </div>
      </div>
      <div class="keypad">
        ${addr.map((k) => keyBtn(k)).join('')}
        ${keyBtn('7', 'num')}${keyBtn('8', 'num')}${keyBtn('9', 'num')}<button type="button" class="k fn" data-act="key" data-k="EOB" data-target="key-EOB">EOB</button>
        ${keyBtn('4', 'num')}${keyBtn('5', 'num')}${keyBtn('6', 'num')}<button type="button" class="k fn" data-act="key" data-k="CAN" data-target="key-CAN">CAN</button>
        ${keyBtn('1', 'num')}${keyBtn('2', 'num')}${keyBtn('3', 'num')}<button type="button" class="k fn" data-act="insert" data-target="key-INSERT">INSERT</button>
        ${keyBtn('-', 'num')}${keyBtn('0', 'num')}${keyBtn('.', 'num')}<button type="button" class="k reset" data-act="reset" data-target="key-RESET">RESET</button>
        <button type="button" class="k scr ${m.screen === 'POS' ? 'on' : ''}" data-act="screen" data-s="POS" data-target="fn-POS">POS</button>
        <button type="button" class="k scr ${m.screen === 'PROG' ? 'on' : ''}" data-act="screen" data-s="PROG" data-target="fn-PROG">PROG</button>
        <button type="button" class="k scr ${m.screen === 'OFS' ? 'on' : ''}" data-act="screen" data-s="OFS" data-target="fn-OFS">OFS/SET</button>
        <button type="button" class="k scr ${m.screen === 'ALARM' ? 'on' : ''} ${m.alarm ? 'blink' : ''}" data-act="screen" data-s="ALARM" data-target="fn-ALARM">MESSAGE</button>
      </div>
    </div>

    <div class="mop">
      <div class="mop-col mpg-col">
        <div class="mop-lbl">수동 펄스 발생기 (MPG)</div>
        <div class="mpg" data-act="mpg-wheel" data-target="mpg-wheel" title="드래그해서 돌리기">
          <div class="mpg-ring" style="transform:rotate(${ui.mpgAngle || 0}deg)">
            ${Array.from({ length: 50 }, (_, i) => `<i style="transform:rotate(${i * 7.2}deg)"></i>`).join('')}
            <span class="mpg-knob"></span>
          </div>
          <div class="mpg-hub">${m.axis}<small>×${m.mult}</small></div>
        </div>
        <div class="jog-row">
          <button type="button" class="mbtn big" data-act="jog" data-dir="-1" data-target="mpg-minus">−</button>
          <button type="button" class="mbtn big" data-act="jog" data-dir="1" data-target="mpg-plus" data-target2="jog-plus">+</button>
        </div>
      </div>

      <div class="mop-col">
        <div class="mop-lbl">모드</div>
        <div class="grid3">
          ${modes.map((md) => `<button type="button" class="mbtn ${m.mode === md ? 'on' : ''}" data-act="mode" data-mode="${md}" data-target="mode-${md}"><b>${md}</b><small>${modeLabel[md]}</small></button>`).join('')}
        </div>
        <div class="mop-lbl">축 선택 · 핸들 배율</div>
        <div class="grid3">
          ${axes.map((ax) => `<button type="button" class="mbtn ${m.axis === ax ? 'on' : ''} ${m.homed[ax] ? 'homed' : ''}" data-act="axis" data-ax="${ax}" data-target="axis-${ax}">${ax}${m.homed[ax] ? '<em>●</em>' : ''}</button>`).join('')}
          ${axes.length === 2 ? '<span></span>' : ''}
          ${[1, 10, 100].map((v) => `<button type="button" class="mbtn ${m.mult === v ? 'on' : ''}" data-act="mult" data-v="${v}" data-target="mult-${v}">×${v}</button>`).join('')}
        </div>
        <div class="mop-lbl">주축 · ${L ? '터렛' : '공구'}</div>
        <div class="grid3">
          <button type="button" class="mbtn ${m.rpm > 0 ? 'on' : ''}" data-act="spindle-cw" data-target="spindle-cw">CW<small>정회전</small></button>
          <button type="button" class="mbtn" data-act="spindle-stop" data-target="spindle-stop">STOP<small>정지</small></button>
          <button type="button" class="mbtn" data-act="turret" data-target="turret">${L ? 'TURRET' : 'T'}<small>${L ? '터렛 회전' : `T${String(m.tool).padStart(2, '0')}`}</small></button>
        </div>
      </div>

      <div class="mop-col run-col">
        <div class="mop-lbl">운전</div>
        <div class="grid2">
          <button type="button" class="mbtn ${ui.singleBlock ? 'on' : ''}" data-act="single" data-target="single">SINGLE<small>싱글 블록</small></button>
          <button type="button" class="mbtn ${ui.optStop ? 'on' : ''}" data-act="optstop" data-target="optstop">M01<small>옵셔널 스톱</small></button>
        </div>
        <label class="ovr">이송 배율 <b>${ui.feedOvr}%</b>
          <input type="range" min="10" max="200" step="10" value="${ui.feedOvr}" data-act="feedovr" />
        </label>
        <div class="cyc">
          <button type="button" class="cyc-start" data-act="cycle-start" data-target="cycle-start">CYCLE<br>START</button>
          <button type="button" class="cyc-hold" data-act="feed-hold" data-target="feed-hold">FEED<br>HOLD</button>
        </div>
        <div class="estop-base ${m.estop ? 'pressed' : ''}">
          <button type="button" class="estop" data-act="estop" data-target="estop" aria-label="비상정지">${m.estop ? '해제' : 'E-STOP'}</button>
        </div>
      </div>
    </div>
  </div>`;
}
