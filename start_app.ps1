# Starts the Traffic Sign Recognition app on Windows.
# First run: creates a virtual environment (.venv) and installs requirements.txt.
# Every run: starts Flask in the background, waits until it answers, opens the browser.
# Stop it again with stop_app.ps1 (or "Stop Traffic Sign App.bat").
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot

$port = if ($env:PORT) { $env:PORT } else { "5000" }
$url = "http://127.0.0.1:$port"
$venvPython = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$installedMarker = Join-Path $PSScriptRoot ".venv\installed.ok"

if (-not (Test-Path "model\resnet18_gtsrb.pt")) {
    Write-Host "model\resnet18_gtsrb.pt was not found." -ForegroundColor Red
    Write-Host "Run notebooks\Milestone3_Export.ipynb in Colab, then unzip milestone3_export.zip into this folder."
    exit 1
}

# Already running?
if (Test-Path "app.pid") {
    $oldPid = Get-Content "app.pid" -ErrorAction SilentlyContinue
    if ($oldPid -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) {
        Write-Host "The app is already running (PID $oldPid). Opening $url"
        Start-Process $url
        exit 0
    }
    Remove-Item "app.pid" -ErrorAction SilentlyContinue
}

# First run: virtual environment + packages
if (-not (Test-Path $installedMarker)) {
    if (-not (Test-Path $venvPython)) {
        Write-Host "First run: creating the virtual environment (.venv)..." -ForegroundColor Cyan
        if (Get-Command py -ErrorAction SilentlyContinue) { & py -3 -m venv .venv } else { & python -m venv .venv }
        if (-not (Test-Path $venvPython)) { Write-Host "Could not create .venv. Is Python 3.10+ installed?" -ForegroundColor Red; exit 1 }
    }
    Write-Host "Installing packages (a few minutes the first time, PyTorch is large)..." -ForegroundColor Cyan
    & $venvPython -m pip install --upgrade pip
    & $venvPython -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { Write-Host "Package installation failed. See the messages above." -ForegroundColor Red; exit 1 }
    New-Item -ItemType File -Path $installedMarker -Force | Out-Null
}

# Start Flask in the background and remember its process ID
$proc = Start-Process -FilePath $venvPython -ArgumentList "app.py" -WorkingDirectory $PSScriptRoot `
    -WindowStyle Hidden -RedirectStandardOutput "app.log" -RedirectStandardError "app.err.log" -PassThru
Set-Content -Path "app.pid" -Value $proc.Id -Encoding Ascii

Write-Host "Starting the app (loading the model)..." -NoNewline
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep -Seconds 1
    Write-Host "." -NoNewline
    if ($proc.HasExited) { break }
    try {
        Invoke-WebRequest -Uri "$url/health" -UseBasicParsing -TimeoutSec 2 | Out-Null
        $ready = $true
        break
    } catch { }
}
Write-Host ""

if (-not $ready) {
    Write-Host "The app did not start. Last lines of app.err.log:" -ForegroundColor Red
    if (Test-Path "app.err.log") { Get-Content "app.err.log" -Tail 20 }
    Remove-Item "app.pid" -ErrorAction SilentlyContinue
    exit 1
}

Write-Host "App running at $url (PID $($proc.Id))." -ForegroundColor Green
Write-Host "To stop it, run stop_app.ps1 or double-click 'Stop Traffic Sign App.bat'."
Start-Process $url
