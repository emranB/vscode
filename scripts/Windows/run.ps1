param(
    [string]$Package = "$PSScriptRoot/../../../VSCode-win32-x64",
    [string]$Folder = (Get-Location).Path,
    [ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9._-]*$')][string]$Peer
)
$ErrorActionPreference = 'Stop'
$base = (Resolve-Path -LiteralPath $Package).Path
if ($Peer) {
    & (Join-Path $base 'Open-Sovereign-Ubuntu.ps1') -Peer $Peer -Folder $Folder
    return
}

# A portable archive contains the editor in a platform subdirectory.
$exe = Join-Path $base 'Sovereign IDE.exe'
if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {
    $exe = Join-Path $base 'VSCode-win32-x64/Sovereign IDE.exe'
}
$options = @()
if ($env:SOVEREIGN_AGENT_MODE) {
    $options += '--user-data-dir'
    $options += Join-Path $env:APPDATA "sovereign-$env:SOVEREIGN_AGENT_MODE"
}
if ($Folder) { $options += (Resolve-Path -LiteralPath $Folder).Path }
& $exe @options
