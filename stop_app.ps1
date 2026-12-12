# Stops the Traffic Sign Recognition app started by start_app.ps1.
Set-Location -Path $PSScriptRoot

if (-not (Test-Path "app.pid")) {
    Write-Host "The app is not running (no app.pid file)."
    exit 0
}

$appPid = Get-Content "app.pid" -ErrorAction SilentlyContinue
if ($appPid -and (Get-Process -Id $appPid -ErrorAction SilentlyContinue)) {
    Stop-Process -Id $appPid -Force
    Write-Host "Stopped the app (PID $appPid)." -ForegroundColor Green
} else {
    Write-Host "The app was not running."
}
Remove-Item "app.pid" -ErrorAction SilentlyContinue
