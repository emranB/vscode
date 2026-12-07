$ErrorActionPreference = 'Stop'
$frontend = (Resolve-Path "$PSScriptRoot/../..").Path
$backend = Join-Path (Split-Path $frontend) 'backend'
function Invoke-Checked($command, [string[]]$arguments) {
    & $command @arguments
    if ($LASTEXITCODE) { throw "$command failed with exit code $LASTEXITCODE." }
}
if ($env:SOVEREIGN_NATIVE_CLI_BUILT -ne '1' -or !(Test-Path "$backend/packages/opencode/dist/@kilocode/cli-windows-x64/bin/kilo.exe")) {
    Invoke-Checked "$backend/scripts/Windows/build.ps1" @()
}
Push-Location $backend
try {
    Invoke-Checked bun @('install','--frozen-lockfile')
    Set-Location packages/kilo-vscode
    Invoke-Checked bun @('run','prepare:sdk')
    Invoke-Checked bun @('run','typecheck')
    Invoke-Checked bun @('run','bundle:production')
    Set-Location $frontend
    Invoke-Checked pnpm @('install','--frozen-lockfile')
    Invoke-Checked pnpm @('run','gulp','vscode-win32-x64-min')
    Invoke-Checked node @('scripts/stage-extension.mjs')
} finally { Pop-Location }
