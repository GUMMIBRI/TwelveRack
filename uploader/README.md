# Twelve Rack Flasher
For [T14 Shoreline](../results/t14.md), use [Flasher 1.2.1](https://github.com/GUMMIBRI/TwelveRack/releases/tag/shoreline-tools-9). Choose **Prepare firmware** and keep the personalized copy private. After installation, **My firmware** shows the private copy for Twelve Edit. Opening the folder does not authorize another write.



Standalone Windows x64 GUI for Eleven Rack DFU files. It uses the installed Avid USB driver and Windows .NET Framework 4.5 or later. The EXE requires no installer, Python or companion DLLs. It does not install drivers.

**T13.1 generic firmware requires [Flasher 1.1 or later](Personalization.md)**. In 1.2.1 choose Prepare firmware before writing. The original 1.0 flasher rejects the generic download.

## Mac USB check

The [Mac editor preview](../editor/MACOS.md) includes [mac-check.sh](mac-check.sh). From the extracted folder, run `bash ./mac-check.sh` in Terminal. Optionally append the path to a local DFU to check its SHA-256 against stock 2.0.1, T8, public T13.1 or public T14. It reads the Mac's USB registry, distinguishes normal and update modes, and reports missing or multiple racks. It never changes the device or installs a driver.

The Windows uploader uses Avid's Windows driver. No Mac firmware writer or recovery procedure has been validated by this project. The read-only check cannot tell which firmware is installed, predict write success or guarantee recovery.

## Write a firmware on Windows

1. Back up rigs and user IRs separately. Close audio and MIDI apps, mute outputs and connect one rack directly to stable USB and power.
2. Open the flasher. Check for **Eleven Rack connected** in normal mode. **Refresh USB** repeats the check.
3. Click **Open firmware** or drop a single Eleven Rack .dfu into the window. You can also drop the DFU on the EXE. Review the file name and use **View log** for the full SHA-256. **Simulate transfer** runs an optional offline test.
4. For T14 and T13.1, choose **Prepare firmware** first. Click **Write to rack** and review the confirmation. Only this selected image is sent. Leave power and USB connected until the rack restarts. Check the actual Amp Type list since several images report the same revision.

Custom firmware can be written directly over the current firmware. Stock is never written automatically. **Restore stock** requires a separate confirmation. To cancel before writing, click No.

## Recovery

[Stock 2.0.1 resources and original editors](../README.md#original-editors-drivers-and-stock-firmware) · The linked community restore utility runs separately. Its installer cannot be used in the DFU file picker.

All writes require a verified stock 2.0.1 image available for recovery. The personal build embeds your own verified copy. Keep this build private. The shareable EXE contains no firmware. It looks for a previously saved copy, then for `Eleven Rack 2.0.1 - Stock.dfu` beside the app, in its Stock recovery subfolder or in the user's Downloads folder. **Locate stock** accepts any filename with the verified stock hash and saves a copy in %LOCALAPPDATA%\Twelve Rack\Flasher. Selecting Locate stock never writes the rack.

If the rack starts in update mode, only verified stock recovery is offered. The app cannot guarantee recovery. An invalid or interrupted update can prevent the rack from booting or appearing over USB. On an error, keep power and USB connected, review the log and avoid blind retries. Transfer logs are under %LOCALAPPDATA%\Twelve Rack\Flasher\Logs. Redact device paths before sharing.

## Build and simulate without hardware

Run these commands in PowerShell from the repository root with the Windows .NET Framework 4.x compiler installed. Use your own local files.

```powershell
.\uploader\Build.ps1
# Optional personal build, kept local
.\uploader\Build.ps1 -StockFile 'out\Stock recovery\Eleven Rack 2.0.1 - Stock.dfu'
& '.\out\Twelve Rack Flasher.exe' --offline 'out\Eleven Native 40 T6.dfu'
& '.\out\Offline tests.exe' 'out\Eleven Native 40 T6.dfu'
```

Normal startup queries USB descriptors. The --offline option skips USB access and disables writes. The console test accepts local files and exercises 1,024 and 1,032 byte transfers with a simulated link. Its separate --probe option queries real hardware. Neither test verifies physical startup, audio or recovery.

The picker accepts Eleven Rack containers up to 16 MiB with the expected 18-byte suffix and contiguous 1,032-byte records. It checks the target IDs, container, controller and outer DSP checksums. Structural validation cannot establish compatibility or prove the file is trustworthy.
