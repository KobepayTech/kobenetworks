@echo off
setlocal
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 or newer is required. Install Node.js and reopen this launcher.
  pause
  exit /b 1
)
node.exe "%~dp0windows-setup.mjs" preview
pause
