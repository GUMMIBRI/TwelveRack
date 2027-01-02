param([string]$StockFile,[string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$target = Join-Path (Split-Path -Parent $PSScriptRoot) 'out'
if ($OutputDirectory) { $target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory) }
New-Item -ItemType Directory -Force -Path $target | Out-Null
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sources = 'Rack.cs','Transfer.cs','Bench.cs','Probe.cs','Recovery.cs','Window.cs','Personalize.cs','RigInfo.cs','PersonalizeTests.cs','..\builder\nand131\Build.cs' | ForEach-Object { Join-Path $PSScriptRoot $_ }
$resources = '/r:System.IO.Compression.dll',"/resource:$PSScriptRoot\..\builder\nand131\t131-delta.gz,delta"
& $csc @resources /nologo /codepage:65001 /optimize+ /platform:x64 /main:Eleven.Probe "/out:$target\Offline tests.exe" $sources
if ($LASTEXITCODE -ne 0) { throw 'Test build failed.' }
# Draw the two rack units with built-in Windows components.
Add-Type -AssemblyName System.Drawing
$icon = Join-Path $target 'Rack.ico'
$writer = [IO.BinaryWriter]::new([IO.File]::Create($icon))
try {
    $sizes = @(16,32,48,64,128,256)
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    $frames = @()
    foreach ($n in $sizes) {
        $bitmap = [Drawing.Bitmap]::new($n,$n)
        $g = [Drawing.Graphics]::FromImage($bitmap)
        $ms = [IO.MemoryStream]::new()
        $gold = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,182,94))
        $ink = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(20,25,32))
        try {
            $g.ScaleTransform($n/32.0,$n/32.0)
            $g.FillRectangle($ink,0,2,32,28)
            foreach($y in 6,17) {
                $g.FillRectangle($gold,2,$y,28,9)
                $g.FillRectangle($ink,5,($y+3),10,3)
                $g.FillEllipse($ink,18,($y+2),5,5)
                $g.FillEllipse($ink,24,($y+2),5,5)
            }
            $bitmap.Save($ms,[Drawing.Imaging.ImageFormat]::Png)
            $writer.Write([byte[]]@(($n%256),($n%256),0,0,1,0,32,0))
            $writer.Write([uint32]$ms.Length)
            $writer.Write([uint32]$offset)
            $offset += $ms.Length
            $frames += ,$ms.ToArray()
        } finally { $g.Dispose(); $ms.Dispose(); $bitmap.Dispose(); $ink.Dispose(); $gold.Dispose() }
    }
    foreach ($frame in $frames) { $writer.Write([byte[]]$frame) }
} finally { $writer.Dispose() }
$common = '/nologo','/codepage:65001','/optimize+','/platform:x64','/target:winexe','/main:Eleven.Window',"/win32icon:$icon"
& $csc @common /r:System.IO.Compression.dll "/out:$target\Twelve Rack Flasher.exe" $sources
if ($LASTEXITCODE -ne 0) { throw 'Flasher build failed.' }
if ($StockFile) {
    $path = (Resolve-Path -LiteralPath $StockFile).ProviderPath
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne '6aedddeb98615c3312174559c19d384252c625408461ef1ab4d8ef53f7489473') {
        throw 'Only verified Eleven Rack stock 2.0.1 can be embedded.'
    }
    & $csc @common /r:System.IO.Compression.dll "/resource:$path,VerifiedStock201" "/out:$target\Twelve Rack Flasher - Personal.exe" $sources
    if ($LASTEXITCODE -ne 0) { throw 'Personal build failed.' }
    Write-Output 'The personal EXE includes local stock firmware. Keep it private.'
}
Write-Output "Built in $target. No programs have been launched."
