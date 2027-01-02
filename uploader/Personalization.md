# Flasher 1.1 for Windows x64

Use [T13.1.dfu and Flasher 1.1](https://github.com/GUMMIBRI/TwelveRack/releases/tag/t13.1-six) together. The download has a placeholder instead of a rack ID. Flasher 1.0 will reject this file. Never send it through a third-party uploader.

1. Back up rigs and User IRs separately. Close audio and MIDI apps, mute outputs and connect one rack with stable power and USB. Locate your original 2.0.1 recovery DFU. A failed update can prevent boot and recovery depends on USB detection.
2. Open T13.1.dfu and choose **Prepare T13.1**. Preparation runs locally without a separate builder or download. A confirmed first install from stock gets a unique ID. If you restored stock from a previous custom install, stop and retain your earlier private file.
3. An upgrade from a compatible b190 installation uses Rig MIDI to retain the existing ID. If identification fails, the flasher stops. An ID shared by previously cloned racks cannot distinguish them. Do not share your private file.
4. Use **My firmware** to find your private DFU for Twelve Edit on Windows or Mac. The generic file is for Flasher 1.1. Use **Write to rack** only when ready. The flasher repeats its checks before transfer. Leave power and USB connected throughout.

## Verification

The distribution image has a distinct 0x0110 suffix and a pinned digest. Flasher 1.1 restores the installable 0x0100 suffix and updates the controller, DSP and outer checksums when assigning the ID. Transfer refuses the generic image. The updater checks the ID and slot occupancy on upgrade. Backups remain the user's responsibility. Live MIDI detection and hardware upgrades with this version await confirmation.

Run `uploader/Build.ps1` from the repository root, then `out/Offline tests.exe --test-id <b190-zip> <generic-dfu>` with the executable path quoted. Compare prepared output against the optional builder. The simulation tests success, fault handling, identification and disk checks without accessing USB or MIDI.

Protocol credit goes to [Koen de Boevé](https://github.com/kdbo/elevenrack-community/blob/main/docs/user-ir-editor-integration.md).
