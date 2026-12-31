# Eleven Rack USB uploader

Experimental Windows x64 source. This independent implementation uses the installed Avid driver. It is separate from the community project's fixed-image updaters. No Avid driver, vendor firmware, community binaries or personal test harnesses are bundled.

## Build and simulate without hardware

From the repository root on Windows with the .NET Framework 4.x compiler installed, run in PowerShell:

```powershell
.\uploader\Build.ps1
& '.\out\Offline tests.exe' 'out\Eleven Native 40 T3.dfu'
```

The example uses [a locally built image](../builder/README.md). The test executable accepts one or more local DFU files. With paths only, it runs synthetic transfers against a fake USB link. The optional `--probe` command instead queries real device descriptors. It does not request update mode.

## Hardware boundary

The GUI queries USB descriptors at startup. File selection performs structural checks. Simulation is local. The install and restore actions target hardware and require separate confirmation. The GUI expects a verified local backup at `out/Stock recovery/Eleven Rack 2.0.1 - Stock.dfu` before it can start either action. It checks the SHA-256 recorded in [the handoff](../llms.txt).

The file picker supports matching Eleven Rack containers with an 18-byte suffix and contiguous 1,032-byte records up to 16 MiB. It checks the controller and outer DSP sections. It cannot detect incompatible DSP logic. In update mode only the stock recovery path is available. A rack that vanishes from USB may require physical repair. Recovery has not been validated.

**Before any hardware attempt**, preserve rigs and user IRs separately, close audio and MIDI clients, mute the signal path and use stable direct USB and power. Leave cables and power connected throughout transfer and restart. Preserve the local log if an error occurs. Redact machine-specific paths before sharing. Avoid blind retries and verify the panel after restart. The same USB revision can refer to different images.
