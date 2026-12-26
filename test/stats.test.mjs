import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

// Pure placement and preference tests against the shipped, unbundled module.
const client = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const code = client.slice(client.indexOf('const STATS_KEY ='), client.indexOf('const LOOK_KEY ='));
const values = new Map();
const { statsStore, statsPlacement } = runInNewContext(`${code}\n({ statsStore, statsPlacement })`, {
  localStorage: { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) },
});
const card = { left: 602, right: 2002 };
const left = { right: 798, top: 1262, bottom: 1303 };
const right = { left: 1719, top: 1262, bottom: 1303 };

test('centres the whole strip in a wide card; avoids either group when space is uneven', () => {
  assert.equal(statsPlacement('inside', card, left, right, 566, false), 1019);
  assert.equal(statsPlacement('inside', card, { ...left, right: 1020 }, right, 566, false), 1032);
  assert.equal(statsPlacement('inside', card, left, { ...right, left: 1560 }, 566, false), 982);
});

test('folds at the exact free-space boundary and handles wrapping, new readings and compact models', () => {
  const fit = (w) => statsPlacement('inside', card, left, right, w, false);
  assert.equal(fit(897), 810);
  assert.equal(fit(898), null);
  assert.equal(fit(0), null);
  assert.equal(statsPlacement('inside', card, left, { ...right, top: 1310 }, 230, false), null);
  assert.equal(statsPlacement('inside', card, left, right, 230, true), null);
  assert.equal(statsPlacement('icon', card, left, right, 230, false), null);
  const narrow = { left: 0, right: 380 };
  assert.equal(statsPlacement('inside', narrow, { ...left, right: 98 }, { ...right, left: 264 }, 450, false), null);
  assert.equal(fit(566), 1019);
});

test('the position persists independently, ignores corrupt values, and does not echo cross-tab changes', () => {
  const store = statsStore();
  assert.equal(store.get(), 'below');
  let calls = 0;
  const stop = store.subscribe(() => calls++);
  store.set('inside'); store.set('inside');
  assert.equal(calls, 1);
  assert.equal(statsStore().get(), 'inside');
  store.set('icon', false);
  assert.equal(store.get(), 'icon');
  assert.equal(statsStore().get(), 'inside');
  stop();
  store.set('corrupt');
  assert.equal(calls, 2);
  assert.equal(statsStore().get(), 'below');
  assert.deepEqual([...values.keys()], ['hanmo:composer-stats']);
});
