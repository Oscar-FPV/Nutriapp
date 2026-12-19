'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('une synchro demandée trop tôt est reportée, pas abandonnée', async () => {
  const timers = [];
  let calls = 0, clock = 1e6;
  const files = { 'nutri.json': { content: '{}' } };
  const ctx = vm.createContext({
    localStorage: { getItem: () => JSON.stringify({ token: 't', gistId: 'g', lastSyncAt: 1e6 - 500 }), setItem() {} },
    Date: { now: () => clock },
    setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout() {},
    fetch: async () => { calls++; return { ok: true, status: 200, json: async () => ({ files }) }; },
    Store: { state: {}, mergeWith: x => x, applyState() {}, exportJSON: () => '{}' }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/sync.js'), 'utf8') + ';globalThis.S = Sync;', ctx);
  assert.equal(await ctx.S.sync(false), false);
  assert.equal(calls, 0);
  assert.equal(timers.length, 1);
  clock += timers[0].ms;
  await timers[0].fn();
  assert.equal(calls, 1);
});
