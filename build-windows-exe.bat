@echo off
title EaziPrints Windows Desktop App Builder
color 0b
echo ========================================================
echo        EaziPrints Windows Desktop App (.exe) Builder
echo ========================================================
echo.
echo [1/3] Checking Node.js installation...
node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed. Please install Node.js from https://nodejs.org
    pause
    exit /b 1
)

echo [2/3] Building Web Application bundle...
call npm run build
if %errorlevel% neq 0 (
    echo [ERROR] Web build failed.
    pause
    exit /b 1
)

echo [3/3] Packaging Windows Executable (.exe) via Electron...
call npx electron-builder --win --x64
if %errorlevel% neq 0 (
    echo [ERROR] Packaging failed.
    pause
    exit /b 1
)

echo.
echo ========================================================
echo SUCCESS! Your Windows .exe installer is ready in:
echo   .\dist-electron\EaziPrints Setup.exe
echo   .\dist-electron\EaziPrints.exe
echo ========================================================
echo.
pause
