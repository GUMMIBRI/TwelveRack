# Twelve Rack

Firmware, a USB flasher and a MIDI editor for the **Avid Eleven Rack**.

| Download | What to do |
|---|---|
| [Twelve Edit · Windows x64](https://github.com/GUMMIBRI/TwelveRack/releases/tag/editor-v1.1.0-twelve.1) | Extract the whole ZIP, launch Twelve Edit.exe and open the DFU that matches your rack. Browse offline or connect for MIDI editing. |
| [T7 firmware](https://github.com/GUMMIBRI/TwelveRack/releases/tag/firmware) | [What to test](results/t7.md) · [40 amp positions](results/t6-slots.csv) |
| [Twelve Rack Flasher · Windows x64](https://github.com/GUMMIBRI/TwelveRack/releases/tag/flasher-v1.0.0) | Read the [USB setup and recovery instructions](uploader/README.md) before writing. |

[Engineering handoff](llms.txt) · [Offline builder](builder/README.md) · [USB uploader](uploader/README.md) · [Support GUMMIBRI on Ko-fi](https://ko-fi.com/gummibri)

> [!WARNING]
> **Experimental.** Back up rigs, mute outputs and keep your own stock 2.0.1 recovery file. A failed write can prevent startup. Recovery depends on USB detection. Close MIDI editors before flashing.

## Twelve Edit

[Source and build instructions](editor/README.md) · [License and credits](editor/NOTICE) · [Original preview source](https://github.com/GUMMIBRI/Twelve-Edit/tree/b2c0ac12c981e1d5aa5cac903188ac60277d04c4)

Based on Charles Wardick’s Eleven Edit with earlier protocol work by Guillaume Schmid. Choose the matching local firmware file for the amp names and control profiles. The editor supports stock 33 and T6/T7 40-position layouts. Cab and Mic share a per-rig Off switch. Opening a file in Twelve Edit never flashes the rack.

## T7 · Start at factory c1

T7 keeps T6’s 40 amp positions and adds twelve rigs using native pedals and reverbs. Look for **T7 01 JRC Lg Plate** at lowercase **c1**. Compare it with **a1**. For 5150 II X try **a4 → c4 → e1 → e4**. Please report whether the hardware selector reaches all seven relocated vintage amps after DC Bass and saves them correctly.

The release titled **2.0.2 T7** contains our 2.0.1-based T7 image. Its DFU revision remains 2.0.1. [Check the hash and see all listening tests](results/t7.md).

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

It recognizes stock 2.0.1 and T1 through T7 by exact hash. It checks the controller, DSP sections and menu labels. For the experimental images it also compares the amp records and keys. Unknown files stop before model offsets are applied. The [T1](results/t1-checks.json) and [T2](results/t2-checks.json) reports include additional simulations from the build process.

## Where a second pair of eyes would help

- Trace the remaining consumers of the original 33-entry arrays, especially DSP2 and rig recall.
- Check whether any later initialization or cabinet cache writes into the borrowed pages.
- Document recovery when an Eleven Rack cannot enumerate over USB. A factory reset and a firmware reinstall are separate operations.

Please share a file hash and a minimal reproduction in issues. Leave firmware, donor data, device identifiers and private logs out of reports.

## Related work

Thanks to the [Eleven Rack community project](https://github.com/kdbo/elevenrack-community) for its public work on user IRs and [stock restoration](https://github.com/kdbo/elevenrack-community/blob/main/docs/restore-2.0.1.md). Its restore utility leaves a running 2.0.1 alone. All seven experiments also advertise 2.0.1, so that utility cannot be assumed to roll them back.

Twelve Rack is independent of Avid, HeadRush, M-Audio and the community project. All product names belong to their respective owners.
