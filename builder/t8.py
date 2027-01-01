"""Stock-first Native 40. Rebuild from stock 2.0.1 and the exact T7 image offline."""
import csv
import json
import struct
import build as base
import panel
import panel6
import test_panel6
from inspect_sections import ci, parts, sha
from recall import exercise
from verify import walk

T7 = 'fae3ae90461e956759227681057cdf465ec1cac9d201d56dec6bcd154ae58908'
T8 = '383efad898db706416b5ca76a446740b3df181e0078e9837f981a38216ead747'
NEW = ['800 TS Mod', 'Powerball X', 'VH4 Mud X', '5150 II X',
       '800 50W', 'Tread Raw', 'M2 Cap Mod']
ORDER = [*range(33, 40), *range(7, 33), *range(7)]
PAGES = [k for start in (289, 293, 310, 314) for k in range(start, start+4)]


def reorder(data, width):
    assert len(data) == 40*width
    return b''.join(data[i*width:(i+1)*width] for i in ORDER)


def controller(old, inverse=False):
    # Preserve the selector and its feedback bins. Move the control and default
    # cab profiles with the sounds, leaving the expanded ID table positional.
    size = panel.check_frame(old)
    buf = bytearray(old)
    tables = {base.at(old, p)-panel.BASE for p in panel.REFS.values()}
    pos, = tables
    buf[pos:pos+160] = reorder(old[pos:pos+160], 4)
    for pattern, count in [(panel6.PROFILE, 3), (panel6.CAB, 1)]:
        if inverse:
            pattern = reorder(pattern, 1)
        assert old.count(pattern) == count
        buf = buf.replace(pattern, reorder(pattern, 1))
    buf[size-4:size] = base.le(panel.crc(buf[:size-4]))
    assert panel.check_frame(buf) == size
    if not inverse:
        assert buf[pos:pos+132] == base.a[panel.TABLE:panel.LIMIT]
    return bytes(buf)


def bank(seg):
    ram = dict(ci(seg))
    return b''.join(ram[base.ADDR+4096*i] for i in range(13))


def stock_rows():
    writes, unknown, _ = base.simulate()
    assert len(writes) == 1120 and not unknown
    data = bytearray(dict(base.stock)[base.BANK])
    assert len(data) == 33*1304
    for addr, value in writes.items():
        assert 0 <= addr-base.BANK <= len(data)-4
        struct.pack_into('<I', data, addr-base.BANK, value)
    return bytes(data)


def rigs(seg, address):
    start, data, _ = seg[8]
    result = []
    for ptr in struct.unpack('<104I', dict(ci(seg))[address]):
        p = ptr-start
        rig = data[p:p+4+4*base.at(data, p)]
        amp, = [g for g in base.factory.blocks(rig) if b'sld6' in g]
        assert struct.unpack_from('>I', rig, amp[b'sld6'])[0] in base.KEYS[:33]
        result.append(rig)
    return result


def validate(image, src, oldctrl):
    ctrl, raw = base.split(image)
    assert len(image) == len(base.f) and panel.crc(image) == 0
    assert controller(ctrl, inverse=True) == oldctrl
    walk(raw)
    seg, _ = parts(raw)
    inner, _ = parts(seg[8][1][4:], True)
    assert inner == base.t and seg[9] == src[9]
    assert rigs(seg, 0x802bb744) == rigs(base.s, 0x802bb744) == rigs(inner, 0x8034550c)
    data = bank(seg)
    orig = bank(src)
    assert data[:33*1304] == stock_rows()
    assert data[33*1304:52160] == orig[:7*1304]
    assert data[52320:] == orig[52320:]
    assert data[52160:52292] == base.s[8][1][base.OLD_NAMES:base.OLD_NAMES+132]
    assert data[52292:52320] == orig[52160:52188]
    assert data[52320:52320+264] == base.s[8][1][base.OLD_IDS:base.OLD_IDS+264]
    pages = dict(ci(seg))
    previous = dict(ci(src))
    assert pages.keys() == previous.keys()
    assert {p for p in pages if pages[p] != previous[p]} <= {
        base.ADDR+4096*i for i in range(13)}
    labels = panel.names(base.a)+NEW
    rows = []
    for i, label in enumerate(labels):
        for ref in panel.REFS.values():
            ptr = base.at(ctrl, base.at(ctrl, ref)-panel.BASE+i*4)-panel.BASE
            assert ctrl[ptr:ctrl.index(0, ptr)].decode() == label
        ptr = base.at(data, 52160+4*i)
        if i < 33:
            name = seg[8][1][ptr-seg[8][0]:]
        else:
            name = data[ptr-base.ADDR:]
        title = name.split(b'\0', 1)[0].split(b'\n', 1)[0].decode('ascii')
        if i >= 33:
            assert title == label
        rows.append((i+1, label, title, hex(base.KEYS[i]), ORDER[i]+1,
                     sha(data[1304*i:1304*(i+1)])))
    assert len(set(row[-1] for row in rows)) == len(set(labels)) == 40
    return rows


def run():
    source = (base.OUT/'Eleven Native 40 T7.dfu').read_bytes()
    assert sha(source) == T7
    oldctrl, oldraw = base.split(source)
    src, _ = parts(oldraw)
    data = bank(src)
    body = reorder(data[:52160], 1304)+reorder(data[52160:52320], 4)+data[52320:]
    ram = dict(ci(src))
    extra = {k:ram[base.stock[k][0]] for k in PAGES}
    raw = bytearray(base.b)
    changes = base.remap(raw, body, extra)
    assert len(changes) == 29
    base.relocate(raw)
    ctrl = controller(oldctrl)
    image = base.frame(raw, ctrl)
    rows = validate(image, src, oldctrl)
    assert sha(image) == T8
    report = dict(sha256=sha(image), bytes=len(image), t7=T7, stock=sha(base.f),
                  stock_amp_records=33, stock_factory_rigs_per_copy=104, factory_copies=2,
                  added_amps=NEW, cab_redirects_1x15=changes, hardware_tested=False,
                  panel=test_panel6.test(ctrl, base.a, stock_first=True), rig_check=exercise(image))
    dest = base.OUT/'Eleven Native 40 T8.dfu'
    if not dest.exists():
        with dest.open('xb') as fp:
            fp.write(image)
    assert dest.read_bytes() == image
    (base.OUT/'T8 checks.json').write_text(json.dumps(report, indent=2)+'\n')
    with (base.OUT/'T8 slots.csv').open('w', newline='') as fp:
        writer = csv.writer(fp)
        writer.writerow(['Position','Panel','DSP name','Rig key','T7 position','Record SHA256'])
        writer.writerows(rows)
    print(report['sha256'], report['panel'], report['rig_check'])


if __name__ == '__main__':
    run()
