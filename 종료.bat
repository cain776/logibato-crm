@echo off
chcp 65001 >nul
title logibato CRM - 종료
setlocal
cd /d "%~dp0"
where pwsh >nul 2>&1
if errorlevel 1 (
  echo [오류] PowerShell 7을 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)
pwsh -NoProfile -File "%~dp0scripts\stop-crm.ps1"
if errorlevel 1 (
  echo [오류] CRM 서버 종료에 실패했습니다. 위 메시지를 확인하세요.
  pause
  exit /b 1
)
pause
endlocal
