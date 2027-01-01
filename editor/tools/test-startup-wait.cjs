// node --test tools/test-startup-wait.cjs. No Electron, MIDI or USB required.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function splash(timeout = 0) {
  const elements = {}, events = {}, timers = new Map();
  let quit = 0, retries = 0, next = 0;
  const html = fs.readFileSync(path.join(__dirname, '../src/splash.html'), 'utf8');
  const document = { getElementById(id) {
    assert.ok(html.includes('id="' + id + '"'), 'Missing ' + id);
    const classes = new Set();
    return elements[id] ||= {
      style: {}, hidden: true, classList: {
        contains: s => classes.has(s), add: s => classes.add(s), remove: s => classes.delete(s)
      }, addEventListener(type, fn) { this[type] = fn; }
    };
  }};
  const window = { electronAPI: {
    onSplashProgress: f => events.progress = f,
    onSplashShowGate: f => events.show = f,
    onSplashHideGate: f => events.hide = f,
    quitApp: () => quit++, sendStartupRetryClick: () => retries++,
    startupTimeoutSec: timeout
  }};
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], {
    document, window,
    setTimeout(f, delay) { timers.set(++next, { f, delay }); return next; },
    clearTimeout(id) { timers.delete(id); }
  });
  return { elements, events, timers, counts: () => [quit, retries],
    expire() { for (const item of timers.values()) item.f(); timers.clear(); } };
}

test('a slow patch read offers a way out and never retries on its own', () => {
  const s = splash();
  s.events.progress({fraction:0.6});
  assert.equal([...s.timers.values()][0].delay, 15000);
  assert.equal(s.elements['read-help'].hidden, true);
  s.expire();
  assert.equal(s.elements['read-help'].hidden, false);
  assert.deepEqual(s.counts(), [0,0]);
  s.elements['btn-read-quit'].click();
  assert.deepEqual(s.counts(), [1,0]);
});
test('ready, gate, retry and late responses remove stale help', () => {
  for (const event of ['ready','show','hide','retry']) {
    for (const late of [false,true]) {
      const s = splash(40);
      s.events.progress({fraction:0.6});
      assert.equal([...s.timers.values()][0].delay,40000);
      if(late)s.expire();
      if(event === 'ready')s.events.progress({fraction:1});
      else if(event === 'retry')s.elements['btn-startup-retry'].click();
      else s.events[event]({});
      s.expire();
      assert.equal(s.elements['read-help'].hidden,true);
      assert.deepEqual(s.counts(),[0,Number(event==='retry')]);
    }
  }
});
test('other startup states never show the slow patch action', () => {
  const s=splash();
  for(const fraction of [0.1,0.3,1]) {
    s.events.progress({fraction});
    assert.equal(s.timers.size,0);
  }
  s.events.show({reason:'firmware'});
  s.events.progress({fraction:0.6});
  assert.equal(s.timers.size,0);
});
