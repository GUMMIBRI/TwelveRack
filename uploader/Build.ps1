$ErrorActionPreference = 'Stop'
$target = Join-Path (Split-Path -Parent $PSScriptRoot) 'out'
New-Item -ItemType Directory -Force -Path $target | Out-Null
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sources = 'Rack.cs','Transfer.cs','Bench.cs','Probe.cs','Window.cs' | ForEach-Object { Join-Path $PSScriptRoot $_ }
& $csc /nologo /optimize+ /platform:x64 /main:Eleven.Probe "/out:$target\Offline tests.exe" $sources
if ($LASTEXITCODE -ne 0) { throw 'Test build failed.' }
& $csc /nologo /optimize+ /platform:x64 /target:winexe /main:Eleven.Window "/out:$target\Eleven Rack USB Uploader.exe" $sources
if ($LASTEXITCODE -ne 0) { throw 'Uploader build failed.' }
Write-Output "Built in $target. No programs have been launched."
