// Clipboard history, the emoji picker's and voice typing's typing, and their keys, against the test-mode shell core (src/shell/ClipHistory.cs,
// Typing.cs, Keys.cs). Test mode never watches or changes the real clipboard, never watches the keyboard and never types anything: items are
// stand-ins (clip.test.add, clip.test.read builds clipboard contents in memory), and typing only says what it would press. Nothing opens on
// the screen.   node tests/shell-typing-test.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'typing'
const clipDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-clip-'))
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + JSON.stringify(x)?.slice(0, 400))) }
async function start() {
  const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id, WS_CLIP_DIR: clipDir } })
  await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
  const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
  const waiting = new Map(), events = []; let n = 0
  readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) events.push(o) })
  const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
  return { core, sock, ask, events, quit: async () => { await ask({ do: 'quit' }); sock.destroy(); await new Promise(r => core.once('exit', r)) } }
}

let C = await start(), { ask } = C
let a = await ask({ do: 'hello' }); is('the clipboard history and typing parts are loaded', a.data.parts.includes('clip') && a.data.parts.includes('typing'), a.data.parts)

// ---- the keys
const decide = async (vk, mods = {}) => (await ask({ do: 'keys.decide', vk, win: true, ...mods })).data
is('Win+V opens Workstation\'s clipboard history (Windows\' needs Explorer)', await decide(0x56) === 'clipboard')
is('Win+. opens the emoji picker', await decide(0xBE) === 'emoji'); is('Win+; opens it too (Windows\' other key for it)', await decide(0xBA) === 'emoji')
is('Win+H starts voice typing', await decide(0x48) === 'dictate')
for (const vk of [0x56, 0xBE, 0xBA, 0x48]) { is(`with Ctrl held, Win+${vk.toString(16)} is left alone`, await decide(vk, { ctrl: true }) === null); is(`with Alt held, Win+${vk.toString(16)} is left alone`, await decide(vk, { alt: true }) === null) }
is('Win+Shift+V is not ours', await decide(0x56, { shift: true }) === null)
is('V without Win is not a shortcut', (await ask({ do: 'keys.decide', vk: 0x56 })).data === null)
is('Win+Ctrl+D (virtual desktops) is still left to Windows', await decide(0x44, { ctrl: true }) === null)
a = await ask({ do: 'keys.do', action: 'clipboard' }); is('test mode only says what Win+V would do', a.data.would === 'clipboard')

// ---- what text becomes when typed
const plan = async t => (await ask({ do: 'type.plan', text: t })).data
let p = await plan('hi'); is('plain letters are typed as themselves', p.length === 2 && p[0].u === 104 && p[1].u === 105, p)
p = await plan('😀'); is('an emoji is its two halves, in order', p.length === 2 && p[0].u === 0xD83D && p[1].u === 0xDE00, p)
p = await plan('👍🏽'); is('an emoji with a skin tone arrives whole (four halves)', p.length === 4 && String.fromCharCode(...p.map(x => x.u)) === '👍🏽', p)
p = await plan('👩‍💻'); is('a joined emoji keeps its joiner', String.fromCharCode(...p.map(x => x.u)) === '👩‍💻', p)
p = await plan('🇬🇧'); is('a flag (two letters) arrives whole', String.fromCharCode(...p.map(x => x.u)) === '🇬🇧', p)
p = await plan('a\r\nb\nc\rd'); is('line breaks are Enter, \\r\\n once', p.filter(x => x.vk === 13).length === 3 && p.filter(x => x.u).length === 4, p)
p = await plan('a\tb'); is('a tab is the Tab key', p[1].vk === 9, p)
p = await plan('a\u0007\u001bb\u007f'); is('other control characters are left out', p.length === 2, p)
p = await plan('x'.repeat(9000)); is('very long text is cut to 4,000 characters', p.length === 4000)
p = await plan(''); is('nothing to type is nothing', p.length === 0)
p = await plan('é ñ 中文 ∑'); is('accents, Chinese and symbols are typed as themselves', String.fromCharCode(...p.map(x => x.u)) === 'é ñ 中文 ∑', p)
a = await ask({ do: 'type.text', text: 'hi 😀', target: 1234 }); is('test mode types nothing, only says what it would', a.ok && a.data.would === 'type' && a.data.keys === 5 && a.data.target === 1234, a)

// ---- clipboard history, with stand-ins
a = await ask({ do: 'clip.state' }); is('test mode never watches the real clipboard', a.data.watching === false && a.data.on === true, a.data)
const add = q => ask({ do: 'clip.test.add', ...q }).then(r => r.data)
const list = q => ask({ do: 'clip.list', q }).then(r => r.data.items)
let k1 = (await add({ kind: 'text', text: 'first copy', from: 'notepad' })).key, k2 = (await add({ kind: 'text', text: 'second copy' })).key
let l = await list(); is('newest first', l[0].key === k2 && l[1].key === k1 && l[1].from === 'notepad', l)
await add({ kind: 'text', text: 'first copy' }); l = await list(); is('the same text copied again moves up, not twice', l.length === 2 && l[0].key === k1, l)
const kp = (await add({ kind: 'image', w: 800, h: 450 })).key; l = await list()
is('a picture has a small picture to show, its size kept', l[0].kind === 'image' && /^data:image\/png;base64,/.test(l[0].thumb) && l[0].w === 800 && l[0].h === 450, l[0])
const th = Buffer.from(l[0].thumb.split(',')[1], 'base64'); is('the small picture fits 320 by 180', th.readUInt32BE(16) <= 320 && th.readUInt32BE(20) <= 180, [th.readUInt32BE(16), th.readUInt32BE(20)])
const kf = (await add({ kind: 'files', files: ['C:\\Users\\me\\Documents\\Report.docx', 'C:\\Users\\me\\Pictures\\cat.jpg'] })).key; l = await list()
is('copied files are kept by name', l[0].kind === 'files' && l[0].files.length === 2 && l[0].text === 'Report.docx, cat.jpg', l[0])
is('an empty or blank text is not kept', !(await add({ kind: 'text', text: '   ' })).added)
await add({ kind: 'text', text: 'y'.repeat(2000) }); l = await list(); is('long text: the list shows the start and says there is more', l[0].text.length === 600 && l[0].long === true)
is('searching finds words in the text', (await list('second')).length === 1 && (await list('SECOND COPY'))[0].key === k2)
is('and in file names', (await list('report'))[0]?.key === kf)
is('"picture" finds pictures', (await list('picture'))[0]?.key === kp)
is('words in any order', (await list('copy first'))[0]?.key === k1)
is('nothing found is an empty list', (await list('zebra')).length === 0)
a = await ask({ do: 'clip.pin', key: k2, on: true }); is('an item can be pinned', a.data.pinned === true)
for (let i = 0; i < 40; i++) await add({ kind: 'text', text: 'filler ' + i })
l = await list(); is('25 are kept, as on Windows, plus the pinned one', l.length === 26 && l.some(x => x.key === k2 && x.pinned) && l.filter(x => !x.pinned).length === 25, l.length)
is('the oldest unpinned went first', !l.some(x => x.text === 'filler 0') && l.some(x => x.text === 'filler 39'))
a = await ask({ do: 'clip.paste', key: k2, target: 4321 }); is('pasting in test mode only says so', a.data.would === 'paste' && a.data.key === k2 && a.data.target === 4321, a)
l = await list(); is('a picked item becomes the newest', l[0].key === k2)
a = await ask({ do: 'clip.paste', key: 'nope' }); is('a missing item says so plainly', a.data.pasted === false && /no longer/.test(a.data.why), a)
const kim = (await add({ kind: 'image', w: 64, h: 64 })).key; await ask({ do: 'clip.pin', key: kim, on: true })
a = await ask({ do: 'clip.remove', key: (await list())[2].key }); is('one item can be removed', a.data === true)
a = await ask({ do: 'clip.clear' }); l = await list(); is('Clear all keeps the pinned ones', l.length === 2 && l.every(x => x.pinned), l)
is('the screen is told when the list changes', C.events.some(e => e.ev === 'clip.changed'))
await C.quit()
is('pins are kept on disk: the text and a picture file', fs.existsSync(path.join(clipDir, 'pins.json')) && fs.readdirSync(clipDir).filter(f => f.endsWith('.png')).length === 1)
C = await start(); ask = C.ask
l = await list(); is('pinned items come back after a restart, pictures too', l.length === 2 && l.some(x => x.key === k2 && x.text === 'second copy') && l.some(x => x.key === kim && /^data:image\/png/.test(x.thumb)), l)
await ask({ do: 'clip.pin', key: kim, on: false }); is('unpinning a picture removes its file', fs.readdirSync(clipDir).filter(f => f.endsWith('.png')).length === 0)
await add({ kind: 'text', text: 'loose' }); a = await ask({ do: 'clip.on', on: false }); l = await list()
is('turning history off forgets all but the pinned', a.data.on === false && l.length === 1 && l[0].key === k2, l)
await ask({ do: 'clip.on', on: true })

// ---- what is kept from the clipboard's contents (made in memory)
const read = q => ask({ do: 'clip.test.read', ...q }).then(r => r.data)
let r = await read({ text: 'hello' }); is('text on the clipboard is kept as text', r?.kind === 'text' && r.text === 'hello', r)
r = await read({ text: 'secret', marks: 'ExcludeClipboardContentFromMonitorProcessing' }); is('what a password manager marks private is never kept', r === null, r)
r = await read({ text: 'secret', marks: 'Clipboard Viewer Ignore' }); is('nor what an app asks clipboard viewers to ignore', r === null, r)
r = await read({ text: 'secret', marks: 'CanIncludeInClipboardHistory', include: 0 }); is('nor what an app says may not go in the history', r === null, r)
r = await read({ text: 'fine', marks: 'CanIncludeInClipboardHistory', include: 1 }); is('but what it allows is kept', r?.text === 'fine', r)
r = await read({ w: 120, h: 80 }); is('a picture is kept as a picture', r?.kind === 'image' && r.w === 120, r)
r = await read({ files: ['C:\\a.txt'], text: 'C:\\a.txt' }); is('files win over the text some apps put beside them', r?.kind === 'files' && r.files[0] === 'C:\\a.txt', r)
r = await read({}); is('an empty clipboard keeps nothing', r === null, r)
await C.quit(); fs.rmSync(clipDir, { recursive: true, force: true })
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
