@echo off
REM Double-click to stop the Traffic Sign Recognition app.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop_app.ps1"
pause
