# Entry point for the ToolSite_Daily_Publish scheduled task.
# Sets UTF-8 so Python does not fall over on cp949, logs the run and returns
# publish_daily.py's exit code unchanged so the task history is meaningful.
$ErrorActionPreference = 'Continue'
$env:PYTHONUTF8 = '1'
$env:PYTHONIOENCODING = 'utf-8'

$repo = Join-Path $PSScriptRoot ''
Set-Location $repo

$logDir = Join-Path $repo 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir ("run_" + (Get-Date -Format 'yyyyMMdd') + ".log")

"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') start ===" | Out-File -FilePath $logFile -Append -Encoding utf8

$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $python) { $python = (Get-Command py -ErrorAction SilentlyContinue).Source }
if (-not $python) {
  "python not found on PATH" | Out-File -FilePath $logFile -Append -Encoding utf8
  exit 9
}

& $python (Join-Path $repo 'scripts\publish_daily.py') @args 2>&1 |
  Out-File -FilePath $logFile -Append -Encoding utf8
$code = $LASTEXITCODE

"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') end exit=$code ===" | Out-File -FilePath $logFile -Append -Encoding utf8
exit $code
