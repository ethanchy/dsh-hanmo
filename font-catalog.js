/** Local OpenType metadata only. No font registration, system calls to other tools or glyph reads. */
import { lstat, open, opendir } from 'node:fs/promises';
import { join, parse, resolve, sep } from 'node:path';

const utf16 = new TextDecoder('utf-16be', { fatal: true });
const unique = (values) => [...new Set(values.filter(Boolean))];
const weights = new Map([
  ['thin', 100], ['extralight', 200], ['ultralight', 200], ['light', 300], ['regular', 400],
  ['normal', 400], ['medium', 500], ['semibold', 600], ['demibold', 600], ['bold', 700],
  ['extrabold', 800], ['ultrabold', 800], ['heavy', 900], ['black', 900],
  ['特细', 200], ['细体', 300], ['常规', 400], ['中等', 500], ['粗体', 700], ['特粗', 900],
]);
const styleWeight = (style) => weights.get(style.replace(/[\s_-]/g, '').toLowerCase());

// Keep English and Chinese names in preference order. Some fonts only have a
// Unicode record or names in another locale; retain a fallback for those too.
function readNames(buf) {
  const count = buf.readUInt16BE(2), start = buf.readUInt16BE(4);
  if (count > 4096 || 6 + 12 * count > start || start > buf.length) return {};
  const records = [];
  for (let i = 0; i < count; i++) {
    const p = 6 + i * 12, platform = buf.readUInt16BE(p), encoding = buf.readUInt16BE(p + 2);
    const lang = buf.readUInt16BE(p + 4), id = buf.readUInt16BE(p + 6);
    const length = buf.readUInt16BE(p + 8), offset = start + buf.readUInt16BE(p + 10);
    if (![1, 2, 4, 6, 16, 17].includes(id) || length > 512 || offset + length > buf.length) continue;
    const bytes = buf.subarray(offset, offset + length);
    let text, rank;
    if (platform === 0 || (platform === 3 && [0, 1, 10].includes(encoding))) {
      try { text = utf16.decode(bytes); } catch { continue; }
      rank = platform === 0 ? 1 : (lang & 1023) === 9 ? 0 : (lang & 1023) === 4 ? 2 : 4;
    } else if (platform === 1 && encoding === 0 && lang === 0 && bytes.every((v) => v < 128)) {
      // Legacy Mac names can point to a different style in converted Windows fonts.
      text = bytes.toString('ascii'); rank = 3;
    } else continue;
    text = text.replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim();
    // Leading-dot aliases are private Apple UI fonts. Converted copies can
    // still carry these names with a different weight than the Windows face.
    if (text && !text.startsWith('.')) records.push({ id, text, rank });
  }
  const names = {};
  for (const { id, text, rank } of records.sort((a, b) => a.rank - b.rank)) {
    const list = names[id] ??= [];
    if (list.length < 8 && (!list.length || rank < 3) && !list.includes(text)) list.push(text);
  }
  return names;
}

function axes(buf) {
  const start = buf.readUInt16BE(4), count = buf.readUInt16BE(8), stride = buf.readUInt16BE(10);
  if (count > 64 || stride < 20 || start + count * stride > buf.length) return null;
  let range = {};
  for (let i = 0; i < count; i++) {
    const p = start + i * stride, tag = buf.toString('latin1', p, p + 4);
    const def = buf.readInt32BE(p + 8) / 65536;
    if ((tag === 'wdth' && def !== 100) || ((tag === 'ital' || tag === 'slnt') && def !== 0)) return null;
    if (tag !== 'wght') continue;
    const min = Math.ceil(buf.readInt32BE(p + 4) / 65536), max = Math.floor(buf.readInt32BE(p + 12) / 65536);
    if (min >= 1 && max <= 1000 && min < max && min <= def && def <= max) range = { min, max, weight: Math.round(def) };
  }
  return range;
}

async function faceAt(read, base, file) {
  const header = await read(base, 12), count = header.readUInt16BE(4);
  if (![0x00010000, 0x4f54544f, 0x74727565].includes(header.readUInt32BE(0)) || count > 128) return;
  const directory = await read(base + 12, count * 16), tables = new Map();
  for (let p = 0; p < directory.length; p += 16) {
    // In a TTC these offsets are still relative to the beginning of the file.
    tables.set(directory.toString('latin1', p, p + 4), { offset: directory.readUInt32BE(p + 8), length: directory.readUInt32BE(p + 12) });
  }
  const table = (tag, max) => {
    const entry = tables.get(tag);
    return entry && read(entry.offset, Math.min(max, entry.length));
  };
  if (!tables.has('name')) return;
  const names = readNames(await table('name', 256 * 1024));
  const families = unique([...(names[16] || []), ...(names[1] || [])]);
  const style = names[17]?.[0] || names[2]?.[0] || 'Regular';
  const alternate = /italic|oblique|slanted|condensed|expanded|extended|narrow|斜体|斜體/i;
  if (!families.length || [style, ...(names[2] || [])].some((s) => alternate.test(s))) return;
  const os = await table('OS/2', 64), head = await table('head', 46);
  if (os?.length >= 64 && (os.readUInt16BE(62) & 0x201)) return; // italic, oblique
  if (head?.length >= 46 && (head.readUInt16BE(44) & 0x62)) return; // italic, condensed, extended
  const width = os?.length >= 8 && os.readUInt16BE(6);
  if (width && width !== 5) return;
  const variation = tables.has('fvar') ? axes(await table('fvar', 4096)) : {};
  if (!variation) return;
  const raw = os?.length >= 6 && os.readUInt16BE(4);
  const weight = raw && raw <= 1000 ? raw : styleWeight(style) || 400;
  const local = unique([...(names[4] || []), ...(names[6] || [])]);
  return { families, face: { weight, style, local, ...variation, ...(file ? { file } : {}) } };
}

/** FileHandle-like input also allows small in-memory fixture tests. */
export async function readFaces(handle, size, file) {
  let budget = 2 * 1024 * 1024;
  const read = async (position, length) => {
    if (position + length > size || (budget -= length) < 0) throw new RangeError('Invalid font table range');
    const buf = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buf, 0, length, position);
    if (bytesRead !== length) throw new RangeError('Incomplete font table');
    return buf;
  };
  const header = await read(0, 12);
  const collection = header.toString('latin1', 0, 4) === 'ttcf';
  let offsets = [0];
  if (collection) {
    const count = header.readUInt32BE(8);
    if (!count || count > 64) return [];
    const data = await read(12, count * 4);
    offsets = unique(Array.from({ length: count }, (_, i) => data.readUInt32BE(i * 4)));
  }
  const faces = [];
  for (const offset of offsets) {
    try {
      const face = await faceAt(read, offset, collection ? undefined : file);
      if (face) faces.push(face);
    } catch { /* A damaged TTC face must not hide the other families. */ }
  }
  return faces;
}

/** Group typographic families. Only repair a shared numeric weight when the
 * styles demonstrably differ. Real intermediate values (e.g. 250, 275) matter. */
export function groupFamilies(records) {
  const groups = new Map();
  for (const { families, face } of records) {
    const name = families[0], key = name.toLowerCase();
    if (!groups.has(key)) groups.set(key, { name, aliases: new Set(), faces: [] });
    const group = groups.get(key);
    for (const alias of families) if (alias.toLowerCase() !== key) group.aliases.add(alias);
    group.faces.push(face);
  }
  return [...groups.values()].map(({ name, aliases, faces }) => {
    const targets = new Map(), byWeight = new Map();
    for (const { weight, style, min } of faces) {
      if (min || !styleWeight(style)) continue;
      if (!targets.has(weight)) targets.set(weight, new Set());
      targets.get(weight).add(styleWeight(style));
    }
    for (const source of faces) {
      const face = { ...source };
      if (!face.min && targets.get(face.weight)?.size > 1 && styleWeight(face.style)) {
        face.weight = styleWeight(face.style);
        if (face.file) face.collision = true;
      }
      if (!byWeight.has(face.weight) || face.min) byWeight.set(face.weight, face);
    }
    return { name, aliases: [...aliases], faces: [...byWeight.values()].sort((a, b) => a.weight - b.weight) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

async function fontFiles(root, suffix) {
  if (!root || !/^[a-z]:[\\/]/i.test(root)) return [];
  const directory = resolve(root, suffix);
  let current = parse(directory).root;
  // Refuse symlinks and junctions even in a parent of the per-user directory.
  for (const folder of directory.slice(current.length).split(sep)) {
    current = join(current, folder);
    if (!(await lstat(current)).isDirectory()) return [];
  }
  const files = [];
  for await (const entry of await opendir(directory)) {
    if (entry.isFile() && !/[\\/:]/.test(entry.name) && /\.(?:ttf|otf|ttc|otc)$/i.test(entry.name)) files.push(join(directory, entry.name));
    if (files.length >= 4096) break;
  }
  return files.sort();
}

async function scanFile(path) {
  const stat = await lstat(path, { bigint: true });
  if (!stat.isFile() || stat.size < 12n || stat.size > 256n * 1024n * 1024n) return [];
  const handle = await open(path, 'r');
  try {
    const opened = await handle.stat({ bigint: true });
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size || opened.mtimeNs !== stat.mtimeNs) return [];
    const records = await readFaces(handle, Number(stat.size), /\.[to]tf$/i.test(path) ? path : undefined);
    for (const { face } of records) {
      if (face.file) Object.assign(face, {
        size: Number(opened.size), mtimeMs: Number(opened.mtimeMs), ino: String(opened.ino), dev: String(opened.dev),
      });
    }
    return records;
  } finally { await handle.close(); }
}

/** Return host-only metadata. The caller must never expose file paths to clients. */
export async function scanFonts() {
  if (process.platform !== 'win32') return [];
  const files = [
    ...await fontFiles(process.env.LOCALAPPDATA, 'Microsoft/Windows/Fonts').catch(() => []),
    ...await fontFiles(process.env.SystemRoot, 'Fonts').catch(() => []),
  ];
  const records = [];
  for (let i = 0; i < files.length; i += 8) {
    const chunk = await Promise.all(files.slice(i, i + 8).map((file) => scanFile(file).catch(() => [])));
    for (const faces of chunk) records.push(...faces);
  }
  return groupFamilies(records);
}
