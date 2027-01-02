/*
 * Eleven Edit
 * Copyright (c) 2026 Charles Wardick
 * SPDX-License-Identifier: MIT
 * See LICENSE in the project root for full license text.
 */
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs   = require('fs');
const { exec, execFile, spawn } = require('child_process');

// EXPERIMENTAL, 2026-08-03: Charlie reported a separate dark flash, sized
// like the main window, appearing BEFORE the splash on a cold start only
// (never on an immediate relaunch) — real PC, not the VM white-flash issue
// above. Best-guess cause: Windows' own "ghost window" launch feedback
// (Explorer/DWM showing a placeholder sized like the app's last window
// when it takes a moment to launch), not Chromium — that would explain
// both why it's sized like the MAIN window specifically (that's the
// window Windows remembers) and the cold/warm timing (a cold start gives
// Windows enough of a gap to decide to show it). setAppUserModelId can
// help Windows correctly associate the process instead of guessing/
// ghosting. Cheap to try, easy to revert if it makes no difference —
// unlike the /NOGPU fix above, this one is UNVERIFIED, not confirmed.
app.setName('Twelve Edit');
fs.mkdirSync(path.join(app.getPath('appData'),'Twelve Edit'), {recursive:true});
const labData=path.join(__dirname,'T13.1.t12lab');
const previewOnly=fs.existsSync(labData);
const singleLab=path.join(__dirname,'Single IR.dfu');
const singleOnly=fs.existsSync(singleLab);
const driveLab=singleOnly&&fs.existsSync(path.join(__dirname,'Drive test.txt'));
const profileDir=path.join(app.getPath('appData'),driveLab?'Twelve Edit Drives Lab':singleOnly?'Twelve Edit Single IR Lab':previewOnly?'Twelve Edit T13.1 Lab':'Twelve Edit');
fs.mkdirSync(profileDir,{recursive:true});
app.setPath('userData',profileDir);
if(previewOnly||singleOnly)app.setPath('sessionData',profileDir);
const onMac = process.platform === 'darwin';
// CI on a clean Mac. Use the packaged preload and main IPC, never open MIDI.
const macCheck = onMac && process.argv.includes('--twelve-offline-check');
if (macCheck) app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'twelve-test-')));
if (process.platform === 'win32') app.setAppUserModelId('com.gummibri.twelveedit');

// ════════════════════════════════════════════════════════════════════
// /NOGPU — optional startup flag, same pattern as /LOGS below.
// Forces Chromium to render in software instead of via the GPU. Added
// 2026-08-03 for Charlie's VM shortcuts: a white flash at the splash->main
// reveal turned out to be a known, years-old, unfixed Chromium/Electron
// compositor bug specific to virtualized/software GPU rendering — never
// happens on real hardware, only VMs. disableHardwareAcceleration() takes
// the whole rendering pipeline off the GPU compositor path that has the
// bug, so it shouldn't apply the same way. MUST be called before
// app.whenReady() (before any window/GPU-process work starts). App-wide —
// only add /NOGPU to shortcuts that actually need it (VM shortcuts), not
// the real-hardware one, since forcing software rendering has some
// performance cost even though it's likely small for this simple 2D UI.
// ════════════════════════════════════════════════════════════════════
if (process.argv.some(a => a.toLowerCase() === '/nogpu')) {
  app.disableHardwareAcceleration();
}

// ════════════════════════════════════════════════════════════════════
// STARTUP TIMEOUT OVERRIDE — /T<seconds>
// A slow machine (old CPU, spun-down platter disk) can take longer than
// the default startup budget to launch Java, start the bridge, and let
// Windows enumerate the USB-MIDI ports — so the "Eleven Rack not found"
// gate fires even though the rack WOULD appear a moment later. /T<seconds>
// widens BOTH startup timers (the connect gate and the firmware check).
// No flag = the built-in defaults in state.js (already generous). Clamped
// to a sane 3–120s range. Read back in preload.js -> transport.js.
// e.g.  ElevenEdit.exe /T30
// ════════════════════════════════════════════════════════════════════
let startupTimeoutSec = null;
(function () {
  const hit = process.argv.map(a => /^\/t(\d{1,3})$/i.exec(a)).find(Boolean);
  if (hit) {
    let n = parseInt(hit[1], 10);
    if (n < 3)   n = 3;
    if (n > 120) n = 120;
    startupTimeoutSec = n;
  }
})();

// Twelve Edit uses MIDI only.
const audioAutoStart = false;
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); return; }

app.on('second-instance', function(event, argv) {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }

});

// ════════════════════════════════════════════════════════════════════
// RigRoller+ is always Mode 3 (hybrid). No mode selector.
// ════════════════════════════════════════════════════════════════════
const startupMode = 3;
ipcMain.handle('get-startup-mode', function() { return startupMode; });
ipcMain.handle('get-app-version', function() { return app.getVersion(); });

// ── Windows 11 "new MIDI stack" detection (Phase B, "Gate and Wait") ──
// The new in-box Windows MIDI Services stack corrupts the large SysEx a patch
// upload needs (see docs). Detect it the same way Microsoft's own checker does:
// wdmaud2.drv registered in Drivers32. Present => this PC MAY have the broken
// stack, so the renderer arms a pre-upload warning. Windows-only; anything else
// (incl. Win10) resolves false and the gate stays dormant.
function detectNewMidiStack() {
  return new Promise(function(resolve) {
    if (process.platform !== 'win32') { resolve(false); return; }
    // wdmaud2.drv is the DATA of one of the midi/midi1..midi9 VALUES under
    // Drivers32 (Microsoft's own layout), NOT a value named "wdmaud2.drv".
    // So dump the whole key and look for wdmaud2.drv anywhere in the output —
    // the same thing Microsoft's midicheckservice reports.
    execFile('reg', ['query',
      'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Drivers32'],
      function(err, stdout) {
        resolve(!err && /wdmaud2\.drv/i.test(stdout || ''));
      });
  });
}
ipcMain.handle('get-midi-stack-status', async function() {
  const newStack = await detectNewMidiStack();
  const warnDisabled = storeGet('win11UploadWarnDisabled', false);
  const startupAck = storeGet('win11StartupNoticeAck', false);
  logWrite('MIDI stack check: newStack=' + newStack + ', uploadWarnDisabled=' + warnDisabled + ', startupAck=' + startupAck);
  return { newStack: newStack, permanentlyDisabled: !!warnDisabled, startupAck: !!startupAck };
});
ipcMain.handle('set-win11-upload-warn-disabled', function(e, val) {
  storeSet('win11UploadWarnDisabled', !!val);
  logWrite('Win11 upload warning permanently ' + (val ? 'DISABLED' : 're-enabled') + ' by user/auto');
  return true;
});
ipcMain.handle('set-win11-startup-ack', function() {
  storeSet('win11StartupNoticeAck', true);
  return true;
});

// ════════════════════════════════════════════════════════════════════
// SESSION LOG
// ════════════════════════════════════════════════════════════════════
let logStream = null;
let logPath   = null;
// Logging is OFF BY DEFAULT (2026-09-17, Charlie): it's a pure troubleshooting
// tool, nothing useful day-to-day, and there's no log rotation/maintenance — so
// always-on would just quietly fill the disk. Opt IN with the /LOGS launch flag
// when you need a session captured for debugging. ALL the logging code below is
// intentionally kept intact (initLog/logWrite/logClose, the renderer appLog IPC)
// — this line is the only gate; flipping the flag re-engages everything. Handy
// during later dev; not a shipped everyday feature.
const logsEnabled = process.argv.some(a => a.toLowerCase() === '/logs');

function initLog() {
  if (!logsEnabled) return;
  try {
    const userDataPath = app.getPath('userData');
    const logsDir = path.join(userDataPath, 'logs');
    if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

    const now = new Date();
    const stamp = now.getFullYear()
      + '-' + String(now.getMonth()+1).padStart(2,'0')
      + '-' + String(now.getDate()).padStart(2,'0')
      + '-' + String(now.getHours()).padStart(2,'0')
      + String(now.getMinutes()).padStart(2,'0')
      + String(now.getSeconds()).padStart(2,'0');
    logPath = path.join(logsDir, 'session-' + stamp + '.log');
    logStream = fs.createWriteStream(logPath, { flags: 'a', encoding: 'utf8' });
    logStream.on('error', function(e) { console.error('Log stream error:', e.message); logStream = null; });
    // Bug Report #2 (2026-08-11): this app was spun off RigRollerPlus's
    // core, and the log banner kept that name/no version long after the
    // rename to Eleven Edit — confusing when cross-referencing a log
    // against which build produced it. app.getVersion() reads package.json
    // (bumped every session per Primer convention), so this banner is
    // always the actual running build, not a string someone has to remember
    // to update by hand.
    logWrite('=== Twelve Edit (v' + app.getVersion() + ') Session Start ' +
      now.toLocaleString() + ' ===');
    logWrite('Log: ' + logPath);
    logWrite('userData: ' + userDataPath);
    console.log('Log file: ' + logPath);
  } catch(e) {
    console.error('Log init failed:', e.message);
  }
}

function logWrite(line) {
  if (!logsEnabled || !logStream || logStream.destroyed) return;
  try {
    const ts = new Date().toLocaleTimeString('en-US', { hour12:false, hour:'2-digit', minute:'2-digit', second:'2-digit' });
    const entry = '[' + ts + '] ' + line + '\n';
    logStream.write(entry);
    console.log(entry.trim());
  } catch(e) { console.error('logWrite error:', e.message); }
}

function logClose() {
  if (!logsEnabled) return;
  try {
    logWrite('=== Twelve Edit Session End ===');
    if (logStream && !logStream.destroyed) { logStream.end(); }
    logStream = null;
  } catch(e) {}
}

ipcMain.handle('get-log-path',   function() { return logPath || ''; });
ipcMain.handle('get-logs-enabled', function() { return logsEnabled; });
ipcMain.handle('log-write', function(e, line) { logWrite(line); return true; });

// ════════════════════════════════════════════════════════════════════
// SETTINGS PERSISTENCE
// ════════════════════════════════════════════════════════════════════
function getStorePath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function storeGet(key, defaultVal) {
  try {
    const p = getStorePath();
    if (!fs.existsSync(p)) return defaultVal;
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    return key in data ? data[key] : defaultVal;
  } catch(e) { return defaultVal; }
}

function storeSet(key, value) {
  try {
    const p = getStorePath();
    let data = {};
    if (fs.existsSync(p)) data = JSON.parse(fs.readFileSync(p, 'utf8'));
    data[key] = value;
    fs.writeFileSync(p, JSON.stringify(data, null, 2));
  } catch(e) { logWrite('Store write error: ' + e.message); }
}

// ════════════════════════════════════════════════════════════════════
// TFX FILE SAVE
// Bulk SysEx payload is 7-bit encoded — must decode before writing.
// After decode, prepend the 56-byte TFX file header.
// ════════════════════════════════════════════════════════════════════

// Returns configured captures dir if set and still valid, else default
function getCapturesDir() {
  const custom = storeGet('capturesDir', null);
  if (custom && fs.existsSync(custom)) return custom;
  const defaultDir = path.join(app.getPath('userData'), 'captures');
  if (!fs.existsSync(defaultDir)) fs.mkdirSync(defaultDir, { recursive: true });
  return defaultDir;
}

// 7-bit decode — verified 7/12/2026, aligned with protocol.js version
// (confirmed byte-exact against AE/EH gold standard files).
// Previous version had a stale savePos variable and produced truncated
// output (~890 bytes instead of the correct 968). This version matches
// the protocol.js implementation exactly, ported to Node Buffer.
function decode7bit(encoded) {
  const len = encoded.length;
  const res = Buffer.alloc(len);
  let begin = 0, shift = 1, i = 0;
  for (; begin + i < len - 1; i++) {
    res[i] = (((encoded[begin + i] & 0xFF) << shift) & 0xFF)
           + (((encoded[begin + i + 1] & 0xFF) >>> (7 - shift)) & 0xFF);
    res[i] &= 0xFF;
    shift++;
    if (shift === 8) { shift = 1; begin++; }
  }
  res[i] = ((encoded[len - 1] & 0xFF) << shift) & 0xFF;
  // Correct output length: each group of 8 encoded bytes -> 7 decoded bytes.
  // Partial group of r encoded bytes -> r-1 decoded bytes. The post-loop
  // final byte is spurious when the last group is partial (len%8 != 0).
  const outLen = (len % 8 === 0) ? (len / 8) * 7
                                  : Math.floor(len / 8) * 7 + (len % 8) - 1;
  return res.slice(0, outLen);
}

ipcMain.handle('save-tfx', function(e, rigName, dataArray, opts) {
  try {
    const tfxDir = getCapturesDir();
    const incrementIfExists = !!(opts && opts.incrementIfExists);

    const safeName = (rigName || 'capture').replace(/[\\/:*?"<>|]/g, '_').substring(0, 32);
    let fname = safeName + '.tfx';
    let fpath = path.join(tfxDir, fname);

    // Hardware-save captures intentionally overwrite (same patch name =
    // latest state of that patch, by design). Manual "Capture Current
    // Patch Now" captures opt into auto-increment instead, since a
    // research session often wants several distinct captures of the
    // same patch name without clobbering the previous one.
    if (incrementIfExists && fs.existsSync(fpath)) {
      let n = 2;
      while (fs.existsSync(fpath)) {
        fname = safeName + ' (' + n + ').tfx';
        fpath = path.join(tfxDir, fname);
        n++;
      }
    }

    // Step 1: decode 7-bit encoded bulk payload
    const encoded = Buffer.from(dataArray);
    logWrite('TFX: encoded payload ' + encoded.length + ' bytes');
    const body = decode7bit(encoded);
    logWrite('TFX: decoded body ' + body.length + ' bytes');

    // Step 2: build 56-byte TFX header
    // Format: [4 bytes filesize][4 zeros][16 bytes magic][32 zeros]
    const fileSize = 56 + body.length;
    const header = Buffer.alloc(56, 0);
    header[0] = (fileSize >>> 24) & 0xFF;
    header[1] = (fileSize >>> 16) & 0xFF;
    header[2] = (fileSize >>> 8)  & 0xFF;
    header[3] =  fileSize         & 0xFF;
    // Magic string: DigiElvRELVhRig  (ELV = correct for current firmware)
    const magic = 'DigiElvRELVhRig ';
    for (let i = 0; i < 16; i++) header[8 + i] = magic.charCodeAt(i);

    // Step 3: write header + decoded body
    const out = Buffer.concat([header, body]);
    fs.writeFileSync(fpath, out);

    logWrite('TFX saved: ' + fpath + ' (' + out.length + ' bytes, body=' + body.length + ')');
    return { ok: true, path: fpath, filename: fname, dir: tfxDir };
  } catch(e) {
    logWrite('TFX save error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('get-captures-dir', function() {
  return getCapturesDir();
});

// ════════════════════════════════════════════════════════════════════
// BANK EXPORT — "Export All Rigs…" (2026-08-10). Renderer walks all 104
// slots via the direct by-slot SEND_PATCH query (protocol.js
// reqSendPatchBySlot / bank-transfer.js) and hands this ONE call the
// already-decoded body for every slot plus the disambiguated filename it
// picked; this handler does the filesystem work only — build each TFX
// (same header logic as save-tfx above), write the loose files + the XML
// map into a subfolder, then zip that subfolder (buildZip, zip-writer.js
// — dependency-free, real DEFLATE via zlib). Per Charlie's call: keep
// BOTH the loose folder and the .zip, don't clean up after zipping.
// ════════════════════════════════════════════════════════════════════
const { buildZip } = require('./src/js/zip-writer.js');

ipcMain.handle('choose-export-dir', async function() {
  try {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose Folder for Bank Export',
      defaultPath: getCapturesDir(),
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    return { ok: true, dir: result.filePaths[0] };
  } catch(e) {
    logWrite('Choose export dir error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

function buildTfxBuffer(bodyArray) {
  const body = Buffer.from(bodyArray);
  const fileSize = 56 + body.length;
  const header = Buffer.alloc(56, 0);
  header[0] = (fileSize >>> 24) & 0xFF;
  header[1] = (fileSize >>> 16) & 0xFF;
  header[2] = (fileSize >>> 8)  & 0xFF;
  header[3] =  fileSize         & 0xFF;
  const magic = 'DigiElvRELVhRig ';
  for (let i = 0; i < 16; i++) header[8 + i] = magic.charCodeAt(i);
  return Buffer.concat([header, body]);
}

function xmlEscape(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// entries: [{ bank: 'A1', filename: 'Above Symmetry.tfx', bodyArray: [...] }, ...]
// bodyArray is the ALREADY-DECODED body (protocol.js decode7bit ran in the
// renderer as part of the export walk — no point decoding twice).
ipcMain.handle('export-bank', function(e, folder, bankName, entries) {
  try {
    const safeBankName = (bankName || 'Bank').replace(/[\\/:*?"<>|]/g, '_').substring(0, 48);
    const bankDir = path.join(folder, safeBankName);
    if (!fs.existsSync(bankDir)) fs.mkdirSync(bankDir, { recursive: true });

    const zipEntries = [];
    const xmlRows = [];
    for (const entry of entries) {
      const tfxBuf = buildTfxBuffer(entry.bodyArray);
      fs.writeFileSync(path.join(bankDir, entry.filename), tfxBuf);
      zipEntries.push({ name: entry.filename, data: tfxBuf });
      xmlRows.push(
        '        <patch>\n' +
        '            <bank type_="string">"' + xmlEscape(entry.bank) + '"</bank>\n' +
        '            <file type_="string">"' + xmlEscape(entry.filename) + '"</file>\n' +
        '        </patch>'
      );
    }
    // Stamp the producing build into the manifest (2026-09-08) so an export
    // folder is self-identifying — which Eleven Edit version wrote it, and when.
    // A sibling of <patch_list>, so parseBankXml (which only scans <patch>
    // blocks for bank+file) ignores it on import; purely informational.
    const genTag =
      '    <generator type_="string">"Twelve Edit"</generator>\n' +
      '    <generator_version type_="string">"' + xmlEscape(app.getVersion()) + '"</generator_version>\n' +
      '    <exported_utc type_="string">"' + xmlEscape(new Date().toISOString()) + '"</exported_utc>\n';
    const xml =
      '<?xml version="1.0"?>\n' +
      '<eleven>\n' +
      '    <hardware type_="string">"Eleven Rack"</hardware>\n' +
      genTag +
      '    <patch_list>\n' +
      xmlRows.join('\n') + '\n' +
      '    </patch_list>\n' +
      '</eleven>\n';
    const xmlName = safeBankName + '.xml';
    fs.writeFileSync(path.join(bankDir, xmlName), xml, 'utf8');
    zipEntries.push({ name: xmlName, data: Buffer.from(xml, 'utf8') });

    const zipPath = path.join(folder, safeBankName + '.zip');
    fs.writeFileSync(zipPath, buildZip(zipEntries));

    logWrite('Bank export complete: ' + entries.length + ' slots -> ' + bankDir + ' + ' + zipPath);
    return { ok: true, dir: bankDir, xmlPath: path.join(bankDir, xmlName), zipPath: zipPath, count: entries.length };
  } catch(e) {
    logWrite('Bank export error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

// ════════════════════════════════════════════════════════════════════
// BANK IMPORT — "Import Rigs…" (2026-08-10). Avid's own direct by-slot
// WRITE mechanism (decoded from the Wireshark capture, same session) —
// no recall needed. Unlike the export side, a write has no "stale cold
// read" failure mode to worry about (see bank-transfer.js and Session
// Log 2026-08-10 for the export saga this deliberately does NOT repeat),
// and every one of Charlie's live tests of Avid's OWN Load All Rigs
// worked cleanly — real evidence for trying this method here, not just
// an assumption.
// Charlie's own framing (2026-08-10): Avid "blindly reads the XML and if
// it can't find a patch or read a patch it ABORTS" — matched here by
// validating every referenced file exists and has a real TFX header
// BEFORE any hardware write happens, all-or-nothing. Only the XML's own
// entries are ever touched — this is deliberately NOT "always all 104"
// the way export is; a 25-entry XML writes exactly those 25 slots.
// ════════════════════════════════════════════════════════════════════

ipcMain.handle('choose-import-source', async function() {
  try {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: 'Import Rigs — Choose Bank XML or ZIP',
      defaultPath: getCapturesDir(),
      filters: [
        { name: 'Bank XML or ZIP', extensions: ['xml', 'zip'] },
        { name: 'Bank XML', extensions: ['xml'] },
        { name: 'Bank ZIP', extensions: ['zip'] },
      ],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    return { ok: true, path: result.filePaths[0] };
  } catch(e) {
    logWrite('Choose import source error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

// Deliberately NOT a general-purpose XML parser — this only understands
// the one fixed shape both Avid's own export and our own Export All Rigs
// produce: repeated <patch><bank type_="string">"X1"</bank><file
// type_="string">"name.tfx"</file></patch> blocks. Regex is safe here
// because we control (or have fully reverse-engineered) every producer
// of this format; a real parser would be overkill for one known shape.
function parseBankXml(xmlText) {
  const entries = [];
  const patchRe = /<patch>([\s\S]*?)<\/patch>/g;
  let m;
  while ((m = patchRe.exec(xmlText)) !== null) {
    const block = m[1];
    const bankM = /<bank[^>]*>"([^"]*)"<\/bank>/.exec(block);
    const fileM = /<file[^>]*>"([^"]*)"<\/file>/.exec(block);
    if (bankM && fileM) entries.push({ bank: bankM[1], filename: fileM[1] });
  }
  return entries;
}

function validTfxBody(raw) {
  if (raw.length < 56 || raw.toString('ascii', 8, 24).indexOf('DigiElv') !== 0) return null;
  return raw.slice(56);
}

// Structural sanity check on a decoded patch body (2026-09-05). The magic-only
// check above catches a wrong FILE type but passes structurally-corrupt patches
// (truncated, missing the amp block) that the rack then rejects at write time
// with "Bad Patch Data" (CMD 0x78). Real-world banks from random sources across
// the Eleven Rack's whole history are full of these, so catch the detectable
// ones up front and list them as skipped, rather than firing a doomed write.
// Returns a reason string if the body looks corrupt, else null.
//   NOTE: this cannot catch EVERY bad patch (the rack's full acceptance rules /
//   checksum are undocumented) — subtler corruption still surfaces at runtime
//   and is handled by the import loop's per-slot rejection reporting. This only
//   removes the gross, provably-broken ones before they ever reach the rack.
function tfxStructuralProblem(body) {
  if (body.length < 256) return 'patch data too small (truncated)';
  // Amp-model marker: the 'sld6'/'6dls' key is stored byte-reversed in the body
  // and is present in every valid patch. Its absence means the amp section
  // (and usually much more) is missing — e.g. a runt/truncated capture.
  const hasKey = (k) => body.indexOf(Buffer.from(k.split('').reverse().join(''), 'ascii')) !== -1;
  if (!hasKey('6dls') && !hasKey('sld6')) return 'incomplete patch (no amp block)';
  return null;
}

// sourcePath ends in .xml (loose folder, sibling files on disk) or .zip
// (everything — the XML and every referenced TFX — inside the archive,
// 2026-08-10). VALIDATE UP FRONT, DECIDE ONCE (2026-08-10, revised same
// day at Charlie's request) — NOT all-or-nothing, and NOT Avid's own
// behaviour either (Avid writes progressively until it hits a bad file,
// then silently stops mid-bank with no clear record of what did or
// didn't land). This checks every entry before anything touches
// hardware and returns BOTH lists — `valid` (ready to write) and
// `problems` (missing or malformed, with why) — so the renderer can show
// Charlie the complete picture in one prompt and let him choose skip-
// and-continue or cancel, rather than either silently stopping partway
// (Avid) or blocking the whole import over one bad file (the previous
// version of this handler).
ipcMain.handle('read-import-bank', function(e, sourcePath) {
  try {
    const isZip = /\.zip$/i.test(sourcePath);
    let xmlText, lookupBody;

    if (isZip) {
      const { readZip } = require('./src/js/zip-writer.js');
      const zipEntries = readZip(fs.readFileSync(sourcePath));
      const xmlEntry = zipEntries.find((z) => /\.xml$/i.test(z.name));
      if (!xmlEntry) return { ok: false, error: 'No .xml file found inside this zip.' };
      xmlText = xmlEntry.data.toString('utf8');
      const byName = {};
      for (const z of zipEntries) byName[z.name] = z.data;
      lookupBody = (filename) => (byName[filename] !== undefined ? byName[filename] : null);
    } else {
      xmlText = fs.readFileSync(sourcePath, 'utf8');
      const folder = path.dirname(sourcePath);
      lookupBody = (filename) => {
        // Path-traversal guard: an untrusted bank XML must not reach outside its own folder.
        if (/[\\/]/.test(filename) || filename.includes('..')) return null;
        const fpath = path.join(folder, filename);
        return fs.existsSync(fpath) ? fs.readFileSync(fpath) : null;
      };
    }

    const parsed = parseBankXml(xmlText);
    if (!parsed.length) {
      return { ok: false, error: 'No <patch> entries found in this XML — is it a bank export file?' };
    }

    // Provenance: the generator stamp Eleven Edit writes on export (2026-09-08).
    // Absent on Avid exports, ElevenHack banks, our old bank-manager, and any
    // hand-crafted file — so absence means "unknown", NOT "Avid".
    const tagVal = (t) => { const m = new RegExp('<'+t+'[^>]*>"([^"]*)"</'+t+'>').exec(xmlText); return m ? m[1] : null; };
    const source = {
      generator: tagVal('generator'),
      version:   tagVal('generator_version'),
      exported:  tagVal('exported_utc'),
    };

    const valid = [];
    const problems = [];
    for (const p of parsed) {
      const raw = lookupBody(p.filename);
      if (raw === null) { problems.push({ bank: p.bank, filename: p.filename, reason: 'file not found' }); continue; }
      const body = validTfxBody(raw);
      if (!body) { problems.push({ bank: p.bank, filename: p.filename, reason: 'not a valid TFX file' }); continue; }
      const structProblem = tfxStructuralProblem(body);
      if (structProblem) { problems.push({ bank: p.bank, filename: p.filename, reason: structProblem }); continue; }
      valid.push({ bank: p.bank, filename: p.filename, body: Array.from(body) });
    }

    logWrite('Import bank read: ' + valid.length + ' valid, ' + problems.length + ' problem(s) from ' + sourcePath
      + (source.generator ? ' [' + source.generator + (source.version ? ' v' + source.version : '') + ']' : ' [source unknown]'));
    return { ok: true, valid: valid, problems: problems, source: source };
  } catch(e) {
    logWrite('Read import bank error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('load-tfx-dialog', async function() {
  try {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: 'Load TFX Patch',
      defaultPath: getCapturesDir(),
      filters: [{ name: 'TFX Patch', extensions: ['tfx'] }],
      properties: ['openFile']
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const fpath = result.filePaths[0];
    const raw = fs.readFileSync(fpath);

    // Only files WE saved are supported for now — same 56-byte header,
    // same magic string, every time (see save-tfx above). A file from
    // a different source (Avid's own export, an old library file) may
    // use a different header entirely — deliberately not guessed at
    // here, scoped out for a safer first version.
    if (raw.length < 56) {
      return { ok: false, error: 'File too short to be a valid TFX (need at least 56 bytes)' };
    }
    const magic = raw.toString('ascii', 8, 24);
    if (magic.indexOf('DigiElv') !== 0) {
      return { ok: false, error: 'This file doesn\'t look like one captured by this app (missing expected header). Loading files from other sources isn\'t supported yet.' };
    }

    // Same structural pre-flight the bank importer runs — catch a grossly
    // corrupt patch (truncated / no amp block) here too, before it is ever
    // sent to the rack, rather than only discovering it from the rack's
    // runtime "Bad Patch Data" rejection.
    const bodyBuf = raw.slice(56);
    const structProblem = tfxStructuralProblem(bodyBuf);
    if (structProblem) {
      logWrite('TFX load refused (structural): ' + fpath + ' — ' + structProblem);
      return { ok: false, error: 'This patch looks corrupt (' + structProblem + ') and would be rejected by the rack. Not sent.' };
    }

    const body = Array.from(bodyBuf);
    logWrite('TFX loaded for upload: ' + fpath + ' (' + raw.length + ' bytes, body=' + body.length + ')');
    return { ok: true, path: fpath, filename: path.basename(fpath), body: body };
  } catch(e) {
    logWrite('TFX load error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('choose-captures-dir', async function() {
  try {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: 'Choose TFX Captures Folder',
      defaultPath: getCapturesDir(),
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const chosen = result.filePaths[0];
    storeSet('capturesDir', chosen);
    logWrite('Captures dir changed to: ' + chosen);
    return { ok: true, dir: chosen };
  } catch(e) {
    logWrite('Choose captures dir error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('browse-avid-dir', async function() {
  try {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      // Renamed 7/28 — this no longer has to be a live Avid Editor install;
      // the plan is for whatever reads this folder to search it recursively
      // for the Avid plugin structure rather than assume one exact depth, so
      // a copied-out subset of the install still works. That loader is not
      // built yet — this is just the folder picker + rename.
      title: 'Choose Avid Graphics Folder',
      defaultPath: storeGet('avidDir', onMac ? '/Applications' : 'C:\\Program Files'),
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const chosen = result.filePaths[0];
    storeSet('avidDir', chosen);
    logWrite('Avid dir set to: ' + chosen);
    return { ok: true, dir: chosen };
  } catch(e) {
    logWrite('Browse avid dir error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

function avidRoot() {
  const chosen=storeGet('avidDir','');
  if(chosen && fs.existsSync(chosen)) return chosen;
  if(onMac){
    for(const dir of ['/Applications/Eleven Rack Editor.app','/Applications/Avid/Eleven Rack Editor.app',
        '/Library/Application Support/Avid/Audio/Plug-Ins']){
      if(fs.existsSync(dir))return dir;
    }
    return '';
  }
  for(const root of [process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean)){
    for(const dir of [path.join(root,'Avid','Eleven Rack Editor'),path.join(root,'Avid','ElevenRackEditor'),
        path.join(root,'Digidesign','Eleven Rack Editor'),path.join(root,'Eleven Rack Editor'),
        path.join(root,'Common Files','Avid','Audio','Plug-Ins','Eleven AmpsCabs UI.aaxplugin')]){
      if(fs.existsSync(dir))return dir.endsWith('.aaxplugin')?path.dirname(dir):dir;
    }
  }
  return '';
}
ipcMain.handle('get-avid-dir',avidRoot);

// ════════════════════════════════════════════════════════════════════
// AVID GRAPHICS FOLDER SCANNER
// Recursive on purpose (Session Log 7/28, "FOLDER-DEPTH DECISION"): the
// chosen folder may be a live Avid Editor install, or just a copied-out
// subset of one at any depth, so this walks everything under it rather
// than assuming one fixed layout. Confirmed real-install layout (Charlie's
// 11R_Image_Paths.txt, 3934 lines / 3623 PNGs, 7/28):
//   <PluginFamily>.aaxplugin\Contents\Resources\Images\<Name>.png
// Depth elsewhere in the tree (Resources root, XML, etc.) is not scanned
// for images — only that Images subfolder of an .aaxplugin bundle counts.
// ════════════════════════════════════════════════════════════════════
const AAXPLUGIN_SUFFIX = '.aaxplugin';

function walkForAaxImages(dir, families, depth) {
  if (depth > 12) return; // sane recursion guard, not a real-world limit
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return; // unreadable dir (permissions, junction loop, etc.) — skip it
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (!ent.isDirectory()) continue;
    if (ent.name.toLowerCase().endsWith(AAXPLUGIN_SUFFIX)) {
      // Real folder name confirmed 7/29/2026 from Charlie's actual install
      // listing (11R_Image_Paths.txt): "Eleven <Family> UI.aaxplugin", e.g.
      // "Eleven Distortion UI.aaxplugin" — kept as-is (not stripped/guessed)
      // so it matches CHAIN_BLOCK_FAMILY_BY_MID (chain-graphics.js) exactly.
      const family = ent.name.slice(0, -AAXPLUGIN_SUFFIX.length);
      const imagesDir = path.join(full, 'Contents', 'Resources', 'Images');
      let pngs = [];
      try {
        pngs = fs.readdirSync(imagesDir)
          .filter(f => f.toLowerCase().endsWith('.png'));
      } catch (e) {
        // No Images subfolder at the expected depth — leave family unlisted
        // rather than guess another depth.
      }
      if (pngs.length) {
        if (!families[family]) families[family] = { dir: imagesDir, files: [] };
        families[family].files.push(...pngs);
      }
      // An .aaxplugin bundle's own internals aren't searched further.
      continue;
    }
    walkForAaxImages(full, families, depth + 1);
  }
}

ipcMain.handle('scan-avid-graphics', function(e, rootDir) {
  try {
    const dir = rootDir || avidRoot();
    if (!dir || !fs.existsSync(dir)) {
      // Was silent before 2026-07-31 — the ONLY reason the intermittent
      // "chain row graphics missing on load" bug (Session Log) had no trace
      // in the logs at all. Log every failure path now, not just the catch.
      logWrite('Avid graphics scan failed: folder not set or does not exist'
        + (dir ? (' (' + dir + ')') : ''));
      return { ok: false, error: 'Folder not set or does not exist' };
    }
    const families = Object.create(null); // familyName -> { dir: imagesDirPath, files: [png basenames] }
    walkForAaxImages(dir, families, 0);
    if(!Object.keys(families).some(name=>/^Eleven .+ UI$/i.test(name)))
      return {ok:false,error:'Select the Eleven Rack Editor folder containing the Eleven UI plug-ins.'};
    let total = 0;
    Object.keys(families).forEach(f => { total += families[f].files.length; });
    logWrite('Avid graphics scan: ' + Object.keys(families).length
      + ' plugin folder(s), ' + total + ' PNG(s), root=' + dir);
    return { ok: true, root: dir, families: families, totalCount: total };
  } catch (e) {
    logWrite('Avid graphics scan error: ' + e.message);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('get-logs-dir', function() {
  return path.join(app.getPath('userData'), 'logs');
});

ipcMain.handle('reset-captures-dir', function() {
  try {
    storeSet('capturesDir', null);
    const dir = getCapturesDir();
    logWrite('Captures dir reset to default: ' + dir);
    return { ok: true, dir: dir };
  } catch(e) {
    return { ok: false, error: e.message };
  }
});

// User manual — same dev-vs-packaged path pattern as findBridgeJar (jar
// sits next to main.js in dev, in process.resourcesPath once packaged).
// Opens with the OS's own default handler for .txt (Notepad, etc.) via
// shell.openPath — never a browser, never a network fetch, per Charlie's
// own "I hate having to go online for a manual" stance.
ipcMain.handle('open-user-manual', function() {
  const candidates = [
    path.join(process.resourcesPath || '', 'UserManual.txt'),
    path.join(__dirname, 'UserManual.txt'),
  ];
  const manualPath = candidates.find(function(p) { return p && fs.existsSync(p); });
  if (!manualPath) {
    logWrite('open-user-manual: UserManual.txt not found — checked resourcesPath and app dir');
    return { ok: false, error: 'UserManual.txt not found' };
  }
  try {
    const { shell } = require('electron');
    shell.openPath(manualPath);
    logWrite('Opened user manual: ' + manualPath);
    return { ok: true };
  } catch(err) {
    logWrite('open-user-manual error: ' + err.message);
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('open-path', function(e, dirPath) {
  try {
    const { shell } = require('electron');
    shell.openPath(dirPath);
    logWrite('Opened path: ' + dirPath);
    return { ok: true };
  } catch(err) {
    logWrite('open-path error: ' + err.message);
    return { ok: false, error: err.message };
  }
});

// ════════════════════════════════════════════════════════════════════
// JAVA BRIDGE PROCESS
// TwelveRackBridge.jar handles ALL MIDI transport (CC/PC/SysEx, both
// directions) over ws://127.0.0.1:57132. The renderer connects to that
// WebSocket directly — main.js's only job here is to find a JRE, launch
// the jar as a child process, log its output, and clean it up on quit.
// ════════════════════════════════════════════════════════════════════
let mainWindow    = null;
let bridgeProc    = null;
let bridgeJarPath = null;
let bridgeStatus  = { launched: false, error: null, jarPath: null };

// Minimum Java major version (2026-09-05, real hardware testing — see
// Tech Ref ENVIRONMENT / Change Log 2026-09-05). JRE 8 and JRE 21 both
// freeze the app solid on real hardware (100% CPU, no crash, no log
// output); JRE 25/26 confirmed working. Root cause not identified — this
// is an empirical floor, not a known API dependency.
const MIN_JAVA_MAJOR_VERSION = 25;

// Parses `java -version`'s stderr output for the major version number.
// Handles both the pre-Java-9 scheme ("1.8.0_311" -> major 8) and the
// current scheme ("21.0.1" or "25" -> major 21 / 25).
function parseJavaMajorVersion(versionOutput) {
  const m = /version "([^"]+)"/.exec(versionOutput || '');
  if (!m) return null;
  const v = m[1];
  const major = v.startsWith('1.') ? parseInt(v.split('.')[1], 10) : parseInt(v.split('.')[0], 10);
  return Number.isNaN(major) ? null : major;
}

function findBridgeJar() {
  // Packaged build: jar sits next to the exe as an extraResource.
  // Dev (npm start): jar sits alongside main.js.
  const candidates = [
    path.join(process.resourcesPath || '', 'TwelveRackBridge.jar'),
    path.join(__dirname, 'TwelveRackBridge.jar'),
  ];
  logWrite('Bridge: locating jar — resourcesPath=' + (process.resourcesPath || '(none)') + ' __dirname=' + __dirname);
  for (const p of candidates) {
    let exists = false;
    try { exists = !!(p && fs.existsSync(p)); } catch (e) {}
    logWrite('Bridge: jar candidate "' + p + '" exists=' + exists);
    if (exists) return p;
  }
  return null;
}

const runtime = path.join(__dirname,'assets-local','runtime','bin',onMac?'java':'java.exe');
const javaPath = (fs.existsSync(runtime) || (onMac && app.isPackaged)) ? runtime : 'java';

function launchBridge() {
  if(previewOnly||singleOnly)return;
  checkJavaVersionThenLaunch();
}

// Runs `java -version` before ever spawning the bridge jar. If java itself
// can't be found here, that's the EXISTING ENOENT path's job — just proceed
// to doLaunchBridge as before and let that failure surface normally (the
// Java-missing startup gate, ui.js). Only a java THAT WAS FOUND but is
// below MIN_JAVA_MAJOR_VERSION gets a distinct block here, before the
// bridge ever launches — launching an under-version JRE is what actually
// freezes the app, so this has to happen BEFORE spawn, not after.
function checkJavaVersionThenLaunch() {
  execFile(javaPath, ['-version'], function(err, stdout, stderr) {
    if (err) {
      // No java on PATH (or some other execution failure) — let the normal
      // spawn ENOENT path in doLaunchBridge handle and report it, unchanged.
      doLaunchBridge();
      return;
    }
    const major = parseJavaMajorVersion(stderr || stdout);
    bridgeStatus.javaVersion = major;
    if (major !== null && major < MIN_JAVA_MAJOR_VERSION) {
      bridgeStatus.launched = false;
      bridgeStatus.error = 'Java version ' + major + ' detected — requires ' + MIN_JAVA_MAJOR_VERSION + '+';
      logWrite('Bridge: detected Java major version ' + major +
        ' — below required ' + MIN_JAVA_MAJOR_VERSION + ' — blocking launch (known to freeze on hardware)');
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bridge-status', bridgeStatus);
      }
      return; // never spawn the bridge on a known-bad JRE
    }
    logWrite('Bridge: detected Java major version ' + (major === null ? '(unparseable)' : major) + ' — OK');
    doLaunchBridge();
  });
}

function doLaunchBridge() {
  bridgeJarPath = findBridgeJar();
  bridgeStatus.jarPath = bridgeJarPath;

  if (!bridgeJarPath) {
    bridgeStatus.error = 'TwelveRackBridge.jar not found';
    logWrite('Bridge: ' + bridgeStatus.error + ' — checked resourcesPath and app dir');
    return;
  }

  try {
    logWrite('Bridge: launching ' + bridgeJarPath);
    bridgeProc = spawn(javaPath, ['-jar', bridgeJarPath], {
      cwd: path.dirname(bridgeJarPath),
      windowsHide: true,
    });

    bridgeStatus.launched = true;
    bridgeStatus.error = null;

    bridgeProc.stdout.on('data', function(d) {
      logWrite('[bridge] ' + d.toString().trim());
    });
    bridgeProc.stderr.on('data', function(d) {
      logWrite('[bridge:err] ' + d.toString().trim());
    });
    bridgeProc.on('error', function(e) {
      bridgeStatus.launched = false;
      bridgeStatus.error = e.message;
      logWrite('Bridge process error: ' + e.message + ' — is a JRE installed and on PATH?');
      // 2026-09-05: a failed spawn (e.g. ENOENT — no java on PATH) still
      // hands back a ChildProcess object even though no real OS process
      // exists behind it. Left as-is, killBridge() would see a non-null
      // bridgeProc, try a graceful stdin shutdown that silently fails, and
      // sit through its full 2.5s force-kill timeout before Quit actually
      // closed the app — confirmed live: Charlie had to click Quit 2-3
      // times on the Java-missing gate before anything visibly happened.
      // Nulling it here means any Quit/killBridge call after this point
      // hits killBridge's existing fast path (`if (!bridgeProc) callback()`)
      // immediately instead of waiting out a timeout for a process that
      // was never really there.
      bridgeProc = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bridge-status', bridgeStatus);
      }
    });
    bridgeProc.on('exit', function(code, signal) {
      logWrite('Bridge process exited — code=' + code + ' signal=' + signal);
      bridgeProc = null;
      bridgeStatus.launched = false;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bridge-status', bridgeStatus);
      }
    });
  } catch(e) {
    bridgeStatus.launched = false;
    bridgeStatus.error = e.message;
    logWrite('Bridge launch failed: ' + e.message);
  }
}

function killBridge(callback) {
  if (!bridgeProc) { if (callback) callback(); return; }
  const proc = bridgeProc;
  const pid = proc.pid;
  let done = false;

  function finish() {
    if (done) return;
    done = true;
    if (bridgeProc === proc) bridgeProc = null;
    if (callback) callback();
  }

  proc.once('exit', function() {
    logWrite('Bridge: exited (graceful shutdown succeeded)');
    finish();
  });

  try {
    proc.stdin.write('SHUTDOWN\n');
    logWrite('Bridge: requested graceful shutdown via stdin');
  } catch(e) {
    logWrite('Bridge: could not write to stdin (' + e.message + ') — will force-kill instead');
  }

  // Fallback only — if the bridge hasn't exited gracefully within 2.5s
  // (stdin write failed, bridge is an old jar without the shutdown
  // listener, or it's genuinely wedged), force it the old way.
  setTimeout(function() {
    if (done) return;
    logWrite('Bridge: graceful shutdown did not complete in time — forcing');
    try { proc.kill(); } catch(e) {}
    if (pid && process.platform === 'win32') {
      try { exec('taskkill /PID ' + pid + ' /F /T'); } catch(e) {}
    }
    finish();
  }, 2500);
}

ipcMain.handle('get-bridge-status', function() { return bridgeStatus; });
ipcMain.handle('quit-app', function() { app.quit(); });
ipcMain.handle('restart-bridge', function() {
  if(!live)return false;
  return new Promise(function(resolve) {
    killBridge(function() {
      setTimeout(function() { if(live)launchBridge(); resolve(live); }, 300);
    });
  });
});

// ════════════════════════════════════════════════════════════════════
// AUDIO ENGINE (v1.1.0) — audio-helper.js child process
// The helper does ASIO duplex passthrough via `audify`. It is SPAWNED on
// engine ON and KILLED on engine OFF — killing fully releases the ASIO
// device so a DAW can grab it. Mirrors the Java-bridge lifecycle above.
//
// The helper runs under Electron's own Node (process.execPath +
// ELECTRON_RUN_AS_NODE=1), so end users need no separate Node install. Its
// audify native module is a prebuilt N-API binary, ABI-stable across Node
// and Electron.
// ════════════════════════════════════════════════════════════════════
let audioProc   = null;
let audioProcs  = new Set();     // EVERY live helper we've spawned. The single
                                 // audioProc handle can be lost in a scan→start
                                 // race; this set is the orphan-proof backstop so
                                 // engine-OFF can always kill a helper that's still
                                 // holding the ASIO device (see killAllAudioHelpers).
let audioStatus = { running: false, error: null, deviceId: null };
let audioEngineWanted = false;   // true once a start is requested (or armed just
                                 // before the pre-start rescan); guards the
                                 // idle-lister cleanup from killing a starting engine

// NOTE (2026-09-17): the app-side VC++ runtime check + one-click install prompt
// were removed. The installer now force-installs the Microsoft VC++ redist
// silently at install time (installer/custom-init.nsh customInstall), so the
// runtime is guaranteed present before the app ever runs. The helper just loads
// audify directly; if audio can't start it's a real audio reason (device/driver),
// not a missing runtime. The redist is still bundled (vcredist-x64.dat) purely
// for the installer to run.

function findAudioHelper() {
  // Packaged with asar: main.js lives inside app.asar, but audio-helper.js is
  // asarUnpack'd to the sibling app.asar.unpacked (a real file the spawned
  // Node can read). Dev (npm start): it's just alongside main.js.
  const direct = path.join(__dirname, 'audio-helper.js');
  const unpacked = direct.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  const candidates = (unpacked !== direct) ? [unpacked, direct] : [direct];
  logWrite('Audio: locating helper — __dirname=' + __dirname);
  for (const p of candidates) {
    let exists = false;
    try { exists = !!(p && fs.existsSync(p)); } catch (e) {}
    logWrite('Audio: helper candidate "' + p + '" exists=' + exists);
    if (exists) return p;
  }
  return direct;
}

function sendAudioCmd(obj) {
  if (audioProc && audioProc.stdin && audioProc.stdin.writable) {
    try { audioProc.stdin.write(JSON.stringify(obj) + '\n'); return true; }
    catch (e) { logWrite('Audio: stdin write failed — ' + e.message); }
  }
  return false;
}

function spawnAudioHelper() {
  if (audioProc) return; // already running
  const helperPath = findAudioHelper();
  let proc;
  try {
    logWrite('Audio: launching helper ' + helperPath);
    proc = spawn(process.execPath, [helperPath], {
      cwd: path.dirname(helperPath),
      windowsHide: true,
      env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' }),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (e) {
    audioStatus.running = false;
    audioStatus.error = e.message;
    logWrite('Audio: helper spawn failed — ' + e.message);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-status', audioStatus);
    return;
  }
  audioProc = proc;
  audioProcs.add(proc);   // register for orphan-proof teardown

  // All listeners bind to THIS proc (captured), not the shared audioProc handle —
  // so a stale helper's exit can't clobber the current one's state, and a lost
  // handle can't leave a live helper untracked.
  let outBuf = '';
  proc.stdout.on('data', function (d) {
    outBuf += d.toString();
    let idx;
    while ((idx = outBuf.indexOf('\n')) >= 0) {
      const line = outBuf.slice(0, idx).trim();
      outBuf = outBuf.slice(idx + 1);
      if (!line) continue;
      let msg = null;
      try { msg = JSON.parse(line); } catch (e) { continue; }
      handleAudioEvent(msg);
    }
  });
  proc.stderr.on('data', function (d) {
    logWrite('[audio:err] ' + d.toString().trim());
  });
  proc.on('error', function (e) {
    logWrite('Audio: helper process error — ' + e.message);
    audioProcs.delete(proc);
    if (audioProc === proc) {
      audioProc = null;
      audioStatus.running = false;
      audioStatus.error = e.message;
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-status', audioStatus);
    }
  });
  proc.on('exit', function (code, signal) {
    logWrite('Audio: helper exited — code=' + code + ' signal=' + signal);
    audioProcs.delete(proc);
    if (audioProc === proc) {
      audioProc = null;
      audioStatus.running = false;
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-status', audioStatus);
    }
  });
}

function handleAudioEvent(msg) {
  switch (msg.type) {
    case 'ready':
      // Helper is up; nothing to do — the start command is sent by audio-start.
      break;
    case 'started':
      audioStatus.running = true;
      audioStatus.error = null;
      audioStatus.api = msg.api;
      audioStatus.inDeviceId = msg.inDeviceId;
      audioStatus.outDeviceId = msg.outDeviceId;
      audioStatus.rate = msg.rate;
      audioStatus.frames = msg.frames;             // ACTUAL granted buffer (may differ from requested)
      audioStatus.requestedFrames = msg.requestedFrames;
      audioStatus.mode = msg.mode;
      logWrite('Audio: engine started (' + String(msg.api).toUpperCase() + ', in dev ' + msg.inDeviceId +
        ', out dev ' + msg.outDeviceId + ', ' + msg.rate + 'Hz, ' +
        msg.frames + ' frames' + (msg.requestedFrames && msg.requestedFrames !== msg.frames ?
        ' [driver snapped from ' + msg.requestedFrames + ']' : '') + ', ' + msg.mode + ')');
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-status', audioStatus);
      break;
    case 'stopped':
      audioStatus.running = false;
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-status', audioStatus);
      break;
    case 'level':
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-level', { l: msg.l, r: msg.r });
      break;
    case 'devices':
      // DIAGNOSTIC: log the enumerated list (count + brief per-device) so the
      // session log shows what reached the UI, not just what the helper saw.
      try {
        var dl = msg.devices || [];
        logWrite('Audio: devices (' + String(msg.api).toUpperCase() + ') count=' + dl.length +
          dl.map(function (d) { return ' [' + d.id + ' "' + d.name + '" in=' + d.in + ' out=' + d.out +
            ' duplex=' + d.duplex + ' rate=' + d.rate + ']'; }).join(''));
      } catch (ignore) {}
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-devices', { api: msg.api, devices: msg.devices });
      // If the helper was spawned only to enumerate (engine neither running nor
      // being started), shut it back down so it isn't left idling. The
      // audioEngineWanted guard prevents killing a helper that a concurrent
      // start (e.g. /AUDIOON) is bringing up on the same process.
      if (!audioStatus.running && !audioEngineWanted) killAudioHelper();
      break;
    case 'error':
      audioStatus.error = msg.message;
      logWrite('Audio: helper error — ' + msg.message);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('audio-status', audioStatus);
      // Tear the helper down after a failed start so its wedged audio-driver
      // state can't poison the next attempt (e.g. interface was off, now on).
      // A fresh helper spawns on the next start, no app restart needed.
      killAllAudioHelpers();
      break;
    default: break;
  }
}

function killAudioHelper(callback) {
  audioEngineWanted = false;
  if (!audioProc) { if (callback) callback(); return; }
  const proc = audioProc;
  audioProc = null;
  audioStatus.running = false;
  try { proc.stdin.write(JSON.stringify({ cmd: 'stop' }) + '\n'); } catch (e) {}
  // Give it a beat to release the ASIO device, then terminate the process.
  setTimeout(function () {
    try { proc.kill(); } catch (e) {}
    if (callback) callback();
  }, 200);
}

// Orphan-proof release: stop AND kill every helper we've ever spawned, not just
// the one behind the current audioProc handle. This is the hard guarantee that
// engine-OFF always hands the ASIO device back — even if a scan→start race lost
// track of a helper that's still holding the device open (the OFF-not-silent bug).
function killAllAudioHelpers(callback) {
  audioEngineWanted = false;
  audioProc = null;
  audioStatus.running = false;
  const procs = Array.from(audioProcs);
  if (!procs.length) { if (callback) callback(); return; }
  procs.forEach(function (p) {
    try { p.stdin.write(JSON.stringify({ cmd: 'stop' }) + '\n'); } catch (e) {}
  });
  // A beat to release the device, then terminate every one of them.
  setTimeout(function () {
    procs.forEach(function (p) { try { p.kill(); } catch (e) {} });
    if (callback) callback();
  }, 200);
}

// Arm: the renderer is about to start the engine and is doing a pre-start device
// rescan first. Setting audioEngineWanted BEFORE that scan closes the race where
// the idle-cleanup (fired by the scan's 'devices' event) would otherwise kill and
// untrack the very helper we're about to run — the root cause of the orphaned
// helper that kept passing audio after engine-OFF.
ipcMain.handle('audio-arm', function () {
  audioEngineWanted = true;
  return true;
});
// Disarm: a start attempt was abandoned before it began (e.g. the chosen device
// isn't connected after the rescan). Clear the flag and, if nothing is running,
// tear down the idle helper the scan left behind.
ipcMain.handle('audio-disarm', function () {
  audioEngineWanted = false;
  if (!audioStatus.running) killAllAudioHelpers();
  return true;
});
// engine ON: spawn helper (if needed) and start passthrough on the device.
ipcMain.handle('audio-start', function (e, opts) {
  audioEngineWanted = true;
  spawnAudioHelper();
  sendAudioCmd(Object.assign({ cmd: 'start' }, opts || {}));
  return true;
});
// engine OFF: fully release the device by killing EVERY live helper (orphan-proof).
ipcMain.handle('audio-stop', function () {
  audioEngineWanted = false;
  killAllAudioHelpers();
  return true;
});
ipcMain.handle('audio-set-gain', function (e, gains) {
  sendAudioCmd(Object.assign({ cmd: 'setGain' }, gains || {}));
  return true;
});
ipcMain.handle('audio-set-mute', function (e, m) {
  sendAudioCmd({ cmd: 'setMute', muted: !!(m && m.muted) });
  return true;
});
ipcMain.handle('audio-list-devices', function (e, api) {
  spawnAudioHelper();
  sendAudioCmd({ cmd: 'list', api: api || 'asio' });
  return true;
});
ipcMain.handle('get-audio-status', function () { return audioStatus; });

// Audio settings persistence (device + levels + engine-on preference).
ipcMain.handle('get-audio-settings', function () { return storeGet('audioSettings', null); });
ipcMain.handle('save-audio-settings', function (e, s) { storeSet('audioSettings', s); return true; });

// ════════════════════════════════════════════════════════════════════
// PROCESS WATCHDOG — Mode 3 style
// ════════════════════════════════════════════════════════════════════
let watchdogInterval   = null;
let watchdog3LastState = null;

function isAvidEditorRunning(callback) {
  if (onMac) {
    execFile('/bin/ps',['-axo','comm='],(err,out)=>{
      callback(!err && out.split('\n').some(p=>/^(Eleven ?Rack ?Editor)$/i.test(path.basename(p.trim()))));
    });
    return;
  }
  exec('tasklist /FI "IMAGENAME eq ElevenRackEditor.exe" /NH', function(err, stdout) {
    if (err) { callback(false); return; }
    callback(stdout.toLowerCase().includes('elevenrackeditor.exe'));
  });
}

function startWatchdog(mode) {
  stopWatchdog();
  watchdog3LastState = null;
  watchdogInterval = setInterval(function() {
    if (!mainWindow) return;
    isAvidEditorRunning(function(running) {
      if (watchdog3LastState === null) { watchdog3LastState = running; return; }
      if (running === watchdog3LastState) return;
      watchdog3LastState = running;
      logWrite('Avid editor: ' + (running ? 'OPENED' : 'CLOSED'));
      mainWindow.webContents.send('watchdog-alert', {
        mode: 3, running: running,
        message: running
          ? 'Avid Eleven Rack Editor is now open.\n\nBoth it and this app talk to the same Eleven Rack USB ports. This app no longer needs the editor open for readback — if you notice stalled or conflicting behavior, close one of the two.'
          : 'Avid Eleven Rack Editor has closed.\n\nNo effect on this app — the Java bridge owns the Eleven Rack ports directly, independent of the editor.'
      });
    });
  }, 4000);
}

function stopWatchdog() {
  if (watchdogInterval) { clearInterval(watchdogInterval); watchdogInterval = null; }
  watchdog3LastState = null;
}

// ════════════════════════════════════════════════════════════════════
// IPC HANDLERS
// ════════════════════════════════════════════════════════════════════
ipcMain.handle('check-avid-editor', function() {
  return new Promise(function(resolve) { isAvidEditorRunning(resolve); });
});
ipcMain.handle('start-watchdog',  function(e, mode) { startWatchdog(mode); return true; });
ipcMain.handle('stop-watchdog',   function()        { stopWatchdog(); return true; });
ipcMain.handle('get-saved-mode',  function()        { return storeGet('selectedMode', null); });
ipcMain.handle('save-mode',       function(e, mode) { storeSet('selectedMode', mode); return true; });
ipcMain.handle('get-saved-ports', function()        { return storeGet('ports', { inIndex: null, inName: null, outIndex: null, outName: null }); });
ipcMain.handle('save-ports',      function(e, ports){ storeSet('ports', ports); return true; });
ipcMain.handle('get-bank-cache',  function()        { return storeGet('bankCache-'+selectedMap.digest, {}); });
ipcMain.handle('save-bank-cache', function(e, cache){ storeSet('bankCache-'+selectedMap.digest, cache); return true; });
// Amp Controls tone-knob reorder (2026-08-03) — per-amp-key array of paramLo,
// the order the user dragged that amp's knobs into. Empty/missing entry =
// that amp still uses AMP_TONE_PARAMS' table order.
ipcMain.handle('get-tone-knob-order',  function()        { return storeGet('toneKnobOrder', {}); });
ipcMain.handle('save-tone-knob-order', function(e, order){ storeSet('toneKnobOrder', order); return true; });
// Amp panel numeric readout visibility — global app preference, not per-patch.
// 0 = show all (default), 1 = hide tone-stack numbers, 2 = also hide Row 1
// (Gate/To Amp/Volumes) numbers.
ipcMain.handle('get-number-display-mode',  function()      { return storeGet('numberDisplayMode', 0); });
ipcMain.handle('save-number-display-mode', function(e, mode){ storeSet('numberDisplayMode', mode); return true; });
ipcMain.handle('get-zoom',        function()        { return storeGet('zoomFactor', 1.0); });
ipcMain.handle('set-zoom',        function(e, factor) {
  storeSet('zoomFactor', factor);
  if (mainWindow) mainWindow.webContents.setZoomFactor(factor);
  return true;
});

// ════════════════════════════════════════════════════════════════════
// WINDOW
// ════════════════════════════════════════════════════════════════════
// ════════════════════════════════════════════════════════════════════
// SPLASH — shown at launch instead of the (hidden) main window, while the
// bridge comes up and the first patch's chain/amp/knob state is pulled.
// Main window is only revealed once the renderer says it's fully painted
// (app-ready IPC below); if the rack never shows up, the splash swaps to
// the Try Again/Quit gate instead of ever revealing a dead-controls screen.
// ════════════════════════════════════════════════════════════════════
let splashWindow = null;

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    // 2026-09-05: bumped from 480x300 — the Java gates' longer 3-paragraph
    // messages pushed the QUIT button down far enough to overlap the
    // absolutely-positioned version tag (#version-tag, bottom:8px). Applies
    // to every gate, not just the Java ones, so this is a global fix.
    width: 520,
    height: 380,
    resizable: false,
    frame: false,
    show: true,
    alwaysOnTop: true,
    backgroundColor: '#13171d',
    webPreferences: {
      preload:          path.join(__dirname, 'preload.js'),
      additionalArguments: startupTimeoutSec ? ['--ee-startup-timeout-sec=' + startupTimeoutSec] : [],
      contextIsolation: true,
      nodeIntegration:  false,
    }
  });
  splashWindow.loadFile(path.join(__dirname,'src/splash.html'));
  splashWindow.on('closed', function() { splashWindow = null; });
}

ipcMain.on('splash-progress', function(e, data) {
  if (splashWindow) splashWindow.webContents.send('splash-progress', data);
});
ipcMain.on('splash-show-gate', function(e, data) {
  if (splashWindow) splashWindow.webContents.send('splash-show-gate', data);
});
ipcMain.on('splash-hide-gate', function() {
  if (splashWindow) splashWindow.webContents.send('splash-hide-gate');
});
ipcMain.on('startup-retry-click', function() {
  if (mainWindow) mainWindow.webContents.send('startup-retry-click');
});
ipcMain.on('app-ready', function() {
  // Charlie reported a "massive white flash" at exactly this swap
  // (2026-08-03) — a classic Electron/Windows DWM compositor artifact when
  // a topmost frameless window (splash) is destroyed in the SAME tick a
  // hidden window is first shown: the window manager can flicker through
  // the desktop/white background while it composites both changes at once.
  // mainWindow already has backgroundColor set (avoids the OTHER common
  // cause, an unpainted white frame), so this fix targets the swap timing
  // specifically: show the main window, give the compositor one paint
  // cycle to actually put it on screen, THEN close the splash — instead of
  // both happening back-to-back with no gap for Windows to catch up.
  if (mainWindow && live) mainWindow.show();
  if (splashWindow) {
    const s = splashWindow;
    setTimeout(function() { s.close(); }, 120);
    splashWindow = null;
  }
});

const {loadMap,stockMap,restoreMap}=require('./src/js/twelve-load');
let selectedMap=null, selectedSource=null, live=false;
let irDraft=null;
function localIRs(source){
  return require('./src/js/quick-ir').workingBank(profileDir,source);
}
function showLocalIRs(){
  if(!selectedMap?.ir?.single131||selectedMap.ir.nand)return;
  try{selectedMap.ir=localIRs(selectedSource).state();}
  catch(err){selectedMap.warning=err.message;}
}
let pickingIR=false;
const RackIR=require('./src/js/rack-ir');
let rackIR=null,rackDirectory=null;
function clearRackIR(){
  rackIR?.close();rackIR=null;rackDirectory=null;
}
ipcMain.on('twelve-ir-reply',(e,data)=>{
  if(e.sender===mainWindow?.webContents&&rackIR&&Array.isArray(data)&&data.length<=1024)
    rackIR.receive(data);
});
ipcMain.handle('twelve-rack-ir',async(e,op,slot)=>{
  if(e.sender!==mainWindow?.webContents)return {error:'Wrong window.'};
  if(op==='disconnect'){clearRackIR();return {};}
  const allowed=()=>!live&&!changingMode&&!toolWindow&&!selectedMap?.distribution&&selectedMap?.ir?.single131&&
    e.sender===mainWindow?.webContents;
  if(!allowed()||pickingIR)return {error:'Finish the current edit before connecting to User IRs.'};
  pickingIR=true;
  const emit=data=>e.sender.send('twelve-ir-frame',data);
  try{
    if(op==='connect'){
      clearRackIR();
      const link=rackIR=new RackIR(frame=>emit({frame:Array.from(frame)}));
      const snapshot=await link.list();
      if(selectedMap?.ir?.nand&&selectedMap.rackId!==snapshot.id)throw Error('Choose the private DFU built for the connected rack.');
      if(link!==rackIR||!allowed())throw Error('Session changed.');
      rackDirectory=snapshot;
    }else if(op==='upload'){
      const link=rackIR,snapshot=rackDirectory;
      if(!snapshot||!link||!Number.isInteger(slot)||slot<1||slot>8)throw Error('Connect and select User 1–8.');
      const pick=await dialog.showOpenDialog(mainWindow,{title:'Choose mono WAV for rack User '+slot,
        properties:['openFile'],filters:[{name:'Mono IR',extensions:['wav']}]});
      if(pick.canceled||!pick.filePaths.length)return {canceled:true};
      const wav=pick.filePaths[0],stat=fs.statSync(wav);
      if(!stat.isFile()||stat.size>16777216||path.extname(wav).toLowerCase()!=='.wav')throw Error('Choose a mono WAV up to 16 MB.');
      const name=path.parse(wav).name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^ -~]/g,' ').trim().slice(0,31).trim()||'User '+slot;
      const record=require('./src/js/user-ir-lab').fromWav(slot,name,fs.readFileSync(wav));
      const current=snapshot.slots[slot-1];
      const answer=await dialog.showMessageBox(mainWindow,{type:'warning',buttons:['Cancel','Write User '+slot],defaultId:0,cancelId:0,
        message:'Write “'+name+'” to User '+slot+'?',
        detail:'Rack …'+snapshot.id.slice(-8)+' · '+(current.filled?'Replacing “'+current.name+'”. A backup will be saved first.':'Empty slot.')+
        '\nEvery rig using this slot will change. Mute the outputs and keep the rack connected until verification finishes.'});
      if(answer.response!==1)return {canceled:true};
      if(!allowed()||link!==rackIR)throw Error('Rack connection changed.');
      const result=await link.store(snapshot,slot,record,old=>{
        const dir=path.join(profileDir,'IR backups',snapshot.id);
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'User-'+slot+'-'+Date.now()+'.erir'),old,{flag:'wx',flush:true});
      },status=>emit({status}));
      if(!allowed()||rackIR!==link)throw Error('Connection changed. Refresh the slot list.');
      rackDirectory=result;
    }else throw Error('Unknown IR request.');
    return rackDirectory;
  }catch(err){clearRackIR();return {error:err.message};}
  finally{pickingIR=false;}
});
ipcMain.handle('twelve-export-user-irs',async(e,revision)=>{
  const source=selectedSource;
  const allowed=()=>e.sender===mainWindow?.webContents&&!live&&!changingMode&&!toolWindow&&
    selectedMap?.ir?.single131&&!selectedMap.ir.nand&&source===selectedSource;
  if(pickingIR||!allowed())return {error:'Open the offline T13.1 editor first.'};
  pickingIR=true;
  try{
    const result=await dialog.showSaveDialog(mainWindow,{
      title:'Export a copy for Twelve Rack Flasher · No device write',
      defaultPath:selectedMap.version+' - User IRs.dfu',filters:[{name:'Firmware copy',extensions:['dfu']}]});
    if(result.canceled||!result.filePath)return {canceled:true};
    if(!allowed())throw Error('The firmware changed. Reopen the editor.');
    const local=localIRs(source),state=local.state();
    if(state.revision!==revision||!state.rows.some(row=>row.local))throw Error('Local slots changed. Reopen the editor.');
    const info=require('./src/js/ir-bank').save(local.bank,result.filePath);
    return {name:path.basename(result.filePath),hash:info.sha256.slice(0,8)};
  }catch(err){return {error:err.message};}
  finally{pickingIR=false;}
});
ipcMain.handle('twelve-user-slot',async(e,i,revision,reset)=>{
  const source=selectedSource;
  const available=()=>!live&&!changingMode&&!toolWindow&&e.sender===mainWindow?.webContents&&
    selectedMap?.ir?.single131&&!selectedMap.ir.nand&&source===selectedSource;
  if(!available()||pickingIR||!Number.isInteger(i)||i<56||i>=64)return {error:'Choose an available User IR in the offline editor.'};
  pickingIR=true;
  try{
    let wav=null;
    if(reset!==true){
      const picked=await dialog.showOpenDialog(mainWindow,{title:'Import User '+(i-55)+' to PC · Rack requires a separate firmware flash',
        properties:['openFile'],filters:[{name:'Mono cabinet IR',extensions:['wav']}]});
      if(picked.canceled||!picked.filePaths.length)return {canceled:true};
      wav=picked.filePaths[0];
    }
    if(!available())throw Error('The selected firmware changed.');
    selectedMap.ir=localIRs(source).edit(i,wav,revision);
    return selectedMap.ir;
  }catch(err){return {error:err.message};}
  finally{pickingIR=false;}
});
ipcMain.handle('preview-pair-wav',async(e,route)=>{
  if(!previewOnly||!selectedMap?.stock15||e.sender!==mainWindow?.webContents)return null;
  try{
    const wav=require('./src/js/ir-bank').preview131(labData).bank.exportPair(route);
    const result=await dialog.showSaveDialog(mainWindow,{title:'Export the 48 kHz response',defaultPath:'Twelve Edit - Response.wav',filters:[{name:'WAV',extensions:['wav']}]});
    if(result.canceled)return null;
    if(!/\.wav$/i.test(result.filePath))throw Error('Choose a .wav filename.');
    fs.writeFileSync(result.filePath,wav,{flag:'wx'});
    return {name:path.basename(result.filePath)};
  }catch(err){return {error:err.code==='EEXIST'?'Choose a new WAV filename.':err.message};}
});
ipcMain.handle('twelve-ir',async(e,op,{i,j,name,files,blend,project}={})=>{
  if(e.sender!==toolWindow?.webContents || !toolMap?.ir||toolMap.ir.nand)return {error:'Open a T10, T11, T12 or T13 IR file offline first.'};
  try {
    const api=require('./src/js/ir-bank');
    if(!irDraft || irDraft.digest!==toolMap.digest){
      irDraft=toolMap.preview?api.preview131(labData).bank:
        toolMap.ir.single131?localIRs(toolSource).bank:api.fromFile(toolSource.file);
      if(irDraft.digest!==toolMap.digest)throw Error('DFU changed on disk. Reopen it first.');
    }
    const bank=irDraft;
    if(previewOnly&&op==='save')return {error:'Firmware export is disabled in the offline preview.'};
    switch(op){
      case 'route-users':
      case 'route-store':{
        const shelf=require('./src/js/user-irs').library(app.getPath('userData'));
        if(op==='route-users')return {users:shelf.read()};
        const render=bank.renderRoute(project,name);
        const ir=require('./src/js/nam-route').slot('ir',render.name,render.buffers[0]);
        return {users:shelf.store(i,ir,project.previous)};
      }
      case 'route-place':
        bank.placeRoute(i,project,name);
        break;
      case 'route-pick':
      case 'route-open':{
        const lib=require('./src/js/nam-route'),open=op==='route-open';
        const picked=await dialog.showOpenDialog(toolWindow,{properties:['openFile'],
          filters:[open?{name:'Two-slot project',extensions:['t12route']}:{name:'NAM Lite or mono cab IR',extensions:['nam','wav']}]});
        if(picked.canceled)return {canceled:true};
        const f=picked.filePaths[0],fs=require('fs'),ext=path.extname(f).toLowerCase();
        if(fs.statSync(f).size>(open?32768:16777216))throw Error('File is too large.');
        const bytes=fs.readFileSync(f);
        if(open)return {project:lib.read(bytes)};
        if(ext==='.nam')return {slot:lib.nam(bytes)};
        if(ext!=='.wav')throw Error('Choose a NAM or mono WAV file.');
        return {slot:lib.slot('ir',path.parse(f).name,require('./src/js/ir-audio').convert(bytes).buffers[0])};
      }
      case 'route-bank':{
        const lib=require('./src/js/nam-route');
        return {slot:lib.slot('ir',bank.state().rows[i].name,bank.wav(i).subarray(44))};
      }
      case 'route-save':{
        const lib=require('./src/js/nam-route');
        const data=lib.route(project.slots,project.cc,project.trim,project.invert);
        const result=await dialog.showSaveDialog(toolWindow,{title:'Save offline two-slot project',
          defaultPath:'My rig.t12route',filters:[{name:'Twelve Route',extensions:['t12route']}]});
        if(result.canceled)return {canceled:true};
        if(path.extname(result.filePath).toLowerCase()!=='.t12route')throw Error('Use a .t12route filename.');
        require('fs').writeFileSync(result.filePath,JSON.stringify(data),{flag:'wx'});
        return {name:path.basename(result.filePath)};
      }
      case 'read':break;
      case 'add':{
        const picked=await dialog.showOpenDialog(toolWindow,{title:'Place WAVs starting at IR '+(i+1),
          properties:['openFile','multiSelections'],filters:[{name:'Mono WAV',extensions:['wav']}]});
        if(!picked.canceled)bank.replace(i,picked.filePaths);
        break;
      }
      case 'drop':bank.importBytes(i,files);break;
      case 'swap':bank.swap(i,j);break;
      case 'blend':bank.blend(blend);break;
      case 'name':bank.rename(i,name);break;
      case 'undo':bank.back();break;
      case 'discard':irDraft=null;return toolMap.ir;
      case 'wav':
      case 'save':{
        const wav=op==='wav',ext=wav?'wav':'dfu';
        const result=await dialog.showSaveDialog(toolWindow,{title:wav?'Export IR at 48 kHz':'Export a new firmware and matching labels',
          defaultPath:wav?'IR-'+(i+1)+'.wav':toolMap.version+' - My IRs.dfu',filters:[{name:ext.toUpperCase(),extensions:[ext]}]});
        if(!result.canceled){
          const file=result.filePath;
          if(wav){
            if(path.extname(file).toLowerCase()!=='.wav')throw Error('Use a .wav filename.');
            require('fs').writeFileSync(file,bank.wav(i),{flag:'wx'});
          }else{
            api.save(bank,file);
            irDraft=null;
            return {saved:browseMap(file)};
          }
        }
        break;
      }
      default:throw Error('Unsupported IR operation');
    }
    return {...bank.state(),stock15:!!bank.exportPair};
  } catch(err){return {error:err.message};}
});
let toolWindow=null, toolMap=null, toolSource=null, changingMode=false;
function editorPage(){
  return mainWindow.loadFile(path.join(__dirname,'src/index.html'),{query:{mode:live?'live':'offline'}});
}
function sourceOf(file,map){
  return file ? {mode:'file',file:path.resolve(file),digest:map.digest} : {mode:'stock'};
}
function browseMap(file){
  try{
    const map=file?loadMap(file):stockMap();
    toolSource=sourceOf(file,map);
    toolMap=map;
    irDraft=null;
    return map;
  }catch(err){return {error:err.message};}
}
ipcMain.on('twelve-map', e=>{
  e.returnValue=e.sender===toolWindow?.webContents?toolMap:selectedMap;
});
ipcMain.handle('twelve-tools',async(e,tool)=>{
  if(e.sender!==mainWindow?.webContents||changingMode||pickingIR)return;
  if(toolWindow){toolWindow.focus();return;}
  toolMap=selectedMap;
  toolSource=selectedSource;
  irDraft=null;
  const win=new BrowserWindow({parent:mainWindow,modal:true,show:false,width:1110,height:735,minWidth:840,minHeight:550,
    autoHideMenuBar:true,backgroundColor:'#111',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false}});
  toolWindow=win;
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.on('close',ev=>{
    if(irDraft?.state().dirty && dialog.showMessageBoxSync(win,{type:'question',message:'Discard unsaved IR changes?',buttons:['Keep editing','Discard'],defaultId:0,cancelId:0})!==1) ev.preventDefault();
  });
  win.on('closed',()=>{toolWindow=null;toolSource=null;toolMap=null;irDraft=null;});
  await win.loadFile(path.join(__dirname,'src/firmware.html'),{query:{tool:tool==='ir'?'ir':'browser',session:live?'live':'offline'}});
  if(!win.isDestroyed())win.show();
});
ipcMain.handle('twelve-stock', e=>e.sender===toolWindow?.webContents?browseMap(null):null);
ipcMain.handle('twelve-open', async e=>{
  if(e.sender!==toolWindow?.webContents)return null;
  const folder=process.platform==='win32'&&process.env.LOCALAPPDATA&&
    path.join(process.env.LOCALAPPDATA,'Twelve Rack','Flasher','My firmware');
  const result=await dialog.showOpenDialog(toolWindow,{title:'Choose Eleven Rack firmware',
    ...(folder&&fs.existsSync(folder)?{defaultPath:folder}:{}),
    properties:['openFile'],filters:[{name:'Eleven Rack firmware',extensions:['dfu']}]});
  if(result.canceled||e.sender!==toolWindow?.webContents)return null;
  return browseMap(result.filePaths[0]);
});
ipcMain.handle('twelve-apply-map',async e=>{
  if(previewOnly){if(e.sender===toolWindow?.webContents)toolWindow.close();return;}
  if(live||changingMode||e.sender!==toolWindow?.webContents||!toolMap?.entries||irDraft?.state().dirty)return;
  const checked=restoreMap(toolSource);
  if(!checked?.entries)return {error:checked?.error||'Reopen the firmware file.'};
  selectedMap=checked;
  selectedSource=toolSource;
  showLocalIRs();
  storeSet('ampSource',selectedSource);
  toolWindow.close();
  await editorPage();
});
ipcMain.handle('twelve-close-tools', e=>{if(e.sender===toolWindow?.webContents)toolWindow.close();});
ipcMain.handle('twelve-offline',async e=>{
  if(!live||changingMode||toolWindow||![splashWindow?.webContents,mainWindow?.webContents].includes(e.sender))return;
  changingMode=true;
  live=false;
  stopWatchdog();
  killAllAudioHelpers();
  const splash=splashWindow;
  splashWindow=null;
  splash?.close();
  try{
    await editorPage();
    mainWindow?.show();
    await new Promise(resolve=>killBridge(resolve));
  } finally {changingMode=false;}
});
ipcMain.handle('twelve-connect', e=>{
  if(previewOnly||singleOnly||selectedMap?.ir?.offlineLab||selectedMap?.ir?.single131)return {error:'This preview only edits local drafts.'};
  if(!selectedMap?.entries||selectedMap.warning)return {error:'Select the firmware in Tools first.'};
  if(live||toolWindow||changingMode||e.sender!==mainWindow.webContents)return {error:'Please wait for the editor to finish switching.'};
  const check=restoreMap(selectedSource);
  if(!check?.entries)return {error:check?.error||'Reopen your firmware map first.'};
  live=true;
  mainWindow.hide();
  createSplashWindow();
  launchBridge();
  editorPage();
});

function createWindow() {
  const winBounds = storeGet('windowBounds', { width: 1400, height: 800 });
  const savedZoom = storeGet('zoomFactor', 1.0);

  mainWindow = new BrowserWindow({
    width:    winBounds.width,
    height:   winBounds.height,
    minWidth: 900,
    minHeight:600,
    title:    'Twelve Edit',
    icon:     path.join(__dirname, 'assets', onMac?'icon.png':'icon.ico'),
    backgroundColor: '#0e0e0e',
    autoHideMenuBar: true,
    show: false, // revealed only on 'app-ready' IPC — see SPLASH above
    webPreferences: {
      preload:              path.join(__dirname, 'preload.js'),
      contextIsolation:     true,
      nodeIntegration:      false,
      experimentalFeatures: true,
      // /T<seconds> override (see top of file) is handed to the renderer
      // as a process.argv entry preload.js reads synchronously; empty when
      // the flag wasn't passed, so the state.js defaults stand.
      additionalArguments:  (function () {
        var a = [];
        if (startupTimeoutSec) a.push('--ee-startup-timeout-sec=' + startupTimeoutSec);
        if (audioAutoStart)    a.push('--ee-audio-on');
        return a;
      })(),
    }
  });
  if (startupTimeoutSec) logWrite('Startup timeout override /T' + startupTimeoutSec + ' active — connect gate + firmware check widened to ' + startupTimeoutSec + 's');

  mainWindow.webContents.on('did-start-navigation',(_e,_url,inPlace,isMain)=>{if(isMain&&!inPlace)clearRackIR();});
  mainWindow.on('closed',clearRackIR);
  editorPage().then(async()=>{
    if(!macCheck){mainWindow?.show();return;}
    const rows=await mainWindow.webContents.executeJavaScript(`(async()=>{
      if(!window.electronAPI.isMac)return -1;
      for(let i=0;i<50&&!document.querySelector('#amp-select').value;i++) await new Promise(r=>setTimeout(r,100));
      return document.querySelector('#amp-select').options.length-1;
    })()`);
    console.log('Packaged stock amp rows',rows);
    app.exit(rows===33 ? 0 : 1);
  }).catch(error=>{console.error(error); if(macCheck)app.exit(1);});
  mainWindow.setMenu(null);

  // EXTERNAL LINKS -> SYSTEM DEFAULT BROWSER. Any target="_blank" link (About
  // box web/email links) must open in Windows' default browser/mail app, never
  // in an internal Electron window. Without this handler Electron would try to
  // spawn its own window for a _blank link, which is the reverted behaviour
  // Charlie reported. Deny the new window and hand http/https/mailto to the OS.
  mainWindow.webContents.setWindowOpenHandler(function(details) {
    const url = details.url || '';
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Belt-and-braces: block any in-page navigation to an external URL (the app
  // itself only ever lives at the loaded file://), routing it out the same way.
  mainWindow.webContents.on('will-navigate', function(event, url) {
    if (/^(https?|mailto):/i.test(url || '')) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  mainWindow.webContents.on('did-finish-load', function() {
    mainWindow.webContents.setZoomFactor(savedZoom);
    logWrite('Window loaded');
  });

  mainWindow.webContents.on('before-input-event', function(event, input) {
    if ((input.control || input.meta) && ['=', '+', '-'].includes(input.key)) {
      event.preventDefault();
    }
  });

  mainWindow.on('close', function() {
    storeSet('windowBounds', mainWindow.getBounds());
    killAllAudioHelpers();
    killBridge();
    stopWatchdog();
    logClose();
  });
  mainWindow.on('closed', function() { mainWindow = null; });
}

app.commandLine.appendSwitch('enable-web-midi');
app.commandLine.appendSwitch('enable-blink-features', 'MIDIGetSupportedExtensions');

app.whenReady().then(function() {
  initLog();
  logWrite('Launch argv: [' + process.argv.join('] [') + ']  /AUDIOON=' + audioAutoStart);
  if(previewOnly){
    selectedMap=require('./src/js/ir-bank').preview131(labData).map;
    selectedSource={mode:'preview'};
    createWindow();return;
  }
  let file=process.argv.slice(1).find(a=>/\.dfu$/i.test(a));
  selectedSource=storeGet('ampSource',null)||{mode:'stock'};
  try{
    if(!file)selectedMap=restoreMap(selectedSource);
    if(!file&&singleOnly&&!selectedMap?.ir?.single131)file=singleLab;
    if(file)selectedMap=loadMap(file);
    if(file){
      selectedSource=sourceOf(file,selectedMap);
      storeSet('ampSource',selectedSource);
    }
    showLocalIRs();
  }catch(err){selectedMap={error:err.message};}
  if(!selectedMap?.entries){
    selectedMap={...stockMap(),warning:selectedMap?.error||'Choose a firmware map.'};
    selectedSource={mode:'stock'};
  }
  createWindow();
});

app.on('window-all-closed', function() {
  stopWatchdog();
  killAllAudioHelpers();
  killBridge(function() {
    logClose();
    // Closing the last window ends this map and its MIDI session on every platform.
    app.quit();
  });
});

let isReallyQuitting = false;
app.on('before-quit', function(event) {
  if (isReallyQuitting) return; // already cleaned up — let this one through
  event.preventDefault();
  killAllAudioHelpers();
  killBridge(function() {
    isReallyQuitting = true;
    app.quit();
  });
});
app.on('activate', function() {
  if (!isReallyQuitting && !live && BrowserWindow.getAllWindows().length === 0) createWindow();
});
