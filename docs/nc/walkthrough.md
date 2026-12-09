# CNC 선반 · 3축 MCT 실기 교육 앱 실행 및 구조 가이드 (`walkthrough.md`)

## 1. 로컬 폴더 구조 (`C:\ptweb\mfg-learning`)
```text
C:\ptweb\mfg-learning\
├── start.cmd                 # 오프라인 메뉴 런처 (실습실 / 노드형 워크플로우 / 발표 PPT / 디자인 가이드)
├── index.html                # 개발 진입점
├── styles/
│   ├── tokens.css            # 라이트 엔지니어링 디자인 토큰
│   └── workbench.css         # 3열 교육 레이아웃 · FANUC 조작반 · 코치/개념 카드 스타일
├── packages/
│   ├── nc-core/              # 순수 NC 연산 커널 (SKT160LC·F400 프로파일, FANUC 파서, 기구학·오버트래블, 충돌 10종, 0.001mm 측정)
│   ├── nc-ui/                # 교육 UI (main.js, lessons.js, machine.js, panel.js, viewport-3d.js, sim/cut-models.js)
│   ├── nc-lathe/             # 선반 실기 상태머신 (lathe-setup.js)
│   └── nc-mct/               # MCT 실기 상태머신 (mct-setup.js)
├── scripts/
│   └── build-singlefile.mjs  # 오프라인 단일 HTML(dist/index.html) 번들 빌더
├── dist/
│   └── index.html            # 오프라인 단일 실행 파일 (Three.js 포함, 서버 없이 실행)
├── tests/nc/                 # 자동 회귀 테스트 5종 (overtravel, collision, metrology, setup-flow, nc-core)
├── docs/
│   ├── nc/                   # 정본 규격 5종 · test-report.md · walkthrough.md · design/
│   └── presentation/         # workflow.html (노드형 캔버스) · presentation.html (발표용 PPT) · design-guide.html
└── raw/                      # Q-Net 공개문제 PDF·도면 · SKT160LC 참고 자료
```

## 2. 실행 방법 (무서버 오프라인)
- **런처 (`start.cmd`)**: `[1]` NC 실습실 (`dist\index.html`) · `[2]` 노드형 워크플로우 (`workflow.html`) · `[3]` 발표용 프레젠테이션 (`presentation.html`) · `[4]` 디자인 가이드 (`design-guide.html`).
- **직접 실행**: 별도 서버 없이 [dist/index.html](file:///C:/ptweb/mfg-learning/dist/index.html)을 브라우저에서 바로 열기.

## 3. 교육 실습 흐름 (개념 → 직접 조작 / 단계 시연 → 확인 문제)
1. **장비 선택**: 상단에서 `CNC 선반 (SKT160LC)` 또는 `머시닝센터 (F400)` 선택.
2. **단원 진행**: 좌측 커리큘럼 레일에서 단원을 선택하면 개념 카드가 표시되며, `[실습 시작 →]` 클릭 후 우측 FANUC 조작반(키패드 · MPG 다이얼 · 모드 · 소프트키)을 직접 조작하거나 하단 코치 카드의 `[이 단계 시연]`으로 해당 단계 시범을 확인.
3. **위험요소 체험**: 원점 복귀 순서 오류, 보정 누락, 하이트프리세터 미제거, 오버트래블 발생 시 상단 경고 배너 및 3D 충돌 표시로 즉시 원인 확인.
4. **확인 문제**: 각 단원 실습 완료 후 확인 문제를 풀어 진도를 완료.
