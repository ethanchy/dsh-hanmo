import assert from 'node:assert/strict';
import test from 'node:test';
import { groupFamilies, readFaces, scanFonts } from '../font-catalog.js';

// Build tiny metadata-only SFNT fixtures; no installed fonts or disk writes needed.
function font({ family = 'Example', style = 'Regular', weight = 400, width = 5, flags = 0, variable, base = 0 } = {}) {
  const strings = [[1, `${family} ${style}`], [2, 'Regular'], [4, `${family} ${style}`],
    [4, `示例 ${style}`, 0x804], [6, `${family}-${style}`], [16, '示例', 0x804], [16, family], [17, style]];
  const name = Buffer.alloc(6 + strings.length * 12), parts = [name];
  name.writeUInt16BE(strings.length, 2); name.writeUInt16BE(name.length, 4);
  let offset = 0;
  strings.forEach(([id, value, lang = 0x409], i) => {
    const text = Buffer.from(value, 'utf16le').swap16();
    [3, 1, lang, id, text.length, offset].forEach((v, j) => name.writeUInt16BE(v, 6 + 12 * i + 2 * j));
    parts.push(text); offset += text.length;
  });
  const os = Buffer.alloc(64);
  os.writeUInt16BE(weight, 4); os.writeUInt16BE(width, 6); os.writeUInt16BE(flags, 62);
  const tables = [['name', Buffer.concat(parts)], ['OS/2', os]];
  if (variable) {
    const axis = Buffer.alloc(36);
    axis.writeUInt16BE(16, 4); axis.writeUInt16BE(1, 8); axis.writeUInt16BE(20, 10); axis.write('wght', 16);
    variable.forEach((v, i) => axis.writeInt32BE(v * 65536, 20 + 4 * i));
    tables.push(['fvar', axis]);
  }
  const header = Buffer.alloc(12 + tables.length * 16);
  header.writeUInt32BE(0x10000); header.writeUInt16BE(tables.length, 4);
  offset = base + header.length;
  for (const [i, [tag, data]] of tables.entries()) {
    const p = 12 + i * 16;
    header.write(tag, p); header.writeUInt32BE(offset, p + 8); header.writeUInt32BE(data.length, p + 12);
    offset += data.length;
  }
  return Buffer.concat([header, ...tables.map(([, data]) => data)]);
}

const read = (bytes, file = 'test.ttf') => readFaces({
  async read(dst, start, length, position) { return { bytesRead: bytes.copy(dst, start, position, position + length) }; },
}, bytes.length, file);

test('conflicting OS/2 values: restore all distinct named weights and local names', async () => {
  const styles = ['Medium', 'Bold', 'Heavy', 'Regular', 'ExtraLight', 'Light'];
  const records = await Promise.all(styles.map((style) => read(font({ family: 'PingFang SC', style }), `${style}.ttf`)));
  const [group] = groupFamilies(records.flat());
  assert.equal(group.name, 'PingFang SC'); assert.ok(group.aliases.includes('示例'));
  assert.deepEqual(group.faces.map((f) => f.weight), [200, 300, 400, 500, 700, 900]);
  assert.ok(group.faces.every((f) => f.collision && f.file === `${f.style}.ttf`));
  assert.deepEqual(group.faces[3].local, ['PingFang SC Medium', '示例 Medium', 'PingFang SC-Medium']);
});

test('preserve numeric weights and variable axis bounds; exclude italics and other widths', async () => {
  const inputs = [{ style: 'Thin', weight: 250 }, { style: 'ExtraLight', weight: 275 },
    { flags: 1 }, { flags: 512 }, { style: 'Bold Italic' }, { style: 'Oblique' }, { width: 3 }, { style: 'Condensed' }];
  const [maple] = groupFamilies((await Promise.all(inputs.map((v) => read(font(v))))).flat());
  assert.deepEqual(maple.faces.map((f) => f.weight), [250, 275]);
  assert.ok(maple.faces.every((f) => !f.collision && !f.min));
  const [{ face }] = await read(font({ variable: [200, 350, 700] }));
  assert.deepEqual([face.min, face.weight, face.max], [200, 350, 700]);
});

test('TTC and OTC use absolute table offsets and never expose a single-face path', async () => {
  const first = font({ base: 20 }), second = font({ family: 'Second', base: 20 + first.length });
  second.write('OTTO');
  const ttc = Buffer.alloc(20); ttc.write('ttcf'); ttc.writeUInt32BE(2, 8);
  ttc.writeUInt32BE(20, 12); ttc.writeUInt32BE(20 + first.length, 16);
  const records = await read(Buffer.concat([ttc, first, second]));
  assert.deepEqual(records.map((r) => r.families[0]), ['Example', 'Second']);
  assert.ok(records.every((r) => !r.face.file));
  first.writeUInt32BE(0xffffffff, 20);
  assert.equal((await read(Buffer.concat([ttc, first, second]))).length, 1);
  ttc.writeUInt32BE(0xffffffff, 8); assert.deepEqual(await read(ttc), []);
});

test('unsupported platforms return an empty catalog', { skip: process.platform === 'win32' }, async () => {
  assert.deepEqual(await scanFonts(), []);
});
