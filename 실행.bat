@echo off
chcp 65001 >nul
title logibato CRM - 실행
setlocal
cd /d "%~dp0"
where pwsh >nul 2>&1
if errorlevel 1 (
  echo [오류] PowerShell 7을 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
pwsh -NoProfile -File "%~dp0scripts\start-crm.ps1" -Background -OpenBrowser
if errorlevel 1 (
  echo [오류] CRM 서버 실행에 실패했습니다. 위 메시지와 .local의 로그를 확인하세요.
  pause
  exit /b 1
)
echo [완료] 이 창은 닫아도 됩니다. 서버 종료는 종료.bat을 사용하세요.
pause
endlocal
