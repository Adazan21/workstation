// Files part checks (the shell core's side of Workstation's Files): browsing folders and named places, thumbnails, Windows' own copy
// engine (copy, move, rename, new folder, delete to the Recycle Bin and back, undo), the clipboard in Explorer's formats, Windows' own
// right-click menu, zip and unzip. Runs the test copy of the core beside your real Explorer. Everything it makes, copies, moves or
// deletes is inside a temp folder it makes and removes; the Recycle Bin only ever sees items this test put there itself, and they
// are deleted for good again by their exact names before the end (the bin's count is checked to be what it was). Your real files,
// Desktop, Downloads and clipboard are only read, never changed; nothing opens on your screen.
//   WS_SHELL_TEST_ID=files node tests/shell-files-test.mjs
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe')
const TID = process.env.WS_SHELL_TEST_ID || 'files', tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsfiles-')))
/* a second test folder of this test's own, on this repository's drive, for when the temp folder's drive has its Recycle Bin off */
fs.mkdirSync(path.join(root, 'data'), { recursive: true }); const ALT = fs.realpathSync.native(fs.mkdtempSync(path.join(root, 'data', 'wsfiles-')))
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || why === undefined ? '' : '   (got ' + JSON.stringify(why)?.slice(0, 700) + ')')) }
const note = s => console.log('note  ' + s), sleep = ms => new Promise(r => setTimeout(r, ms)), kids = []
const J = (...p) => path.join(tmp, ...p), exists = p => fs.existsSync(p), read = p => { try { return fs.readFileSync(p, 'utf8') } catch { return null } }

// a real picture for thumbnails: a small PNG made here (a colour gradient)
function png(w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = x * 255 / w; raw[o + 1] = y * 255 / h; raw[o + 2] = 160; raw[o + 3] = 255 } }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const pngSize = d => { const b = Buffer.from(String(d).split(',')[1] ?? '', 'base64'); return b.length > 24 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [0, 0] }

// ---- the temp folder: 2,000 files, a few folders, a hidden one, a long name, a picture, an empty folder
const BIG = J('big'); fs.mkdirSync(BIG); for (let i = 0; i < 2000; i++) fs.writeFileSync(path.join(BIG, `file ${String(i).padStart(4, '0')}.txt`), 'x'.repeat(i % 50))
fs.mkdirSync(J('work')); fs.mkdirSync(J('work', 'inner')); fs.mkdirSync(J('empty')); fs.mkdirSync(J('to'))
fs.writeFileSync(J('work', 'a.txt'), 'alpha'); fs.writeFileSync(J('work', 'b.txt'), 'bravo'); fs.writeFileSync(J('work', 'inner', 'c.txt'), 'charlie')
fs.writeFileSync(J('work', 'photo.png'), png(320, 200)); fs.writeFileSync(J('work', 'second.png'), png(120, 240))
const LONG = 'A very long file name that goes on and on to see that nothing is cut short anywhere in the list, ever, at all.txt'; fs.writeFileSync(J('work', LONG), 'long')
fs.writeFileSync(J('work', 'secret.txt'), 's'); spawnSync('attrib', ['+h', J('work', 'secret.txt')], { windowsHide: true })

const done = async () => {
  try { await purge() } catch (e) { note('cleanup: ' + e.message) }
  for (const k of kids) try { k.kill() } catch { }
  for (const d of [tmp, ALT]) try { fs.rmSync(d, { recursive: true, force: true }) } catch { }
  is('the test folders are gone at the end', !exists(tmp) && !exists(ALT)); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
}
process.on('uncaughtException', e => { is('no unexpected error: ' + e.stack, false); done() })

// ---- the test core and its pipe
is('the shell core is built', exists(exe))
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID, WS_FILES_TEST_DIRS: ALT } }); kids.push(core)
const ready = await new Promise(r => { const t = setTimeout(() => r(false), 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r(true) } }) })
is('test mode starts', ready); if (!ready) await done()
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
const waits = new Map(), evs = [], evWait = []; let id = 0
readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ev) { evs.push(m); for (const w of [...evWait]) if (w.f(m)) { evWait.splice(evWait.indexOf(w), 1); w.r(m) } } else waits.get(m.id)?.(m) })
const ask = (q, ms = 12000) => new Promise(r => { const n = ++id; const t = setTimeout(() => r({ ok: false, error: 'no answer' }), ms); waits.set(n, m => { clearTimeout(t); r(m) }); sock.write(JSON.stringify({ id: n, ...q }) + '\n') })
const ev = (f, ms = 15000) => new Promise(r => { const old = evs.find(f); if (old) { evs.splice(evs.indexOf(old), 1); return r(old) } const w = { f: m => { if (!f(m)) return false; evs.splice(evs.indexOf(m), 1); return true }, r }; evWait.push(w); setTimeout(() => { const i = evWait.indexOf(w); if (i >= 0) { evWait.splice(i, 1); r(null) } }, ms) })
const list = async (q, ms) => (await ask({ do: 'files.list', ...q }, ms))
/** runs a job and waits for its end: {start, done, runs} */
const job = async (q, ms = 30000) => { const a = await ask({ do: 'files.op', ...q }); if (!a.ok) return { a }; const n = a.data.job; const start = await ev(m => m.ev === 'files.job' && m.data.job === n && m.data.state === 'start', 5000); const end = await ev(m => m.ev === 'files.job' && m.data.job === n && m.data.state === 'done', ms); const runs = evs.filter(m => m.ev === 'files.job' && m.data.job === n && m.data.state === 'run'); return { a, start, done: end?.data, runs } }
const binNow = async () => (await list({ place: 'recycle-bin' }, 20000)).data?.items ?? []
const mine = async () => (await binNow()).filter(i => i.from && [tmp, ALT].some(d => (i.from.toLowerCase() + '\\').startsWith(d.toLowerCase() + '\\')))
async function purge() { const m = await mine(); if (m.length) { const r = await job({ op: 'delete', items: m.map(i => i.path) }); if (!r.done?.ok) note('could not purge: ' + JSON.stringify(r.done ?? r.a)) } }

let a = await ask({ do: 'hello' }); is('the files part started', a?.data?.parts?.includes('files'), a)
const binBefore = (await ask({ do: 'files.places' })).data?.bin?.items
is('the Recycle Bin\'s count can be read (to prove at the end it is what it was)', typeof binBefore === 'number', binBefore)

// ==== 1. Browse
let t0 = Date.now(), r = await list({ path: BIG }); const took = Date.now() - t0
is('a folder of 2,000 files is listed whole', r.ok && r.data.kind === 'folder' && r.data.items.length === 2000, { ok: r.ok, n: r.data?.items?.length, e: r.error })
is('in well under 2 seconds', took < 2000, took); note(`2,000 files listed in ${took} ms`)
const f7 = r.data?.items?.find(i => i.name === 'file 0007.txt')
is('each item has its name, full path, size, date and Windows\' own kind', f7 && f7.path === path.join(BIG, 'file 0007.txt') && f7.size === 7 && f7.at > Date.now() - 864e5 && f7.type && f7.dir === false && f7.ext === '.txt', f7)
is('the kind is Windows\' own words ("Text Document" here)', /text/i.test(f7?.type ?? ''), f7?.type)
r = await list({ path: J('work') }); const w = r.data?.items ?? []
is('folders are marked as folders', w.find(i => i.name === 'inner')?.dir === true && w.find(i => i.name === 'inner')?.type === 'File folder')
is('a long name comes through whole', w.some(i => i.name === LONG), w.map(i => i.name))
is('hidden files are listed and marked hidden (the screen shows them when asked)', w.find(i => i.name === 'secret.txt')?.hidden === true && w.find(i => i.name === 'a.txt')?.hidden === false)
const cr = r.data?.crumbs ?? []
is('the address steps start at This PC and the drive, and end at the folder', cr[0]?.path === 'this-pc' && /\(C:\)|C:/.test(cr[1]?.name) && cr.at(-1)?.path === J('work') && cr.at(-1)?.name === 'work', cr)
is('up leads to the parent folder', r.data?.up === tmp, r.data?.up)
r = await list({ path: J('empty') }); is('an empty folder is listed with nothing in it, not as an error', r.ok && r.data.items.length === 0 && !r.data.error, r)
r = await list({ path: 'C:\\' }); is('up from a drive leads to This PC', r.data?.up === 'this-pc', r.data?.up)
r = await list({ path: J('nothing', 'here') }); is('a folder that is not there says missing, with the nearest folder that is', r.ok && r.data.kind === 'missing' && r.data.near === tmp, r.data)
r = await list({ path: J('work', 'a.txt') }); is('a file opens its folder with the file picked', r.data?.kind === 'folder' && r.data.path === J('work') && r.data.select === J('work', 'a.txt'), { k: r.data?.kind, p: r.data?.path, s: r.data?.select })
r = await list({ path: 'shell:Downloads' }); is('shell: names work in the address (shell:Downloads)', r.ok && r.data.kind === 'folder' && exists(r.data.path), r.error)
r = await list({ path: '%TEMP%' }); is('%TEMP% and other names Windows knows work too', r.ok && r.data.kind === 'folder', r.error)
r = await list({ path: 'c:/windows' }); is('forward slashes are read right', r.data?.kind === 'folder' && /windows$/i.test(r.data.path), r.data?.path)
r = await list({ path: 'shell:MyComputerFolder' }); is('shell:MyComputerFolder is This PC', r.data?.place === 'this-pc', r.data?.place)
r = await list({ path: '::{645FF040-5081-101B-9F08-00AA002F954E}' }); is('the Recycle Bin\'s ::{CLSID} name is the Recycle Bin', r.data?.place === 'recycle-bin', r.data?.place)
r = await list({ path: 'shell:ControlPanelFolder' }); is('Control Panel is left to Windows (files: false), not shown as an empty folder', r.ok && r.data.kind === 'place' && r.data.files === false, r.data)
r = await list({ place: 'this-pc' }); const pc = r.data?.items ?? []
const c = pc.find(i => /^C:\\$/i.test(i.path))
is('This PC lists the drives with their space', c && c.drive?.total > 1e9 && c.drive.free > 0 && c.drive.free < c.drive.total && c.drive.kind === 'fixed', c)
is('and your own folders (Desktop, Downloads, Documents, Pictures, Music, Videos)', ['desktop', 'downloads', 'documents', 'pictures', 'music', 'videos'].every(k => pc.some(i => i.mine === k)), pc.map(i => i.mine))
is('drives have Windows\' names for them ("Local Disk (C:)")', /\(C:\)/.test(c?.name ?? ''), c?.name)
r = await list({ place: 'home' }); const home = r.data?.items ?? []
is('Home lists your own folders first', home.slice(0, 6).every(i => i.group === 'folders'), home.slice(0, 6).map(i => i.group))
is('then Quick access and recent files, each marked (read from Windows)', home.every(i => ['folders', 'quick', 'recent'].includes(i.group)) && home.filter(i => i.group === 'recent').every(i => i.where && !i.dir), home.map(i => i.group))
note(`Home: ${home.filter(i => i.group === 'quick').length} Quick access folders, ${home.filter(i => i.group === 'recent').length} recent files`)
r = await list({ path: 'home' }); is('"home" as a path is the Home place too', r.data?.place === 'home')
r = await list({ place: 'recycle-bin' }, 20000); is('the Recycle Bin lists (read only here)', r.ok && Array.isArray(r.data.items) && typeof r.data.total === 'number', r.error)
r = await list({ place: 'network' }, 15000); is('Network answers (its computers, or nothing) without hanging', r.ok ? Array.isArray(r.data.items) : /long|network/i.test(r.error ?? ''), r.error ?? r.data?.items?.length)
r = await ask({ do: 'files.places' }); const sides = r.data
is('the side list has your folders, drives and the bin', sides?.mine?.length === 6 && sides.drives.some(d => /^C:/i.test(d.path)) && typeof sides.bin?.size === 'number', sides && Object.keys(sides))
r = await list({ place: 'nowhere' }); is('an unknown place is a plain error', !r.ok && /place/.test(r.error), r)

// thumbnails
a = await ask({ do: 'files.thumbs', paths: [J('work', 'photo.png'), J('work', 'second.png'), J('work', 'a.txt'), J('work', 'b.txt'), J('work', 'inner'), 'C:\\Windows\\notepad.exe'], size: 96 })
is('thumbnails are queued and answered at once', a.ok && a.data.queued === 6, a)
const th = {}; for (const p of [J('work', 'photo.png'), J('work', 'second.png'), J('work', 'a.txt'), J('work', 'b.txt'), J('work', 'inner'), 'C:\\Windows\\notepad.exe']) th[p] = (await ev(m => m.ev === 'files.thumb' && m.data.path === p && m.data.size === 96, 15000))?.data?.img
is('a picture gets its own thumbnail (a PNG the page can show)', /^data:image\/png;base64,/.test(th[J('work', 'photo.png')] ?? ''))
const [pw, ph] = pngSize(th[J('work', 'photo.png')]); is('of the size asked (the long side 96)', Math.max(pw, ph) === 96 && Math.min(pw, ph) >= 50 && Math.min(pw, ph) < 96, [pw, ph])
const [sw, sh] = pngSize(th[J('work', 'second.png')]); is('a tall picture stays tall', sh === 96 && sw < sh, [sw, sh])
is('a text file gets Windows\' icon for its kind', /^data:image\/png/.test(th[J('work', 'a.txt')] ?? '') && pngSize(th[J('work', 'a.txt')])[0] > 0)
is('two files of one kind share one icon (made once)', th[J('work', 'a.txt')] === th[J('work', 'b.txt')])
is('a folder gets the folder icon, a program its own icon', /^data:image\/png/.test(th[J('work', 'inner')] ?? '') && /^data:image\/png/.test(th['C:\\Windows\\notepad.exe'] ?? '') && th[J('work', 'inner')] !== th['C:\\Windows\\notepad.exe'])
a = await ask({ do: 'files.thumbs', paths: ['C:\\'], size: 96 }); const drv = (await ev(m => m.ev === 'files.thumb' && m.data.path === 'C:\\' && m.data.size === 96, 8000))?.data?.img
is('a drive gets its own picture, not the shared folder one', /^data:image\/png/.test(drv ?? '') && drv !== th[J('work', 'inner')])
a = await ask({ do: 'files.thumbs', paths: [J('work', 'photo.png')], size: 32 }); const small = (await ev(m => m.ev === 'files.thumb' && m.data.size === 32, 8000))?.data
is('a list-view size (32) is made too', small && Math.max(...pngSize(small.img)) === 32, small && pngSize(small.img))
a = await ask({ do: 'files.thumbs', paths: [J('no such.png')], size: 48 }); const none = (await ev(m => m.ev === 'files.thumb' && m.data.path === J('no such.png'), 8000))?.data
is('a missing file answers with no picture instead of failing', none && none.img === null, none)
const many = (await list({ path: BIG })).data.items.slice(0, 300).map(i => i.path); t0 = Date.now(); await ask({ do: 'files.thumbs', paths: many, size: 48 }); await ask({ do: 'files.thumbs', paths: [J('work', 'second.png')], size: 48 })
const late = await ev(m => m.ev === 'files.thumb' && m.data.path === J('work', 'second.png') && m.data.size === 48, 20000), before = evs.filter(m => m.ev === 'files.thumb' && m.data.size === 48 && many.includes(m.data.path)).length
is('the newest ask comes first (what you scrolled to before what you scrolled past)', !!late && before < 250, before)
await ev(m => m.ev === 'files.thumb' && m.data.path === many.at(-1) && m.data.size === 48, 20000)
await sleep(1500); note(`300 icons for a 2,000-file folder in ${Date.now() - t0} ms`)

// running files: test mode runs nothing, folders and shortcuts to folders stay in Files
a = await ask({ do: 'files.run', path: J('work', 'a.txt') }); is('opening a file (test mode: nothing is run, it says what it would do)', a.ok && a.data.would === 'open' && a.data.test, a)
a = await ask({ do: 'files.run', path: J('work', 'a.txt'), verb: 'openas' }); is('Open with is Windows\' own "openas"', a.data?.would === 'openas', a)
a = await ask({ do: 'files.run', path: J('work') }); is('a folder answers "open it in Files"', a.data?.folder === J('work'), a)
spawnSync('powershell', ['-NoProfile', '-Command', `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${J('work', 'to inner.lnk').replace(/'/g, "''")}'); $s.TargetPath='${J('work', 'inner').replace(/'/g, "''")}'; $s.Save()`], { windowsHide: true })
a = await ask({ do: 'files.run', path: J('work', 'to inner.lnk') }); is('a shortcut to a folder opens that folder in Files', a.data?.folder === J('work', 'inner'), a)
r = await list({ path: J('work') }); is('a shortcut is marked as one', r.data.items.find(i => i.name === 'to inner.lnk')?.link === true)
a = await ask({ do: 'files.props', items: [J('work', 'a.txt')] }); is('Properties (test mode: it says it would open Windows\' own window)', a.data?.would === 'properties', a)

// ==== 2. File operations, with Windows' own copy engine
let j = await job({ op: 'new', to: J('work') })
is('new folder: the job starts and ends, and says what it made', j.start && j.done?.ok && j.done.made?.[0] === J('work', 'New folder') && fs.statSync(J('work', 'New folder')).isDirectory(), j)
is('and which folders changed (so the screen shows them again)', j.done?.folders?.includes(J('work')), j.done?.folders)
j = await job({ op: 'new', to: J('work') }); is('a second new folder is "New folder (2)", as in Explorer', j.done?.made?.[0] === J('work', 'New folder (2)') && exists(J('work', 'New folder (2)')), j.done)
j = await job({ op: 'new', to: J('work'), name: 'Plans' }); is('a new folder can have a name at once', exists(J('work', 'Plans')), j.done)
j = await job({ op: 'new', to: J('work'), file: true, name: 'note.txt' }); is('a new empty file too', exists(J('work', 'note.txt')) && fs.statSync(J('work', 'note.txt')).size === 0, j.done)
j = await job({ op: 'rename', path: J('work', 'New folder (2)'), name: 'Renamed' }); is('rename (F2)', j.done?.ok && exists(J('work', 'Renamed')) && !exists(J('work', 'New folder (2)')) && j.done.made?.[0] === J('work', 'Renamed'), j.done)
for (const bad of ['a/b', 'what?', 'con', 'dot.', '']) { a = await ask({ do: 'files.op', op: 'rename', path: J('work', 'Renamed'), name: bad }); is(`a name Windows does not allow is refused before anything happens ("${bad}")`, !a.ok && a.error, a) }
j = await job({ op: 'copy', items: [J('work', 'a.txt'), J('work', 'inner')], to: J('to') })
is('copy: files and folders, with everything inside', j.done?.ok && fs.readFileSync(J('to', 'a.txt'), 'utf8') === 'alpha' && fs.readFileSync(J('to', 'inner', 'c.txt'), 'utf8') === 'charlie' && exists(J('work', 'a.txt')), j.done)
is('what was made is the two top items only (not every file inside)', JSON.stringify([...j.done.made].sort()) === JSON.stringify([J('to', 'a.txt'), J('to', 'inner')].sort()), j.done?.made)
j = await job({ op: 'copy', items: [J('work', 'a.txt')], to: J('to') }); is('copying onto a name that is there: test mode keeps both (Windows asks in real use)', j.done?.ok && fs.readdirSync(J('to')).filter(n => /^a.*\.txt$/.test(n)).length === 2, fs.readdirSync(J('to')))
j = await job({ op: 'move', items: [J('work', 'b.txt')], to: J('to') }); is('move', j.done?.ok && exists(J('to', 'b.txt')) && !exists(J('work', 'b.txt')), j.done)
a = await ask({ do: 'files.undo?' }); is('undo knows the last job (the move)', a.data?.what === 'move' && a.data.count >= 6, a.data)
j = await (async () => { const a = await ask({ do: 'files.undo' }); const end = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done'); return { a, done: end?.data } })()
is('undo the move: it goes back', j.done?.ok && exists(J('work', 'b.txt')) && !exists(J('to', 'b.txt')) && j.a.data.what === 'move', j)
j = await (async () => { const a = await ask({ do: 'files.undo' }); const end = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done'); return { a, done: end?.data } })()
is('undo the copy that kept both: the extra copy is taken away again', j.done?.ok && fs.readdirSync(J('to')).filter(n => /^a.*\.txt$/.test(n)).length === 1, fs.readdirSync(J('to')))
// the Recycle Bin. This PC may have it switched off for the temp folder's drive (then Windows deletes for good, and in real use
// asks first); the bin checks then run in a test folder of this test's own on a drive where it is on.
const probe = async dir => { const f = path.join(dir, 'probe.txt'); fs.writeFileSync(f, 'p'); const j = await job({ op: 'delete', items: [f] }); return { binned: j.done?.binned > 0, j } }
let BT = J('to'), pr = await probe(tmp)
if (!pr.binned) {
  note('the Recycle Bin is off on the temp folder\'s drive: Windows deleted for good there (in real use Windows asks first)')
  is('with the bin off, the job says nothing went to the bin, so the screen can say it is gone for good', pr.j.done?.ok && pr.j.done.binned === 0 && !exists(path.join(tmp, 'probe.txt')), pr.j.done)
  fs.mkdirSync(path.join(ALT, 'to'), { recursive: true }); BT = path.join(ALT, 'to'); pr = await probe(ALT)
  if (!pr.binned) note('the Recycle Bin is off on ' + path.parse(ALT).root + ' too: the bin checks below will fail')
}
const B = (...n) => path.join(BT, ...n); fs.writeFileSync(B('a.txt'), 'alpha'); fs.mkdirSync(B('inner')); fs.writeFileSync(B('inner', 'c.txt'), 'charlie')
await purge() /* the probe */
j = await job({ op: 'delete', items: [B('a.txt')] })
is('delete: to the Recycle Bin', j.done?.ok && !exists(B('a.txt')) && j.done.folders.includes('recycle-bin') && j.done.undo && j.done.binned === 1, j.done)
let binned = (await mine()).filter(i => i.name === 'a.txt' && i.from === BT)
is('it is in the Recycle Bin, with where it came from and when', binned.length >= 1 && binned[0].at > Date.now() - 6e5 && binned[0].size === 5 && binned[0].binned, binned)
j = await (async () => { const a = await ask({ do: 'files.undo' }); const end = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done'); return { a, done: end?.data } })()
is('undo the delete: it comes back out of the bin', j.done?.ok && read(B('a.txt')) === 'alpha', j)
j = await job({ op: 'delete', items: [B('a.txt')] }); binned = (await mine()).filter(i => i.name === 'a.txt' && i.from === BT)
j = await job({ op: 'restore', items: [binned[0]?.path ?? B('none')] }); is('Restore from the Recycle Bin page: back where it was', j.done?.ok && exists(B('a.txt')) && j.done.made?.[0] === B('a.txt'), j.done ?? j.a)
is('and it has left the bin', !(await mine()).some(i => i.path === binned[0]?.path))
j = await job({ op: 'delete', items: [B('inner')] }); binned = (await mine()).filter(i => i.name === 'inner' && i.from === BT)
is('a folder goes to the bin as one item', binned.length === 1 && binned[0].dir === true, binned)
j = await job({ op: 'delete', items: [binned[0]?.path ?? B('none')] }); is('delete in the Recycle Bin: gone for good', j.done?.ok && !(await mine()).some(i => i.path === binned[0]?.path), j.done ?? j.a)
a = await ask({ do: 'files.op', op: 'restore', items: ['C:\\$Recycle.Bin\\nothing'] }); is('test mode will not restore anything it did not bin itself', !a.ok, a)
j = await job({ op: 'delete', items: [J('work', 'note.txt')], forever: true }); is('Shift+Delete (forever, after Files has asked): gone, and not in the bin', j.done?.ok && !exists(J('work', 'note.txt')) && !(await mine()).some(i => i.name === 'note.txt'), j.done)
j = await job({ op: 'copy', items: [J('work', 'nope.txt')], to: J('to') }); is('copying something that is gone fails in plain words', j.done ? !j.done.ok && /no longer/i.test(j.done.error) : !j.a.ok, j.done ?? j.a)
// test mode keeps to the temp folder
for (const [n, q] of [['copy out of it', { op: 'copy', items: [J('work', 'a.txt')], to: os.homedir() }], ['copy in from outside', { op: 'copy', items: ['C:\\Windows\\win.ini'], to: J('to') }], ['delete outside', { op: 'delete', items: ['C:\\Windows\\win.ini'] }], ['rename outside', { op: 'rename', path: path.join(os.homedir(), 'Desktop'), name: 'x' }], ['new folder outside', { op: 'new', to: os.homedir() }], ['the temp folder itself', { op: 'delete', items: [os.tmpdir()] }], ['a sneaky ..', { op: 'delete', items: [tmp + '\\..\\..\\..\\x'] }]]) {
  a = await ask({ do: 'files.op', ...q }); is('test mode refuses anything outside the temp folder: ' + n, !a.ok && /temp folder/i.test(a.error), a)
}
a = await ask({ do: 'files.op', op: 'empty-bin' }); is('test mode never empties the real Recycle Bin (it only says it would)', a.ok && a.data.would && a.data.refused, a)
a = await ask({ do: 'files.op', op: 'fly' }); is('an unknown job is a plain error', !a.ok && /unknown/.test(a.error), a)
// a big copy: progress as it goes, and stop
j = await job({ op: 'copy', items: [BIG], to: J('to') }, 60000)
is('a big copy (2,000 files) finishes, every file there', j.done?.ok && fs.readdirSync(J('to', 'big')).length === 2000, j.done)
is('and says how far along it is while it works', j.runs.length >= 1 && j.runs.every(x => x.data.pct >= 0 && x.data.pct <= 100) && j.runs.some(x => x.data.item), j.runs.length)
a = await ask({ do: 'files.op', op: 'copy', items: [BIG], to: J('empty') }); await sleep(150); const st = await ask({ do: 'files.stop', job: a.data?.job })
const stopped = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done', 60000)
is('a job can be stopped part way (or finishes first)', st.data?.stopping !== undefined && stopped && (stopped.data.stopped || stopped.data.ok), stopped?.data)
note('stop: ' + (stopped?.data?.stopped ? `stopped with ${fs.existsSync(J('empty', 'big')) ? fs.readdirSync(J('empty', 'big')).length : 0} of 2,000 copied` : 'it finished before the stop arrived'))

// the clipboard, in Explorer's formats (test mode keeps its own: your clipboard is never touched)
a = await ask({ do: 'files.clip' }); is('the clipboard needs to be told what to do', !a.ok && /how/.test(a.error), a)
a = await ask({ do: 'files.clip', how: 'copy', items: [J('work', 'a.txt'), J('work', 'photo.png')] })
is('copy puts the files on the clipboard the way Explorer does: the plain file list (CF_HDROP)', a.ok && a.data.formats.includes('CF_HDROP') && JSON.stringify(a.data.files) === JSON.stringify([J('work', 'a.txt'), J('work', 'photo.png')]), a.data ?? a)
is('Windows\' own list of shell items too (Shell IDList Array), and "copy, not cut"', a.data?.formats.includes('Shell IDList Array') && a.data.formats.includes('Preferred DropEffect') && a.data.cut === false, a.data?.formats)
is('in test mode your real clipboard is left alone', a.data?.real === false)
a = await ask({ do: 'files.clip', how: 'peek' }); is('peek: what Paste would bring', a.data?.count === 2 && a.data.cut === false, a.data)
j = await (async () => { const a = await ask({ do: 'files.clip', how: 'paste', to: J('empty') }); const end = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done'); return { a, done: end?.data } })()
is('paste copies them in (with Windows\' copy engine)', j.done?.ok && exists(J('empty', 'a.txt')) && exists(J('empty', 'photo.png')) && exists(J('work', 'a.txt')), j)
a = await ask({ do: 'files.clip', how: 'cut', items: [J('empty', 'a.txt')] }); is('cut marks it as a move (Preferred DropEffect 2)', a.data?.cut === true && a.data.formats.includes('CF_HDROP'), a.data)
a = await ask({ do: 'files.clip', how: 'peek' }); is('peek says cut, so the screen can dim it', a.data?.cut === true && a.data.items?.[0] === J('empty', 'a.txt'), a.data)
j = await (async () => { const a = await ask({ do: 'files.clip', how: 'paste', to: J('to') }); const end = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done'); return { a, done: end?.data } })()
is('paste after cut moves it', j.done?.ok && j.a.data.op === 'move' && !exists(J('empty', 'a.txt')) && exists(J('to', 'a.txt')), j)
a = await ask({ do: 'files.clip', how: 'peek' }); is('and a cut is pasted only once, as in Explorer', a.data?.count === 0, a.data)
a = await ask({ do: 'files.clip', how: 'paste', to: J('to') }); is('paste with nothing on the clipboard does nothing', a.data?.nothing === true, a)

// ==== 3. Windows' own right-click menu
a = await ask({ do: 'files.menu', items: [J('work', 'a.txt')] }); const m1 = a.data
const flat = l => (l ?? []).flatMap(x => [x, ...flat(x.sub)]), all1 = flat(m1?.items), verbs1 = all1.map(x => (x.verb ?? '').toLowerCase())
is('a file\'s menu comes from Windows, with Open as the main entry', a.ok && m1.items.length > 4 && m1.items.find(x => x.main)?.text === 'Open', a.ok ? m1.items.map(x => x.text) : a)
is('with Windows\' own commands by their real names (cut, copy, delete, rename, properties)', ['cut', 'copy', 'delete', 'rename', 'properties'].every(v => verbs1.includes(v)), verbs1)
is('Open with is there (Windows\' own list of apps)', all1.some(x => /^open with/i.test(x.text)), all1.map(x => x.text))
const sendTo = m1?.items.find(x => /^send to/i.test(x.text)); is('Send to is there, filled in by Windows (zip, desktop...)', sendTo && sendTo.sub?.length >= 2, sendTo)
is('separators never come twice, first or last', !(m1?.items ?? []).some((x, i, l) => x.sep && (i === 0 || i === l.length - 1 || l[i - 1].sep)))
is('words have no & marks left in them', !all1.some(x => /&(?!&)/.test(x.text?.replace(/&&/g, '') ?? '') && !/&/.test(x.text)), all1.filter(x => /&/.test(x.text)).map(x => x.text))
const icons = all1.filter(x => x.icon); is('entries that have a picture in Windows bring it along', icons.every(x => /^data:image\/png/.test(x.icon)), icons.length)
a = await ask({ do: 'files.menu', items: [J('work', 'inner')] }); is('a folder\'s menu has its main entry', a.ok && a.data.items.some(x => x.main), a.ok ? a.data.items.map(x => x.text) : a)
const folderMenu = a.data
a = await ask({ do: 'files.menu', items: [J('work', 'a.txt'), J('work', 'photo.png')] }); is('several picked items share one menu', a.ok && flat(a.data.items).some(x => (x.verb ?? '').toLowerCase() === 'delete'), a.error)
a = await ask({ do: 'files.menu', folder: J('work') }); const bg = a.data, allBg = flat(bg?.items)
is('the empty part of a folder has its own menu (New, Paste, Properties...)', a.ok && allBg.some(x => /^new$/i.test(x.text)) && allBg.some(x => (x.verb ?? '').toLowerCase() === 'properties'), a.ok ? bg.items.map(x => x.text) : a)
is('its New menu offers a folder', (bg?.items.find(x => /^new$/i.test(x.text))?.sub ?? []).some(x => /folder/i.test(x.text)), bg?.items.find(x => /^new$/i.test(x.text))?.sub?.map(x => x.text))
note('folder background entries: ' + (bg?.items.filter(x => !x.sep).map(x => x.text).join(' | ') ?? ''))
const addOns = [...all1, ...allBg].filter(x => /7-zip|git|code|visual studio|winzip|winrar|pycharm|notepad\+\+|terminal/i.test(x.text + ' ' + (x.verb ?? ''))).map(x => x.text)
note('add-on entries Windows put in the menus on this PC: ' + ([...new Set(addOns)].join(', ') || 'none found'))
is('entries added by other apps (Git, VS, terminals...) are in the menus like Windows\' own, when installed', addOns.length > 0 || !fs.existsSync('C:\\Program Files\\Git'), addOns)
const pickId = (menu, verb) => flat(menu?.items).find(x => (x.verb ?? '').toLowerCase() === verb)?.id
a = await ask({ do: 'files.menu', items: [J('work', 'a.txt')] }); const m2 = a.data
for (const v of ['rename', 'copy', 'cut', 'delete']) { const r2 = await ask({ do: 'files.menu.do', menu: m2.menu, cmd: pickId(m2, v) }); is(`"${v}" from the menu is done by Files itself (rename in place, its clipboard, delete with undo)`, r2.data?.own === v, r2) }
a = await ask({ do: 'files.menu.do', menu: m2.menu, cmd: pickId(m2, 'properties') }); is('Properties from the menu (test mode: it says it would)', a.data?.would === 'properties' && a.data.test, a)
a = await ask({ do: 'files.menu.do', menu: m2.menu, cmd: pickId(m2, 'open') }); is('Open on a file goes to Windows (test mode: only said)', a.data?.would === 'open', a)
a = await ask({ do: 'files.menu.do', menu: m2.menu - 1, cmd: 1 }); is('an old menu that has closed says so plainly', !a.ok && /closed/i.test(a.error), a)
a = await ask({ do: 'files.menu', items: [J('work', 'inner')] }); const m3 = a.data; const oid = flat(m3.items).find(x => x.main)?.id
a = await ask({ do: 'files.menu.do', menu: m3.menu, cmd: oid }); is('Open on a folder opens it in Files, never Explorer', a.data?.own === 'open', a)
fs.writeFileSync(J('work', 'tosend.txt'), 'send me')
a = await ask({ do: 'files.menu', items: [J('work', 'tosend.txt')], ownSendTo: true }); const own = a.data?.items.find(x => x.text === 'Send to')
is('Files\' own Send to (used when Windows leaves it out, as it does with no Explorer) lists the SendTo folder', a.ok && own?.sub?.length >= 2 && own.sub.every(x => x.verb === 'sendto' && x.id >= 0x8000), own?.sub?.map(x => x.text))
is('placed before Cut, as Windows places it', (() => { const l = a.data?.items ?? [], i = l.indexOf(own), c = l.findIndex(x => (x.verb ?? '').toLowerCase() === 'cut'); return i >= 0 && c > i })())
const zipTo = own?.sub?.find(x => /zip/i.test(x.text)), deskTo = own?.sub?.find(x => /desktop/i.test(x.text))
a = await ask({ do: 'files.menu.do', menu: a.data?.menu, cmd: zipTo?.id }); is('Send to Compressed (zipped) folder runs Windows\' own zip maker on the file', a.ok && a.data?.verb === 'sendto', a)
is('and the zip appears beside it', !!(await (async () => { for (let i = 0; i < 40; i++) { if (fs.existsSync(J('work', 'tosend.zip'))) return true; await sleep(150) } return false })()), fs.readdirSync(J('work')))
a = await ask({ do: 'files.menu', items: [J('work', 'tosend.txt')], ownSendTo: true }); const own2 = a.data?.items.find(x => x.text === 'Send to')
if (deskTo) { a = await ask({ do: 'files.menu.do', menu: a.data?.menu, cmd: own2?.sub?.find(x => /desktop/i.test(x.text))?.id }); is('test mode sends nothing anywhere else (a shortcut on your Desktop would be a real change)', a.data?.would && a.data.test, a) }
a = await ask({ do: 'files.menu', items: [J('nope.txt')] }); is('a menu for something gone is a plain error', !a.ok && /no longer/i.test(a.error), a)

// ==== 4. Zip, and following a folder
j = await job({ op: 'zip', items: [J('work', 'a.txt'), J('work', 'inner'), J('work', 'Plans')] })
const zip = J('work', 'work.zip'); is('compress to zip: made next to them, named after the folder', j.done?.ok && exists(zip) && j.done.made?.[0] === zip, j.done)
j = await job({ op: 'zip', items: [J('work', 'a.txt')] }); is('one item: the zip is named after it', exists(J('work', 'a.zip')), j.done)
j = await job({ op: 'zip', items: [J('work', 'a.txt')] }); is('and a second one does not overwrite it ("a (2).zip")', exists(J('work', 'a (2).zip')), fs.readdirSync(J('work')))
r = await list({ path: zip }); const zi = r.data?.items ?? []
is('a zip opens as a folder (read by Windows\' own zip reader), with the real names inside', r.ok && r.data.kind === 'zip' && ['a.txt', 'inner', 'Plans'].every(n => zi.some(i => i.name === n)) && zi.find(i => i.name === 'inner')?.dir === true, r.ok ? zi.map(i => i.name) : r)
is('its address steps go through the zip', r.data?.crumbs?.at(-1)?.path === zip && r.data.up === J('work'), r.data?.crumbs)
r = await list({ path: zip + '\\inner' }); is('and a folder inside a zip opens too', r.ok && r.data.kind === 'zip' && r.data.items.some(i => i.name === 'c.txt') && r.data.up === zip, r.ok ? r.data : r)
r = await list({ path: J('work') }); is('a zip is marked as one in its folder', r.data.items.find(i => i.name === 'work.zip')?.zip === true)
j = await job({ op: 'unzip', path: zip }); is('extract all: into a new folder named after the zip, by Windows\' own zip reader', j.done?.ok && fs.readFileSync(J('work', 'work', 'inner', 'c.txt'), 'utf8') === 'charlie' && fs.readFileSync(J('work', 'work', 'a.txt'), 'utf8') === 'alpha' && exists(J('work', 'work', 'Plans')), j.done)
j = await job({ op: 'unzip', path: zip }); is('extracting again makes "work (2)", never mixing into the first', exists(J('work', 'work (2)', 'a.txt')), j.done)
a = await ask({ do: 'files.watch', path: J('watched') }); is('following a folder that is not there says no', a.data?.watching === false)
fs.mkdirSync(J('watched')); a = await ask({ do: 'files.watch', path: J('watched') }); is('following a folder', a.data?.watching === true)
fs.writeFileSync(J('watched', 'new.txt'), 'n'); let ch = await ev(m => m.ev === 'files.changed', 4000); is('another app adding a file there is told (files.changed)', ch?.data?.path === J('watched'), ch)
for (let i = 0; i < 20; i++) fs.writeFileSync(J('watched', `burst${i}.txt`), 'b'); await sleep(900); is('a burst of changes is told once or twice, not 20 times', evs.filter(m => m.ev === 'files.changed').length <= 2, evs.filter(m => m.ev === 'files.changed').length)
evs.splice(0, evs.length, ...evs.filter(m => m.ev !== 'files.changed'))
a = await ask({ do: 'files.watch', path: '' }); fs.writeFileSync(J('watched', 'later.txt'), 'l'); ch = await ev(m => m.ev === 'files.changed', 1200); is('and following stops when asked', a.data?.watching === false && !ch)

// ==== 5. The preview pane, dragging out to other apps, phones and cameras
fs.mkdirSync(J('pv')); fs.writeFileSync(J('pv', 'code.js'), Array.from({ length: 500 }, (_, i) => `const line${i} = ${i} /* line ${i + 1} */`).join('\r\n'))
fs.writeFileSync(J('pv', 'wide.txt'), Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('Grüße aus Köln\r\nzweite Zeile', 'utf16le')]))
fs.writeFileSync(J('pv', 'blob.txt'), Buffer.from([0x41, 0, 0x42, 0, 0, 0, 0x43]))
const pdf = (() => { const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'], body = 'BT /F1 24 Tf 40 100 Td (Hello from Files) Tj ET'; objs[3] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`; let s = '%PDF-1.4\n'; const at = []; objs.forEach((o, i) => { at.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n` }); const x = s.length; s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`; return s })()
fs.writeFileSync(J('pv', 'hello.pdf'), pdf)
const pv = async (p, size) => { const t = Date.now(); const r = await ask({ do: 'files.preview', path: p, ...(size ? { size } : {}) }, 20000); return { ...r, took: Date.now() - t } }
const det = (r, l) => r.data?.details?.find(d => d.label === l)?.value
let p1 = await pv(J('work', 'photo.png'))
is('preview of a picture: its own picture (a thumbnail, not an icon), as a PNG', p1.ok && p1.data.kind === 'picture' && p1.data.imgIs === 'thumbnail' && /^data:image\/png;base64,/.test(p1.data.img ?? ''), p1.error ?? p1.data?.kind)
is('no bigger than asked (720 on the long side)', Math.max(...pngSize(p1.data?.img)) <= 720 && Math.max(...pngSize(p1.data?.img)) >= 96, pngSize(p1.data?.img))
is('with its dimensions from Windows ("320 × 200")', det(p1, 'Dimensions') === '320 × 200', p1.data?.details)
is('and its kind, size, changed and made dates in plain words', ['Kind', 'Size', 'Changed', 'Made'].every(l => det(p1, l)) && /bytes/.test(det(p1, 'Size')), p1.data?.details)
const small1 = await pv(J('work', 'photo.png'), 160); is('a smaller size can be asked', Math.max(...pngSize(small1.data?.img)) <= 160, pngSize(small1.data?.img))
let p2 = await pv(J('pv', 'code.js'))
is('preview of a code file: its text, line by line', p2.ok && p2.data.kind === 'text' && p2.data.text.startsWith('const line0 = 0 /* line 1 */\nconst line1') && !p2.data.img, p2.error ?? p2.data?.text?.slice(0, 80))
is('the first 400 lines, marked as cut, with how many were read', p2.data?.text.split('\n').length === 400 && p2.data.cut === true && p2.data.lines === 500, [p2.data?.text?.split('\n').length, p2.data?.cut, p2.data?.lines])
let p3 = await pv(J('pv', 'wide.txt')); is('UTF-16 text is read right', p3.data?.text === 'Grüße aus Köln\nzweite Zeile' && p3.data.cut === false, p3.data?.text)
let p4 = await pv(J('pv', 'blob.txt')); is('a "text" file that is really binary shows no garbage text', p4.ok && p4.data.text === null, p4.data?.text)
let p5 = await pv(BIG); is('preview of a folder: how many folders and files are in it', p5.ok && p5.data.kind === 'folder' && det(p5, 'Items') === '2,000 files', p5.data?.details)
let p6 = await pv(J('pv', 'hello.pdf')); is('preview of a PDF: kind pdf, with its first page where Windows has a maker for it, else its icon', p6.ok && p6.data.kind === 'pdf' && (p6.data.img === null || /^data:image\/png/.test(p6.data.img)), p6.error ?? p6.data?.kind)
note(`preview times: picture ${p1.took} ms, code ${p2.took} ms, PDF ${p6.took} ms (${p6.data?.imgIs === 'thumbnail' ? 'with its first page ' + pngSize(p6.data.img).join('x') : 'icon only: no PDF thumbnail maker installed here'}), folder of 2,000 ${p5.took} ms`)
let p7 = await pv(zip + '\\a.txt'); is('an item inside a zip previews too (by Windows\' own item)', p7.ok && p7.data.kind === 'text' && det(p7, 'Kind'), p7.error ?? p7.data)
let p8 = await pv(J('pv', 'nothing.png')); is('a missing file is a plain error', !p8.ok && /no longer/i.test(p8.error), p8)
a = await ask({ do: 'files.preview' }); is('preview needs a path', !a.ok && /path/.test(a.error), a)
// dragging out: test mode never starts a real drag (it would take the mouse), it says what it would carry
a = await ask({ do: 'files.dragout', items: [J('work', 'a.txt'), J('work', 'photo.png')] })
is('a drag out to other apps carries Explorer\'s formats: the file list (CF_HDROP) and the shell\'s list (Shell IDList Array)', a.ok && a.data.would === 'drag' && a.data.test && a.data.formats.includes('CF_HDROP') && a.data.formats.includes('Shell IDList Array'), a.data ?? a)
is('with the files themselves', JSON.stringify(a.data?.files) === JSON.stringify([J('work', 'a.txt'), J('work', 'photo.png')]), a.data?.files)
a = await ask({ do: 'files.dragout', items: [J('work', 'gone.txt')] }); is('dragging something gone is a plain error', !a.ok && /no longer/i.test(a.error), a)
a = await ask({ do: 'files.dragout', items: [] }); is('a drag needs items', !a.ok && /items/.test(a.error), a)
// phones and cameras under This PC (none may be plugged in here: then the list is empty, and the shape is checked on what there is)
r = await list({ place: 'this-pc' }); const devs = (r.data?.items ?? []).filter(i => i.device)
is('This PC answers with its devices (phones, cameras), each a folder-like item with no drive letter', r.ok && devs.every(d => d.dir === true && d.virtual === true && ['phone', 'camera', 'device'].includes(d.device.kind) && ['Phone', 'Camera', 'Portable device'].includes(d.type) && /\\\\\?\\/.test(d.path) && !/^[a-z]:/i.test(d.path)), devs)
note(devs.length ? 'devices here: ' + devs.map(d => d.name + ' (' + d.device.kind + ')').join(', ') : 'no phone or camera plugged in here: device browsing is checked with a pretend one below')
a = await ask({ do: 'files.places' }); is('the side list has a devices list too', Array.isArray(a.data?.devices), a.data && Object.keys(a.data))
for (const d of devs.slice(0, 1)) {
  r = await list({ path: d.path }, 20000); is('a device opens as a folder in Files (kind device), its steps through This PC', r.ok && r.data.kind === 'device' && r.data.crumbs[0].path === 'this-pc' && r.data.crumbs.at(-1).path === d.path, r.error ?? r.data?.kind)
}
const FAKE = '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}\\\\?\\usb#vid_0000&pid_0000&ms_comp_mtp#fake#{6ac27878-a6fa-4155-ba85-f98f491d4f33}\\SID-{10001,,1}\\DCIM\\IMG_0001.JPG'
r = await list({ path: FAKE }); is('a phone that is not plugged in is "not there", never a crash or Windows\' own window', r.ok && r.data.kind === 'missing', r.error ?? r.data)
a = await ask({ do: 'files.op', op: 'copy', items: [FAKE], to: J('to') }); is('copying from a phone path (its "?" breaks Windows\' path rules) is refused cleanly in test mode, not a crash', !a.ok && /temp folder/i.test(a.error), a)
a = await ask({ do: 'files.op', op: 'copy', items: [FAKE], to: J('to'), make: true }); is('and the same with make', !a.ok && /temp folder/i.test(a.error), a)
j = await job({ op: 'copy', items: [J('work', 'a.txt'), J('work', 'photo.png')], to: J('Imported', 'From my phone'), make: true })
is('copy with make: a new folder is made first, then filled (how Import photos works)', j.done?.ok && exists(J('Imported', 'From my phone', 'a.txt')) && exists(J('Imported', 'From my phone', 'photo.png')) && j.done.made.includes(J('Imported', 'From my phone')), j.done ?? j.a)
j = await job({ op: 'copy', items: [J('work', 'a.txt')], to: J('Imported', 'not made') }); is('without make, a folder that is not there is a plain error', j.done ? !j.done.ok && /no longer/i.test(j.done.error) : !j.a.ok, j.done ?? j.a)
a = await ask({ do: 'files.thumbs', paths: [FAKE], size: 48 }); const ft = (await ev(m => m.ev === 'files.thumb' && m.data.path === FAKE, 8000))?.data
is('a thumbnail for a device item that is not there answers with no picture', ft && ft.img === null, ft)

// ==== the end: only this test's own items ever went to the bin, and they are gone again
await purge(); const left = await mine(); is('every item this test put in the Recycle Bin is deleted for good again', left.length === 0, left.map(i => i.name))
const binAfter = (await ask({ do: 'files.places' })).data?.bin?.items; is('the Recycle Bin holds exactly what it held before', binAfter === binBefore, [binBefore, binAfter])
await done()
