# Build a local Windows x64 MIDI-only app. Requires a JDK 25 and Electron dist.
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$jdk=$env:JAVA_HOME
if (!$jdk -or !(Test-Path "$jdk\bin\jlink.exe")) { throw 'Set JAVA_HOME to a Windows JDK 25 folder.' }
if (!(Test-Path 'node_modules\electron\dist\electron.exe')) {throw 'Install Electron first. See README.md.'}
$classes="assets-local\classes-$([Guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Force -Path $classes | Out-Null
& "$jdk\bin\javac.exe" -encoding UTF-8 -d $classes ElevenRackBridge.java
if ($LASTEXITCODE) { throw 'Bridge compilation failed.' }
& "$jdk\bin\jar.exe" --create --file TwelveRackBridge.jar --main-class ElevenRackBridge -C $classes .
if ($LASTEXITCODE) { throw 'Bridge packaging failed.' }
$target='dist\Twelve Edit'
if(Test-Path $target){$target="dist\Twelve Edit $(Get-Date -Format yyyyMMdd-HHmmss)"}
$dest="$target\resources\app"
New-Item -ItemType Directory -Force -Path "$dest\assets-local" | Out-Null
Copy-Item -Path 'node_modules\electron\dist\*' -Destination $target -Recurse -Force
Rename-Item -LiteralPath "$target\electron.exe" -NewName 'Twelve Edit.exe'
Copy-Item -Path 'main.js','preload.js','package.json','src','LICENSE','NOTICE','TwelveRackBridge.jar','LICENSING.md','LICENSE-GPL-3.0.txt','README.md' -Destination $dest -Recurse
New-Item -ItemType Directory -Path "$dest\assets" | Out-Null
Copy-Item 'assets\icon.ico','assets\icon.png' -Destination "$dest\assets"
Copy-Item -LiteralPath 'Twelve Edit - Read me.txt','CREDITS.md' -Destination $target
& "$jdk\bin\jlink.exe" --add-modules java.desktop,jdk.httpserver --no-man-pages --no-header-files --strip-debug --output "$dest\assets-local\runtime"
if ($LASTEXITCODE) { throw 'Java runtime creation failed.' }
Write-Output (Resolve-Path "$target\Twelve Edit.exe").Path
