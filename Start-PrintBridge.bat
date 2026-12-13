@echo off
setlocal
title PrintHub Print Bridge - Desktop Connector
color 0A
cls

echo ====================================================================
echo        PrintHub Local Print Bridge - Desktop Connector
echo ====================================================================
echo.

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

echo [1/3] Verifying files in directory...
if not exist "%SCRIPT_DIR%print-bridge.ps1" if not exist "%SCRIPT_DIR%print-bridge.js" (
    color 0C
    echo.
    echo [ERROR] Required Print Bridge script files are missing!
    echo.
    echo NOTE: If you double-clicked this file directly from inside the ZIP file:
    echo 1. Close this window.
    echo 2. Right-click the downloaded "PrintHub-PrintBridge-Windows.zip" file.
    echo 3. Click "Extract All..." and extract to a normal folder on your PC.
    echo 4. Open the extracted folder and double-click Start-PrintBridge.bat.
    echo.
    echo ====================================================================
    echo Press any key to close this window...
    pause >nul
    exit /b 1
)

echo [2/3] Initializing local print listener on port 1337...
echo [3/3] Detecting execution runtime...
echo.

where node >nul 2>&1
if not errorlevel 1 goto RUN_NODE
goto RUN_PS

:RUN_NODE
echo [OK] Node.js runtime detected. Starting PrintHub Bridge (Node.js engine)...
echo.
node "%SCRIPT_DIR%print-bridge.js"
goto EXIT_BLOCK

:RUN_PS
echo [INFO] Node.js not detected on this system.
echo Launching native Windows PowerShell bridge (Zero-Dependency)...
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "& '%SCRIPT_DIR%print-bridge.ps1'"
goto EXIT_BLOCK

:EXIT_BLOCK
echo.
echo ====================================================================
echo Print Bridge process has ended.
echo Press any key to close this window...
echo ====================================================================
pause >nul
