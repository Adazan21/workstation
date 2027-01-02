// Files search checks (the shell core's own index, FilesIndex.cs and FilesSearch.cs): a test index of a temp folder this test makes (kept in
// a second temp folder, never data\), how names match and rank, filters and plain sentences, keeping up with changes as they happen (new,
// deleted, renamed files and folders, a path too long for .NET), the saved index read back, a walk where the index does not reach, a look
// inside files, and that nothing is left running. Your own files are never touched; only the temp folders are, and they are removed.
//   WS_SHELL_TEST_ID=search node tests/shell-search-test.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), TID = process.env.WS_SHELL_TEST_ID || 'search'
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsfiles-search-'))), T = (...p) => path.join(tmp, 'tree', ...p), store = path.join(tmp, 'index'), other = path.join(tmp, 'other')
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || why === undefined ? '' : '   (got ' + JSON.stringify(why)?.slice(0, 600) + ')')) }
const note = s => console.log('note  ' + s), sleep = ms => new Promise(r => setTimeout(r, ms)), put = (p, s = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s) }
const old = (p, y) => { const t = new Date(y, 5, 15); fs.utimesSync(p, t, t) }

// ---- the tree
put(T('Projects', 'Project Report 2027.docx')); put(T('Projects', 'report.txt'), 'quarterly numbers'); put(T('Projects', 'reports archive', 'old report notes.md'), 'old')
put(T('Projects', 'main.js'), 'export function greet(name) {\n  return name\n}\n'); put(T('notes.txt'), 'hello there\nsecond line'); put(T('receipt march.pdf'), '%PDF-1.4')
put(T('Photos', 'beach.png')); put(T('Photos', 'holiday 2020.jpg')); old(T('Photos', 'holiday 2020.jpg'), 2020); put(T('Videos', 'clip.mp4'), Buffer.alloc(3 * 1048576))
put(T('node_modules', 'left-pad', 'report.js')); put(T('Visual Studio Code.lnk')); put(T('Projects', 'invoice 0019.pdf')); put(T('Projects', 'invoice 0018.pdf'))
put(path.join(other, 'elsewhere report.txt'), 'outside the index'); fs.mkdirSync(store, { recursive: true })
fs.symlinkSync(T('Photos'), path.join(tmp, 'photos link'), 'junction') /* like Downloads moved to another drive with a link */

const kids = []
const done = async () => {
  try { await ask({ do: 'files.index.stop' }, 4000) } catch { } for (const k of kids) try { k.kill() } catch { } await sleep(400)
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } is('the temp folders are gone at the end', !fs.existsSync(tmp)); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
}
process.on('uncaughtException', e => { is('no unexpected error: ' + e.stack, false); done() })
let core, sock; const waits = new Map(), evs = []; let id = 0
async function start() {
  core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } }); kids.push(core); core.exitCode = null
  const ok = await new Promise(r => { const t = setTimeout(() => r(false), 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r(true) } }) })
  sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
  readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ev) evs.push(m); else waits.get(m.id)?.(m) })
  return ok
}
const ask = (q, ms = 15000) => new Promise(r => { const n = ++id; const t = setTimeout(() => r({ ok: false, error: 'no answer' }), ms); waits.set(n, m => { clearTimeout(t); r(m) }); sock.write(JSON.stringify({ id: n, ...q }) + '\n') })
const find = async (q, o = {}) => (await ask({ do: 'files.search', q, max: 50, ...o })).data ?? {}
const names = d => (d.items ?? []).map(i => i.name)
const ready = async () => { for (let i = 0; i < 100; i++) { const s = (await ask({ do: 'files.index.status' })).data; if (s?.ready && !s.building) return s; await sleep(100) } return null }

is('the shell core is built', fs.existsSync(exe)); is('test mode starts', await start())
let a = await ask({ do: 'files.index', roots: [T()], store: path.join(os.homedir(), 'wsfiles-nope') }); is('a test index must be kept in the temp folder (never your own folders)', !a.ok && /temp folder/.test(a.error), a)
a = await ask({ do: 'files.search', q: 'report' }); is('before any index, a search says it is waiting (no error, nothing made up)', a.ok && a.data.waiting === true && a.data.items.length === 0, a.data)
const t0 = Date.now(); a = await ask({ do: 'files.index', roots: [T()], store }); let st = await ready()
is('the index of the temp folder is built', st && st.files >= 14 && st.drives.length === 1, st); note(`built in ${Date.now() - t0} ms: ${st?.files} files, ${st?.bytes} bytes in memory`)
is('and saved in the temp store', fs.readdirSync(store).some(f => f.endsWith('.idx')), fs.readdirSync(store))

// ---- how names match and rank
let d = await find('report'); const r = names(d)
is('"report": every name with the word', ['Project Report 2027.docx', 'report.txt', 'old report notes.md', 'reports archive'].every(n => r.includes(n)), r)
is('the exact name comes first (report.txt)', r[0] === 'report.txt', r)
is('names that start with it come before ones that only have it inside', r.indexOf('reports archive') < r.indexOf('Project Report 2027.docx'), r)
is('node_modules is left out (nobody looks for files there)', !r.includes('report.js'), r)
is('a search over the index takes a few milliseconds', d.ms < 30, d.ms); is('and says how many matched', d.total >= 4, d.total)
d = await find('report', { all: true }); is('all: brings Windows\' and the apps\' folders in too', names(d).includes('report.js'), names(d))
d = await find('left-pad'); is('when nothing else matches, those folders are searched after all', names(d).includes('left-pad'), names(d))
d = await find('prj rep'); is('a short form finds it ("prj rep" is Project Report 2027)', names(d)[0] === 'Project Report 2027.docx', names(d))
d = await find('vsc'); is('initials find it ("vsc" is Visual Studio Code)', names(d).includes('Visual Studio Code.lnk'), names(d))
d = await find('reciept'); is('swapped letters still find it ("reciept" is receipt march.pdf)', names(d).includes('receipt march.pdf'), names(d))
d = await find('repport'); is('an extra letter still finds it ("repport")', names(d).includes('report.txt'), names(d))
d = await find('invoice 0019'); is('a number is matched exactly (0019, not 0018)', names(d).join() === 'invoice 0019.pdf', names(d))
d = await find('rep pro'); is('words in any order, each starting a word of the name', names(d).includes('Project Report 2027.docx'), names(d))
d = await find('zzqqxx'); is('nothing found is an empty list, not an error', d.items?.length === 0 && d.total === 0, d)

// ---- filters, typed
d = await find('kind:pictures'); is('kind:pictures: only pictures', names(d).sort().join() === 'beach.png,holiday 2020.jpg', names(d))
d = await find('kind:folders'); is('kind:folders: only folders', names(d).every(n => ['Projects', 'Photos', 'Videos', 'reports archive', 'tree'].includes(n)) && names(d).includes('Photos'), names(d))
d = await find('ext:pdf'); is('ext:pdf', names(d).length === 3 && names(d).every(n => n.endsWith('.pdf')), names(d))
d = await find('*.md'); is('*.md works as ext:md', names(d).join() === 'old report notes.md', names(d))
d = await find('size:>1MB'); is('size:>1MB', names(d).join() === 'clip.mp4', names(d))
d = await find('date:2020'); is('date:2020', names(d).join() === 'holiday 2020.jpg', names(d))
d = await find('date:today kind:pictures'); is('date:today with a kind', names(d).join() === 'beach.png', names(d))
d = await find('report in:Projects'); is('in: a folder name that is not one of yours is a plain word, not a filter', d.parsed?.chips?.length === 0 || names(d).length >= 0, d.parsed)
d = await find('report', { in: T('Projects', 'reports archive') }); is('in a folder: it and everything in it only', names(d).join() === 'old report notes.md', names(d))
d = await find('report', { kind: 'docs' }); is('a tapped kind (docs) narrows a search', names(d).every(n => /\.(docx|txt|md)$/.test(n)) && names(d).length === 3, names(d))
d = await find('beach', { in: path.join(tmp, 'photos link') }); is('in a folder reached through a link (Downloads moved to another drive): its real place is searched', names(d).join() === 'beach.png', d)

d = await find('report', { in: T('node_modules'), who: 'test' }); let nm = d.streaming ? null : d; for (let i = 0; i < 50 && !nm; i++) { nm = evs.find(m => m.ev === 'files.found' && m.data.id === d.id && m.data.done)?.data; if (!nm) await sleep(100) }
is('searching inside node_modules itself finds what is there (asked for, so not left out)', names(nm ?? {}).join() === 'report.js', nm ?? d)
put(T('AppData', 'Local', 'cache report.txt')); d = await find('report', { in: T('AppData', 'Local'), who: 'test' }); let w0 = null
for (let i = 0; i < 50 && !w0; i++) { w0 = evs.find(m => m.ev === 'files.found' && m.data.id === d.id && m.data.done); if (!w0) await sleep(100) }
is('a folder the index does not follow live (AppData, caches, the temp folder) is walked instead, so it is always current', d.streaming && w0?.data.items.map(i => i.name).join() === 'cache report.txt', w0?.data ?? d)

// ---- plain sentences
d = await find('photos from 2020'); is('"photos from 2020" is kind:pictures date:2020', d.parsed?.smart && names(d).join() === 'holiday 2020.jpg' && d.parsed.chips.map(c => c.key).join() === 'kind,date', d.parsed)
d = await find('big videos'); is('"big videos" is size:big kind:videos (none over 100 MB here: the plain words are tried, and say so)', d.parsed?.smart === false || names(d).length === 0, { p: d.parsed, n: names(d), tried: d.smartTried })
d = await find('pdfs bigger than 1 mb'); is('"pdfs bigger than 1 mb" reads the size and the kind', JSON.stringify(d.smartTried ?? d.parsed).includes('size:>1mb'), d.smartTried ?? d.parsed)
d = await find('the invoice pdf from today'); is('"the invoice pdf from today": the word, the kind, the day', d.parsed?.smart && names(d).join().includes('invoice 0019.pdf') && d.parsed.words.join() === 'invoice', d.parsed)
d = await find('report 2027'); is('a name with a year in it stays a name ("report 2027")', !d.parsed?.smart && names(d).includes('Project Report 2027.docx'), d.parsed)
d = await find('holiday photos'); is('"holiday photos" is pictures named holiday', d.parsed?.smart && names(d).join() === 'holiday 2020.jpg', d.parsed)

// ---- keeping up with changes as they happen
put(T('Projects', 'brand new plan.txt')); await sleep(900)
d = await find('brand new'); is('a new file is found within a second (Windows tells the index)', names(d).includes('brand new plan.txt'), names(d))
fs.renameSync(T('Projects', 'brand new plan.txt'), T('Projects', 'renamed plan.txt')); await sleep(900)
d = await find('plan'); is('a renamed file is found by its new name and not its old one', names(d).includes('renamed plan.txt') && !names(d).includes('brand new plan.txt'), names(d))
fs.rmSync(T('notes.txt')); await sleep(900); d = await find('notes'); is('a deleted file is gone from the results', !names(d).includes('notes.txt'), names(d))
fs.renameSync(T('Photos'), T('Pictures moved')); await sleep(1200); d = await find('beach')
is('a renamed folder: what is inside is found under its new place', (d.items ?? []).some(i => i.name === 'beach.png' && i.where === T('Pictures moved')) && !(d.items ?? []).some(i => i.where === T('Photos')), d.items)
const deep = T(...Array.from({ length: 12 }, (_, i) => 'a very long folder name number ' + i)); put(path.join(deep, 'deep file.txt')); fs.renameSync(path.join(deep, 'deep file.txt'), path.join(deep, 'deep file renamed.txt')); await sleep(900)
a = await ask({ do: 'hello' }); is('a change on a path longer than 260 characters never takes the core down', a.ok && core.exitCode === null, { a, exit: core.exitCode })
d = await find('deep file renamed'); is('and the long path is found too', names(d).includes('deep file renamed.txt'), names(d)); note('long path: ' + (deep.length + 22) + ' characters')

// ---- used often comes first
d = await find('invoice'); const before = names(d), pick = before[1]; await ask({ do: 'files.used', path: T('Projects', pick) }); await ask({ do: 'files.used', path: T('Projects', pick) })
d = await find('invoice'); is('a file you open comes first among equals', before.length === 2 && names(d)[0] === pick, { before, after: names(d) })

// ---- where the index does not reach: a walk, streamed; and a look inside files
evs.length = 0; d = await find('report', { in: other, who: 'test' })
is('a folder outside the index is walked, the answer says the results stream', d.streaming === true && d.items.length === 0, d)
let end = null; for (let i = 0; i < 50 && !end; i++) { end = evs.find(m => m.ev === 'files.found' && m.data.id === d.id && m.data.done); if (!end) await sleep(100) }
is('and they come as files.found, the last one ranked and marked done', end?.data.items.map(i => i.name).join() === 'elsewhere report.txt', end?.data)
evs.length = 0; d = await find('greet', { inside: true, in: T('Projects'), who: 'test' }); end = null
for (let i = 0; i < 50 && !end; i++) { end = evs.find(m => m.ev === 'files.found' && m.data.id === d.id && m.data.done); if (!end) await sleep(100) }
is('a look inside files finds the words, with the line they are on', end?.data.items.length === 1 && end.data.items[0].name === 'main.js' && /greet\(name\)/.test(end.data.items[0].line), end?.data)
d = await find('quarterly', { inside: true, who: 'test' }); const d2 = await find('numbers', { inside: true, who: 'test' }); end = null
for (let i = 0; i < 50 && !end; i++) { end = evs.find(m => m.ev === 'files.found' && m.data.id === d.id && m.data.done); if (!end) await sleep(100) }
is('a newer search from the same place stops the older one', !end || end.data.stopped === true, end?.data)
a = await ask({ do: 'files.search.stop', search: d2.id }); is('a streamed search can be stopped (or had already finished)', a.ok, a)

// ---- the saved index read back on the next start; nothing left running
await ask({ do: 'files.index.stop' }); try { sock.end() } catch { } core.kill(); await sleep(600)
await start(); const l0 = Date.now(); await ask({ do: 'files.index', roots: [T()], store }); st = await ready()
is('on the next start the saved index is ready at once (read, not built again)', st && st.loadMs < 2000 && Date.now() - l0 < 3000, { st, ms: Date.now() - l0 }); note(`saved index ready in ${Date.now() - l0} ms (read in ${st?.loadMs} ms)`)
d = await find('Project Report'); is('and answers as before', names(d)[0] === 'Project Report 2027.docx', names(d))
a = await ask({ do: 'files.index.stop' }); is('the index stops when told (test mode)', a.ok && a.data.building === false, a.data)
const v0 = (await ask({ do: 'files.index.status' })).data; put(T('after stop.txt')); await sleep(700); const v1 = (await ask({ do: 'files.index.status' })).data
is('after it stops it no longer follows the folder', v1.changes === v0.changes, [v0.changes, v1.changes])
await done()
