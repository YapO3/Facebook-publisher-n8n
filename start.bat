@echo off
title FB Publisher SnapPost Ver - Local Web
cd /d "%~dp0"
set "PORT=3011"
set "PUBLISHER_PORT=3011"
set "PUBLISHER_LAUNCH_MODE=web"
set "PUBLISHER_OPEN_FACEBOOK=false"
set "LOCAL_DATABASE_ONLY=1"
set "LOCAL_DATABASE_MYSQL=1"
set "PUBLISHER_SCHEDULER_MODE=external"
set "MYSQL_DATABASE=fb_publisher_n8n_2"

where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist "node_modules\" (
    echo [INFO] Installing dependencies...
    call npm install
)

echo [OK] Starting FB Publisher SnapPost Ver Local Web...
echo Open http://127.0.0.1:3011/index.html in your browser.
echo Account Window profiles remain available from the web control panel.
echo Keep this window open while running.
echo.
echo [INFO] Starting bundled n8n in background...
rem shortcut: n8n readiness is asynchronous, so caption features may be unavailable briefly after launch.
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0n8n\start-n8n.ps1"
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Bundled n8n launch request failed.
    pause
    exit /b 1
)
echo [OK] Publisher Web is starting while n8n initializes...
node --use-system-ca server.js

echo.
echo Server stopped. Press any key to close.
pause >nul
