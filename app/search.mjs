// Looks for words in every Claude conversation on this PC, newest first. Reads only; prints what it finds as it goes.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const root = process.env.WORKSTATION_RECORDS || path.join(os.homedir(), '.claude', 'projects'), words = process.argv[2].toLowerCase().split(/\s+/).filter(Boolean), t0 = Date.now(), MAX = 24
const files = []; for (const d of fs.readdirSync(root, { withFileTypes: true })) if (d.isDirectory() && !/-data-messenger$/.test(d.name)) try { for (const f of fs.readdirSync(path.join(root, d.name))) if (f.endsWith('.jsonl')) { const p = path.join(root, d.name, f), s = fs.statSync(p); files.push({ p, id: f.slice(0, -6), at: s.mtimeMs, size: s.size }) } } catch {}
files.sort((a, b) => b.at - a.at)
// the longest word, in the ways it may be written, is looked for in the raw bytes first; only lines that have it are read properly
const key = [...words].sort((a, b) => b.length - a.length)[0], cap = key[0].toUpperCase() + key.slice(1), plain = /^[\x20-\x7e]+$/.test(key) && !/["\\]/.test(key), keys = [...new Set([key, cap, key.toUpperCase()])].map(k => Buffer.from(k))
const say = o => process.stdout.write(JSON.stringify(o) + '\n'), textOf = c => typeof c === 'string' ? c : (c ?? []).filter(x => x.type === 'text').map(x => x.text).join('\n')
let found = 0, read = 0
for (const f of files) { if (found >= MAX || Date.now() - t0 > 25000) break
  const fd = fs.openSync(f.p, 'r'), STEP = 8 << 20, buf = Buffer.allocUnsafe(STEP), hits = []; let to = f.size, tail = Buffer.alloc(0), title = null, cwd = null
  try { while (to > 0 && hits.length < 3) { const from = Math.max(0, to - STEP), n = fs.readSync(fd, buf, 0, to - from, from); read += n; let b = Buffer.concat([buf.subarray(0, n), tail]); const cut = from ? b.indexOf(10) + 1 : 0; tail = from ? (cut ? Buffer.from(b.subarray(0, cut)) : Buffer.from(b)) : Buffer.alloc(0); if (from && !cut) { to = from; if (tail.length > 64 << 20) break; continue } b = b.subarray(cut); to = from
    const lines = new Set(); if (plain) for (const k of keys) { let i = b.length; while (i > 0 && lines.size < 400 && (i = b.lastIndexOf(k, i - 1)) >= 0) { const s = b.lastIndexOf(10, i) + 1; lines.add(s); i = s } } else { let s = 0; while (s < b.length) { lines.add(s); const e = b.indexOf(10, s); if (e < 0) break; s = e + 1 } }
    for (const s of [...lines].sort((a, b) => b - a)) { if (hits.length >= 3) break; let e = b.indexOf(10, s); if (e < 0) e = b.length; const line = b.toString('utf8', s, e); if (!/"type":"(user|assistant)"/.test(line)) continue; let j; try { j = JSON.parse(line) } catch { continue } if (j.isMeta || j.isSidechain || j.isCompactSummary || j.origin && j.origin.kind !== 'human') continue
      const t = textOf(j.message?.content).replace(/<(system-reminder|task-notification|command-[a-z]+|local-command-[a-z]+)[\s\S]*?<\/\1>/g, '').trim(), l = t.toLowerCase(); if (!t || !words.every(w => l.includes(w))) continue; cwd ??= j.cwd; const at = l.indexOf(key), a = Math.max(0, at - 60); hits.push({ who: j.type === 'user' ? 'You' : 'Claude', at: Date.parse(j.timestamp), text: (a ? '…' : '') + t.slice(a, at + key.length + 110).replace(/\s+/g, ' ') }) } }
    if (hits.length) { const h = Buffer.alloc(Math.min(f.size, 3 << 20)); fs.readSync(fd, h, 0, h.length, Math.max(0, f.size - h.length)); const s = h.toString('latin1'), m = [...s.matchAll(/"(?:customTitle|aiTitle)":"((?:[^"\\]|\\.)*)"/g)].at(-1); if (m) try { title = JSON.parse('"' + Buffer.from(m[1], 'latin1').toString('utf8') + '"') } catch {} found++; say({ rows: [{ session: f.id, cwd, at: f.at, title, hits }] }) }
  } finally { fs.closeSync(fd) } }
say({ done: { files: files.length, mb: Math.round(read / 2 ** 20), ms: Date.now() - t0 } })
