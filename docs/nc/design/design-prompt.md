# Stitch UI 디자인 프롬프트 (`design-prompt.md`)

> 아래 **Prompt A (Operate 화면)**와 **Prompt B (Verify 화면)** 블록을 그대로 복사해 Google Stitch에 입력하면 `docs/nc/DESIGN.md` 규격에 맞는 라이트 엔지니어링 UI 시안을 바로 생성할 수 있습니다.

---

## Prompt A — 조작·셋업 화면 (`Operate Mode`, Desktop 1440×900)

```text
Design a desktop web application UI (1440x900) for an industrial CNC Lathe & 3-Axis MCT Machining Simulator in "Operate & Setup" mode, styled as a precision light-mode engineering instrument (similar to modern CAM/metrology workbenches, not a consumer dashboard).

Visual System & Design Tokens:
Use a crisp, high-contrast light engineering palette: chrome background #F8FAFC, pure white elevated panels #FFFFFF, 1px hairline borders #E2E8F0, primary ink #0F172A, secondary technical labels #1E3A5F, active accent blue #2563EB, safe/homed green #059669, danger/collision/E-STOP red #DC2626, warning amber #D97706, and a retro-precision pale sage LCD screen #DBE7D8 for the FANUC controller display. Use clean geometric sans-serif for Korean/English UI labels and monospace with tabular-nums alignment for all coordinates, RPM, feedrate, and G-code values. Keep corners tight (4px–6px), shadows minimal, and information density disciplined.

Global Shell (Top & Bottom Chrome):
At the top, place a 44px 3-column header bar: left shows compact app title "NC 실습실" with a machine badge "CNC 선반"; center holds a segmented machine profile selector ("화천 HI-TECH 200A" | "현대위아 SKT160LC" | "현대위아 F400" | "현대위아 KF4600") next to a 2-mode pill toggle ("조작·셋업 Operate" active in blue | "코드·검증 Verify"); right shows a safety door toggle ("안전문 닫힘"), checklist button, and shortcut badge "S".
Directly below, place a 38px slim action bar with exactly 6 single-row buttons: "소재 설정", "공구/홀더", "원점·보정(G54/OFFSET)", "측정(캘리퍼스)", "리셋", and a bold red "E-STOP" button pinned to the right.
At the very bottom, place a 26px status bar showing current block "N120 / 240", active modal codes "G01 G90 G54 G97 S1000 F0.20 T0101", and right-aligned status indicator "정상 · Load 32% · 00:42".

Main Workspace (Operate Preset):
Left/Center (fluid 75% width): A bright technical 3D CAD/machining viewport showing a zoomed-in CNC lathe chuck gripping a Ø50x100mm aluminum cylinder with a turning tool approaching from the upper right on a subtle engineering grid.
- Top-left floating mini segmented control inside the viewport: "외관" | "투명" | "가공부" (active).
- Top-right floating 3D ViewCube + "직교(Ortho)" snap button + small machine overview PiP thumbnail.
- Bottom-center floating large DRO & Cycle HUD card (translucent white #FFFFFF/95 with 1px #E2E8F0 border): displays large tabular-nums coordinates for X (49.500), Z (0.000), relative U/W, Distance-to-Go, plus S (1000 RPM), F (0.20), T (T0101), and a compact row of Cycle Start (green), Feed Hold (amber), Single Block, M01, and a 10–100% feedrate slider.

Right Docked Panel (340px fixed width): FANUC 0i-TF Controller Console & MPG Handwheel.
- Top section: Pale sage CRT/LCD screen (#DBE7D8) with tabs "POS | PROG | OFS/SET | ALARM" displaying crisp monospace coordinate readout and softkeys ("U ORIGIN", "W ORIGIN", "측정", "+입력").
- Middle section: Tactile industrial MODE selector buttons ("REF", "JOG", "HANDLE" active, "MDI", "AUTO", "EDIT") and axis jog keys.
- Bottom section: Compact MPG handwheel dial with axis selector ("X" | "Z") and increment multiplier pills ("×1" | "×10" active | "×100").

Strict Constraints:
Do NOT use dark mode, neon glows, glassmorphism blurs, gradients, marketing hero cards, AI chat sidebars, a 68px multi-row CAD ribbon, or a permanently open generic Properties panel.
```

---

## Prompt B — 코드·검증 화면 (`Verify Mode`, Desktop 1440×900)

```text
Design the "Code & Verify" mode of the same light-mode industrial CNC Lathe & 3-Axis MCT Machining Simulator (1440x900), keeping the exact same 44px header ("코드·검증 Verify" active, machine switched to "현대위아 F400 · 3축 MCT"), 38px slim 6-command action bar, and 26px bottom status bar.

Main Workspace (Verify Preset — 3-Panel Engineering Layout):
1. Left Docked Panel (360px resizable): CIMCO-grade NC Code Editor on pure white #FFFFFF surface.
   - Compact editor toolbar: font size control (11–18px), syntax color popover button, search, and error badge "충돌 1건".
   - Line-numbered gutter with an execution arrow on line 14 and a red exclamation marker "!" highlighting line 18 (e.g., "N180 G00 Z-15.0" missing G43 H offset).
   - Syntax-highlighted monospace G-code where G-codes are blue (#2563EB), M-codes are teal (#0D9488), X/Y/Z axes are dark navy (#0F172A), F/S/T/H/D are amber-brown (#B45309), and comments are muted gray (#64748B).

2. Center Main Viewport: 3D 3-Axis MCT machining zone showing a 50x50x25mm aluminum block clamped in a precision vise on parallels, with a BT40 endmill toolpath rendered in dashed blue (G00 rapid), solid green (G01 cut), and a vivid red collision highlight sphere + label "HAZ-07: H 보정 누락 충돌 (침투 4.200mm)" at the impact point. Include the top-left "외관 | 투명 | 가공부" toggle and top-right ViewCube + virtual caliper measurement readout badge ("깊이 10.000mm · 오차 0.000mm").

3. Bottom Docked Verification Dock (180px height, spanning below editor and viewport):
   - Top strip: 0–100% interactive timeline scrubber bar with play/pause, step forward/back, and crisp red tick marks indicating exact collision/overtravel timestamps.
   - Main body: Compact "충돌 블랙박스 로그" data table with columns: [블록 | 위험 ID | 충돌 쌍 | 침투/초과량(mm) | 원인 요약], featuring a selected red-tinted row for "N180 | HAZ-07 | Holder ↔ Stock | 4.200 mm | G43 H 보정 누락으로 Z 과침투" linked bidirectionally to line 18 in the editor and the 3D viewport marker.

Strict Constraints:
Keep the exact light engineering palette (#F8FAFC, #FFFFFF, #E2E8F0, #0F172A, #2563EB, #DC2626), monospace tabular-nums for all numbers, 1px crisp borders, zero dark-mode panels, zero decorative charts, and zero AI chat widgets.
```

---

## Prompt C — 클릭 즉시 수정 경량 모달 (Optional Component Sheet)

```text
Design two compact, keyboard-first light-mode engineering modals (420px wide, #FFFFFF surface, 1px #E2E8F0 border, subtle elevation, Enter to confirm, Esc to cancel) matching the CNC/MCT simulator design system:
1. "소재 설정" Modal: Preset pills ("선반 Ø50×100" | "MCT 50×50×25" | "MCT 70×70×25"), numeric tabular-nums inputs for dimensions (D/L or X/Y/Z) and chuck grip / vise protrusion, material radio pills ("AL6061" | "SM45C" | "SUS304"), and an inline amber L/D safety indicator badge ("L/D = 1.4 · 척 단독 안전").
2. "공구 / 보정 테이블" Modal: Clean tabular-nums grid for T01–T05 showing Tool Type, Diameter, Length, Geometry H/X/Z, Wear, and an inline red status badge when an offset is 0.000 ("보정 누락 위험").
```
