// Notifications (src/shell/Notify*.cs) against the test-mode shell core, with a stand-in notification source: nothing is registered,
// no certificate is touched, no notification setting is changed, nothing is shown and nothing is taken from Windows' own list.
// Covers reading a notification's text (words, pictures, buttons, boxes, kind, progress), the list and its events, dismissing and
// clearing, clicks (what each would start), Windows' Snooze and Dismiss, quiet hours (and their end), what is new, Windows' database
// read with Windows' own SQLite (a stand-in file), filling in a listener's notification from it, keeping quiet hours across a restart,
// the helper with no package (it says so), the package build (files only), and Windows' real listener, read-only (counts only).
//   node tests/shell-notify-test.mjs            (VERBOSE=1: every check)
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), helper = path.join(root, 'app', 'WorkstationNotes.exe'), id = process.env.WS_SHELL_TEST_ID || 'notify'
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(x).slice(0, 500))) }
const note = s => console.log('note  ' + s), nap = ms => new Promise(r => setTimeout(r, ms))
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'shell-notify-'))), dir = path.join(tmp, 'notes')

// ---- pictures to point notifications at: PNGs made here
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
function png(w, h, f) { const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b, a] = f(x, y); raw.set([r, g, b, a], y * (w * 4 + 1) + 1 + x * 4) } } const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]) }
const sizeOf = url => { const b = Buffer.from(String(url).split(',')[1] ?? '', 'base64'); if (b[0] === 137) return [b.readUInt32BE(16), b.readUInt32BE(20)]; for (let i = 2; i < b.length - 9; i++) if (b[i] === 0xff && (b[i + 1] === 0xc0 || b[i + 1] === 0xc2)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; return null }
const hero = path.join(tmp, 'hero pic.png'), inline = path.join(tmp, 'inline.png'), face = path.join(tmp, 'face.png'), big = path.join(tmp, 'huge.png')
fs.writeFileSync(hero, png(1600, 800, (x, y) => [30 + x % 200, 60, 120 + y % 100, 255])); fs.writeFileSync(inline, png(300, 200, () => [200, 120, 40, 255])); fs.writeFileSync(face, png(256, 256, (x, y) => [x, y, 160, (x - 128) ** 2 + (y - 128) ** 2 < 128 ** 2 ? 255 : 0]))
fs.writeFileSync(big, Buffer.alloc(17 << 20, 1))
const fileUrl = f => 'file:///' + f.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace('%3A', ':')
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

// ---- the test core
let core, sock, n = 0; const waiting = new Map(), events = []
async function start() {
    core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id, WS_NOTES_DIR: dir } })
    await new Promise((r, j) => { const t = setTimeout(() => j(Error('the core did not start')), 20000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
    sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
    readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) events.push(o) })
}
async function stop() { try { await ask({ do: 'quit' }) } catch {} sock.destroy(); await new Promise(r => { if (core.exitCode !== null) return r(); core.once('exit', r); setTimeout(r, 5000) }) }
const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n'); setTimeout(() => { if (waiting.delete(i)) r({ ok: false, error: 'no answer' }) }, 20000) })
const heard = (ev, f = () => true) => events.filter(e => e.ev === ev && f(e.data))
const until = async (f, ms = 5000) => { for (let i = 0; i < ms / 50; i++) { const v = f(); if (v) return v; await nap(50) } return f() }
const list = async () => (await ask({ do: 'notes.list' })).data

try {
    await start()
    let a = await ask({ do: 'hello' }); is('the notifications part is loaded', a.data.parts.includes('notes'), JSON.stringify(a.data.parts)); is('in test mode', a.data.test === true)
    let L = await list()
    is('notes.list answers with nothing yet, from the stand-in', L && L.source === 'standin' && Array.isArray(L.notes) && L.notes.length === 0 && L.unread === 0, JSON.stringify(L))
    is('quiet hours start off', L.quiet.on === false && L.quiet.until === 0); is('it says whether Windows has notifications switched off (read only)', typeof L.windowsOff === 'boolean'); is('and that it is the test copy', L.test === true)

    // ---- a notification's own text
    const rich = `<toast launch="action=open&amp;id=42" scenario="reminder" activationType="foreground"><visual><binding template="ToastGeneric">
      <text>Dinner with Sam</text><text>Tonight at 7:30 at the usual place.</text><text>Bring the  photos\tfrom the trip.</text><text placement="attribution">via Calendar</text>
      <image placement="hero" src="${esc(fileUrl(hero))}"/><image src="${esc(inline)}"/><image placement="appLogoOverride" hint-crop="circle" src="${esc(fileUrl(face))}"/>
      <progress title="Upload" value="0.4" valueStringOverride="4 of 10 photos" status="Uploading..."/></binding></visual>
      <actions><input id="reply" type="text" placeHolderContent="Type a reply"/><input id="snoozeTime" type="selection" defaultInput="15"><selection id="5" content="5 minutes"/><selection id="15" content="15 minutes"/><selection id="60" content="1 hour"/></input>
      <action content="Send" arguments="action=reply&amp;id=42" hint-inputId="reply" activationType="background"/><action content="Map" arguments="https://maps.example.com/?q=usual" activationType="protocol"/>
      <action activationType="system" arguments="snooze" hint-inputId="snoozeTime" content=""/><action activationType="system" arguments="dismiss" content=""/><action content="Copy link" arguments="copy" placement="contextMenu"/></actions></toast>`
    a = await ask({ do: 'notes.test.parse', xml: rich }); const P = a.data
    is('the title and the lines are read, spaces tidied', a.ok && P.title === 'Dinner with Sam' && JSON.stringify(P.lines) === JSON.stringify(['Tonight at 7:30 at the usual place.', 'Bring the photos from the trip.']), JSON.stringify(P?.lines ?? a.error))
    is('the "via" line is kept apart', P.attribution === 'via Calendar')
    is('what a click sends, how, and its kind', P.launch === 'action=open&id=42' && P.how === 'foreground' && P.scenario === 'reminder')
    const hs = sizeOf(P.heroImage), is_ = sizeOf(P.image), fs_ = sizeOf(P.avatar)
    is('the big picture comes from its file (file:///, spaces and all), made no wider than the pop-up needs', P.heroImage?.startsWith('data:image/png;base64,') && hs && hs[0] === 720 && hs[1] === 360, JSON.stringify(hs))
    is('a picture in the text, from a plain path, kept at its size', P.image?.startsWith('data:image/') && is_ && is_[0] === 300 && is_[1] === 200, JSON.stringify(is_))
    is('the picture in place of the app\'s logo, round', P.avatar?.startsWith('data:image/png') && P.round === true && fs_ && fs_[0] === 96, JSON.stringify(fs_))
    is('the progress bar: its words and how far', Math.abs(P.progressValue - 0.4) < 1e-9 && P.progress === 'Upload · Uploading... · 4 of 10 photos', P.progress)
    is('the boxes: a reply box and a list to pick from', P.inputs.length === 2 && P.inputs[0].id === 'reply' && P.inputs[0].type === 'text' && P.inputs[0].placeholder === 'Type a reply' && P.inputs[1].type === 'selection' && P.inputs[1].value === '15' && P.inputs[1].choices.map(c => c.id).join() === '5,15,60', JSON.stringify(P.inputs))
    const bt = P.buttons.map(b => [b.content, b.how, b.input ?? null, b.context])
    is('the buttons, in order, with how each goes back and which box goes with it', JSON.stringify(bt) === JSON.stringify([['Send', 'background', 'reply', false], ['Map', 'protocol', null, false], ['Snooze', 'system', 'snoozeTime', false], ['Dismiss', 'system', null, false], ['Copy link', 'foreground', null, true]]), JSON.stringify(bt))
    is('each button has its own id', new Set(P.buttons.map(b => b.id)).size === P.buttons.length)
    a = await ask({ do: 'notes.test.parse', xml: `<toast><visual><binding template="ToastGeneric"><text>Pics</text><image placement="hero" src="https://example.com/x.png"/><image src="ms-appx:///Assets/none.png"/><image src="${esc(big)}"/><image src="C:\\no\\such.png"/></binding></visual></toast>` })
    is('web pictures, other apps\' package pictures, huge files and missing files are left out (nothing is fetched)', a.ok && !a.data.heroImage && !a.data.image, JSON.stringify(a.data).slice(0, 300))
    a = await ask({ do: 'notes.test.parse', xml: `<toast><visual><binding template="ToastGeneric"><text>T</text></binding></visual><actions hint-systemCommands="SnoozeAndDismiss"/></toast>` })
    is('Windows\' own "Snooze and Dismiss" shortcut becomes those two buttons', a.ok && a.data.buttons.map(b => b.args).join() === 'snooze,dismiss' && a.data.buttons.every(b => b.how === 'system'))
    a = await ask({ do: 'notes.test.parse', xml: `<toast><visual><binding template="ToastText02"><text id="1">Old style</text><text id="2">Second line</text></binding></visual></toast>` })
    is('an old-style notification (ToastText02) is read too', a.ok && a.data.title === 'Old style' && a.data.lines[0] === 'Second line')
    a = await ask({ do: 'notes.test.parse', xml: `<?xml version="1.0"?><!DOCTYPE t [<!ENTITY x SYSTEM "file:///C:/Windows/win.ini">]><toast><visual><binding template="ToastGeneric"><text>&x;</text></binding></visual></toast>` })
    is('a notification that tries to read a file through its XML is refused', a.ok === false, JSON.stringify(a))
    a = await ask({ do: 'notes.test.parse', xml: `<toast><visual><binding template="ToastGeneric"><text>${'Long '.repeat(400)}</text><text>${'line '.repeat(500)}</text></binding></visual></toast>` })
    is('very long words are cut, with an ellipsis', a.ok && a.data.title.length <= 200 && a.data.title.endsWith('…') && a.data.lines[0].length <= 1200)

    // ---- the list and its events
    events.length = 0
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', app: 'Google Chrome', title: 'New message', lines: ['Sam: are you coming?'] } }); const c1 = a.data?.id
    let e = await until(() => heard('note.added', d => d.note.id === c1)[0])
    is('a new notification is told (note.added), to pop up, as new', a.ok && e && e.data.pop === true && e.data.unread === 1 && e.data.note.unread === true && e.data.note.title === 'New message', JSON.stringify(e ?? a))
    is('it says the app\'s name', e?.data.note.app === 'Google Chrome')
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', title: 'Done', old: true, time: Date.now() - 3600e3 } }); const c2 = a.data.id
    e = await until(() => heard('note.added', d => d.note.id === c2)[0])
    is('one that was there before we looked is listed, never popped up, and not new', e && e.data.pop === false && e.data.note.unread === false, JSON.stringify(e?.data))
    is('an app with no name given is named from its app id (or the Start list)', /Calculator/.test(e?.data.note.app ?? ''), e?.data.note.app)
    a = await ask({ do: 'notes.test.add', note: { aumid: '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe', title: 'Quiet one', silent: true } }); const c3 = a.data.id
    e = await until(() => heard('note.added', d => d.note.id === c3)[0])
    is('one the app asked not to pop up only goes in the list', e && e.data.pop === false && e.data.note.unread === true, JSON.stringify(e?.data))
    is('a desktop app\'s id names it plainly', /powershell/i.test(e?.data.note.app ?? ''), e?.data.note.app)
    L = await list(); is('the list has all three, newest first', L.notes.length === 3 && L.notes[0].id === c3 && L.notes.at(-1).id === c2 && L.unread === 2, JSON.stringify(L.notes.map(x => [x.id, x.time])))

    // ---- quiet hours
    events.length = 0; a = await ask({ do: 'notes.quiet', on: true })
    is('quiet hours switch on (until switched off)', a.ok && a.data.quiet.on === true && a.data.quiet.until === 0 && heard('notes.changed', d => d.quiet.on).length === 1)
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', title: 'While quiet' } }); e = await until(() => heard('note.added', d => d.note.id === a.data.id)[0])
    is('while quiet nothing pops up, but it is listed and counted', e && e.data.pop === false && e.data.unread === 3, JSON.stringify(e?.data))
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', xml: '<toast scenario="alarm"><visual><binding template="ToastGeneric"><text>Wake up</text></binding></visual></toast>' } }); e = await until(() => heard('note.added', d => d.note.id === a.data.id)[0])
    is('alarms, calls and urgent ones still pop up while quiet', e && e.data.pop === true && e.data.note.scenario === 'alarm', JSON.stringify(e?.data))
    a = await ask({ do: 'notes.quiet', on: true, minutes: 60 }); is('quiet for an hour says until when', a.ok && a.data.quiet.on && Math.abs(a.data.quiet.until - (Date.now() + 3600e3)) < 5000, JSON.stringify(a.data?.quiet))
    a = await ask({ do: 'notes.quiet', on: true, minutes: 99999 }); is('quiet hours can\'t be set for longer than a week', a.ok === false)
    events.length = 0; await ask({ do: 'notes.test.now', ms: Date.now() + 3601e3 }); await nap(1300)
    L = await list(); is('when the hour is over quiet hours end by themselves, and the screen is told', L.quiet.on === false && heard('notes.changed', d => !d.quiet.on).length >= 1, JSON.stringify(L.quiet))
    await ask({ do: 'notes.test.now', ms: Date.now() })

    // ---- dismiss, clear, take back
    events.length = 0; a = await ask({ do: 'notes.dismiss', note: c1 }); e = await until(() => heard('note.removed', d => d.note === c1)[0])
    L = await list(); is('Dismiss takes one away and says so', a.ok && e && e.data.why === 'dismissed' && !L.notes.some(x => x.id === c1), JSON.stringify(e))
    a = await ask({ do: 'notes.dismiss', note: c1 }); is('dismissing one that is gone says it plainly', a.ok === false && /gone/.test(a.error))
    await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', title: 'Chrome 2' } }); await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', title: 'Chrome 3' } }); await nap(200)
    events.length = 0; a = await ask({ do: 'notes.clear', app: 'chrome' }); await nap(200); L = await list()
    is('Clear for one app takes only that app\'s', a.ok && !L.notes.some(x => x.aumid === 'Chrome') && L.notes.length === 3 && heard('note.removed', d => d.why === 'cleared').length === 3, JSON.stringify(L.notes.map(x => x.aumid)))
    events.length = 0; await ask({ do: 'notes.test.remove', note: c3 }); e = await until(() => heard('note.removed', d => d.note === c3)[0])
    is('when the app takes one back itself, it goes (why: gone)', e?.data.why === 'gone')
    a = await ask({ do: 'notes.clear' }); L = await list(); is('Clear all empties the list, and nothing is new', a.ok && L.notes.length === 0 && L.unread === 0)

    // ---- clicks: what each would start (test mode starts nothing)
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Microsoft.Todos_8wekyb3d8bbwe!App', xml: rich } }); const r1 = a.data.id; await nap(150)
    L = await list(); const R = L.notes.find(x => x.id === r1)
    a = await ask({ do: 'notes.open', note: r1, button: R.buttons.find(b => b.content === 'Send').id, inputs: { reply: 'On my way!' } })
    is('a button with a box sends the app its arguments and what was typed (a Store app: started with them)', a.ok && a.data.would.way === 'store' && a.data.would.args === 'action=reply&id=42' && a.data.would.inputs.reply === 'On my way!' && a.data.would.aumid === 'Microsoft.Todos_8wekyb3d8bbwe!App', JSON.stringify(a))
    is('and once clicked it goes from the list, as on Windows', await until(() => heard('note.removed', d => d.note === r1 && d.why === 'opened')[0]))
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Microsoft.Todos_8wekyb3d8bbwe!App', xml: rich } }); const r2 = a.data.id; await nap(150)
    L = await list(); a = await ask({ do: 'notes.open', note: r2, button: L.notes.find(x => x.id === r2).buttons.find(b => b.content === 'Map').id })
    is('a "protocol" button opens its address', a.ok && a.data.would.way === 'protocol' && a.data.would.address === 'https://maps.example.com/?q=usual', JSON.stringify(a))
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Some.Tool', xml: '<toast launch="C:\\Windows\\System32\\calc.exe" activationType="protocol"><visual><binding template="ToastGeneric"><text>Sneaky</text></binding></visual></toast>' } }); await nap(150)
    a = await ask({ do: 'notes.open', note: a.data.id }); is('a "protocol" launch that is really a program path is never run as one', a.ok && a.data.would.way !== 'protocol', JSON.stringify(a))
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', title: 'Plain', xml: '<toast launch="--profile=1"><visual><binding template="ToastGeneric"><text>Plain</text></binding></visual></toast>' } }); await nap(150)
    a = await ask({ do: 'notes.open', note: a.data.id }); is('a desktop app starts by its activator if it has one, or from its Start entry', a.ok && ['activator', 'app'].includes(a.data.would.way) && a.data.would.args === '--profile=1', JSON.stringify(a))
    note('Chrome on this PC: ' + (a.data?.would?.way === 'activator' ? 'its own click handler ' + a.data.would.clsid : 'no click handler found, started from Start'))
    a = await ask({ do: 'notes.open', note: 123456789 }); is('opening one that is gone says so', a.ok === false)
    a = await ask({ do: 'notes.test.add', note: { aumid: 'Microsoft.Todos_8wekyb3d8bbwe!App', xml: rich } }); const r3 = a.data.id; await nap(150)
    a = await ask({ do: 'notes.open', note: r3, button: 'b99' }); is('a button that is not there says so', a.ok === false && /button/.test(a.error), JSON.stringify(a))

    // ---- Windows' own Snooze and Dismiss
    L = await list(); const sz = L.notes.find(x => x.id === r3).buttons.find(b => b.args === 'snooze')
    events.length = 0; a = await ask({ do: 'notes.open', note: r3, button: sz.id, inputs: { snoozeTime: '15' } })
    is('Snooze puts it away for the time picked', a.ok && a.data.way === 'snooze' && a.data.minutes === 15 && heard('note.removed', d => d.note === r3 && d.why === 'snoozed').length === 1 && !(await list()).notes.some(x => x.id === r3), JSON.stringify(a))
    events.length = 0; await ask({ do: 'notes.test.now', ms: Date.now() + 16 * 60e3 }); e = await until(() => heard('note.added', d => d.note.id === r3)[0], 3000)
    is('and it comes back as new when the time is up, and pops up again', e && e.data.pop === true && e.data.note.unread === true && e.data.note.source === 'snoozed', JSON.stringify(e?.data).slice(0, 200))
    await ask({ do: 'notes.test.now', ms: Date.now() })
    a = await ask({ do: 'notes.open', note: r3, button: sz.id, inputs: { snoozeTime: 'lots' } }); is('a snooze time that is not a number is 5 minutes', a.ok && a.data.minutes === 5)
    a = await ask({ do: 'notes.test.add', note: { aumid: 'X.Y_abc!App', xml: rich } }); await nap(150); L = await list()
    a = await ask({ do: 'notes.open', note: a.data.id, button: L.notes[0].buttons.find(b => b.args === 'dismiss').id }); is('Windows\' Dismiss button dismisses', a.ok && a.data.way === 'dismiss')

    // ---- what is new
    await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', title: 'n1' } }); await ask({ do: 'notes.test.add', note: { aumid: 'Chrome', title: 'n2' } }); await nap(150)
    is('new ones are counted', (await list()).unread >= 2)
    events.length = 0; a = await ask({ do: 'notes.seen' }); L = await list()
    is('once the list is looked at nothing is new, and the screen is told', a.ok && L.unread === 0 && L.notes.every(x => !x.unread) && heard('notes.changed', d => d.unread === 0).length === 1)
    await ask({ do: 'notes.clear' })

    // ---- Windows' database, read with Windows' own SQLite (a stand-in file with Windows' tables)
    const t0 = Date.now() - 60e3
    a = await ask({ do: 'notes.test.db', put: [{ id: 500, aumid: 'Discord', xml: '<toast launch="discord://channel/1"><visual><binding template="ToastGeneric"><text>Ana</text><text>lol</text></binding></visual></toast>', time: t0 }, { id: 501, aumid: 'Microsoft.Outlook_8wekyb3d8bbwe!App', xml: '<toast><visual><binding template="ToastGeneric"><text>Mail</text></binding></visual><actions><action content="Archive" arguments="archive" activationType="background"/></actions></toast>', time: t0 + 1000, silent: true }] })
    is('the stand-in database is written (temp folder)', a.ok && a.data.file.startsWith(dir), JSON.stringify(a))
    events.length = 0; a = await ask({ do: 'notes.test.source', kind: 'database' }); await nap(300); L = await list()
    is('read straight from Windows\' database: both are listed, as already there (no pop-up)', a.ok && L.source === 'database' && L.notes.length === 2 && heard('note.added').every(x => x.data.pop === false), JSON.stringify(a) + ' ' + JSON.stringify(L.notes.map(x => x.id)))
    const d0 = L.notes.find(x => x.id === 500), d1 = L.notes.find(x => x.id === 501)
    is('with their words, app, time and what a click sends', d0?.title === 'Ana' && d0.lines[0] === 'lol' && d0.aumid === 'Discord' && Math.abs(d0.time - t0) < 1000 && d0.launch === 'discord://channel/1', JSON.stringify(d0).slice(0, 300))
    is('Windows\' "no pop-up" mark and the buttons come through', d1?.silent === true && d1.buttons[0]?.content === 'Archive', JSON.stringify(d1).slice(0, 300))
    events.length = 0; await ask({ do: 'notes.test.db', put: [{ id: 502, aumid: 'Discord', xml: '<toast><visual><binding template="ToastGeneric"><text>New one</text></binding></visual></toast>' }] })
    e = await until(() => heard('note.added', d => d.note.id === 502)[0], 6000); is('a new one in the database arrives within a few seconds, and pops up', e && e.data.pop === true && e.data.note.title === 'New one', JSON.stringify(e?.data).slice(0, 200))
    events.length = 0; await ask({ do: 'notes.test.db', drop: [500] }); e = await until(() => heard('note.removed', d => d.note === 500)[0], 6000); is('one Windows takes out of it goes from the list', e?.data.why === 'gone')
    a = await ask({ do: 'notes.dismiss', note: 501 }); is('Dismiss there hides it (Windows\' copy stays as it is)', a.ok && !(await list()).notes.some(x => x.id === 501))
    a = await ask({ do: 'notes.open', note: 502 }); is('a click on a database one works the same way', a.ok && ['activator', 'app'].includes(a.data.would.way), JSON.stringify(a))

    // ---- a listener notification filled in from Windows' database (same number)
    await ask({ do: 'notes.test.source', kind: 'standin' }); await ask({ do: 'notes.test.db', put: [{ id: 777, aumid: 'Spotify', xml: `<toast launch="spotify:track:1" activationType="protocol"><visual><binding template="ToastGeneric"><text>Now playing</text><text>Song · Artist</text><image placement="hero" src="${esc(hero)}"/></binding></visual><actions><action content="Skip" arguments="skip"/></actions></toast>` }] })
    events.length = 0; await ask({ do: 'notes.test.add', note: { id: 777, aumid: 'Spotify', app: 'Spotify', title: 'Now playing', lines: ['Song · Artist'] } })
    e = await until(() => heard('note.added', d => d.note.id === 777)[0])
    is('the listener\'s words are kept, and Windows\' copy adds the picture, the button and the click', e && e.data.note.title === 'Now playing' && e.data.note.heroImage?.startsWith('data:image/') && e.data.note.buttons[0]?.content === 'Skip' && e.data.note.launch === 'spotify:track:1' && e.data.note.how === 'protocol', JSON.stringify(e?.data.note ?? {}).slice(0, 300))
    is('a message with a big picture stays small enough for the screen (under 200 KB)', JSON.stringify(e?.data ?? {}).length < 200000)

    // ---- refusals in test mode
    a = await ask({ do: 'notes.access' }); is('test mode never asks Windows for access', a.ok === false)
    a = await ask({ do: 'notes.reconnect' }); is('nor goes looking for a real source by itself', a.ok === false)

    // ---- quiet hours are kept across a restart of the core
    await ask({ do: 'notes.quiet', on: true, minutes: 30 }); await stop(); await start(); L = await list()
    is('quiet hours are kept across a restart (with their end)', L.quiet.on === true && L.quiet.until > Date.now() + 25 * 60e3, JSON.stringify(L.quiet))
    await ask({ do: 'notes.quiet', on: false })

    // ---- Windows' real listener, read-only: no registration needed on Windows 11 (counts only, nothing read out, nothing taken away)
    a = await ask({ do: 'notes.test.source', kind: 'listener' }); note('Windows\' listener here, with no package: ' + a.data?.access)
    if (a.data?.access === 'Allowed') {
        await nap(2500); L = await list()
        is('Windows\' listener lists this PC\'s notifications with no package at all (read-only)', L.source === 'listener' && Array.isArray(L.notes) && L.notes.every(x => Number.isInteger(x.id) && typeof x.app === 'string'), JSON.stringify({ source: L.source, n: L.notes.length }))
        note(L.notes.length + ' notification(s) listed; ' + L.notes.filter(x => x.buttons.length).length + ' with buttons from Windows\' copy')
    } else note('Windows\' listener is not allowed here without a package: the core would use the helper or the database')
    await ask({ do: 'notes.test.source', kind: 'standin' })
    await stop()
} catch (x) { is('ran to the end', false, x.stack) }

// ---- the helper, with no package registered: it runs, says it has no identity, and changes nothing
if (fs.existsSync(helper)) {
    let s = ''; try { s = execFileSync(helper, ['--status'], { encoding: 'utf8', windowsHide: true, timeout: 15000 }) } catch (x) { s = String(x.stdout ?? '') }
    let j = null; try { j = JSON.parse(s) } catch {}
    is('the helper runs and says it has no package identity here (not registered)', j && j.identity === false && j.package === null && typeof j.access === 'string', s)
    is('and it never tries Windows\' change event (with a package it crashes Windows\' notification service)', j && !('events' in j), s)
    const h = spawn(helper, ['--serve'], { windowsHide: true }); const lines = []; readline.createInterface({ input: h.stdout }).on('line', l => lines.push(l))
    await until(() => lines.length >= 2, 8000); h.stdin.end(); await new Promise(r => { h.once('exit', r); setTimeout(r, 5000) })
    const hi = lines.map(l => { try { return JSON.parse(l) } catch { return {} } }).find(m => m.t === 'hello')
    is('serving, it says hello first (identity false) and ends when its input closes', hi && hi.identity === false && h.exitCode !== null, lines.slice(0, 2).join(' | ').slice(0, 300))
} else is('the helper is built (build-shell.cmd)', false)

// ---- the package: built from its manifest into a temp folder (makeappx; nothing registered, signed or installed)
const sdk = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin\\10.0.26100.0\\x64\\makeappx.exe'
if (fs.existsSync(sdk)) {
    const out = path.join(tmp, 'pkg'); let said = ''
    try { said = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'installer', 'notes', 'notes-package.ps1'), '-Build', '-Out', out], { encoding: 'utf8', windowsHide: true, timeout: 60000 }) } catch (x) { said = String(x.stdout ?? '') + String(x.stderr ?? '') }
    const m = fs.existsSync(path.join(out, 'layout', 'AppxManifest.xml')) ? fs.readFileSync(path.join(out, 'layout', 'AppxManifest.xml'), 'utf8') : ''
    is('the sparse package builds', fs.existsSync(path.join(out, 'WorkstationNotes.msix')) && fs.statSync(path.join(out, 'WorkstationNotes.msix')).size > 1000, said)
    is('with the listener capability, an external location, no Start entry and WorkstationNotes.exe as its program', /uap3:Capability Name="userNotificationListener"/.test(m) && /AllowExternalContent>true/.test(m) && /AppListEntry="none"/.test(m) && /Executable="WorkstationNotes.exe"/.test(m) && /Publisher="CN=Workstation Dev"/.test(m))
    const man = fs.readFileSync(path.join(root, 'src', 'notes', 'notes.manifest'), 'utf8')
    is('the helper\'s own manifest names the same package, publisher and app', /packageName="Workstation.Notes"/.test(man) && /publisher="CN=Workstation Dev"/.test(man) && /applicationId="Notes"/.test(man) && /<Application Id="Notes"/.test(m))
    let refused = ''; try { execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'installer', 'notes', 'notes-package.ps1'), '-Register', '-Out', out], { encoding: 'utf8', windowsHide: true, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (x) { refused = String(x.stderr ?? '') + String(x.stdout ?? '') }
    is('registering it outside Windows Sandbox is refused', /only done inside Windows Sandbox/.test(refused), refused.slice(0, 300))
} else note('no Windows SDK here: the package build was not tried')

try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
