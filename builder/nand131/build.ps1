# Build the standalone Windows file generator. It has no USB or MIDI access.
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
    if (!(Test-Path -LiteralPath 't131-delta.gz' -PathType Leaf)) {
        throw 'Missing T13.1 delta. Obtain the complete builder source from the Six Bass Chain release.'
    }
    New-Item -ItemType Directory -Force '..\..\out\six-release' | Out-Null
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /out:..\..\out\six-release\Twelve-Rack-Builder-T13.1.exe /r:System.IO.Compression.dll /r:System.Windows.Forms.dll /resource:t131-delta.gz,delta Build.cs
    if ($LASTEXITCODE) {throw 'Compilation failed'}
} finally { Pop-Location }
