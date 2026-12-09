# 오픈소스 및 벤더 라이선스 정책 (`vendor-policy.md`)

## 1. 기본 원칙
- 본 프로젝트(`mfg-learning`)는 오프라인 단일 HTML 배포 및 향후 상용/교육 배포 시 라이선스 오염(Copyleft)을 방지하기 위해 **Permissive 라이선스(MIT, Apache 2.0, BSD-2/3-Clause, ISC)**만 코드 포함 및 `vendor/` 복사를 허용한다.
- **GPL, LGPL, AGPL** 계열 코드는 어떠한 형태로도 복사·포팅·정적 번들링하지 않는다.

## 2. 허용 오픈소스 목록 (`vendor/` 또는 `package.json` 의존성 허용)
| 라이브러리 | 라이선스 | 용도 | 현 단계 적용 여부 |
|---|---|---|---|
| `Three.js` | MIT | 3D 기계 기구학·뷰포트·절삭 시각화 | 필수 적용 (Step 3~4) |
| `three-mesh-bvh` | MIT | 3D 메시 BVH 가속 충돌/레이캐스트 | 선택 적용 (강체 스웹트 충돌 보강) |
| `Clipper2` (`clipper2-js`) | BSL-1.0 / MIT 포트 | 선반 2D 회전단면 폴리곤 불리언 연산 | 선택 적용 (순수 JS 해석 커널 보강) |
| `Manifold` (`manifold-3d`) | Apache 2.0 | MCT 3D 고정밀 솔리드 차집합 | 확장 포인트 (2.5D Z-map 우선) |
| `cncjs` (파서 참고) | MIT | G-code 토크나이징 패턴 참고 | 규격/패턴 참고 |
| `gcode-preview` | MIT | 툴패스 라인 시각화 패턴 참고 | 규격/패턴 참고 |
| `replicad` | Apache 2.0 | B-rep CAD/측정 확장 | 확장 포인트 (MVP 미포함, WASM 용량 사유) |

## 3. 복사·번들링 절대 금지 목록
| 프로젝트 | 라이선스 | 취급 원칙 |
|---|---|---|
| `LinuxCNC` | GPL-2.0 | 코드 복사 금지. RS274NGC/FANUC 모달 규칙·표준 명세만 참고 |
| `CAMotics` | GPL-2.0 | 코드 복사 금지. 절삭 시뮬레이션 개념만 참고 |
| `grbl` | GPL-3.0 | 코드 복사 금지. 모션 계획 개념만 참고 |
| `OpenCAMLib` | LGPL-2.1 | 코드 복사·단일 HTML 번들링 금지. 필요 시 독립 외부 패키지로만 분리 호출 |

## 4. 검증 규칙
- 신규 외부 패키지 추가 전 `package.json`의 `license` 필드를 확인하고 본 문서에 등재한다.
- `dist/index.html` 빌드 시 포함된 모든 서드파티 라이브러리의 라이선스 고지문을 `LICENSES.txt` 또는 번들 주석에 보존한다.
