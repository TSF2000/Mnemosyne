$ErrorActionPreference='Stop'
$node=Join-Path $HOME '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
if (!(Test-Path -LiteralPath $node)) { $node=(Get-Command node.exe).Source }
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    Write-Host 'Open .local/live/index.html in your browser. Press Ctrl+C to stop.'
    & $node --no-warnings .\v2\watch-usage.mjs
} finally { Pop-Location }
