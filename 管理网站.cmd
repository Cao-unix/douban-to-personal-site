@echo off
chcp 65001 >nul
setlocal
pushd "%~dp0" || exit /b 1
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 22 or newer from https://nodejs.org/
  pause
  popd
  exit /b 1
)
node.exe -e "if (Number(process.versions.node.split('.')[0]) < 22) process.exit(1)"
if errorlevel 1 (
  echo Please upgrade to Node.js 22 or newer at https://nodejs.org/
  pause
  popd
  exit /b 1
)
node.exe scripts\setup.mjs
if errorlevel 1 (
  pause
  popd
  exit /b 1
)
if not exist "site.config.mjs" (
  echo No configuration was saved.
  pause
  popd
  exit /b 1
)
node.exe scripts\manage.mjs
if errorlevel 1 pause
popd
