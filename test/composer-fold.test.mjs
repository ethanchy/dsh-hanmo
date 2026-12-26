import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const logic = source.slice(source.indexOf('function hitsDraftText('), source.indexOf('function blankComposerPoint('));
const { hitsDraftText, plainComposerGesture, supportsComposerFold } = runInNewContext(
  `const CSS = 'sidebar stylesheet';\n${logic}\n({ hitsDraftText, plainComposerGesture, supportsComposerFold })`);

test('capability check uses the owner window instead of the sidebar CSS string', () => {
  assert.equal(supportsComposerFold(null), false);
  assert.equal(supportsComposerFold({}), false);
  assert.equal(supportsComposerFold({ CSS: { supports: (query) => query === 'selector(:has(*))' } }), true);
  assert.equal(supportsComposerFold({ CSS: { supports: () => false } }), false);
});

test('preserves word selection on any text run and allows blank space after wrapped lines', () => {
  const runs = [
    { left: 20, right: 260, width: 240, top: 10, bottom: 29 },
    { left: 20, right: 94, width: 74, top: 34, bottom: 53 },
    { left: 20, right: 20, width: 0, top: 58, bottom: 77 },
  ];
  assert.ok(hitsDraftText(runs, 185, 15));
  assert.ok(hitsDraftText(runs, 93, 48));
  assert.ok(hitsDraftText(runs, 94.5, 54));
  assert.equal(hitsDraftText(runs, 185, 48), false);
  assert.equal(hitsDraftText(runs, 20, 67), false);
  assert.equal(hitsDraftText([], 100, 18), false);
});

test('only unmodified primary double-clicks can fold the composer', () => {
  assert.ok(plainComposerGesture({ button: 0 }));
  for (const button of [1, 2, 3]) assert.equal(plainComposerGesture({ button }), false);
  for (const flag of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'isComposing', 'defaultPrevented']) {
    assert.equal(plainComposerGesture({ button: 0, [flag]: true }), false, flag);
  }
});
