// Review changes: what a chat changed in its folder as real diffs, line comments that go to Claude as one message, and taking back one part at a time.
// In a git folder it is the working tree against HEAD, new files too. Elsewhere it is the chat's own record of its edits (Claude Code's transcript) against each file as it is now.
// It reads, and it changes only files inside the chat's folder: `git apply` of one part, one exact text swap, or putting a file back on Undo.
// Git runs from a list of words, never through a shell, and only to read or to `git apply` to the working tree: it never commits, resets, checks out, stashes or cleans.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'

const WIN = process.platform === 'win32', low = p => WIN ? p.toLowerCase() : p
export const CAP = { bytes: 1.5e6, lines: 4000, total: 30000, files: 400, quote: 300, notes: 60, undo: 12e3 }
const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904' /* git's empty tree: a folder with no commit yet is compared with nothing */
const EDITS = /^(Edit|Write|MultiEdit)$/, sha = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16)

// ---- git: read commands and `git apply` to the working tree, nothing else
const SAFE = /^(rev-parse|diff|ls-files|apply)$/, CFG = ['-c', 'core.quotepath=off', '-c', 'color.ui=never', '-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false', '-c', 'diff.relative=false', '-c', 'core.pager=cat']
const gitEnv = () => { const e = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' }; for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_EXTERNAL_DIFF', 'GIT_PAGER', 'GIT_CONFIG_PARAMETERS']) delete e[k]; return e }
export function git(cwd, args, input) {
  if (!SAFE.test(args[0]) || args[0] === 'apply' && args.some(a => /^--(index|cached|3way)$|^-3$/.test(a))) return Promise.reject(Error('git ' + args.join(' ') + ' is not allowed here'))
  return new Promise(ok => { const p = execFile('git', [...CFG, ...args], { cwd, env: gitEnv(), windowsHide: true, maxBuffer: 256 << 20, timeout: 30e3, encoding: 'utf8' }, (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, out: out ?? '', err: String(err ?? '') })); if (input != null) { p.stdin.on('error', () => {}); p.stdin.end(input) } })
}
async function repo(cwd) { const r = await git(cwd, ['rev-parse', '--show-toplevel']); if (r.code || !r.out.trim()) return null; const h = await git(cwd, ['rev-parse', '--verify', '-q', 'HEAD^{commit}']); return { root: path.resolve(r.out.trim()), base: h.code ? EMPTY : 'HEAD' } }

// ---- only inside the chat's folder: the real place, after links and junctions, must be under the folder's real place
const real = p => { try { return fs.realpathSync.native(p) } catch { return null } }, there = p => { try { fs.lstatSync(p); return true } catch { return false } }
const walkUp = p => { let q = path.resolve(p), rest = []; while (!there(q)) { const up = path.dirname(q); if (up === q) return null; rest.unshift(path.basename(q)); q = up } return [q, rest] }
export function inside(dir, p) {
  const d = real(dir), w = d && p ? walkUp(path.resolve(dir, String(p))) : null, r = w && real(w[0]); if (!r) return false
  return low(path.join(r, ...w[1])).startsWith(low(d).replace(/[\\/]+$/, '') + path.sep)
}
const realish = p => { const w = walkUp(p), r = w && real(w[0]); return r ? path.join(r, ...w[1]) : path.resolve(p) } /* the same file however it is written: short 8.3 names, case, links */
const isDir = d => { try { return fs.statSync(d).isDirectory() } catch { return false } }, statOf = p => { try { return fs.statSync(p) } catch { return null } }
const readBuf = p => { try { return fs.readFileSync(p) } catch { return null } }
const same = (a, b) => a === b || !!a && !!b && a.equals(b)
const textOf = b => b && !b.subarray(0, 8000).includes(0) ? b.toString('utf8') : null
const linesOf = t => { const l = String(t).replace(/\r\n/g, '\n').split('\n'); if (l.at(-1) === '') l.pop(); return l }
const lf = s => String(s ?? '').replace(/\r\n/g, '\n')

// ---- a unified diff, as git writes it, into files and parts ("hunks")
const unq = s => { if (!s.startsWith('"')) return s; const b = []; for (let i = 1; i < s.length - 1; i++) { const c = s[i]; if (c !== '\\') { b.push(...Buffer.from(c)); continue } const n = s[++i]; if (/[0-7]/.test(n)) { b.push(parseInt(s.slice(i, i + 3), 8)); i += 2 } else b.push(({ n: 10, t: 9, r: 13, '"': 34, '\\': 92, a: 7, b: 8, f: 12, v: 11 })[n] ?? n.charCodeAt(0)) } return Buffer.from(b).toString('utf8') }
const nameIn = s => unq(s.replace(/\t$/, '')).replace(/^[ab]\//, '')
const fromGitLine = l => { const s = l.slice(11); return s.startsWith('"') ? nameIn(s.slice(0, s.indexOf('" ', 1) + 1)) : s.slice(2, 2 + (s.length - 5) / 2) }
export function parse(text) {
  const files = []; let f = null, h = null
  for (const l of text.split('\n')) {
    if (l.startsWith('diff --git ')) { f = { path: fromGitLine(l), head: [l], hunks: [] }; files.push(f); h = null; continue }
    if (!f) continue
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l); if (m) { h = { head: l, a: +m[1], an: m[2] == null ? 1 : +m[2], b: +m[3], bn: m[4] == null ? 1 : +m[4], raw: [] }; f.hunks.push(h); continue }
    if (h) { if (/^[ +\-\\]/.test(l)) h.raw.push(l); continue }
    f.head.push(l); if (/^(\+\+\+|---) /.test(l) && l.slice(4) !== '/dev/null') f.path = nameIn(l.slice(4))
    if (l.startsWith('new file mode')) f.add = true; if (l.startsWith('deleted file mode')) f.del = true; if (/^Binary files |^GIT binary patch/.test(l)) f.bin = true
  }
  return files
}
// what the screen gets for one part: [kind, old line, new line, text, no newline at the end]
function shape(key, h) { let o = h.a, n = h.b; const lines = []; for (const r of h.raw) { const k = r[0], t = r.slice(1).replace(/\r$/, ''); if (k === '\\') { const p = lines.at(-1); if (p) p[4] = 1; continue } lines.push(k === '+' ? ['+', 0, n++, t] : k === '-' ? ['-', o++, 0, t] : [' ', o++, n++, t]) }
  return { sig: sha(key + '\0' + h.raw.map(r => r.replace(/\r$/, '')).join('\n')), a: h.a, an: h.an, b: h.b, bn: h.bn, lines } }
const order = (a, b) => !!(a.bin || a.big) - !!(b.bin || b.big) || a.key.localeCompare(b.key) /* what can be read first; binary and big files last */
const count = f => (f.hunks ?? []).reduce((s, h) => { for (const l of h.lines) if (l[0] !== ' ') s[l[0] === '+' ? 0 : 1]++; return s }, [0, 0])

// ---- a line diff for folders without git (Myers): the fewest added and removed lines, with 3 lines around each change
export function diffLines(a, b, most = 3000) {
  let s = 0, ea = a.length, eb = b.length; while (s < ea && s < eb && a[s] === b[s]) s++; while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb-- }
  const A = a.slice(s, ea), B = b.slice(s, eb), n = A.length, m = B.length, mid = [], all = () => { for (let i = 0; i < n; i++) mid.push(['-', s + i, -1]); for (let j = 0; j < m; j++) mid.push(['+', -1, s + j]) }
  if (n && m) { const max = Math.min(n + m, most), V = new Int32Array(2 * max + 3), off = max + 1, trace = []; let D = -1
    for (let d = 0; d <= max && D < 0; d++) { trace.push(V.slice(off - d - 1, off + d + 2)); for (let k = -d; k <= d; k += 2) { let x = k === -d || k !== d && V[off + k - 1] < V[off + k + 1] ? V[off + k + 1] : V[off + k - 1] + 1, y = x - k; while (x < n && y < m && A[x] === B[y]) { x++; y++ } V[off + k] = x; if (x >= n && y >= m) { D = d; break } } }
    if (D < 0) all() /* too different to line up: all out, all in */
    else { let x = n, y = m; for (let d = D; d > 0; d--) { const v = trace[d], g = k => v[k + d + 1], k = x - y, pk = k === -d || k !== d && g(k - 1) < g(k + 1) ? k + 1 : k - 1, px = g(pk), py = px - pk
        while (x > px && y > py) mid.push([' ', s + --x, s + --y]); if (x === px) mid.push(['+', -1, s + --y]); else mid.push(['-', s + --x, -1]) }
      while (x > 0 && y > 0) mid.push([' ', s + --x, s + --y]); mid.reverse() } }
  else all()
  const out = []; for (let i = 0; i < s; i++) out.push([' ', i, i]); out.push(...mid); for (let i = 0; i < a.length - ea; i++) out.push([' ', ea + i, eb + i]); return out
}
export function hunksOf(key, ops, a, b, ctx = 3) {
  const out = [], ch = []; ops.forEach((o, i) => { if (o[0] !== ' ') ch.push(i) }); let i = 0
  while (i < ch.length) { const from = Math.max(0, ch[i] - ctx); let j = i; while (j + 1 < ch.length && ch[j + 1] - ch[j] <= 2 * ctx) j++; const to = Math.min(ops.length, ch[j] + ctx + 1), raw = []; let an = 0, bn = 0, oa = null, ob = null
    for (let k = from; k < to; k++) { const [t, x, y] = ops[k]; if (t !== '+') { an++; oa ??= x + 1 } if (t !== '-') { bn++; ob ??= y + 1 } raw.push(t + (t === '+' ? b[y] : a[x])) }
    const before = ops.slice(0, from); out.push(shape(key, { a: an ? oa : before.filter(o => o[0] !== '+').length, an, b: bn ? ob : before.filter(o => o[0] !== '-').length, bn, raw })); i = j + 1 }
  return out
}

// ---- Claude Code's own record of a conversation: its Edit, Write and MultiEdit calls, whether each worked, and the file as it was before the first one
function books(record) { const kept = new Map()
  return async c => { const f = record?.(c); if (!f) return []; const st = statOf(f); if (!st) return []
    let b = kept.get(f); if (!b || st.size < b.at) kept.set(f, b = { at: 0, ops: [], by: new Map(), first: new Set(), rest: '' })
    if (st.size > b.at) await (b.going ??= (async () => { const fh = await fs.promises.open(f, 'r'); try { while (b.at < st.size) { const n = Math.min(4 << 20, st.size - b.at), buf = Buffer.alloc(n); await fh.read(buf, 0, n, b.at); b.at += n; const s = b.rest + buf.toString('utf8'), cut = s.lastIndexOf('\n'); b.rest = cut < 0 ? s : s.slice(cut + 1); if (cut >= 0) for (const l of s.slice(0, cut).split('\n')) take(b, l) } } finally { await fh.close(); b.going = null } })()) /* a piece at a time, so a long record never holds up the chats */
    return b.ops.filter(o => o.ok) } }
function take(b, s) {
  if (s.includes('"tool_use"') && /"name":"(Edit|Write|MultiEdit)"/.test(s)) { let e; try { e = JSON.parse(s) } catch { return } for (const x of e.message?.content ?? []) if (x.type === 'tool_use' && EDITS.test(x.name) && x.input?.file_path) { const i = x.input, o = { id: x.id, name: x.name, file: String(i.file_path), edits: x.name === 'Edit' ? [{ old_string: i.old_string, new_string: i.new_string, replace_all: !!i.replace_all }] : x.name === 'MultiEdit' ? (i.edits ?? []).map(e => ({ old_string: e.old_string, new_string: e.new_string, replace_all: !!e.replace_all })) : [], content: x.name === 'Write' && String(i.content ?? '').length < CAP.bytes * 2 ? String(i.content ?? '') : undefined }; b.ops.push(o); b.by.set(o.id, o) } return }
  if (!s.includes('"tool_result"')) return; const ids = [...s.matchAll(/"tool_use_id":"([^"]+)"/g)].map(m => m[1]).filter(id => b.by.has(id)); if (!ids.length) return
  let e; try { e = JSON.parse(s) } catch { return } const r = e.toolUseResult && typeof e.toolUseResult === 'object' ? e.toolUseResult : null
  for (const x of Array.isArray(e.message?.content) ? e.message.content : []) { const o = x.type === 'tool_result' && b.by.get(x.tool_use_id); if (!o) continue; o.ok = !x.is_error; if (!o.ok) continue
    if (r && ids.length === 1 && typeof r.newString === 'string' && o.edits.length === 1) o.edits[0] = { old_string: r.oldString, new_string: r.newString, replace_all: !!r.replaceAll } /* what was really written, after any change made when it was allowed */
    const k = low(path.resolve(o.file)); if (!b.first.has(k)) { b.first.add(k); if (r && ids.length === 1) { if ('originalFile' in r) o.orig = r.originalFile; if (r.type === 'create') o.create = true } } }
}
// the file before the chat's first change: its record says, or the changes are taken back one by one from the file as it is now
function baseOf(list, cur) { const f = list[0]; if (typeof f.orig === 'string') return f.orig; if (f.create || f.name === 'Write' && f.orig === null) return ''
  let t = lf(cur); for (const o of [...list].reverse()) { if (o.name === 'Write') return null; for (const e of [...o.edits].reverse()) { const n = lf(e.new_string), d = lf(e.old_string); if (!n || e.replace_all || t.split(n).length !== 2) return null; t = t.replace(n, () => d) } } return t }

// ---- the message the comments make: one, with file:line, the line itself and what you said, then what you took back
export function compose(notes = [], undone = []) {
  const out = [], q = t => '> ' + (String(t ?? '').replace(/\s+$/, '').slice(0, CAP.quote) || '(an empty line)'), l = [...notes].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line).slice(0, CAP.notes)
  if (l.length) { out.push(l.length === 1 ? 'A comment on your changes:' : `${l.length} comments on your changes:`); for (const n of l) out.push('', n.side === '-' ? `${n.file} (a line you removed${n.line ? ', was line ' + n.line : ''})` : n.line ? `${n.file}:${n.line}` : n.file, q(n.quote), String(n.text ?? '').trim()) }
  if (undone.length) { if (out.length) out.push(''); out.push(undone.length === 1 ? 'I rejected one of your changes, so the file no longer has it:' : `I rejected ${undone.length} of your changes, so the files no longer have them:`)
    for (const u of undone) { const c = u.lines.filter(x => x[0] !== ' '); out.push('', `${u.file}:${u.line}`, '```diff', ...c.slice(0, 40).map(x => x[0] + x[1].slice(0, CAP.quote)), ...(c.length > 40 ? [`… and ${c.length - 40} more lines`] : []), '```') } }
  return out.join('\n')
}

export function reviewer({ chats, say, toast = () => {}, load, store, send, record, now = () => Date.now() }) {
  const ops = books(record), undos = new Map(), rel = (cwd, p) => path.relative(realish(cwd), realish(p)) || path.basename(p)
  let state = load?.('review.json', {}) ?? {}; for (const [k, v] of Object.entries(state)) if (!v?.at || now() - v.at > 60 * 864e5) delete state[k]
  const mine = id => state[id] ??= { notes: [], undone: [], ok: [], at: now() }, keep = id => { if (state[id]) state[id].at = now(); store?.('review.json', state) }
  const tellNotes = id => { const s = mine(id); say({ t: 'review.notes', id, notes: s.notes, undone: s.undone.map(u => ({ key: u.key, file: u.file, line: u.line, token: u.token })), ok: s.ok }) }
  // which files this chat changed: its finished edit steps, and its record (the screen keeps only the newest steps)
  async function touched(c) { const m = new Map(), add = f => { const p = realish(path.resolve(c.cwd, f)); m.set(low(p), p) }; for (const i of c.items ?? []) if (i.k === 'tool' && i.file && i.state === 'ok') add(i.file); const l = await ops(c); for (const o of l) add(o.file); return { m, l } }

  // ---- everything to show for one chat, or for one file of it (only)
  async function scan(c, { all, only } = {}) {
    const cwd = c?.cwd; if (!cwd || !isDir(cwd)) return { why: 'That conversation’s folder is not there any more.', files: [] }
    const r = await repo(cwd), t = await touched(c), ok = new Set(mine(c.id).ok), out = r ? await gitScan(c, r, t, all, only) : plainScan(c, t, only)
    for (const f of out.files) for (const h of f.hunks ?? []) if (ok.has(h.sig)) h.ok = 1
    out.git = !!r; out.all = !!(r && all); out.sig = sha(JSON.stringify(out.files)); return out
  }
  async function gitScan(c, r, t, all, only) {
    const cwd = c.cwd, spec = only ? [':(top,literal)' + only] : ['.'], files = [], want = p => { const a = path.join(r.root, p); return inside(cwd, a) && (all || only || t.m.has(low(realish(a)))) }
    const ns = await git(cwd, ['diff', '--numstat', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', r.base, '--', ...spec]); if (ns.code) return { why: 'Git could not read the changes here: ' + ns.err.trim().split('\n')[0], files }
    for (const e of ns.out.split('\0')) { const m = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(e); if (m && want(m[3])) files.push({ key: m[3], plus: +m[1] || 0, minus: +m[2] || 0, bin: m[1] === '-' ? 1 : undefined, st: 'M' }) }
    const un = await git(cwd, ['ls-files', '--others', '--exclude-standard', '--full-name', '-z', '--', ...spec]); for (const p of un.code ? [] : un.out.split('\0').filter(Boolean)) if (want(p) && !files.some(f => f.key === p)) files.push({ key: p, plus: 0, minus: 0, st: 'U' })
    files.sort(order); const more = Math.max(0, files.length - CAP.files); files.length = Math.min(files.length, CAP.files)
    let total = 0; const fetch = []
    for (const f of files) { const abs = path.join(r.root, f.key), st = statOf(abs); f.abs = abs; f.rel = rel(cwd, abs); if (!st && f.st === 'M') f.st = 'D'
      if (f.st === 'U') { if (st && st.size > CAP.bytes) { f.big = 1; continue } const b = readBuf(abs), tx = textOf(b); if (b && tx == null) { f.bin = 1; continue } const l = linesOf(tx ?? ''); f.plus = f.len = l.length
        if (l.length > CAP.lines) f.big = 1; else if (!only && total + l.length > CAP.total) f.later = 1; else { total += l.length; f.hunks = l.length ? [shape(f.key, { a: 0, an: 0, b: 1, bn: l.length, raw: l.map(x => '+' + x) })] : []; if (!l.length) f.note = 'An empty new file.' } continue }
      if (f.bin) continue; if (st && st.size > CAP.bytes || f.plus + f.minus > CAP.lines) { f.big = 1; continue } if (!only && total + f.plus + f.minus > CAP.total) { f.later = 1; continue } total += f.plus + f.minus; fetch.push(f) }
    if (fetch.length) { const d = await git(cwd, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '-U3', '--src-prefix=a/', '--dst-prefix=b/', r.base, '--', ...(fetch.length > 120 ? spec : fetch.map(f => ':(top,literal)' + f.key))]), got = new Map(parse(d.out).map(p => [p.path, p]))
      for (const f of fetch) { const p = got.get(f.key); if (!p) { f.note = 'No change git can show.'; continue } if (p.bin) { f.bin = 1; continue } if (p.add) f.st = 'A'; if (p.del) f.st = 'D'; f.hunks = p.hunks.map(h => shape(f.key, h)); if (!f.hunks.length) f.note = 'Only its file mode changed.'
        if (f.st !== 'D') { const tx = textOf(readBuf(f.abs)); if (tx != null) f.len = linesOf(tx).length } } }
    return { files: files.map(({ abs, ...f }) => f).sort(order), more }
  }
  function plainScan(c, t, only) {
    const cwd = c.cwd, files = [], by = new Map(); let total = 0, away = 0
    for (const o of t.l) { const k = low(realish(path.resolve(cwd, o.file))); (by.get(k) ?? by.set(k, []).get(k)).push(o) }
    for (const [k, abs] of t.m) { if (!inside(cwd, abs)) { away++; continue } const key = rel(cwd, abs).split(path.sep).join('/'); if (only && key !== only) continue
      const f = { key, rel: rel(cwd, abs), st: 'M', plus: 0, minus: 0 }, list = by.get(k); files.push(f)
      if (!list?.length) { f.note = 'There is no record of this edit here, so it cannot be shown.'; continue }
      const st = statOf(abs); if (st && st.size > CAP.bytes) { f.big = 1; continue } const cur = st ? textOf(readBuf(abs)) : ''; if (cur == null) { f.bin = 1; continue } if (!st) f.st = 'D'
      const now = linesOf(cur), base = baseOf(list, cur); if (st) f.len = now.length
      if (base == null) { f.hunks = loose(key, list, now, cur); f.loose = 1; f.note = 'What the file held before is not on record, so each of Claude’s edits is shown on its own.' }
      else { const was = linesOf(base); if (was.length > CAP.lines * 4 || now.length > CAP.lines * 4) { f.big = 1; continue } f.hunks = hunksOf(key, diffLines(was, now), was, now); if (base === '' && st) f.st = 'A'; if (!f.hunks.length) f.note = 'It is back as it was before.' }
      const [p, m] = count(f); f.plus = p; f.minus = m; if (!only && total + p + m > CAP.total) { f.later = 1; delete f.hunks } else total += p + m }
    files.sort(order); return { files, away }
  }
  // without a known start: each edit on its own, found in the file as it is now if it is still there
  function loose(key, list, now, cur) { const out = [], flat = lf(cur)
    for (const o of list) for (const e of o.name === 'Write' ? [{ old_string: '', new_string: o.content ?? '' }] : o.edits) {
      const ns = lf(e.new_string), d = linesOf(lf(e.old_string)), n = linesOf(ns), k = ns ? flat.split(ns).length - 1 : 0, b = k === 1 ? flat.slice(0, flat.indexOf(ns)).split('\n').length : 0; let y = b
      const h = shape(key, { a: 0, an: d.length, b, bn: n.length, raw: [...d.map(x => '-' + x), ...n.map(x => '+' + x)] }); h.lines = h.lines.map(l => l[0] === '+' ? ['+', 0, b ? y++ : 0, l[3]] : ['-', 0, 0, l[3]]); h.loose = 1
      if (!k) h.gone = 1; if (o.name === 'Write') h.fixed = 1; out.push(h) }
    return out.slice(-80) }
  const findAll = (L, n) => { const out = []; for (let i = 0; i + n.length <= L.length; i++) { let j = 0; while (j < n.length && L[i + j] === n[j]) j++; if (j === n.length) out.push(i) } return out }

  // ---- taking back one part
  async function reject({ id, key, sig }) {
    const c = chats.get(id), fail = why => { say({ t: 'review.done', id, key, sig, ok: false, why }); return false }; if (!c) return fail('That conversation is gone.')
    const r = c.cwd && isDir(c.cwd) ? await repo(c.cwd) : null, abs = path.resolve(r ? r.root : c.cwd ?? '.', String(key ?? '')); if (!key || !inside(c.cwd, abs)) return fail('That file is outside this conversation’s folder, so it was left alone.')
    const one = (await scan(c, { only: key })).files[0], h = one?.hunks?.find(h => h.sig === sig); if (!h) return fail('That part changed since you looked. Have another look.')
    if (h.gone) return fail('That edit is not in the file any more, so there is nothing to take back.'); if (h.fixed) return fail('What was in the file before Claude wrote it is not on record, so it cannot be taken back here.')
    const before = readBuf(abs); let after
    if (r && one.st === 'U') { if (!before) return fail('That file is not there any more.'); fs.rmSync(abs); after = null } /* a new file Claude made: the whole of it is this one part */
    else if (r) { const d = await git(c.cwd, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '-U3', '--src-prefix=a/', '--dst-prefix=b/', r.base, '--', ':(top,literal)' + key]), p = parse(d.out)[0], gh = p?.hunks.find(x => shape(key, x).sig === sig); if (!gh) return fail('That part changed since you looked. Have another look.')
      const a = await git(c.cwd, ['apply', '-R', '--recount', '--whitespace=nowarn', '-'], [...p.head, gh.head, ...gh.raw].join('\n') + '\n'); after = readBuf(abs)
      if (a.code || same(before, after)) { const w = a.err.split('\n').map(l => l.trim()).find(l => l && !/^warning:/.test(l))?.replace(/^error:\s*/, ''); return fail('Git could not take that part back' + (w ? ': ' + w : '') + '. Nothing was changed.') }
      if (before && after && !before.includes('\r\n') && after.includes('\r\n')) { after = Buffer.from(after.toString('utf8').replace(/\r\n/g, '\n')); fs.writeFileSync(abs, after) } } /* git would give every line Windows endings; the file keeps its own */
    else { const w = swap(abs, before, h, one); if (typeof w === 'string') return fail(w); after = w }
    const token = crypto.randomUUID(), s = mine(id); undos.set(token, { id, abs, before, after, until: now() + CAP.undo }); setTimeout(() => undos.delete(token), CAP.undo + 1000).unref?.()
    s.undone.push({ key, file: one.rel, line: h.b || h.a, lines: h.lines.map(l => [l[0], l[3]]), token }); s.undone = s.undone.slice(-30); keep(id)
    say({ t: 'review.done', id, key, sig, ok: true, token, file: one.rel }); tellNotes(id); return true
  }
  // no git: the part's new text must be in the file exactly once, and it is swapped back for the old
  function swap(abs, before, h, f) {
    const od = h.lines.filter(l => l[0] !== '+').map(l => l[3])
    if (before == null && f.st === 'D' && !h.loose && !h.lines.some(l => l[0] !== '-')) { const out = Buffer.from(od.map(t => t + '\n').join('')); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, out); return out } /* the file went: it comes back */
    const cur = textOf(before); if (cur == null) return 'That file is not there any more, or it is not text.'; const eol = cur.includes('\r\n') ? '\r\n' : '\n'
    if (h.loose) { const nw = h.lines.filter(l => l[0] === '+').map(l => l[3]).join(eol), old = h.lines.filter(l => l[0] === '-').map(l => l[3]).join(eol); if (!nw) return 'That edit only removed text, so there is nothing exact to find. It was left alone.'; const k = cur.split(nw).length - 1; if (k !== 1) return k ? 'That text appears more than once in the file, so it was left alone.' : 'That text is not in the file any more.'; const out = Buffer.from(cur.replace(nw, () => old)); fs.writeFileSync(abs, out); return out }
    const units = cur.match(/[^\n]*\n|[^\n]+$/g) ?? [], body = units.map(u => u.replace(/\r?\n$/, '')), nw = h.lines.filter(l => l[0] !== '-').map(l => l[3])
    if (!nw.length) return 'That part cannot be found exactly, so it was left alone.'
    const at = findAll(body, nw); if (at.length !== 1) return at.length ? 'That text appears more than once in the file, so it was left alone.' : 'That part is not in the file any more.'
    const i = at[0], end = i + nw.length === units.length && !units.at(-1).endsWith('\n'), text = units.slice(0, i).join('') + od.map((t, j) => t + (end && j === od.length - 1 ? '' : eol)).join('') + units.slice(i + nw.length).join('')
    if (!text && f.st === 'A') { fs.rmSync(abs); return null } /* a file Claude made, taken back whole */
    const out = Buffer.from(text); fs.writeFileSync(abs, out); return out
  }
  // Undo: the file goes back exactly as it was, if nothing changed it since
  function undo({ id, token }) {
    const u = undos.get(token), c = chats.get(id), s = mine(id), no = why => say({ t: 'review.done', id, undo: true, ok: false, why })
    if (!u || u.id !== id || now() > u.until) return no('It is too late to undo that.'); if (!c || !inside(c.cwd, u.abs)) return no('That file is outside this conversation’s folder, so it was left alone.')
    if (!same(readBuf(u.abs), u.after)) return no('That file changed since, so it was left as it is.')
    if (u.before == null) fs.rmSync(u.abs, { force: true }); else { fs.mkdirSync(path.dirname(u.abs), { recursive: true }); fs.writeFileSync(u.abs, u.before) }
    undos.delete(token); s.undone = s.undone.filter(x => x.token !== token); keep(id); say({ t: 'review.done', id, undo: true, ok: true }); tellNotes(id)
  }
  // more of the file between two parts, as it is now
  async function lines({ id, key, from, to }) { const c = chats.get(id); if (!c || typeof key !== 'string' || !isDir(c.cwd)) return; const g = await repo(c.cwd), abs = path.resolve(g ? g.root : c.cwd, key)
    if (!inside(c.cwd, abs)) return say({ t: 'review.lines', id, key, from, lines: null, why: 'That file is outside this conversation’s folder.' })
    const st = statOf(abs), tx = st && st.size <= CAP.bytes ? textOf(readBuf(abs)) : null, a = Math.max(1, +from || 1), l = tx == null ? [] : linesOf(tx); say({ t: 'review.lines', id, key, from: a, lines: l.slice(a - 1, Math.min(l.length, Math.max(a, +to || a), a + 1999)) }) }

  // a quick look first (which files differ, their sizes and times), so asking every few seconds costs almost nothing while nothing changes
  const last = new Map()
  async function print(c, all) { if (!c.cwd || !isDir(c.cwd)) return 'gone'; const r = await repo(c.cwd), t = await touched(c), f = record?.(c), names = [...t.m.values()]
    if (r) for (const a of await Promise.all([git(c.cwd, ['diff', '--name-only', '-z', '--no-renames', r.base, '--', '.']), git(c.cwd, ['ls-files', '--others', '--exclude-standard', '--full-name', '-z', '--', '.'])])) names.push(...a.out.split('\0').filter(Boolean).map(p => path.join(r.root, p)))
    return sha(JSON.stringify([!!all, mine(c.id).ok.join(), f && statOf(f)?.size, [...new Set(names)].sort().map(p => { const s = statOf(p); return [p, s?.size, s?.mtimeMs] })])) }
  const act = {
    'review.open': async ({ id, all, sig }) => { const c = chats.get(id); if (!c) return; const fp = await print(c, all), l = last.get(id); if (sig && l?.fp === fp && l.sig === sig) return say({ t: 'review', id, same: true })
      const r = await scan(c, { all }); last.set(id, { fp, sig: r.sig }); if (sig && r.sig === sig) return say({ t: 'review', id, same: true }); say({ t: 'review', id, cwd: c.cwd, ...r }); tellNotes(id) },
    'review.file': async ({ id, key }) => { const c = chats.get(id); if (!c || typeof key !== 'string') return; say({ t: 'review.file', id, file: (await scan(c, { only: key })).files[0] ?? null }) },
    'review.lines': lines,
    'review.note': ({ id, note }) => { if (!chats.get(id) || !note) return; const s = mine(id), k = typeof note.key === 'string' ? note.key : crypto.randomUUID(), i = s.notes.findIndex(n => n.key === k), text = String(note.text ?? '').trim().slice(0, 4000)
      if (!text) { if (i >= 0) s.notes.splice(i, 1) } else { const o = { ...s.notes[i], ...note }, n = { key: k, file: String(o.file ?? ''), fkey: String(o.fkey ?? ''), line: +o.line || 0, side: o.side === '-' ? '-' : o.side === '+' ? '+' : ' ', quote: String(o.quote ?? '').slice(0, 2000), text, at: now() }; if (i >= 0) s.notes[i] = n; else if (s.notes.length < CAP.notes) s.notes.push(n); else return toast('That is a lot of comments. Send these first.') }
      keep(id); tellNotes(id) },
    'review.notes': ({ id }) => { if (chats.get(id)) tellNotes(id) },
    'review.accept': ({ id, sig, on }) => { if (!chats.get(id) || typeof sig !== 'string') return; const s = mine(id); s.ok = s.ok.filter(x => x !== sig); if (on !== false) s.ok.push(sig); s.ok = s.ok.slice(-2000); keep(id); tellNotes(id) },
    'review.reject': reject, 'review.undo': undo,
    // the comments go as one message by the chat's usual way in, so it waits its turn while Claude is busy
    'review.send': ({ id }) => { const c = chats.get(id), s = mine(id), no = why => say({ t: 'review.sent', id, ok: false, why }); if (!c) return no('That conversation is gone.'); const text = compose(s.notes, s.undone); if (!text) return no('Add a comment first: click a line.')
      const had = new Set([...chats.values()].map(x => x.items?.at(-1))), busy = !!c.busy; send({ id, text }); const went = [...chats.values()].some(x => { const l = x.items?.at(-1); return l?.k === 'user' && !had.has(l) && (l.sent ?? l.text) === text })
      if (!went) return no(); s.notes = []; s.undone = []; keep(id); say({ t: 'review.sent', id, ok: true, busy }); tellNotes(id) },
  }
  return { act, scan }
}
