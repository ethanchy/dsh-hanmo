import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute, sep } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { apply } from '../index.js';

// The browser bundle is self-contained. Exercise just its routing functions;
// no DOM, profile or running DSH is required by these regression tests.
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
function section(start, end) {
  const i = source.indexOf(start), j = source.indexOf(end, i);
  assert.ok(i >= 0 && j > i);
  return source.slice(i, j);
}
function client(services) {
  return runInNewContext([
    section('const FILE_ADDRESS_PREFIX =', 'const IMAGE_EXT ='),
    section('function usesFileLocations(', 'const fileTabs ='),
    section('function fileAddressFor(', 'const errText ='),
    '({ usesFileLocations, fileAddressFor, parseFileAddress, resolveFilePath, resolveTab, readWorkspaceFile })',
  ].join('\n'), { fileTabs: { services }, window: {} });
}

test('0.3 uses string paths, 0.4 uses absolute locations for both text and binary reads', async () => {
  for (const [version, modern] of [['0.2.1-rc.1', false], ['0.3.0-rc.5', false], ['0.4.0-rc.1', true], ['0.4.0', true]]) {
    const read = (...args) => args;
    const api = client({ files: { read, readBytes: read }, locations: modern });
    assert.equal(api.usesFileLocations({ get: () => ({ manifest: { release: { version } } }) }), modern);
    const file = { sessionId: 's', path: 'C:/project/file.js' };
    const signal = new AbortController().signal;
    for (const method of ['read', 'readBytes']) {
      const args = await api.readWorkspaceFile(file, method, { offset: 2 }, signal);
      assert.equal(args[0], 's');
      if (modern) assert.deepEqual({ ...args[1] }, { path: file.path });
      else assert.equal(args[1], file.path);
      assert.deepEqual(args[2], { offset: 2 });
      assert.equal(args[3], signal);
    }
  }
});

test('working directory and host identities survive relative tabs and encoded file addresses', async () => {
  const api = client({ files: { read: (_, location) => location }, locations: true });
  const relativeTab = { sessionId: 'a:b', path: './资料/a #%.txt' };
  const local = api.resolveTab(relativeTab, { sessionId: 'a:b', cwd: 'C:\\work' });
  assert.equal(local.path, 'C:\\work\\资料/a #%.txt');
  assert.equal(api.parseFileAddress(local.address).path, 'C:/work/资料/a #%.txt');
  assert.equal(api.resolveTab(relativeTab, { sessionId: 'other', cwd: '/work' }), undefined);
  assert.equal(api.resolveTab(relativeTab, { sessionId: 'a:b', cwd: '/work', hostId: 'remote' }), undefined);
  assert.equal(api.resolveFilePath('/turn', './file.md'), '/turn/file.md');
  assert.equal(api.resolveFilePath('/turn', '/elsewhere/x'), '/elsewhere/x');
  assert.equal(api.resolveFilePath('C:\\work', '\\\\server\\share\\x'), '\\\\server\\share\\x');
  assert.equal(api.resolveFilePath(undefined, 'file.md'), undefined);
  const address = api.fileAddressFor('a:b', '/path/a #%.txt', 'host+1 & 2');
  const remote = api.parseFileAddress(address + '#line-3');
  assert.deepEqual({ ...remote }, { sessionId: 'a:b', path: '/path/a #%.txt', hostId: 'host+1 & 2' });
  assert.deepEqual({ ...await api.readWorkspaceFile(remote, 'read', {}) }, { path: remote.path, hostId: remote.hostId });
  assert.equal(api.parseFileAddress('dsh-resource://file/session/s/a?host=%FF'), undefined);
  await assert.rejects(api.readWorkspaceFile(relativeTab, 'read', {}));
  await assert.rejects(client({ files: {}, locations: false }).readWorkspaceFile(remote, 'read', {}));
});

test('an RPC error is never retried on another host or with another signature', async () => {
  let calls = 0;
  const api = client({ locations: true, files: { read() { calls++; throw new Error('not authorized'); } } });
  await assert.rejects(api.readWorkspaceFile({ sessionId: 's', path: '/a', hostId: 'x' }, 'read', {}), /not authorized/);
  assert.equal(calls, 1);
});

const base = resolve('example-root'), other = resolve('example-other');
const local = (rootDir) => ({ host: { kind: 'local' }, rootDir });
const remote = { host: { kind: 'exec-host', id: 'elsewhere' }, rootDir: base };
function editRoute(scope, legacy = false) {
  let handler;
  const writes = [];
  apply({
    connection: { fetch: { register(r) { if (r.path === '/api/hanmo.edit') handler = r.fetch; } } },
    get: (name) => name !== 'workspaceFiles' ? undefined : legacy ? {} : { scopeOf: async () => scope },
    sessions: { get: () => ({ header: { cwd: base } }) },
    fs: {
      resolve: (name, opts) => resolve(opts.cwd || base, name),
      contains: (dir, file) => { const path = relative(dir, file); return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`); },
      lstat: (name) => ({ type: name.endsWith('.link') ? 'symlink' : 'file' }),
      stat: () => ({ type: 'file', version: 'v1', size: 10 }),
      readText: () => 'a\r\nb', readByteRange: () => Buffer.from('\uFEFFa\r\nb\r\n'),
      writeText: (path, text, intent) => { writes.push({ path, text, intent }); return { version: 'v2' }; },
    },
  });
  const request = (path, extra = {}, write = false) => handler(new Request(
    'http://localhost/api/hanmo.edit?' + new URLSearchParams({ sessionId: 's', path, version: 'v1', ...extra }),
    write ? { method: 'POST', body: 'c\nd', headers: { 'x-dsh-edit': '1' } } : {}));
  return { request, writes };
}

test('legacy scopes and current local roots preserve text, version checks, BOM and CRLF', async () => {
  for (const [scope, legacy, path] of [[null, true, 'x'], [{ workspaceRoot: base }, false, 'x'],
    [{ roots: [remote, local(base)] }, false, 'x'], [{ roots: [local(other), local(base)] }, false, join(base, 'x')]]) {
    const { request, writes } = editRoute(scope, legacy);
    const response = await request(path);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'a\nb');
    assert.equal(response.headers.get('x-dsh-version'), 'v1');
    assert.equal((await request(path, {}, true)).status, 200);
    assert.deepEqual(writes, [{ path: join(base, 'x'), text: '\uFEFFc\r\nd', intent: { kind: 'replaceIfVersion', version: 'v1' } }]);
  }
});

test('missing, remote, ambiguous or outside scopes never fall back to the session header for edits', async () => {
  for (const [scope, path, extra, status] of [
    [undefined, 'x', {}, 404], [{ roots: [] }, 'x', {}, 403], [{ roots: [remote] }, 'x', {}, 403],
    [{ roots: [local(base), local(other)] }, 'x', {}, 409], [{ roots: [local(base)] }, '../outside', {}, 403],
    [{ roots: [local(base)] }, 'file.link', {}, 422], [{ roots: [local(base)] }, 'x', { host: 'other' }, 403],
    [{ roots: [local(base)] }, 'x', { hostId: '' }, 403],
  ]) {
    const { request, writes } = editRoute(scope);
    for (const write of [false, true]) assert.equal((await request(path, extra, write)).status, status);
    assert.equal(writes.length, 0);
  }
});
