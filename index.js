/**
 * Host half of Hanmo. The Client module (client.js) does almost all the work in
 * the browser; this half provides file editing and local Windows font metadata.
 *
 * DSH's own `workspaceFiles` Remote namespace is read-only by design (and its
 * paged read drops the file's own line endings), so editing goes through one
 * exact Fetch route on the shared, authenticated API channel, the mechanism
 * DSH's deliverables plugin uses for its own routes:
 *
 *   GET  ROUTE?sessionId=<sid>&path=<path>[&large=1]
 *        -> 200 text/plain: the whole file, LF line breaks, no BOM;
 *           its version in the `x-dsh-version` header
 *        -> 413 { code:'large', size }  above the soft limit unless large=1
 *   POST ROUTE?sessionId=<sid>&path=<path>&version=<v>   body: the new text
 *        -> { ok, version }  |  409 { ok:false, code:'stale' }
 *
 * Size: up to SOFT_BYTES a file opens for editing directly; up to HARD_BYTES
 * (DSH's own single-file read cap) after the user confirms; beyond, refused.
 * The text travels as a raw body both ways (no JSON escaping of megabytes),
 * and a save samples only the head of the old file for its conventions.
 *
 * Safety:
 * - only owner peers reach an exact route (Connection's own fence), and a write
 *   must carry `x-dsh-edit: 1`, a header a cross-site form cannot send;
 * - the path resolves against the Session's working directory and must stay
 *   inside it, as an existing regular file (no symlink, nothing created);
 * - `version` from the GET turns the write into a compare-and-set, so a file the
 *   agent changed meanwhile is refused with 409 instead of being overwritten;
 * - the file's line-ending style and UTF-8 BOM are kept on save.
 */

import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { scanFonts } from './font-catalog.js';

const ROUTE = '/api/hanmo.edit';
const SOFT_BYTES = 4 * 1024 * 1024;
const HARD_BYTES = 32 * 1024 * 1024;
const SAMPLE_BYTES = 64 * 1024;
const BOM = '\uFEFF';

const json = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const fail = (status, code, message, extra) => json(status, { ok: false, code, message, ...extra });
const mb = (n) => `${Math.round(n / 1024 / 1024)} MB`;

/** CRLF when most sampled line breaks are CRLF. */
function usesCrlf(sample) {
  const crlf = sample.split('\r\n').length - 1;
  const lf = sample.split('\n').length - 1 - crlf;
  return crlf > 0 && crlf >= lf;
}

// Use the same session scope as the native preview. Remote read access must
// never turn into permission to write a same-named file on this computer.
async function localEditRoots(ctx, sessionId, signal) {
  const files = ctx.get('workspaceFiles');
  if (!files) return [];
  if (typeof files.scopeOf === 'function') {
    const scope = await files.scopeOf(sessionId, signal);
    if (!scope) return undefined;
    if ('roots' in scope) {
      return scope.roots.filter((r) => r.host.kind === 'local' && isAbsolute(r.rootDir)).map((r) => r.rootDir);
    }
    return scope.workspaceRoot ? [scope.workspaceRoot] : []; // 0.3
  }
  // Early 0.2 builds have workspaceFiles but no scopeOf method.
  const live = ctx.sessions.get(sessionId);
  let header = live && live.header;
  if (!header) {
    const persistence = ctx.get('sessionPersistence');
    const stored = persistence ? await persistence.stat(sessionId).catch(() => undefined) : undefined;
    header = stored && stored.header;
  }
  return header ? [header.cwd || ctx.sandboxPolicy.workspaceRoot] : undefined;
}

/** The addressed workspace file, or the refusal to answer with. */
async function locate(ctx, request) {
  const query = new URL(request.url).searchParams;
  const sessionId = query.get('sessionId');
  const path = query.get('path');
  if (!sessionId || !path || path.includes('\0')) return fail(400, 'bad-request', 'sessionId and path are required');
  const { fs } = ctx;
  const signal = request.signal;
  if (query.has('host') || query.has('hostId')) return fail(403, 'remote', '只能编辑本机工作目录内的文件');
  const roots = await localEditRoots(ctx, sessionId, signal);
  if (!roots) return fail(404, 'session-not-found', '找不到这个会话');
  if (!roots.length) return fail(403, 'no-local-root', '此会话没有可编辑的本机工作目录');
  if (roots.length > 1 && !isAbsolute(path)) return fail(409, 'ambiguous', '请从文件树重新打开文件以确定工作目录');
  const workspaceRoot = roots[0];
  const target = await fs.resolve(path, { cwd: workspaceRoot, signal });
  const allowed = await Promise.all(roots.map((dir) => fs.resolve(dir, { signal })));
  if (!allowed.some((root) => fs.contains(root, target))) return fail(403, 'outside-workspace', '只能编辑工作目录内的文件');
  const entry = await fs.lstat(path, { cwd: workspaceRoot }, signal);
  if (!entry) return fail(404, 'not-found', '文件不存在');
  if (entry.type !== 'file') return fail(422, 'not-regular-file', '只能编辑普通文件（不支持目录或符号链接）');
  const info = await fs.stat(target, signal);
  if (!info || info.type !== 'file') return fail(422, 'not-regular-file', '只能编辑普通文件');
  if (info.size > HARD_BYTES) return fail(413, 'too-large', `文件超过 ${mb(HARD_BYTES)}，不支持在面板里编辑`, { size: info.size });
  return { target, info, query };
}

async function handleRead(ctx, request) {
  const at = await locate(ctx, request);
  if (at instanceof Response) return at;
  if (at.info.size > SOFT_BYTES && at.query.get('large') !== '1') {
    return fail(413, 'large', `文件有 ${mb(at.info.size)}`, { size: at.info.size, soft: SOFT_BYTES });
  }
  let raw;
  try {
    raw = await ctx.fs.readText(at.target, request.signal);
  } catch (error) {
    if (error && error.code === 'FS_NOT_TEXT') return fail(422, 'not-text', '不是 UTF-8 文本文件，无法编辑');
    throw error;
  }
  if (raw.includes('\0')) return fail(422, 'not-text', '不是 UTF-8 文本文件，无法编辑');
  let text = raw.startsWith(BOM) ? raw.slice(1) : raw;
  if (text.includes('\r')) text = text.replace(/\r\n/g, '\n');
  return new Response(text, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-dsh-version': encodeURIComponent(String(at.info.version)),
    },
  });
}

async function handleWrite(ctx, request) {
  if (request.headers.get('x-dsh-edit') !== '1') return fail(403, 'header', 'missing x-dsh-edit header');
  const at = await locate(ctx, request);
  if (at instanceof Response) return at;
  const version = at.query.get('version');
  if (!version) return fail(400, 'bad-request', 'version is required');
  const body = await request.text();
  if (Buffer.byteLength(body, 'utf8') > HARD_BYTES) return fail(413, 'too-large', `内容超过 ${mb(HARD_BYTES)}`);
  if (body.includes('\0')) return fail(422, 'not-text', '内容包含 NUL 字符');

  // keep the file's own conventions, judged from its head only: the editor
  // works in LF without a BOM
  const head = await ctx.fs.readByteRange(at.target, { offset: 0, length: SAMPLE_BYTES }, request.signal);
  const bom = head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf;
  const crlf = usesCrlf(new TextDecoder('utf-8').decode(head));
  let content = body.startsWith(BOM) ? body.slice(1) : body;
  if (content.includes('\r')) content = content.replace(/\r\n/g, '\n');
  if (crlf) content = content.replace(/\n/g, '\r\n');
  if (bom) content = BOM + content;

  try {
    const outcome = await ctx.fs.writeText(at.target, content, { kind: 'replaceIfVersion', version }, request.signal);
    return json(200, { ok: true, version: outcome.version });
  } catch (error) {
    const code = error && error.code;
    if (code === 'FS_STALE_VERSION') return fail(409, 'stale', '文件在你编辑期间已被修改');
    if (code === 'FS_NOT_FOUND') return fail(404, 'not-found', '文件已不存在');
    throw error;
  }
}

// The connection grants exact routes to authenticated owners only. Keep this
// one local as well: never enumerate a remote server's fonts for a web client.
// Only ambiguous, single-face fonts get a URL. Paths never cross the API.
async function fontIndex() {
  const files = new Map();
  const families = (await scanFonts()).map(({ name, aliases, faces }) => ({
    name, aliases, faces: faces.map((face) => {
      const { weight, style, min, max } = face;
      const info = { weight, style, min, max };
      if (faces.some((f) => f.collision)) info.local = face.local;
      if (face.collision && face.file && face.size <= HARD_BYTES) {
        info.id = randomUUID();
        files.set(info.id, face);
      }
      return info;
    }),
  }));
  return { files, families };
}

async function fontBytes(face, signal) {
  const handle = await open(face.file, 'r');
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || String(stat.ino) !== face.ino || String(stat.dev) !== face.dev
        || Number(stat.size) !== face.size || Number(stat.mtimeMs) !== face.mtimeMs) return new Response(null, { status: 409 });
    const data = Buffer.alloc(face.size);
    let pos = 0;
    while (pos < data.length) {
      signal.throwIfAborted();
      const { bytesRead } = await handle.read(data, pos, data.length - pos, pos);
      if (!bytesRead) throw new Error('Incomplete font');
      pos += bytesRead;
    }
    return new Response(data, { headers: {
      'content-type': /\.otf$/i.test(face.file) ? 'font/otf' : 'font/ttf',
      'cache-control': 'private, no-store', 'cross-origin-resource-policy': 'same-origin', 'x-content-type-options': 'nosniff',
    } });
  } finally { await handle.close(); }
}

function localFonts() {
  let catalog;
  return async (request) => {
    const h = request.headers;
    const id = new URL(request.url).searchParams.get('id');
    // Desktop validates dsh-app://app and strips Sec-Fetch-Site before relaying.
    // It may also omit Fetch Metadata for native font requests. In either case
    // binary reads require a per-activation UUID from the guarded list request.
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(h.get('host') || '')
        || (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
        || (id !== null ? (h.has('sec-fetch-dest') && h.get('sec-fetch-dest') !== 'font') : h.get('x-hanmo-fonts') !== '1')) {
      return new Response(null, { status: 403 });
    }
    try {
      // A fresh plugin activation owns one catalog and its opaque identifiers.
      if (id !== null && !catalog) return new Response(null, { status: 404 });
      const { families, files } = await (catalog ??= fontIndex().catch((e) => { catalog = null; throw e; }));
      if (id === null) return json(200, families);
      const face = files.get(id);
      return face ? await fontBytes(face, request.signal) : new Response(null, { status: 404 });
    } catch { return new Response(null, { status: request.signal.aborted ? 499 : 503 }); }
  };
}

/** All routes live only as long as the plugin. */
export const inject = ['connection', 'fs', 'sessions', 'sandboxPolicy'];

export function apply(ctx) {
  if (process.platform === 'win32' && !ctx.connection.allowsRemoteAuthorities) {
    ctx.connection.fetch.register({ path: '/api/hanmo.fonts', methods: ['GET'], requestBody: 'buffered', fetch: localFonts() });
  }
  ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: (request) => (request.method === 'POST' ? handleWrite(ctx, request) : handleRead(ctx, request)).catch((error) => {
      if (request.signal.aborted) return fail(499, 'aborted', 'request aborted');
      return fail(500, (error && error.code) || 'failed', (error && error.message) || String(error));
    }),
  });
}
