# Twelve Rack

Firmware, a USB flasher and a MIDI editor for the **Avid Eleven Rack**.

**[Download T14 Shoreline firmware](https://github.com/GUMMIBRI/TwelveRack/releases/tag/t14-shoreline)** · **[Twelve Edit 9, Flasher 1.2.1 and Mac Experimental 4](https://github.com/GUMMIBRI/TwelveRack/releases/tag/shoreline-tools-9)**

64 amps · 56 built-in IRs + 8 user slots · 19 drive voices · 36 reverb sounds. Use **Prepare firmware** in Windows Flasher 1.2.1 before writing T14.dfu. [Install guide and knob 6 map](results/t14.md) · [Experimental Mac editors](editor/MACOS.md)

[Custom amp guide](results/custom-amps.md) · Find all 31 extra amps by slot, compare T13 and T13.1 names and see what went into each voice.

[Credits and acknowledgments](editor/CREDITS.md) · Charles Wardick’s Eleven Edit · Guillaume Schmid’s ElevenHack · Koen de Boeve’s Eleven Rack community research

Special thanks to the **Eleven Rack Users** Facebook group for sharing rigs, troubleshooting tips and feedback that keep these racks useful.

**[T13.1 Six Bass Chain and Twelve Edit 7](https://github.com/GUMMIBRI/TwelveRack/releases/tag/t13.1-six)** · 64 amps, 56 built-in IRs, eight user slots and six additional drive sounds. [First install and upgrade instructions](results/t131.md)

| Download | What to do |
|---|---|
| [T13.1.dfu](https://github.com/GUMMIBRI/TwelveRack/releases/download/t13.1-six/T13.1.dfu) · [Flasher 1.1](https://github.com/GUMMIBRI/TwelveRack/releases/download/t13.1-six/Twelve-Rack-Flasher-1.1.exe) | Windows x64. Open the generic DFU, choose Prepare T13.1 and keep the private copy for Twelve Edit. [Instructions](uploader/Personalization.md) |
| [Twelve Edit Preview 6 · Windows x64](https://github.com/GUMMIBRI/TwelveRack/releases/tag/editor-v1.1.0-twelve.6) | Extract the whole ZIP and open Twelve Edit.exe. Use **Tools → Firmware Browser** for custom firmware. |
| [T13 Fourteen · Experimental](https://github.com/GUMMIBRI/TwelveRack/releases/tag/firmware-t13) | [64 amps, 64 IRs and test guide](results/t13.md). Download the DFU and matching IR names file together. |
| [Twelve Edit · Mac Experimental 1](https://github.com/GUMMIBRI/TwelveRack/releases/tag/editor-v1.1.0-mac.1) | Choose **Apple Silicon** or **Intel**. [Start offline](editor/MACOS.md) and check the amp list. Hardware MIDI is unverified. The optional Terminal check is read-only. |
| [T8 firmware](https://github.com/GUMMIBRI/TwelveRack/releases/tag/firmware) | [Preset compatibility](results/t8.md) · [40 amp positions](results/t8-slots.csv) |
| [Twelve Rack Flasher · Windows x64](https://github.com/GUMMIBRI/TwelveRack/releases/tag/flasher-v1.0.0) | Read the [USB setup and recovery instructions](uploader/README.md) before writing. |

[Engineering handoff](llms.txt) · [Offline builder](builder/README.md) · [USB uploader](uploader/README.md) · [Support GUMMIBRI on Ko-fi](https://ko-fi.com/gummibri)

> [!WARNING]
> **Experimental.** Back up rigs, mute outputs and keep your own stock 2.0.1 recovery file. A failed write can prevent startup. Recovery depends on USB detection. Close MIDI editors before flashing.

## Original editors, drivers and stock firmware

- [Avid Eleven Rack Editor and documentation](https://kb.avid.com/pkb/articles/en_US/Knowledge/Eleven-Rack-Editor) · [Avid drivers and supported operating systems](https://kb.avid.com/pkb/articles/download/Eleven-Rack-Drivers)
- [Charles Wardick’s original Eleven Edit releases](https://github.com/CharlesWardick/Eleven-Edit/releases) · [ElevenHack by Guillaume Schmid](https://sites.google.com/site/elevenhack/)
- [Eleven Rack User Guide on the Internet Archive](https://archive.org/details/manualzilla-id-6690951)
- [Koen de Boeve’s 2.0.1 restore utility](https://github.com/kdbo/elevenrack-community/releases/tag/restore-v2.0.1-r2) · [Read the recovery limits first](https://github.com/kdbo/elevenrack-community/blob/main/docs/restore-2.0.1.md)

**Using stock firmware?** Choose **Tools → Firmware Browser → Stock Eleven Rack** in Windows Preview 6. You can use the editor without downloading or installing firmware.

**Looking for a stock DFU?** The community utility contains firmware and runs its own restore process. Twelve Rack Flasher's **Locate stock** requires a separate verified `.dfu` file. The ZIP and executable cannot be selected there. We have no verified standalone 2.0.1 DFU link on Archive.org. [Check your own copy](#inspect-your-own-file).

## Twelve Edit

[Source and build instructions](editor/README.md) · [License and credits](editor/NOTICE) · [Original preview source](https://github.com/GUMMIBRI/Twelve-Edit/tree/b2c0ac12c981e1d5aa5cac903188ac60277d04c4)

Based on Charles Wardick’s Eleven Edit with earlier protocol work by Guillaume Schmid. Windows Preview 6 supports 33, 40 and 64 amp layouts. The older macOS preview predates T13 and the IR Librarian. Opening a firmware file in the editor never flashes the rack.

## T13 Fourteen

Choose **Tools → Firmware Browser → Open DFU** in Windows Preview 6, then **Use in editor**. Keep T13.Fourteen.dfu.irs.json beside T13.Fourteen.dfu for the names. The Cab knob is designed to step through IR01–IR64 and 11 conventional cabinets. **Tools → IR Librarian** lets you build a new DFU from your WAVs. Live selection recalls responses already on the rack.

Fourteen stays at 41. The first 33 amp positions retain their factory IDs. Four cabinet positions now serve as IR banks, which changes the sound of rigs using them. [See the full selector, gain revisions and hardware test plan](results/t13.md). Offline tested only.

## T8 · Original presets and seven extra amps

T8 restores the original 33 amp positions, their rig IDs and all 104 factory rigs. The T7 listening tests are gone. Look for **Big Blue** at **a1**. After DC Bass (33), check for **800 TS Mod**, **Powerball X**, **VH4 Mud X**, **5150 II X**, **800 50W**, **Tread Raw** and **M2 Cap Mod** at 34–40.

**Coming from T5–T7?** Rigs saved with amps at 01–07 or 34–40 need manual reassignment to retain their custom sound. [See the slot map and test plan](results/t8.md). Keep your original backups. The 1×15 Open Back still shares mic responses.

[Offline checks](results/t8-checks.json) passed. Physical selection and recall on T8 remain unverified. The USB revision is 2.0.1. Twelve Edit Preview 2 recognizes the T8 file by its hash.

## Earlier T7 listening tests

[Archived T7 rig guide](results/t7.md) · [T6 and T7 slot order](results/t6-slots.csv)

## Twelve Rack Flasher for Windows

[Download the Windows x64 flasher](https://github.com/GUMMIBRI/TwelveRack/releases/download/flasher-v1.0.0/Twelve-Rack-Flasher.exe) · [Release and SHA-256](https://github.com/GUMMIBRI/TwelveRack/releases/tag/flasher-v1.0.0) · [Setup and recovery](uploader/README.md)

This experimental single EXE uses the installed Avid driver. Supply your own Eleven Rack DFU and original stock 2.0.1 recovery file. In normal mode, choose **Open firmware** and **Write to rack** to send the selected file directly. The stock file is kept available for recovery. The app never flashes it automatically. Back up rigs and mute outputs before writing. Recovery depends on the rack still appearing over USB.

## T6 · Testing the selector and cabinet defaults

The T5 menu still scaled the knob to 33 choices. In isolated emulation the revised controller reaches 40. The first physical check is whether **DC Bass (33) advances to Tweed Lux (34)** and continues through Black Mini (40).

The tester reported a wobble and harsh attacks on VH4 Mud X, and less gain than expected on 5150 II X. T6 softens the VH4 processing and increases small-signal drive on the 5150. The eight factory test rigs use the 4×12 Classic 30 with Dyn 57. Existing user rigs keep their own settings.

[Listening guide](results/t6.md) · [Slot map](results/t6-slots.csv) · [Offline checks](results/t6-checks.json)

## T5 · Seven amps at the front

On T3 the tester heard 800 TS Mod and found DC Bass at the end of the menu. The 40 records in a file do not prove all 40 can be selected on the rack. T5 puts the seven tests together in the original range. **Powerball X at 02** distinguishes T5 from T3. The experimental VH4 Mud X at 03 uses a static compression fit. No NAM runtime is installed.

[First seven amps and tradeoffs](results/t5.md) · [Slot map](results/t5-slots.csv) · [Offline results](results/t5-checks.json)

## Earlier builds · T1 through T4

| Position | What to compare | Why it matters |
| --- | --- | --- |
| 01 and 34 | 800 TS Mod and the displaced Tweed Lux | The first model changes while the original clean amp moves to an unconfirmed position. |
| 35 and 36 | 800 50W and Tread Raw | Two more HeadRush donor rows have been adapted to Eleven Rack data structures. |
| 37 and 23 | 5150 II X and stock RB-01b Red | T2 through T4 use four PV51 II Lead curves in the existing Red circuit. Two donor stages are omitted. This is an experimental hybrid. |
| 40 and 23 | RB Red A/B and stock RB-01b Red | The two records match exactly. This tests whether the last position selects the expected model. |

**T1** has [36 distinct records](results/t1-slots.csv) across 40 positions. **T2** has 37. T2 reuses storage from 29 of 32 responses in the 1×15 OpenBack cabinet. Those positions share three remaining responses. All 15 cabinet choices remain and no effect types were removed. Neither image includes NAM.

**T3** keeps the same [40 positions](results/t3-slots.csv) and recovers 32 KiB by interleaving pairs of curves. All 8,192 words sampled by the traced loops match T2. This restores eight more 1×15 responses. The [offline checks](results/t3-checks.json) include 8,320 rig serialization tests across both DSP copies. Those tests don't exercise physical preset recall.

**T4** adds [M2 Cap Mod at 38](results/t4-slots.csv). Its 38 distinct model records include all 33 originals, four complete donor rows and one four-stage hybrid. Compare 38 with M-2 Lead at 16. [Offline verification](results/t4-checks.json) passed. T4 has not been installed on the test rack.

## Inspect your own file

With Python 3, run the read-only checker on a local file. It needs no packages or USB connection.

```sh
python read_11r.py "your-file.dfu"
```

It recognizes stock 2.0.1 and T1 through T8 by exact hash. It checks the controller, DSP sections and menu labels. For the experimental images it also compares the amp records and keys. Unknown files stop before model offsets are applied. The [T1](results/t1-checks.json) and [T2](results/t2-checks.json) reports include additional simulations from the build process.

## Where a second pair of eyes would help

- Trace the remaining consumers of the original 33-entry arrays, especially DSP2 and rig recall.
- Check whether any later initialization or cabinet cache writes into the borrowed pages.
- Document recovery when an Eleven Rack cannot enumerate over USB. A factory reset and a firmware reinstall are separate operations.

Please share a file hash and a minimal reproduction in issues. Leave firmware, donor data, device identifiers and private logs out of reports.

## Related work

Thanks to the [Eleven Rack community project](https://github.com/kdbo/elevenrack-community) for its public work on user IRs and [stock restoration](https://github.com/kdbo/elevenrack-community/blob/main/docs/restore-2.0.1.md). Its restore utility leaves a running 2.0.1 alone. All eight experiments also advertise 2.0.1, so that utility cannot be assumed to roll them back.

Twelve Rack is independent of Avid, HeadRush, M-Audio and the community project. All product names belong to their respective owners.
