@echo off
title FB Publisher SnapPost Ver - Schedule Post Copy (n8n_3)
cd /d "%~dp0"
set "PORT=3011"
set "PUBLISHER_PORT=3011"
set "PUBLISHER_LAUNCH_MODE=web"
set "PUBLISHER_OPEN_FACEBOOK=false"
set "LOCAL_DATABASE_ONLY=1"
set "LOCAL_DATABASE_MYSQL=1"
set "PUBLISHER_SCHEDULER_MODE=external"
set "MYSQL_DATABASE=fb_publisher_n8n_3"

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
echo Open http://127.0.0.1:3011/schedule-post.html in your browser.
echo Account Window profiles remain available from the web control panel.
echo Keep this window open while running.
echo [INFO] Use the existing n8n instance and manually enable this copy's dispatcher workflow.
node --use-system-ca server.js

echo.
echo Server stopped. Press any key to close.
pause >nul
