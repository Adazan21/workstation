// Workstation's own Sticky notes, Sound recorder, Camera, Photos, Music and Videos: the engine's side (app/ownapps.mjs: the notes and
// their copy in Tiffany's brain, files saved as they are made and never over another, folders, renaming, the private addresses, songs'
// own tags) and the launcher's entries for them in the test-mode shell core (src/shell/OwnApps.cs: Windows' own Sticky Notes, Sound
// Recorder, Camera, Photos, Media Player and Movies & TV open ours). Temp folders only: nothing in your Documents, Pictures or data.
//   node tests/shell-apps3-test.mjs
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'; import http from 'node:http'
import { ownApps, tagsOf, textOf, titleOf, freeName, cleanName, byName, kindOf } from '../app/ownapps.mjs'
import { viewer } from '../app/viewer.mjs'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'apps3'
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-apps3-')))
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill() } catch { } })

// ---- an engine part of our own, with a data folder and a brain in temp
const data = path.join(tmp, 'data'), brain = path.join(tmp, 'brain'); fs.mkdirSync(data); fs.mkdirSync(brain)
const said = [], load = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(data, f), 'utf8')) } catch { return d } }, store = (f, v) => { const p = path.join(data, f); fs.writeFileSync(p + '.tmp', JSON.stringify(v)); fs.renameSync(p + '.tmp', p) }
let brainOn = true, clock = 1_800_000_000_000
const make = () => ownApps({ data, say: m => said.push(m), load, store, link: p => '/x/' + path.basename(p), brain: () => brainOn ? brain : null, now: () => clock, mirrorMs: 20 })
let O = make()
const ask = (what, o = {}) => { const id = 'q' + Math.random(); O.act['own.' + what]({ t: 'own.' + what, id, ...o }); const r = said.findLast(m => m.id === id); return r }

// ================= notes
let r = ask('notes.list'); is('a fresh data folder has no notes, and Tiffany may read them (the brain is on)', r.ok && r.data.notes.length === 0 && r.data.brain === true, r)
r = ask('notes.save', { note: { id: 'n-0001', html: '<b>Plumber</b><div>Call Dave on Tuesday</div>', color: 'pink' } }); is('a note saves, with its colour', r.ok && r.data.note.color === 'pink' && r.data.note.at === clock, r)
is('every window hears the change (news "notes")', said.some(m => m.ev === 'notes' && m.notes.length === 1))
is('it is kept in the data folder, written whole (no temp file left)', load('sticky-notes.json', {}).notes?.[0]?.html.includes('Plumber') && !fs.existsSync(path.join(data, 'sticky-notes.json.tmp')))
clock += 1000; ask('notes.save', { note: { id: 'n-0002', html: 'PIN for the alarm is 4471', private: true, color: 'nope' } })
r = ask('notes.save', { note: { id: 'n-0001', html: '<b>Plumber</b><div>Call Dave on Wednesday</div>', color: 'pink', made: 5 } })
is('saving again keeps the first day it was made', r.data.note.made !== 5 && load('sticky-notes.json').notes.find(n => n.id === 'n-0001').html.includes('Wednesday'))
is('a colour it doesn\'t know becomes yellow', load('sticky-notes.json').notes.find(n => n.id === 'n-0002').color === 'yellow')
await nap(80); const md = path.join(brain, 'notes', 'Sticky notes.md'), mdText = fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : ''
is('Tiffany\'s brain gets the notes as plain words (her chats can read them)', /## Plumber/.test(mdText) && /Call Dave on Wednesday/.test(mdText) && !/<b>/.test(mdText), mdText)
is('a private note never goes there', !/4471/.test(mdText))
r = ask('notes.save', { note: { id: 'bad id!', html: 'x' } }); is('a note with no proper id is refused', !r.ok && /id/.test(r.error), r)
r = ask('notes.save', { note: { id: 'n-0009', html: 'x'.repeat(400001) } }); is('a note too long to keep is refused with a reason', !r.ok && /too long/.test(r.error), r)
r = ask('notes.delete', { note: 'n-0001' }); is('deleting moves it to the bin (30 days)', r.ok && r.data.notes.length === 1 && r.data.bin[0]?.id === 'n-0001' && r.data.bin[0].title === 'Plumber', r)
await nap(80); is('and out of the brain (only the private note is left: nothing to show)', !fs.existsSync(md))
r = ask('notes.restore', { note: 'n-0001' }); is('Undo brings it straight back', r.ok && r.data.notes.some(n => n.id === 'n-0001') && !r.data.bin.length, r)
r = ask('notes.restore', { note: 'n-0001' }); is('restoring twice says it is not in the bin', !r.ok, r)
r = ask('notes.brain', { on: false }); await nap(80); is('the switch "Tiffany can read these" off: the copy goes', r.ok && r.data.brain === false && !fs.existsSync(md), r)
ask('notes.brain', { on: true }); await nap(80); is('and on again: it comes back', fs.existsSync(md))
brainOn = false; is('with the brain off in Workstation, the switch says so (off)', ask('notes.list').data.brain === false); brainOn = true
O = make(); is('the notes are still there for the next start', ask('notes.list').data.notes.length === 2)
is('a note\'s words: lines, list points and ticks', textOf('<div>Shop</div><ul data-check=""><li data-done="1">milk</li><li>eggs</li></ul><ul><li>a</li></ul>').includes('- [x] milk') && textOf('<ul data-check=""><li>eggs</li></ul>').includes('- [ ] eggs'), textOf('<div>Shop</div><ul data-check=""><li data-done="1">milk</li><li>eggs</li></ul>'))
is('a note\'s title is its first line (and "Empty note" when blank)', titleOf({ html: '<div><br></div><div>  Ideas &amp; plans</div><div>more</div>' }) === 'Ideas & plans' && titleOf({ html: '' }) === 'Empty note')

// ================= saving as it is made, never over another file
const rec = path.join(tmp, 'home', 'Documents', 'Sound recordings')
r = ask('save.begin', { dir: rec, base: 'Recording 2026-12-29 20.00.00', ext: 'm4a' }); const tok = r.data?.token
is('a recording starts a hidden part file in Documents\\Sound recordings (made if missing)', r.ok && fs.existsSync(r.data.tmp) && path.basename(r.data.tmp).startsWith('~') && r.data.tmp.endsWith('.m4a.part'), r)
ask('save.part', { token: tok, data: Buffer.from('first second ').toString('base64') }); r = ask('save.part', { token: tok, data: Buffer.from('and the next').toString('base64') })
is('pieces add up as they come', r.ok && r.data.bytes === 25, r)
r = ask('list', { dir: rec, kinds: ['audio'] }); is('a recording being made is not listed, and not "recovered" while it is still being made', r.ok && r.data.items.length === 0 && r.data.recovered.length === 0, r)
r = ask('save.end', { token: tok }); const first = r.data?.path
is('the end names it', r.ok && path.basename(first) === 'Recording 2026-12-29 20.00.00.m4a' && fs.readFileSync(first, 'utf8') === 'first second and the next', r)
is('and no part file is left behind', fs.readdirSync(rec).every(n => !n.endsWith('.part')))
r = ask('save', { dir: rec, base: 'Recording 2026-12-29 20.00.00', ext: 'm4a', data: Buffer.from('other').toString('base64') })
is('the same name again is never written over: "(2)"', r.ok && path.basename(r.data.path) === 'Recording 2026-12-29 20.00.00 (2).m4a' && fs.readFileSync(first, 'utf8').startsWith('first'), r)
r = ask('save.part', { token: tok, data: 'AAAA' }); is('a finished recording takes no more pieces', !r.ok, r)
r = ask('save.begin', { dir: rec, base: 'x', ext: 'exe' }); is('only the kinds of file these apps make can be saved (no .exe)', !r.ok && /kind/.test(r.error), r)
r = ask('save.begin', { dir: 'relative\\dir', base: 'x', ext: 'm4a' }); is('a folder that isn\'t a full path is refused', !r.ok, r)
r = ask('save.begin', { dir: rec, base: '..\\..\\evil:name?', ext: 'webm' }); is('a name can\'t climb out of its folder', r.ok && path.dirname(r.data.tmp) === rec && !/[\\:?]/.test(path.basename(r.data.tmp).slice(0, -5)), r); ask('save.cancel', { token: r.data?.token })
is('cancelling removes its part file', fs.readdirSync(rec).every(n => !n.endsWith('.part')))
r = ask('save.begin', { dir: rec, base: 'Empty', ext: 'm4a' }); r = ask('save.end', { token: r.data.token }); is('a recording with nothing in it is not kept', !r.ok && /Nothing/.test(r.error) && !fs.readdirSync(rec).some(n => /^Empty/.test(n)), r)
// a recording cut short by a crash: its part file is still there next time
fs.writeFileSync(path.join(rec, '~Recording 2026-12-28 09.10.11 0123456789abcdef01.webm.part'), 'cut short'); const old = new Date(Date.now() - 3600e3); fs.utimesSync(path.join(rec, '~Recording 2026-12-28 09.10.11 0123456789abcdef01.webm.part'), old, old)
clock = Date.now() + 60000; O = make(); r = ask('list', { dir: rec, kinds: ['audio', 'video'] }) /* a .webm may be either */
is('a recording cut short last time comes back as "(recovered)"', r.ok && r.data.recovered.length === 1 && r.data.items.some(i => i.name === 'Recording 2026-12-28 09.10.11 (recovered).webm'), r)
is('the list is newest first, with sizes and kinds', r.data.items.length === 3 && r.data.items.every(i => /audio|video/.test(i.kind) && i.size > 0) && r.data.items[0].at >= r.data.items.at(-1).at, r.data.items)
fs.writeFileSync(path.join(rec, 'notes.txt'), 'x'); is('other files are not listed', !ask('list', { dir: rec, kinds: ['audio'] }).data.items.some(i => i.name === 'notes.txt'))
r = ask('list', { dir: path.join(tmp, 'nowhere'), kinds: ['audio'] }); is('a folder not made yet is just empty', r.ok && r.data.items.length === 0, r)

// ================= renaming
r = ask('rename', { path: first, name: 'Band practice' }); is('rename keeps the kind of file and the folder', r.ok && r.data.path === path.join(rec, 'Band practice.m4a') && fs.existsSync(r.data.path), r)
r = ask('rename', { path: path.join(rec, 'Recording 2026-12-29 20.00.00 (2).m4a'), name: 'Band practice.m4a' }); is('never over another file: it says which', !r.ok && /already a file called Band practice\.m4a/.test(r.error), r)
r = ask('rename', { path: path.join(rec, 'Band practice.m4a'), name: '   ' }); is('an empty name asks for one', !r.ok && /Type a name/.test(r.error), r)
r = ask('rename', { path: path.join(rec, 'Band practice.m4a'), name: 'CON' }); is('Windows\' own names (CON, NUL...) are refused', !r.ok, r)
r = ask('rename', { path: path.join(rec, 'Band practice.m4a'), name: 'band PRACTICE' }); is('changing only capitals works', r.ok && path.basename(r.data.path) === 'band PRACTICE.m4a', r)
r = ask('rename', { path: path.join(rec, 'gone.m4a'), name: 'x' }); is('a file not there any more says so', !r.ok && /not there/.test(r.error), r)
is('names Windows accepts', cleanName('a/b:c*?"<>|. ') === 'a b c' && cleanName('x'.repeat(300)).length === 120)
is('people\'s order: 2 before 10', ['Track 10', 'track 2', 'Track 1'].sort(byName).join() === 'Track 1,track 2,Track 10')
is('a free name counts up', path.basename(freeName(rec, 'band PRACTICE', '.m4a')) === 'band PRACTICE (2).m4a')
is('kinds by name', kindOf('a.JPG') === 'image' && kindOf('b.flac') === 'audio' && kindOf('c.mkv') === 'video' && kindOf('d.txt') === null)

// ================= folders (Photos, Music, Videos)
const pics = path.join(tmp, 'home', 'Pictures'); fs.mkdirSync(path.join(pics, 'Holiday 2026'), { recursive: true }); fs.mkdirSync(path.join(pics, '~temp')); for (const n of ['img 10.png', 'img 2.jpg', 'img 1.webp', 'clip.mp4', 'readme.txt', 'desktop.ini']) fs.writeFileSync(path.join(pics, n), 'x')
r = ask('dir', { path: pics, kinds: ['image'] })
is('a folder: its folders and its pictures, in people\'s order', r.ok && r.data.files.map(f => f.name).join() === 'img 1.webp,img 2.jpg,img 10.png' && r.data.dirs.map(d => d.name).join() === 'Holiday 2026', r.data)
is('it says its name and the folder above', r.data.name === 'Pictures' && r.data.parent === path.join(tmp, 'home'))
r = ask('dir', { path: pics, kinds: ['video'] }); is('only the kinds asked for', r.data.files.map(f => f.name).join() === 'clip.mp4')
r = ask('dir', { path: path.join(pics, 'nope') }); is('a missing folder says so plainly', !r.ok && /not there/.test(r.error), r)
fs.writeFileSync(path.join(pics, 'clip.srt'), '1\n00:00:01,000 --> 00:00:02,500\nHello\n'); fs.writeFileSync(path.join(pics, 'clip.en.vtt'), 'WEBVTT\n'); fs.writeFileSync(path.join(pics, 'other.srt'), 'x')
r = ask('near', { path: path.join(pics, 'clip.mp4') }); is('subtitles beside a video are found by their name (.srt, .en.vtt), not others', r.ok && r.data.subs.length === 2 && r.data.subs.every(p => /clip\./.test(p)), r)
r = ask('read', { path: path.join(pics, 'clip.srt') }); is('and read', r.ok && r.data.text.includes('Hello'), r)
r = ask('read', { path: path.join(pics, 'readme.txt') }); is('nothing else is read this way', !r.ok, r)
r = ask('url', { paths: [path.join(pics, 'img 2.jpg'), 'relative.png', 42] }); is('private addresses only for full paths', r.ok && Object.keys(r.data.urls).length === 1, r)
ask('keep', { k: 'music', v: { folder: 'C:\\Music', vol: 0.5 } }); for (let i = 0; i < 320; i++) ask('keep', { k: 'spots', v: { ['C:\\v' + i + '.mp4']: { t: 30, d: 100, at: i } } }); ask('keep', { k: 'spots', v: { 'C:\\v319.mp4': null } })
r = ask('kept'); is('small things are remembered: the music folder, where each video was left (the last 300)', r.data.music?.vol === 0.5 && Object.keys(r.data.spots).length === 299 && !r.data.spots['C:\\v0.mp4'] && !('C:\\v319.mp4' in r.data.spots), Object.keys(r.data.spots ?? {}).length)
r = ask('keep', { k: '__proto__', v: 1 }); is('odd keys are refused', !r.ok)

// ================= songs' own tags
const PNG = (() => { const w = 2, h = 2, raw = Buffer.alloc((w * 4 + 1) * h, 200); const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }; const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]) })()
const ss = n => Buffer.from([n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127])
const frame = (v, id, body) => { const s = Buffer.alloc(4); if (v === 4) ss(body.length).copy(s); else s.writeUInt32BE(body.length); return Buffer.concat([Buffer.from(id), s, Buffer.alloc(2), body]) }
const id3 = (v, frames) => { const body = Buffer.concat(frames); return Buffer.concat([Buffer.from('ID3'), Buffer.from([v, 0, 0]), ss(body.length), body]) }
const songs = path.join(tmp, 'songs'); fs.mkdirSync(songs)
fs.writeFileSync(path.join(songs, 'a.mp3'), Buffer.concat([id3(3, [frame(3, 'TIT2', Buffer.concat([Buffer.from([0]), Buffer.from('Midnight Drive', 'latin1')])), frame(3, 'TPE1', Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from('Søren & Ünа', 'utf16le')])), frame(3, 'TALB', Buffer.concat([Buffer.from([0]), Buffer.from('Night Roads\0', 'latin1')])), frame(3, 'APIC', Buffer.concat([Buffer.from([0]), Buffer.from('image/png\0', 'latin1'), Buffer.from([3, 0]), PNG]))]), Buffer.alloc(400)]))
let t = tagsOf(path.join(songs, 'a.mp3')); is('MP3 (ID3 2.3): title, artist (UTF-16), album and its cover', t.title === 'Midnight Drive' && t.artist === 'Søren & Ünа' && t.album === 'Night Roads' && /^data:image\/png;base64,/.test(t.art ?? ''), { ...t, art: t.art?.slice(0, 30) })
fs.writeFileSync(path.join(songs, 'b.mp3'), Buffer.concat([id3(4, [frame(4, 'TIT2', Buffer.concat([Buffer.from([3]), Buffer.from('Ünïcode Sung', 'utf8')])), frame(4, 'TPE1', Buffer.concat([Buffer.from([3]), Buffer.from('Band', 'utf8')]))]), Buffer.alloc(100)]))
t = tagsOf(path.join(songs, 'b.mp3')); is('MP3 (ID3 2.4, UTF-8)', t.title === 'Ünïcode Sung' && t.artist === 'Band' && !t.art, t)
const le = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }, be = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b }, blk = (type, last, d) => Buffer.concat([Buffer.from([(last ? 128 : 0) | type, d.length >> 16 & 255, d.length >> 8 & 255, d.length & 255]), d])
const vc = (...c) => Buffer.concat([le(3), Buffer.from('ref'), le(c.length), ...c.map(s => Buffer.concat([le(Buffer.byteLength(s)), Buffer.from(s)]))])
const fpic = Buffer.concat([be(3), be(9), Buffer.from('image/png'), be(0), be(2), be(2), be(32), be(0), be(PNG.length), PNG])
fs.writeFileSync(path.join(songs, 'c.flac'), Buffer.concat([Buffer.from('fLaC'), blk(0, false, Buffer.alloc(34)), blk(4, false, vc('TITLE=Rain', 'ARTIST=Låke', 'album=Weather')), blk(6, true, fpic), Buffer.alloc(50)]))
t = tagsOf(path.join(songs, 'c.flac')); is('FLAC: its comments (any capitals) and picture', t.title === 'Rain' && t.artist === 'Låke' && t.album === 'Weather' && /^data:image\/png/.test(t.art ?? ''), { ...t, art: t.art?.slice(0, 30) })
const box = (n, ...kids) => { const d = Buffer.concat(kids); return Buffer.concat([be(d.length + 8), Buffer.from(n, 'latin1'), d]) }, dat = (ty, v) => box('data', be(ty), be(0), v)
fs.writeFileSync(path.join(songs, 'd.m4a'), Buffer.concat([box('ftyp', Buffer.from('M4A isom')), box('moov', box('mvhd', Buffer.alloc(20)), box('udta', box('meta', Buffer.alloc(4), box('hdlr', Buffer.alloc(25)), box('ilst', box('\u00a9nam', dat(1, Buffer.from('Ocean'))), box('\u00a9ART', dat(1, Buffer.from('Wåves'))), box('\u00a9alb', dat(1, Buffer.from('Blue'))), box('covr', dat(14, PNG))))))]))
t = tagsOf(path.join(songs, 'd.m4a')); is('M4A: its boxes and cover', t.title === 'Ocean' && t.artist === 'Wåves' && t.album === 'Blue' && /^data:image\/png/.test(t.art ?? ''), { ...t, art: t.art?.slice(0, 30) })
fs.writeFileSync(path.join(songs, 'e.wav'), Buffer.from('RIFF....WAVEfmt ')); is('a song with no tags: nothing, no error', JSON.stringify(tagsOf(path.join(songs, 'e.wav'))) === '{}')
fs.writeFileSync(path.join(songs, 'f.mp3'), Buffer.concat([Buffer.from('ID3'), Buffer.from([3, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f]), Buffer.from('TIT2'), Buffer.from([0xff, 0xff, 0xff, 0xff])])); is('a damaged tag: nothing, no error', typeof tagsOf(path.join(songs, 'f.mp3')) === 'object')
r = ask('tags.many', { paths: [path.join(songs, 'a.mp3'), path.join(songs, 'gone.mp3')] }); is('a list of songs: the words only (no covers), missing ones empty', r.ok && r.data.tags[path.join(songs, 'a.mp3')].title === 'Midnight Drive' && !r.data.tags[path.join(songs, 'a.mp3')].art && JSON.stringify(r.data.tags[path.join(songs, 'gone.mp3')]) === '{}', r)
r = ask('tags', { path: path.join(songs, 'a.mp3'), art: false }); is('one song without its cover when not wanted', r.ok && !r.data.art && r.data.title === 'Midnight Drive', r)

// ================= the private address serves songs and videos (with ranges, for seeking), only what was asked
{ const V = viewer({ say: () => { } }); await nap(150); const f = path.join(songs, 'a.mp3'), u = V.link(f), n = V.link(path.join(songs, 'readme.txt'))
  const get = (url, h = {}) => new Promise(ok => http.get(url, { headers: h }, s => { const c = []; s.on('data', d => c.push(d)); s.on('end', () => ok({ code: s.statusCode, h: s.headers, b: Buffer.concat(c) })) }).on('error', e => ok({ code: 0, e })))
  let g = await get(u); is('a song is served at its private address', g.code === 200 && g.h['content-type'] === 'audio/mpeg' && g.b.length === fs.statSync(f).size, g.code)
  g = await get(u, { Range: 'bytes=10-19' }); is('in pieces, for seeking', g.code === 206 && g.b.length === 10)
  is('only pictures, songs and videos get one', n === null && V.link(path.join(tmp, 'nothing.mp4')) === null)
  g = await get(u.replace(/\/[a-f0-9]{32}\//, '/' + '0'.repeat(32) + '/')); is('a guessed key gets nothing', g.code === 404); V.close() }

// ================= the launcher's entries in the test-mode shell core
if (!fs.existsSync(exe)) is('the shell core is built (build-shell.cmd)', false, exe)
else {
  const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id, WS_TOOLS_DIR: path.join(tmp, 'tools') } }); kids.push(core)
  await new Promise((ok, no) => { const t = setTimeout(() => no(Error('the test core did not start')), 15000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); ok() } }) })
  const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise((ok, no) => { sock.once('connect', ok); sock.once('error', no) })
  const waiting = new Map(); let n = 0; readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
  const q = (x, ms = 60000) => new Promise(ok => { const i = ++n; const t = setTimeout(() => { waiting.delete(i); ok({ ok: false, error: 'no answer' }) }, ms); waiting.set(i, o => { clearTimeout(t); ok(o) }); sock.write(JSON.stringify({ id: i, ...x }) + '\n') })
  const a = await q({ do: 'apps.list' }), apps = a.data?.apps ?? []
  is('the launcher\'s list comes from the test core', a.ok && apps.length > 5, a.error)
  for (const [sp, name] of [['stickies', /^Sticky notes$|^Sticky Notes/i], ['recorder', /^Sound recorder$|^Sound Recorder|^Voice Recorder/i], ['camera', /^Camera$/i], ['photos', /^Photos/i], ['music', /^Music$|^Media Player|^Groove/i], ['video', /^Videos$|^Movies & TV|^Films & TV/i]]) {
    const x = apps.filter(p => p.special === sp), win = x.find(p => p.kind !== 'workstation')
    is(`the list has one ${sp} that opens ours (${x.map(p => p.name).join(', ') || 'none'}${win ? ': Windows\' own, under its own name' : ': ours, as Windows\' is missing'})`, x.length === 1 && name.test(x[0].name), x)
    if (!x.length) continue
    const l = await q({ do: 'apps.launch', app: x[0].id }); is(`  opening it answers "handled: ${sp}" (the screen opens ours; nothing starts)`, l.ok && l.data.handled === sp && l.data.pid === 0, l)
    const ic = await q({ do: 'apps.icon', app: x[0].id }); is(`  it has a picture`, ic.ok && /^data:image\/png;base64,/.test(ic.data.png ?? ''), ic.error)
  }
  is('never two Photos: Windows\' Photos (on this PC the OneDrive Photos package) is the one that opens ours', apps.filter(p => /^Photos$/i.test(p.name)).length <= 1, apps.filter(p => /^Photos$/i.test(p.name)))
  is('never two of one: no other app in the list is marked as one of these', ['stickies', 'recorder', 'camera', 'photos', 'music', 'video'].every(sp => apps.filter(p => p.special === sp).length <= 1))
  await q({ do: 'quit' }, 5000); sock.destroy()
}

// ================= the host lets only our Camera and Sound recorder windows use the camera and microphone (the real rule, compiled)
{ const csc = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f)), dir = path.join(tmp, 'lets'); fs.mkdirSync(dir)
  let out = ''; try { execFileSync(csc, ['-nologo', '-target:exe', '-platform:x86', '-nowarn:649', '-out:' + path.join(dir, 'LetsPoke.exe'), '-r:' + path.join(root, 'app', 'Microsoft.Web.WebView2.Core.dll'), '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', '-r:System.Web.Extensions.dll', path.join(root, 'src', 'AppWindow.cs'), path.join(root, 'tests', 'shell', 'LetsPoke.cs')], { stdio: 'pipe' }); fs.copyFileSync(path.join(root, 'app', 'Microsoft.Web.WebView2.Core.dll'), path.join(dir, 'Microsoft.Web.WebView2.Core.dll')); out = execFileSync(path.join(dir, 'LetsPoke.exe'), { encoding: 'utf8', windowsHide: true }) } catch (e) { out = 'error ' + (e.stdout?.toString() ?? '') + e.message }
  const rows = out.trim().split(/\r?\n/).map(l => l.split('|')), yes = rows.filter(r => r[3] === 'True').map(r => r[0] + ' ' + r[1]).sort()
  is('the host\'s rule is asked every case (each app, each kind of permission, three addresses)', rows.length > 100 && rows.every(r => r.length === 4), out.slice(0, 300))
  is('only these are allowed: the camera and microphone for Camera, the microphone for Sound recorder, from our own page', yes.join() === 'camera Camera,camera Microphone,recorder Microphone', yes.join())
  is('  a page that only looks like ours gets nothing', !rows.some(r => r[3] === 'True' && !r[2].startsWith('https://workstation.local/shared/')))
  const src = fs.readFileSync(path.join(root, 'src', 'AppWindow.cs'), 'utf8')
  is('  and the decision is never kept in the browser\'s profile (the desktop\'s page never inherits it)', /a\.SavesInProfile = false/.test(src) && /PermissionRequested \+= \(s, a\) => \{ a\.State = Lets\(App, a\.PermissionKind, a\.Uri, origin\)/.test(src)) }

try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
