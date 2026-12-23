@echo off
setlocal
title Build Evince for Windows 11 (.exe)
echo ===================================================
echo   Building Evince for Windows 11 Installer (.exe)
echo ===================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  echo Download Node.js LTS from https://nodejs.org and run this script again.
  pause
  exit /b 1
)

echo [1/3] Installing project dependencies...
call npm.cmd install --legacy-peer-deps
if errorlevel 1 goto :fail

echo [2/3] Installing Electron and electron-builder...
call npm.cmd install -D electron electron-builder --legacy-peer-deps
if errorlevel 1 goto :fail

echo [3/3] Building Windows 11 EXE installer + portable app...
if "%ELECTRON_MIRROR%"=="" set ELECTRON_MIRROR=https://cdn.npmmirror.com/binaries/electron/
if "%ELECTRON_BUILDER_BINARIES_MIRROR%"=="" set ELECTRON_BUILDER_BINARIES_MIRROR=https://cdn.npmmirror.com/binaries/electron-builder-binaries/
call npm.cmd run build:exe
if errorlevel 1 goto :fail

echo.
echo ===================================================
echo   SUCCESS! Your Windows 11 EXE files are in:
echo     release\
echo.
echo   Install Evince-Setup-1.0.0-x64.exe, then set it
echo   as your Default PDF Reader in:
echo     Windows Settings ^> Apps ^> Default apps ^> .pdf
echo ===================================================
if exist "release" explorer "release"
pause
exit /b 0

:fail
echo.
echo [ERROR] Build failed. Check the output above for details.
pause
exit /b 1
