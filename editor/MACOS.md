# Twelve Edit for Mac · Experimental 4

Choose **Apple Silicon** for Apple M-series Macs or **Intel** for Intel Macs. Find the chip in About This Mac. Unzip the download and move Twelve Edit.app to Applications. The app includes its Java MIDI runtime. No separate Java install or DFU is required.

These builds have an ad hoc signature only. They have no Apple Developer ID or notarization. Gatekeeper may block the app. If blocked, report the exact message. Leave system security settings enabled.

This version reads T14 Shoreline and both T13.1 NAND layouts, including Six Bass Chain. Open the public T14 or T13.1 download in Tools → Firmware Browser to edit offline. For User IR transfers, open your own prepared DFU instead. Patch editing and drive previews are local. The user IR connection is experimental on macOS. The firmware builder and USB flasher are Windows-only.

## Test offline first

1. Leave the rack disconnected. Open Twelve Edit and choose **Stock Eleven Rack**. Check that the amp list, cab and mic selectors display correctly.
2. If you have a T8 DFU, open it as **Custom firmware**. Look for 40 entries including the original clean amps. Opening a file reads the map locally. It does not install firmware.
3. Optional hardware test. Use a rack already recognized as a MIDI device by macOS. Back up rigs, mute outputs, close other MIDI editors and choose Connect. Check the current rig name before editing. Avoid saving during the first test. Hardware MIDI and driver compatibility are unverified on both architectures. A USB entry alone does not imply MIDI support.

Please report your Mac chip, macOS version, rack firmware, whether offline browsing opened, and whether the current rig name matched. Omit serial numbers and private paths. Thanks to the Eleven Rack Users Facebook group and the contributors listed in CREDITS.md.

## Optional read-only USB check

In Terminal, type `bash ` with a trailing space, drag **mac-check.sh** from the extracted folder onto Terminal and press Return. To also check a file, add a space and drag your DFU onto Terminal before pressing Return. From the extracted folder the equivalent is

```sh
bash ./mac-check.sh
bash ./mac-check.sh "/path/to/your/file.dfu"
```

The check recognizes exact stock 2.0.1, T8, T13.1 and T14 downloads and counts normal or update-mode USB entries. It cannot identify the installed firmware, prove recovery or flash the rack. It needs no administrator privileges. The Windows flasher remains separate.

## Build and credits

Run `bash tools/build-macos.sh arm64` or `bash tools/build-macos.sh x64` from editor on a clean matching Mac with Xcode command line tools, Node, Python 3 and Temurin JDK 25. The build runs offline editor tests after downloading Electron.

Based on Charles Wardick's Eleven Edit. See [source and license notices](https://github.com/GUMMIBRI/TwelveRack/tree/main/editor), the Electron and Chromium notices in this folder, Java-build.txt and the bundled runtime's legal folder. [Temurin releases and matching source packages](https://github.com/adoptium/temurin25-binaries/releases) · [OpenJDK sources](https://github.com/adoptium/jdk25u) · [Temurin build](https://github.com/adoptium/temurin-build) · [Support GUMMIBRI](https://ko-fi.com/gummibri)
