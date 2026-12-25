import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { apply } from '../index.js';

// Test the shipped single-file client's pure selection logic, without a UI or profile.
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const section = (from, until) => {
  const start = source.indexOf(from), end = source.indexOf(until, start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
};
const { indexFonts, fontPlan, resolveWeight } = runInNewContext(
  section('const fontNames =', 'const recentFontKey =') + section('const weight = (v)', 'function fontLibrary()')
  + '\n({ indexFonts, fontPlan, resolveWeight })');
const family = (name, weights, aliases = []) => ({ name, aliases, faces: weights.map((weight) => ({ weight })) });

test('Chinese and English family names share role-specific preferences, not a global CSS weight', () => {
  const ping = { ...family('PingFang SC', [200, 300, 400, 500, 700, 900], ['苹方']), alias: 'HanmoFace-1' };
  const index = indexFonts([ping, family('Maple Mono Normal NF CN', [250, 275, 300, 400, 500, 600, 700, 800])]);
  const plan = fontPlan(index, '"苹方"，sans-serif');
  assert.equal(plan.family, ping);
  assert.equal(plan.stack, '"HanmoFace-1", "PingFang SC", "苹方", sans-serif');
  const prefs = { byFont: { 'wUi:pingfang sc': 400, 'wText:pingfang sc': 500, 'wCode:maple mono normal nf cn': 275 } };
  assert.equal(resolveWeight(prefs, 'wUi', plan), 400);
  assert.equal(resolveWeight(prefs, 'wText', fontPlan(index, 'PingFang SC')), 500);
  const mono = fontPlan(index, 'Maple Mono');
  assert.equal(mono.family.name, 'Maple Mono Normal NF CN');
  assert.equal(resolveWeight(prefs, 'wCode', mono), 275);
  assert.equal(resolveWeight({}, 'wCode', mono), 400);
  assert.equal(resolveWeight({ wText: 300 }, 'wText', plan), 300);
});

test('fallback, ambiguous Maple names, variable bounds and intermediate weights', () => {
  const index = indexFonts([family('Maple Mono NF', [400]), family('Maple Mono CN', [400]),
    { name: 'Variable', aliases: [], faces: [{ min: 250, max: 730, weight: 400 }] }]);
  assert.equal(fontPlan(index, 'Maple Mono').remap, false);
  const variable = fontPlan(index, 'missing, Variable');
  for (const [wText, expected] of [[100, 250], [467, 467], [900, 730], [null, 400]]) {
    assert.equal(resolveWeight({ wText }, 'wText', variable), expected);
  }
  assert.equal(resolveWeight({ wUi: 500 }, 'wUi', fontPlan(index, '')), 500);
  assert.equal(fontPlan(index, 'Inter, Variable').family.name, 'Inter');
});

function route(remote) {
  let read;
  apply({ connection: { allowsRemoteAuthorities: remote, fetch: { register(r) {
    if (r.path === '/api/hanmo.fonts') read = r.fetch;
  } } } });
  return read;
}
test('the host never registers a font route for remote deployments', () => {
  assert.equal(route(true), undefined);
});

test('Windows: desktop and web list only public metadata; reject foreign or unknown requests',
  { skip: process.platform !== 'win32' }, async () => {
    const get = route(false);
    const req = (headers, query = '') => get(new Request(`http://dsh.internal/api/hanmo.fonts${query}`, { headers }));
    const headers = { host: '127.0.0.1:8000', 'x-hanmo-fonts': '1' };
    assert.equal((await req({ host: headers.host })).status, 403);
    assert.equal((await req({ ...headers, host: 'remote.example.org' })).status, 403);
    assert.equal((await req({ ...headers, 'sec-fetch-site': 'cross-site' })).status, 403);
    const desktop = await req(headers);
    assert.equal(desktop.status, 200);
    const data = await desktop.json();
    assert.ok(Array.isArray(data));
    assert.doesNotMatch(JSON.stringify(data), /"(?:file|dev|ino|size|mtimeMs)":/);
    assert.deepEqual(await (await req({ ...headers, 'sec-fetch-site': 'same-origin' })).json(), data);
    assert.equal((await req({ ...headers, 'sec-fetch-dest': 'font' }, '?id=missing')).status, 404);
  });
