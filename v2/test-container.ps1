$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Windows only' }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($identity.IsSystem -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Refusing administrator or SYSTEM token before creating fixtures'
}
$base = Get-Item -LiteralPath (Join-Path $PSScriptRoot '..\.local')
$source = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'ContainerFixture.cs')
foreach ($item in @($base,$source,$source.Directory,$base.Parent)) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected lab or source' }
}
$failed = 0
$oldTemp = $env:TEMP
$oldTmp = $env:TMP
try {
    foreach ($mode in 'restricted','container') {
        $lab = New-Item -ItemType Directory -Path (Join-Path $base.FullName ('ac-' + [guid]::NewGuid().ToString('N')))
        $exe = Join-Path $lab.FullName 'fixture.exe'
        $env:TEMP = $env:TMP = $lab.FullName
        Push-Location -LiteralPath $lab.FullName
        try {
            & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe "/out:$exe" $source.FullName
            if ($LASTEXITCODE) { throw 'Compile failed' }
            Write-Output "Mode $mode"
            & $exe $mode
            if ($LASTEXITCODE) { $failed++ }
        } finally { Pop-Location }
    }
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
}
if ($failed) { throw "$failed isolation modes failed" }
