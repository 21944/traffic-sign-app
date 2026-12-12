@echo off
REM Double-click to start the Traffic Sign Recognition app and open it in your browser.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start_app.ps1"
pause
