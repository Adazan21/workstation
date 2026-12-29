// A small read-only SQLite reader with no packages: just enough to read a copy of Chrome's or Brave's History file (import.mjs).
// sqlite(buf) takes the whole file as a Buffer and gives tables() (the rowid tables: name, root page, CREATE sql), columns(name) (their column
// names, in order) and rows(name) (yields each row as an array: null, Number, string or Buffer, with the rowid put in an INTEGER PRIMARY KEY
// column). Index b-trees and WITHOUT ROWID tables are skipped. It reads the main file only (a WAL beside it is ignored) and never writes.
// RULES: a damaged or cut-short file throws a clear Error, never hangs: each page is visited at most once, and an overflow chain can be no
// longer than the file has pages.

const bad = why => Object.assign(Error(`The SQLite file is damaged or cut short: ${why}.`), { damaged: true })
const SIZE = [0, 1, 2, 3, 4, 6, 8, 8, 0, 0]
const unq = s => /^["'`[]/.test(s) ? (s[0] === '[' ? s.slice(1, -1) : s.slice(1, -1).split(s[0] + s[0]).join(s[0])) : s

/* a CREATE TABLE statement: its column names, which one is the rowid (an INTEGER PRIMARY KEY), and whether it is WITHOUT ROWID */
function shape(sql) {
  const s = String(sql ?? ''), a = s.indexOf('('), parts = []; if (a < 0) return { cols: [], key: -1, rowid: true }
  let depth = 0, q = null, cur = '', i = a + 1
  for (; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === q) q = null } else if (c === '"' || c === "'" || c === '`') q = c; else if (c === '[') q = ']'
    else if (c === '(') depth++; else if (c === ')') { if (!depth) break; depth-- } else if (c === ',' && !depth) { parts.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  parts.push(cur.trim())
  const cols = [], ints = []; let key = -1, pk = null
  for (const d of parts) {
    if (/^(CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN)\b/i.test(d)) { const k = /PRIMARY\s+KEY\s*\(\s*("(?:[^"]|"")*"|`[^`]*`|\[[^\]]*\]|[^\s,()]+)\s*(?:ASC|DESC)?\s*\)/i.exec(d); if (k) pk = unq(k[1]); continue }
    const m = /^("(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|'(?:[^']|'')*'|[^\s(]+)\s*([\s\S]*)$/.exec(d); if (!m) continue
    const int = /^INTEGER(\s+(CONSTRAINT|PRIMARY|NOT|NULL|UNIQUE|CHECK|DEFAULT|COLLATE|REFERENCES|GENERATED|AS)\b|\s*$)/i.test(m[2])
    cols.push(unq(m[1])); ints.push(int); if (int && /\bPRIMARY\s+KEY\b(?!\s+DESC)/i.test(m[2])) key = cols.length - 1
  }
  if (key < 0 && pk != null) { const j = cols.findIndex(c => c.toLowerCase() === pk.toLowerCase()); if (ints[j]) key = j }
  return { cols, key, rowid: !/\bWITHOUT\s+ROWID\b/i.test(s.slice(i + 1)) }
}

export function sqlite(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf ?? [])
  if (buf.length < 100 || buf.toString('latin1', 0, 16) !== 'SQLite format 3\0') throw Error('That is not an SQLite file.')
  const pageSize = buf.readUInt16BE(16) === 1 ? 65536 : buf.readUInt16BE(16), U = pageSize - buf[20], enc = buf.readUInt32BE(56) || 1
  if (pageSize < 512 || pageSize & (pageSize - 1) || U < 480) throw bad('the page size is wrong')
  if (buf[19] > 2) throw bad('it is a newer kind of SQLite file')
  const fits = Math.floor(buf.length / pageSize), said = buf.readUInt32BE(28), valid = said > 0 && buf.readUInt32BE(92) === buf.readUInt32BE(24)
  if (valid && said > fits) throw bad(`only ${fits} of its ${said} pages are there`)
  const pages = valid ? said : fits
  const text = enc === 1 ? b => b.toString('utf8') : enc === 2 ? b => b.toString('utf16le') : enc === 3 ? b => Buffer.from(b.subarray(0, b.length & ~1)).swap16().toString('utf16le') : null
  if (!text) throw bad('the text encoding is unknown')
  const page = n => { if (!Number.isInteger(n) || n < 1 || n > pages) throw bad(`page ${n} is missing`); return (n - 1) * pageSize }

  const varint = (b, p) => {
    let v = 0
    for (let i = 0; i < 8; i++) { const x = b[p + i]; if (x === undefined) throw bad('a number runs off the end'); v = v * 128 + (x & 127); if (x < 128) return [v, p + i + 1] }
    if (b[p + 8] === undefined) throw bad('a number runs off the end')
    let big = 0n; for (let i = 0; i < 8; i++) big = big << 7n | BigInt(b[p + i] & 127)
    return [Number(BigInt.asIntN(64, big << 8n | BigInt(b[p + 8]))), p + 9]
  }
  /* a table leaf cell's payload of P bytes starting at o, followed along its overflow pages if it does not fit on the page */
  const payload = (o, P) => {
    const X = U - 35; if (P <= X) { if (o + P > buf.length) throw bad('a row runs off the end'); return buf.subarray(o, o + P) }
    if (P > pages * U) throw bad('a row is bigger than the whole file')
    const M = Math.floor((U - 12) * 32 / 255) - 23, K = M + (P - M) % (U - 4), L = K <= X ? K : M, parts = [buf.subarray(o, o + L)]
    let got = L, next = buf.readUInt32BE(o + L); const been = new Set()
    while (got < P) {
      if (been.has(next) || been.size >= pages) throw bad('an overflow chain goes round in a loop'); been.add(next)
      const q = page(next), n = Math.min(P - got, U - 4); parts.push(buf.subarray(q + 4, q + 4 + n)); got += n; next = buf.readUInt32BE(q)
    }
    return Buffer.concat(parts, P)
  }
  const record = b => {
    const [hl, h0] = varint(b, 0); if (hl < h0 || hl > b.length) throw bad('a row header is broken')
    const out = []; let p = h0, d = hl
    while (p < hl) {
      const [t, q] = varint(b, p); p = q
      if (t === 10 || t === 11) throw bad('a row has an unknown value type')
      const n = t < 12 ? SIZE[t] : Math.floor((t - 12) / 2); if (d + n > b.length) throw bad('a row runs past its end')
      out.push(t === 0 ? null : t === 1 ? b.readInt8(d) : t === 2 ? b.readInt16BE(d) : t === 3 ? b.readIntBE(d, 3) : t === 4 ? b.readInt32BE(d) : t === 5 ? b.readIntBE(d, 6)
        : t === 6 ? Number(b.readBigInt64BE(d)) : t === 7 ? b.readDoubleBE(d) : t === 8 ? 0 : t === 9 ? 1 : t & 1 ? text(b.subarray(d, d + n)) : Buffer.from(b.subarray(d, d + n)))
      d += n
    }
    return out
  }
  /* a table b-tree from its root, in rowid order: yields [rowid, payload] */
  function* walk(root) {
    const seen = new Set(), todo = [root]
    while (todo.length) {
      const n = todo.pop(); if (seen.has(n)) throw bad(`page ${n} is used twice`); seen.add(n)
      const o = page(n), h = o + (n === 1 ? 100 : 0), type = buf[h], cells = buf.readUInt16BE(h + 3)
      if (type !== 13 && type !== 5) throw bad(`page ${n} is not part of a table`)
      const first = h + (type === 5 ? 12 : 8); if (first + 2 * cells > o + U) throw bad(`page ${n} has too many cells`)
      const at = i => { const c = buf.readUInt16BE(first + 2 * i); if (c < first - o || c >= U) throw bad(`a cell on page ${n} is out of place`); return o + c }
      if (type === 13) for (let i = 0; i < cells; i++) { const [P, a] = varint(buf, at(i)), [id, b] = varint(buf, a); yield [id, payload(b, P)] }
      else { todo.push(buf.readUInt32BE(h + 8)); for (let i = cells - 1; i >= 0; i--) todo.push(buf.readUInt32BE(at(i))) }
    }
  }
  const sure = f => { try { return f() } catch (e) { throw e.damaged ? e : bad(e.message) } }

  let schema = null
  const all = () => schema ??= sure(() => [...walk(1)].map(([, p]) => record(p)))
    .filter(([type, name, , root, sql]) => type === 'table' && typeof name === 'string' && Number.isInteger(root) && root > 0)
    .map(([, name, , root, sql]) => ({ name, root, sql: typeof sql === 'string' ? sql : '', ...shape(sql) })).filter(t => t.rowid)
  const find = name => { const t = all().find(t => t.name === name) ?? all().find(t => t.name.toLowerCase() === String(name).toLowerCase()); if (!t) throw Error(`There is no table called ${name}.`); return t }

  return {
    pageSize,
    tables: () => all().map(({ name, root, sql }) => ({ name, root, sql })),
    columns: name => [...find(name).cols],
    *rows(name) {
      const { root, cols, key } = find(name)
      try { for (const [id, p] of walk(root)) { const r = record(p); while (r.length < cols.length) r.push(null); if (key >= 0 && r[key] === null) r[key] = id; yield r } }
      catch (e) { throw e.damaged ? e : bad(e.message) }
    },
  }
}
