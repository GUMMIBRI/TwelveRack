# Twelve Rack

Independent firmware research for the **Avid Eleven Rack**. We're testing whether the rack's Amp Type menu can grow from 33 to 40 positions and whether newer amp models can run on its original processors.

[Engineering handoff](llms.txt) · [T2 amp list](results/t2-slots.csv) · [T2 checks](results/t2-checks.json) · [Support GUMMIBRI on Ko-fi](https://ko-fi.com/gummibri)

> [!WARNING]
> **Offline research only.** No hardware boot, audio, preset recall or recovery has been demonstrated for these experimental images. An incorrect firmware write can prevent startup. The repository contains no firmware downloads.

## What we have so far

| Position | What to compare | Why it matters |
| --- | --- | --- |
| 01 and 34 | 800 TS Mod and the displaced Tweed Lux | The first model changes while the original clean amp stays available. |
| 35 and 36 | 800 50W and Tread Raw | Two more HeadRush donor rows have been adapted to Eleven Rack data structures. |
| 37 and 23 | 5150 II X and stock RB-01b Red | T2 uses four PV51 II Lead curves in the existing Red circuit. Two donor stages are omitted. This is an experimental hybrid. |
| 40 and 23 | RB Red A/B and stock RB-01b Red | The two records match exactly. This tests whether the last position selects the expected model. |

**T1** has [36 distinct records](results/t1-slots.csv) across 40 positions. **T2** has 37. T2 reuses storage from 29 of 32 responses in the 1×15 OpenBack cabinet. Those positions share three remaining responses. All 15 cabinet choices remain and no effect types were removed. Neither image includes NAM.

## Inspect your own file

With Python 3, run the read-only checker on a local file. It needs no packages or USB connection.

```sh
python read_11r.py "your-file.dfu"
```

It recognizes the exact stock 2.0.1, T1 and T2 hashes documented in [llms.txt](llms.txt). It checks the controller, DSP sections and menu labels. For the experimental images it also compares the amp records and keys. Unknown files stop before model offsets are applied. The [T1](results/t1-checks.json) and [T2](results/t2-checks.json) reports include additional simulations from the build process.

## Where a second pair of eyes would help

- Trace the remaining consumers of the original 33-entry arrays, especially DSP2 and rig recall.
- Check whether any later initialization or cabinet cache writes into the borrowed pages.
- Document recovery when an Eleven Rack cannot enumerate over USB. A factory reset and a firmware reinstall are separate operations.

Please share a file hash and a minimal reproduction in issues. Leave firmware, donor data, device identifiers and private logs out of reports.

## Related work

Thanks to the [Eleven Rack community project](https://github.com/kdbo/elevenrack-community) for its public work on user IRs and [stock restoration](https://github.com/kdbo/elevenrack-community/blob/main/docs/restore-2.0.1.md). Its restore utility leaves a running 2.0.1 alone. Both of our experiments also advertise 2.0.1, so that utility cannot be assumed to roll them back.

Twelve Rack is independent of Avid, HeadRush, M-Audio and the community project. All product names belong to their respective owners.
