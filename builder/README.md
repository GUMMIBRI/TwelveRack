# Reproduce Native 40 offline

## T8 from stock and T7

Set `RACK_STOCK` to the stock 2.0.1 DFU and put the verified T7 image in `out/Eleven Native 40 T7.dfu`. Install the requirements below and Unicorn 2.1.4. Run `python builder/inspect_sections.py` using TI tools 7.4.24 to generate the stock listing, then `python builder/t8.py`. This route needs no donor application. The builder checks both input hashes and the expected output hash. Verify with `python read_11r.py "out/Eleven Native 40 T8.dfu"`. See [T8 compatibility](../results/t8.md) before testing.

Use a local checkout on Windows. The Python builder has no USB transport. Reproducing an exact image does not establish that it boots or produces usable audio.

## Inputs

Use your own copies. The builder checks the hashes listed in [llms.txt](../llms.txt).

- `inputs/stock.dfu` is the Eleven Rack stock 2.0.1 DFU file, 5,515,026 bytes. You can set `RACK_STOCK` to an absolute file path instead.
- `inputs/Pedalboard.arm` is the 54,353,588-byte extracted Pedalboard 2.7 application. Set `RACK_DONOR` to use a different path. The update archive itself will fail the input check.
- Install TI C6000 Code Generation Tools 7.4.24 locally. Point `TI_C6000` at its install folder, above `bin`. This uses cl6x and dis6x. The disassembly parser depends on that version's listing format.
- Use 64-bit Python 3 with assertions enabled. The tested packages are pinned in [requirements.txt](requirements.txt).

## Run in PowerShell from the repository root

```powershell
python -m venv .venv
$py = '.\.venv\Scripts\python.exe'
& $py -m pip install -r builder/requirements.txt
& $py builder/inspect_sections.py
& $py builder/verify.py
& $py builder/t2.py
& $py builder/t3.py
& $py builder/t4.py
& $py builder/recall.py
& $py read_11r.py 'out/Eleven Native 40 T3.dfu'
```

Stop on the first error. The first Python script makes a temporary TI object and disassembles the owner's DSP1 text locally. The next four entry points create T1, T2, T3 and T4 respectively and compare SHA-256 with the reference builds before writing. The last two check the rig fields and the serialized T3 image. Existing DFU outputs must already match. Generated images, disassembly, reports and intermediate objects stay in the ignored `out` folder.

## Read the code

- [Constructor trace](constructor.py) and [stage mapping](curves.py) recover the initialized rows and translate address spaces.
- [Model builder](build.py), [panel](panel.py) and [accessors](accessors/registration.py) implement the 40-position experiment.
- [T2](t2.py) imports four nonlinear curves for the hybrid. [T3](t3.py) interleaves their sampled data and verifies the exact read sequence.
- [T4](t4.py) adds the complete M-2 Lead Cap Mod row and checks that the other 39 records remain unchanged.
- [T5](t5.py) keeps all seven tests within the first seven positions. It requires T4 and the separate offline measurement below.
- [Verification](verify.py) checks the serialized firmware, cabinet redirects, factory records, and selected TI instructions. [Recall checks](recall.py) exercise the field encoding in memory.

The tests do not model a full boot, a real USB transaction or audio processing. Retain the original inputs. Do not submit them or output images in issues or pull requests.

## T5 offline measurement

Build [probe.cpp](probe.cpp) as `out/probe.exe` with a local NeuralAmpModelerCore build on Windows x64. Use C++20, float samples, and matching compile flags on both sides of the interface. The tested build used MSVC with /O2 /MT /EHsc, NAM_ENABLE_A2_FAST, NAM_SAMPLE_FLOAT, NOMINMAX, WIN32_LEAN_AND_MEAN and NDEBUG. Include the core root and its Eigen and nlohmann headers. Link the corresponding core and wavenet object files. The helper renders a mono raw float test vector into a second raw file. It never opens a sound card.

Set `RACK_VH4` to your local VH4_MudKiller.nam. The builder checks the exact input and output hashes. This earlier WaveNet file has no rate field. We assumed 48 kHz and left the original file untouched. After reproducing T4, run the following from the repository root with the same Python environment.

```powershell
& $py builder/t5.py
& $py read_11r.py 'out/Eleven Native 40 T5.dfu'
```

[vhfit.py](vhfit.py) measures 22 levels at three frequencies and fits normalized compression with a saturating function. It tests the remaining alternating levels before blending the shape into two existing rack transfer curves. The result is a static experiment. The driver, benchmark helper, model weights and firmware are excluded from the repository. See the [T5 guide](../results/t5.md) for slot changes and tradeoffs.

## T6 selector and cabinet test

Start with a verified T5 in out and the same local sources. Install Unicorn in the builder's Python environment. The test runs isolated controller functions without device access.

```powershell
& $py -m pip install unicorn==2.1.4
& $py builder/t6.py
& $py read_11r.py 'out/Eleven Native 40 T6.dfu'
```

See the [T6 guide](../results/t6.md) for test conditions. Physical panel operation and audio are unverified.
