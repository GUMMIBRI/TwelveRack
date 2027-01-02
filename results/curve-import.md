# How to import a clipping curve and reproduce Fourteen

[Player’s amp guide](custom-amps.md) · [Engineering handoff](../llms.txt) · [Native 40 builder](../builder/README.md)

Start with **one native amp, one stage, one changed pointer**. Slot 41 Fourteen keeps the 800 TS Mod controls, filters and other stages. We changed the first stage’s input-to-output curve. A Fortin reference guided the shape. Playback uses the Eleven Rack’s existing amp processor.

A clipping table maps an instantaneous input level to an output level. An EQ curve describes response versus frequency. An IR represents a linear filter over time. A NAM player evaluates a neural model with state. Keep those four data types separate. A static fit can convey when a stage starts to compress while losing the reference’s memory, pick response and changing EQ.

The article covers the stock 2.0.1 layout and our derivatives. All slot numbers count from one. Row, word, lane and page indices count from zero. Use your own inputs. None of the examples connects to hardware.

## Rebuild the Fourteen stage first

Save the block as `check_fourteen.py`. Use 64-bit Python with assertions enabled and NumPy 2.4.6. Run `python check_fourteen.py "your-local-image.dfu"`. It accepts the exact T8, T13 Fourteen or T13.1 Drives image identified below. T8 supplies the host. The two later images also let you compare the result against the installed table in the file.

The script only reads the input file. A successful comparison checks the samples the lookup reads and the remaining amp record. It does not create firmware or measure the complete amp.

```python
import hashlib
import struct
import sys
from pathlib import Path
import numpy as np

if not __debug__:
    raise SystemExit("Enable Python assertions")
def sha(b):
    return hashlib.sha256(b).hexdigest()

image = Path(sys.argv[1]).read_bytes()
build = {
    "383efad898db706416b5ca76a446740b3df181e0078e9837f981a38216ead747": "T8",
    "bd22769b2feb15a0f8cf18d4fe63d96349a39d250eb90da86fe3d334d50d3d54": "T13",
    "8f888679c7fef2b0bc7ed2a183060a5e60c732358150ee310e1ee4a5942a2afb": "T13.1",
}.get(sha(image))
if build is None:
    raise SystemExit("Unknown layout. No offsets applied.")

# Join only the DSP region, then read outer section 10, the startup records.
dsp = bytearray()
for pos in range(0, len(image)-18, 1032):
    off, size, region = struct.unpack_from("<IHH", image, pos)
    if region == 1:
        assert off == len(dsp) and size == 1024
        dsp.extend(image[pos+8:pos+8+size])
pos = 8
for section in range(11):
    marker, address, size = struct.unpack_from("<4sII", dsp, pos)
    assert marker == b"\x01YSX"
    data = dsp[pos+12:pos+12+size]
    pos += 24+size
ram = {}
pos = 0
while pos+8 <= len(data):
    size, address = struct.unpack_from("<II", data, pos)
    assert size and pos+8+size <= len(data)
    ram[address] = data[pos+8:pos+8+size]
    pos += 8 + ((size+7)//8)*8

base = 0x8013ace0
pages = 13 if build == "T8" else 21
body = b"".join(ram[base+4096*i] for i in range(pages))
rows = np.frombuffer(body, "<u4", (40 if pages == 13 else 64)*326).reshape(-1,326)
host = rows[33]
assert host[30] == 2048
lo, hi = host[32:36].view("<f8")
x = np.linspace(lo, hi, 2048, endpoint=False)
y = np.frombuffer(ram[int(host[31])+8], "<f4")[::2]
assert sha(y.tobytes()) == "d6fb8af1973c070a7fc7cb9c6fa19f3e4cf21e0bb576a56712854cb24f590274"

# The measured 340 Hz knee and exponent are enough to reconstruct this edit.
boost = min(4.0, (-50.0 - (-61.625))/3)
p = min(6.0, 13.0)
strength = 10**(boost/20) - 1
u = x * (1 + strength/(1 + abs(x/.44)**p)**(2/p))
assert np.diff(u).min() > 0
z = np.interp(u, x, y).astype("<f4")
i = np.searchsorted(x, 0.0)
z[i-1:i+1] += np.float32(np.interp(0,x,y) - np.interp(0,x,z))
assert np.isfinite(z).all() and y.min() <= z.min() < z.max() <= y.max()
assert abs(np.interp(0,x,y)-np.interp(0,x,z)) < 1e-6
assert np.max(abs(np.diff(z))) < .012
assert sha(z.tobytes()) == "202abc7e616614bf10ea5699794e2a0e83d480b4a4598c96804e1ae2eb202df5"
print(build, "recreated first stage", sha(z.tobytes()))

if build != "T8":
    row = rows[40]
    assert np.flatnonzero(row != host).tolist() == [31]
    tag, ptr = struct.unpack_from("<II", body, int(row[31])-base)
    assert tag == 0x808116f0 and ptr % 8 in (0,4)
    packed = b"".join(ram[(ptr & ~7)+4096*k] for k in range(4))
    actual = np.frombuffer(packed, "<f4")[(ptr % 8)//4::2]
    assert actual.tobytes() == z.tobytes()
    print("Slot 41 matches all 2048 samples")
```

On the reference files, 2,046 of 2,048 host samples changed. The peak absolute value is 0.788962. The slope measured between −0.01 and +0.01 rose by about **3.875 dB**. This is a change to one stage’s small-signal gain. The final volume depends on the rest of the rig. The input grid spans −0.96 to 4.53 with the upper endpoint excluded. Retain the stored doubles and host asymmetry. Do not center or peak-normalize the table.

For the T13 and T13.1 examples, the stage object is at DSP address `0x8014fcb8` and the sample pointer is `0x80119ce4`. The +4 byte lane offset matters. These are readback checks for those two layouts. Allocate from your own map when adding a voice.

## Choose a source

| Input | Workflow | Known example |
|---|---|---|
| Compatible native model row | Resolve all referenced data against the target, then import the row with translated pointers. | 800 TS Mod, Tread Raw |
| Donor with extra stages | Keep the native control and filter framework. Bring over only verified compatible stages, with their ranges. | 5150 II X |
| Own NAM capture | Render test tones offline, fit compression, then reshape a native stage or choose a close native curve. | Fourteen, VH4 Mud X |
| Existing rack curves | Copy the stage reference and range into a new host row of the same stage size. Adjust stage input level conservatively. | Boosted 5153 |

### Donor lookup tables

1. Follow the [local input and tool setup](../builder/README.md). The original donor is the extracted HeadRush Pedalboard 2.7 application. The stock rack input is Eleven Rack 2.0.1. Check both full hashes in [llms.txt](../llms.txt). Use the pinned TI tools for the listing-based checks.
2. Reconstruct the initialized rows. [constructor.py](../builder/constructor.py) and [curves.py](../builder/curves.py) recover 1,120 writes on the rack. The raw startup row alone can have missing pointers. The shared first 33 rows give 32 distinct pointer pairs in [build.py](../builder/build.py). Resolve unknown objects using [donors.py](../builder/donors.py) and exact sample comparisons. Never carry an ARM application address over as a TI pointer.
3. Read the row as **326 little-endian 32-bit words** (1,304 bytes). The known lookup pointer words are `31, 37, 43, 49, 55, 61, 211, 217`. For pointer index `j`, read the active length at `j-1` and the two little-endian float64 range endpoints at `j+1:j+5`. Zero length means inactive. The final pair belongs to the power section. Leave the host’s remaining fields intact for a stage-only hybrid.
4. Preserve sample order and domain. The observed reader takes every `4096 // length` word from a 4,096-float source. Use an endpoint-excluded grid for analysis. If the axis descends, reverse both arrays for interpolation and restore their order before packing. Check finite values, matching counts, an in-range zero and bounded peaks. Keep 4,096-point stages separate from the paired layout.
5. In [t2.py](../builder/t2.py), donor row index 43 (PV51 II Lead) contributes the first four 2,048-point stages to rack row index 22 (RB-01b Red). The host supplies the rest of the signal path. The donor’s fifth and sixth stages are absent. T6 retunes the first-stage slope against Powerball X. Check [later gain changes](t13.md) before comparing variants.
6. [t3.py](../builder/t3.py) packs two verified 2,048-word sequences per 16 KiB block. Viewed as little-endian uint32, assign `packed[0::2] = source_A[0::2]` and `packed[1::2] = source_B[0::2]` from 4,096-word originals. For already sampled arrays like `z` above, assign the entire 2,048 words to the desired lane. Preserve the neighbor. The two 8-byte descriptors contain the target lookup type and pointers to the block and block + 4. Check every address the reader visits. The four-stage test compares 8,192 words. A reader using adjacent words for interpolation or copying the whole table needs a separate layout check.

### From a NAM capture to a native curve

Use the [probe](../builder/probe.cpp) with NeuralAmpModelerCore and [vhfit.measure](../builder/vhfit.py). The renderer takes a local mono model and raw little-endian float32 input and output files. Use 48 kHz captures for this method. The historical VH4 file omitted a rate and used a documented 48 kHz assumption. Prefer amp-only recordings. A cabinet or boost can change the measurements.

For Fourteen, we screened ten Fortin amp references. Use 80, 120, 340, 760 and 1,700 Hz at −65, −49 and −32 dBFS peak. Each burst uses 14,400 samples of tone followed by 9,600 samples of silence. Compare RMS in samples 9,600–14,399 with samples 16,800–19,199 for tail level. Compare the mean dB level of the two lowest frequencies with the mean of 340 and 760 Hz over the first two levels. Among candidates below −8 dB on this low-to-mid comparison, choose the lowest median tail relative to the tone. The selected reference was **[PRE] UNNAMED Hi-Up #04**, modeled by **2dor**, with −8.86 dB low-to-mid and −52.59 dB relative tail. These are selection criteria for Fourteen, not a universal quality score.

For the compression fit, apply these steps in order.

1. Measure the fundamental at 120, 340 and 760 Hz for the 22 input levels from −90 through −6 dBFS in 4 dB steps. Use 12,000 samples per tone, discard the first 7,200 and take twice the magnitude of the mean demodulated complex signal over the last 4,800. Use longer settling if the model needs it. Reject silence, nonfinite values and unexpected rates.
2. Divide each frequency’s amplitude by its own median over the four loudest levels, then use `20 log10`. This intentionally removes fixed relative EQ. For several captures at matching settings, combine the normalized dB grids with a pointwise median.
3. For Fourteen, fit one shared exponent and one knee per frequency. Use zero-based even levels for training and odd levels for a check. For each exponent from 1.0 through 13.0 in steps of 0.2, try knees from −80 to below −20 dBFS in 0.125 dB steps. Form `s = sin((arange(80)+0.5)*pi/160)`, `x = 10**((level-knee)/20)*s` and `f(x) = x/(1+abs(x)**p)**(1/p)`. Predict `20*log10(mean(f(x)*s)/mean(s))`. Minimize mean squared dB error independently for the three knees, then choose the best shared exponent.
4. The reference yielded knees of −46.75, −61.625 and −69.5 dBFS with exponent 13.0 at the search limit. The held-out fundamental RMS error was 0.4614 dB. This measures the fit before applying it to the rack. The code above uses only one third of the 340 Hz knee shift from −50 dBFS, capped at +4 dB, and caps the exponent at 6. The signal scale inside a rack stage is unknown. The formula modifies the region near zero gently and retains the native saturation limits.
5. For a different reference, keep a separate experiment with its own fingerprint, measured fit, candidate stage and expected results. [vhfit.fit](../builder/vhfit.py) is pinned to the original VH4 reference and uses different normalization and search settings. Its T5 blend affected two stages. [t6.py](../builder/t6.py) switched to a gentler 16% contribution on the second stage and restored the third. Do not report the historical 35% blend as the current VH4 behavior.

### Adjusting drive without authoring a table

For a range-only edit, divide both input bounds by `10**(delta_dB/20)`. Positive values move the stage toward saturation earlier. Negative values give it more input margin. Preserve the signed endpoints and confirm the complete chain. For a curve swap, copy the pointer and both endpoints as one unit after verifying the active lengths match.

For **44 Boosted 5153**, copy Fourteen, keep the previous Boosted input pad (−1.5 dB relative to Fourteen), take stage two from 37 5150 II X, add 5.5 dB into that stage and reduce drive into stage three by 4 dB. Leave slot 41 alone. The original model remains a direct comparison. An isolated sine sweep cannot predict hard-attack clipping through a complete rig.

## Port the changes into your own build

- **Map your target first.** Keep an independently verified baseline. Record all code, initialized data, cabinet responses and preset ranges already claimed. T8 holds 40 rows in a 13-page arena with metadata. The later 64-row arrangement occupies 21 pages, including names, IDs and descriptors. Neither range is automatically free in another build. Early experiments redirected cabinet responses. Trace your own readers and remaining owners before reusing any page.
- **Port data by meaning.** Export a local manifest with the input hash, host identity, stage number, active length, signed bounds, sample order, used-sample hash, edit parameters and expected differences. Resolve references again at build time. Clone a shared object before editing. Re-read every other voice that references it and compare their effective sample sequences. An unchanged row hash alone misses a shared table overwritten in place.
- **Keep identities aligned.** [t8.py](../builder/t8.py) restores factory positions 01–33. Reconcile selector range, panel labels, DSP names, controls, default cabs, saved keys and reverse lookup. In this layout the live selector index and saved four-byte rig key have separate meanings. Amp choice is the `sld6` field in both rig directories. Verify old rigs before allocating new keys. Use [recall.py](../builder/recall.py) and [test_panel6.py](../builder/test_panel6.py) as 40-slot examples.
- **Rebuild and independently decode.** Follow [verify.py](../builder/verify.py) and check all regions and startup records after serialization. [read_11r.py](../read_11r.py) recognizes the pinned early builds through T8. Use the example above for the two later Fourteen tables. Check all 128 selector values, adjacent slots, both mirrored 104-rig banks and every changed label. A 64-voice file gives 13,312 amp key round trips. Repeat with deliberately broken references in test data to check rejection.
- **Separate software checks from listening.** Match levels, hold the cab constant, disable unnecessary boosts, compare soft and hard attacks and listen through note decay. Check saved rigs after selecting another rig and restarting. Record the exact build, input, bypass state, sample rate and any dropouts. Offline tests cannot prove runtime timing, successful boot or rack recall.

The linked builder covers the early Native 40 workflow. This recipe reconstructs Fourteen’s first-stage data independently. A complete T13.1 build also needs the later layout, controller and processor integration. A future drag-and-drop designer could automate the measurements, stage suggestions, preview and verification while leaving the choice of host and listening comparison to the player. Native NAM inference is a separate project.

Thanks to the Eleven Rack Users community, the capture makers and the projects in the [credits](../editor/CREDITS.md). Keep vendor inputs, capture files and generated tables local unless you have permission to share them.
