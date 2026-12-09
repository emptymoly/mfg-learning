# 단일 정본 NC 커널 아키텍처 (`architecture.md`)

## 1. 핵심 설계 원칙
1. **단일 커널 정본 (`packages/nc-core`)**:
   - CNC 선반과 3축 MCT를 별도 엔진으로 복제하지 않는다.
   - 단일 NC 파이프라인(`nc-core`)에 **장비 프로파일 JSON**(`hwacheon-hitech-200a`, `wia-skt160lc`, `wia-f400`, `wia-kf4600`)을 주입해 축 구성, 스트로크, 기구학 체인, 충돌 볼륨을 동적으로 전환한다.
2. **연산과 렌더링의 완전 분리**:
   - `packages/nc-core`는 DOM·WebGL·Three.js에 일절 의존하지 않는 순수 JavaScript(ESM) 모듈로 작성하여 Node.js 단위/회귀 테스트와 브라우저 실행 결과를 100% 동일하게 유지한다.
   - 3D 시각화(`packages/nc-ui`, `nc-lathe`, `nc-mct`)는 `nc-core`가 산출한 세그먼트·상태 스냅샷·충돌 이벤트·단면/높이맵 데이터를 구독해 Three.js 장면에 투영한다.
3. **오프라인 단일 HTML 배포 타깃**:
   - 개발은 ESM 모듈 워크스페이스(`packages/`)로 진행하고, 배포 시 번들러(Vite/esbuild singlefile)로 Three.js와 프로파일 JSON을 포함한 **`dist/index.html`** 1개 파일로 산출하여 `file://` 더블클릭으로 서버 없이 실행한다.

## 2. 패키지 경계 및 의존성 방향
```text
packages/
├── nc-core/          # 순수 연산 커널 (DOM/Three.js 의존 금지)
│   ├── profiles/     # 장비 프로파일 JSON 4종 + 스키마 검증기
│   ├── parser/       # FANUC 토크나이저, 모달 상태 머신, 고정사이클 전개기
│   ├── kinematics/   # 기계↔워크 좌표 변환, G00 비직선/직선 보간, 소프트 리미트
│   ├── collision/    # 강체 기하(실린더/박스) 스웹트 연속 충돌 + 10종 위험 판정
│   └── metrology/    # 렌더 분리 0.001mm 측정 커널 + 사이클 타임 + 가상 부하(MRR/Load)
├── nc-ui/            # 공통 도킹 워크벤치 셸 (헤더, 슬림바, DRO, NC에디터, FANUC콘솔, 모달)
├── nc-lathe/         # 선반 실기 셋업 상태머신(MPG 터치·보정) + 선반 3D 기구학/절삭 바인딩
└── nc-mct/           # MCT 실기 셋업 상태머신(아큐센터·하이트프리세터·H/D) + MCT 3D 바인딩
```
- 허용 의존성: `nc-lathe`, `nc-mct` → `nc-core`, `nc-ui` / `nc-ui` → `nc-core`(계약 타입/상태) / `nc-core` → 외부 런타임 의존성 없음(순수 JS, 선택적 MIT 기하 라이브러리만 허용).

## 3. 7단계 NC 처리 파이프라인 (`nc-core`)
1. **Stage 1 — Preprocess & Tokenize**: 주석(`(...)`, `;`) 분리, 블록 번호(`N`) 추출, 워드(`G/M/X/Y/Z/U/W/I/J/K/R/F/S/T/H/D/P/Q`) 정규화. 방언 어댑터 인터페이스로 FANUC 0i-TF/0i-MF 우선 처리(Siemens/Haas 확장 포인트).
2. **Stage 2 — Modal State Machine**: 모달 그룹(`G00~03`, `G17~19`, `G40~43/49`, `G50`, `G54~59`, `G90/91`, `G94~99`, `S/F/T/H/D/M03~05`) 유지 및 블록별 스냅샷 생성.
3. **Stage 3 — Canned Cycle Expansion**:
   - 선반: `G71/G70`(황·정삭 윤곽 패스 전개), `G76`(나사 다중 패스), `G96` 실시간 RPM(`min(G50, 1000*Vc/(π*D))`).
   - MCT: `G81`(드릴), `G83`(펙 드릴), `G84 + M29`(리지드 태핑) → 표준 `G00/G01/G02/G03` CL 세그먼트 리스트로 전개.
4. **Stage 4 — Kinematics & Overtravel Check**:
   - 워크좌표(G54) + `WORK SHIFT` + 공구 형상/마모(`GEOM`/`WEAR`) + 길이(`H`)/반경(`D`) 보정을 기계좌표(`MCS`)로 변환.
   - `G00` 비직선(독립 축 최대속도, 45° 꺾임) 및 직선 보간 경로의 전 구간에서 `stroke_min_max` 초과(Overtravel) 즉시 검출.
5. **Stage 5 — Material Removal Kernel (Render-Separated)**:
   - **선반**: 2D 축대칭 회전단면(XZ 프로파일 폴리곤/세그먼트) 해석 차집합으로 절삭 후 단면 형상을 0.001mm 단위로 갱신.
   - **MCT**: 2.5D 피처·고해상도 Z-map(해석 경계 기록 병행)으로 포켓·윤곽·홀 깊이를 0.001mm 단위로 갱신 (향후 `Manifold` WASM 솔리드 차집합 확장 포인트 유지).
6. **Stage 6 — Continuous Collision & Hazard Engine**:
   - 강체 기하 체인:
     - 선반: `Spindle → Chuck → Jaws → Stock` / `Tailstock` vs `Carriage → CrossSlide → Turret → Holder → Insert`
     - MCT: `Saddle → Table → Vise → Parallels → Stock → [HeightPresetter]` vs `Column → SpindleHead → BT40 → Tool`
   - 각 CL 세그먼트를 서브스텝/스웹트 볼륨(실린더·AABB/OBB)으로 검사하여 `HAZ-01`~`HAZ-10` 판정 및 침투량(mm)·블록 번호·충돌쌍을 블랙박스 로그에 기록.
7. **Stage 7 — Metrology, Cycle Time & Virtual Load**:
   - 0.001mm 가상 캘리퍼스 측정 API (선반: 임의 Z에서 외경, 단차 길이, R값, 홈 폭/깊이 / MCT: 포켓 폭·깊이, 외곽 치수, 홀 중심·깊이).
   - 사이클 타임: 급이송 + 절삭이송 + 터렛 인덱싱(0.15s) / ATC(3.6s) + `G04` 드웰 합산.
   - 가상 부하: `MRR = (ap * ae * F) / 1000`, `Load(%) = Load_idle + K_mat * (MRR / P_max) * 100` (`K_mat`: AL6061=1.0, SM45C=2.4, SUS304=3.1).

## 4. `nc-core` 입출력 계약 (UI·3D 연동 스키마)
```json
{
  "input": {
    "machineProfileId": "hwacheon-hitech-200a | wia-skt160lc | wia-f400 | wia-kf4600",
    "stock": { "shape": "cylinder", "d": 50, "l": 100, "gripLength": 30, "material": "AL6061" },
    "setup": {
      "homedAxes": ["X", "Z"],
      "g54": { "x": 0, "y": 0, "z": 0 },
      "workShift": { "x": 0, "z": 0 },
      "toolOffsets": { "1": { "geomX": 0, "geomZ": 0, "wearX": 0, "wearZ": 0, "h": 0, "d": 0 } },
      "heightPresetterMounted": false
    },
    "gcode": "O0001\n..."
  },
  "output": {
    "status": "OK | ALARM_OVERTRAVEL | ALARM_COLLISION | ALARM_INTERLOCK",
    "warnings": [{ "code": "LD_WARN", "message": "...", "line": 0 }],
    "segments": [
      {
        "id": 1, "line": 12, "nCode": "N120", "motion": "G01",
        "from": { "x": 52, "y": 0, "z": 2 }, "to": { "x": 48, "y": 0, "z": -30 },
        "mcsFrom": { "x": 0, "y": 0, "z": 0 }, "mcsTo": { "x": 0, "y": 0, "z": 0 },
        "rpm": 1200, "feed": 0.2, "tool": 1, "durationSec": 1.4, "mrr": 12.5, "loadPct": 34.2
      }
    ],
    "collisions": [
      { "hazardId": "HAZ-02", "line": 15, "nCode": "N150", "pair": ["Tool", "Stock"], "penetrationMm": 3.25, "message": "..." }
    ],
    "overtravels": [
      { "hazardId": "HAZ-01", "line": 18, "axis": "X", "limitMm": -195, "actualMm": -202.5, "excessMm": 7.5 }
    ],
    "metrology": { "profile": [], "measurements": {} },
    "cycleTimeSec": 42.6
  }
}
```

## 5. 3D 기구학 연동 계약 (`window.machine`)
- 3D 뷰포트는 전역 제어 객체 `window.machine`을 노출하여 `nc-core` 좌표와 1:1 동기화한다:
  - `window.machine.set(groupName, valueMmOrDeg)`: 가동부 위치/각도 반영 (`turretX`, `turretZ`, `turretIndex`, `spindle`, `chuckJaws`, `tailstock`, `door` / `tableX`, `tableY`, `headZ`, `spindle`, `atcArm`, `vise`, `door`).
  - `window.machine.get(groupName)`: 현재 좌표 반환.
  - `window.machine.limits()`: 장비 프로파일 기준 축 리미트 반환.
  - `window.machine.groups()`: 고정부/가동부 그룹 목록 반환.
- 체결부(척·조·소재, 바이스·평행대·소재, BT40·공구)는 `0.00mm` 밀착, 비접촉부(웨이커버·커버 틈)는 `3~3.5mm` 단차와 `logarithmicDepthBuffer: true`로 Z-파이팅을 방지한다.
