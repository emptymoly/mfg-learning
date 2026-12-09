# 자동 회귀 테스트 및 검증 리포트 (`test-report.md`)

- **실행 일시**: 2026-12-09
- **대상 장비**: 현대위아 SKT160LC (FANUC 0i-TF) · 현대위아 F400 (FANUC 0i-MF Plus)
- **실행 환경**: Node.js `v24.22.3`, `node --test tests/nc/*.test.js`
- **최종 산출물**: `dist/index.html` (`1,341.9 KB`, 오프라인 단일 HTML + Three.js 3D)

## 1. 자동 테스트 실행 결과표

| 스위트 | 검증 범위 | 결과 | 측정 오차 / 핵심 수치 |
|---|---|---|---|
| `tests/nc/overtravel.test.js` | 선반 10종 + MCT 10종 오버트래블 | **PASS (20/20)** | 탐지율 **100%**, 블록·축·초과량(mm) 일치 |
| `tests/nc/collision.test.js` | 의도적 위험 시나리오 `HAZ-01`~`HAZ-10` | **PASS (10/10)** | 검출율 **100%** (블록 번호·충돌쌍·침투량 기록) |
| `tests/nc/metrology.test.js` | 선반(외경·길이·R5·3mm 홈) & MCT(포켓·G83 드릴) | **PASS (2/2)** | 이론치 대비 최대 오차 **0.000 mm (≤ 0.001 mm)** |
| `tests/nc/setup-flow.test.js` | 선반 X→Z·0.5mm 시삭·2단계 터치 / MCT 아큐센터·프리세터·10mm 게이지 | **PASS (2/2)** | 인터록(`HAZ-10`), 프리세터 미제거(`HAZ-08`), `-50 +입력` (`-12.785mm`) 일치 |
| `tests/nc/nc-core.test.js` | 프로파일 2종, 파서·G96/G50·G71/G70·G83·충돌 통합 | **PASS (4/4)** | 총 **10/10 테스트 통과 (실패 0건, 132ms)** |
| 문법·빌드 검사 | `packages/`, `tests/`, `scripts/` 전 21개 파일 | **PASS** | `node --check` 0오류, 단일 HTML 빌드 성공 |

## 2. 발견 및 수정한 결함 목록
1. **잔여 소재 미추적에 따른 `G71`/`G83` 후퇴 오탐 (`collision.js`)**:
   - 원인: `G00` 충돌 검사 시 초기 소재 외곽만 비교해 이미 절삭된 공간의 후퇴 경로를 오탐.
   - 조치: 선반 1mm 빈 실시간 외경 프로파일 및 MCT 실시간 절삭 이력 추적으로 수정.
2. **수직 드릴 세그먼트(`dx=dy=0`) 절삭 깊이 판정 누락 (`collision.js`, `metrology.js`)**:
   - 원인: 수평 길이가 0인 드릴 패스에서 보간 파라미터 `t=0`이 상단 Z를 반환.
   - 조치: 수직 세그먼트 판별 시 `Math.min(from.z, to.z)`를 적용.
3. **F400 초기 `G54 Z=0` 상태 임시 오버트래블 (`mct-setup.js`)**:
   - 원인: 아큐센터 XY 영점(1단계) 실행 직후 Z 영점(2단계) 실행 전 `G54 Z=0`으로 인해 `+Z` 오버트래블 표시.
   - 조치: 초기 테이블 기준 `G54 Z=-250`, `heightPresetterMounted=false`로 초기화하고 2단계에서 프리세터 장착 표시.
4. **NC 에디터 긴 주석 줄 개별 가로 스크롤바 겹침 (`workbench.css`)**:
   - 조치: `.code-text`에 `overflow: hidden; text-overflow: ellipsis` 적용 및 전체 행간(`line-height: 1.55~1.65`) 확장.
