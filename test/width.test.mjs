import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the shipped preference and geometry logic without mounting DSH.
const client = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const code = client.slice(client.indexOf('const WIDTH_KEY ='), client.indexOf('const LOOK_KEY ='));
function model(entries = {}) {
  const values = new Map(Object.entries(entries));
  const localStorage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
  return runInNewContext(`${code}\n({ WIDTH_DEFAULT, widthLimit, boundedWidth, exactWidth, sliderWidth, widthStep, widthStore, widthCss, readWidth, values })`,
    { localStorage, values });
}

test('imports existing fixed and hidden preferences, then saves independently', () => {
  const api = model({ 'dsh.widthkeeper.value': '1127', 'dsh.widthkeeper.dockVisible': '0', 'dsh.conversation.contentWidth': '839' });
  const store = api.widthStore();
  assert.deepEqual({ ...store.get() }, { fixed: true, px: 1127, dock: false });
  let count = 0;
  const stop = store.subscribe(() => count++);
  store.update({ px: 917 });
  store.update({ px: 917 });
  assert.equal(count, 1);
  store.update({ fixed: false });
  assert.equal(api.widthCss(store.get()), '');
  assert.deepEqual({ ...api.readWidth() }, { fixed: false, px: 917, dock: false });
  assert.equal(api.values.get('dsh.widthkeeper.value'), '1127');
  assert.equal(api.values.get('dsh.conversation.contentWidth'), '839');
  stop();
  store.update(api.WIDTH_DEFAULT);
  assert.equal(count, 2);
  assert.deepEqual({ ...api.readWidth() }, { fixed: true, px: 1000, dock: true });
});

test('automatic width and narrow legacy targets survive; untrusted storage never enters CSS', () => {
  const api = model({ 'dsh.widthkeeper.enabled': '0', 'dsh.widthkeeper.value': '531' });
  assert.deepEqual({ ...api.readWidth() }, { fixed: false, px: 531, dock: true });
  api.values.set('hanmo:conversation-width', JSON.stringify({ px: '900px}body{display:none' }));
  const css = api.widthCss(api.readWidth());
  assert.match(css, /--dsh-chat-content-width-resolved:1000px;--dsh-chat-content-width:1000px/);
  assert.match(css, /--dsh-chat-bubble-max-width:calc\(1000px \* 0\.702\)/);
  assert.match(css, /:not\(\[data-sidebar-chat\] \*\)/);
  assert.match(css, /:not\(\[data-conversation-variant="embedded"\]\)/);
  assert.match(css, /> \[data-width-handle\]\{display:none\}/);
  assert.doesNotMatch(css, /body\{|--dsh-chat-user-width/);
  api.values.set('hanmo:conversation-width', 'invalid JSON');
  assert.equal(api.readWidth().px, 1000);
});

test('limits track native handles, exact endpoints, keyboard steps and narrow windows', () => {
  const { widthLimit, boundedWidth, exactWidth, sliderWidth, widthStep } = model();
  assert.equal(widthLimit(1190, 1175), 1014);
  assert.equal(widthLimit(816, 800), 640);
  assert.equal(widthLimit(540, 524), 460);
  assert.equal(widthLimit(0, 0), 2000);
  assert.equal(widthLimit(3100, 3080), 2924);
  assert.equal(boundedWidth(1127, 460), 460);
  assert.equal(exactWidth(' 827 ', 1014), 827);
  assert.equal(exactWidth('320', 1014), 640);
  assert.equal(exactWidth('1200', 1014), 1014);
  for (const invalid of ['', ' ', '780px', '1e3', '-5', '90.5']) assert.equal(exactWidth(invalid, 1014), null);
  assert.equal(exactWidth('970', 640), null);
  assert.equal(sliderWidth(814, 1014), 810);
  assert.equal(sliderWidth(1014, 1014), 1014);
  assert.equal(widthStep(1014, 1014, 'ArrowLeft'), 1010);
  assert.equal(widthStep(1010, 1014, 'ArrowRight'), 1014);
  assert.equal(widthStep(827, 1014, 'ArrowUp'), 830);
  assert.equal(widthStep(640, 640, 'ArrowUp'), null);
});
