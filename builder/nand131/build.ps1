# Build the standalone Windows file generator. It has no USB or MIDI access.
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    if (!(Test-Path -LiteralPath 't131-delta.gz' -PathType Leaf)) {
        throw 'T13.1 downloads are paused during drive testing. See results/t131.md for the advisory.'
    }
    New-Item -ItemType Directory -Force '..\..\out\publish-t131' | Out-Null
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /out:..\..\out\publish-t131\Twelve-Rack-Builder-T13.1.exe /r:System.IO.Compression.dll /r:System.Windows.Forms.dll /resource:t131-delta.gz,delta Build.cs
    if ($LASTEXITCODE) {throw 'Compilation failed'}
} finally { Pop-Location }
