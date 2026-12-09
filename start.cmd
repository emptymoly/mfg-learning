@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

:MENU
cls
echo ============================================================
echo   NC 실습실 (HYUNDAI WIA SKT160LC / F400) - 오프라인 실행기
echo ============================================================
echo.
echo   [1] NC 실습실 실행         (dist\index.html)
echo   [2] 노드형 워크플로우      (docs\presentation\workflow.html)
echo   [3] 발표용 프레젠테이션    (docs\presentation\presentation.html)
echo   [4] 디자인 가이드 캔버스   (docs\presentation\design-guide.html)
echo   [0] 종료
echo.
set /p CHOICE=선택 (0-4): 

if "%CHOICE%"=="1" goto RUN_APP
if "%CHOICE%"=="2" goto RUN_WORKFLOW
if "%CHOICE%"=="3" goto RUN_PPT
if "%CHOICE%"=="4" goto RUN_DESIGN
if "%CHOICE%"=="0" exit /b 0
goto MENU

:RUN_APP
if not exist "dist\index.html" (
  echo [오류] dist\index.html 이 없습니다. npm.cmd run build 를 먼저 실행하세요.
  pause
  goto MENU
)
start "" "%~dp0dist\index.html"
goto MENU

:RUN_WORKFLOW
start "" "%~dp0docs\presentation\workflow.html"
goto MENU

:RUN_PPT
start "" "%~dp0docs\presentation\presentation.html"
goto MENU

:RUN_DESIGN
start "" "%~dp0docs\presentation\design-guide.html"
goto MENU
