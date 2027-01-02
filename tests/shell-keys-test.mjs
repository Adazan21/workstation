// Keyboard shortcut checks against the test-mode shell core: what each key means, and where snapped windows go. Test mode never
// watches the real keyboard, so nothing here can get in the way of whoever is typing.   node tests/shell-keys-test.mjs
import { spawn } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'keys'
let good = 0, bad = 0; const is = (n, ok) => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n) }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } })
await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(); let n = 0; readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
const decide = async (vk, mods = {}) => (await ask({ do: 'keys.decide', vk, win: true, ...mods })).data

let a = await ask({ do: 'hello' }); is('the keyboard part is loaded', a.data.parts.includes('keys'))
a = await ask({ do: 'keys.state' }); is('test mode never watches the keyboard', a.data.watching === false)
const V = { E: 0x45, D: 0x44, R: 0x52, I: 0x49, X: 0x58, A: 0x41, N: 0x4E, S: 0x53, M: 0x4D, L: 0x4C, V: 0x56, G: 0x47, P: 0x50, TAB: 0x09, LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28, DOT: 0xBE, PRT: 0x2C }
const want = { E: 'files', D: 'desktop', R: 'run', I: 'settings', X: 'power', A: 'quick', N: 'notifications', S: 'search', M: 'minimize-all', TAB: 'switcher', LEFT: 'snap:left', RIGHT: 'snap:right', UP: 'snap:up', DOWN: 'snap:down', G: 'gamebar' }
for (const [k, v] of Object.entries(want)) is(`Win+${k} means ${v}`, await decide(V[k]) === v)
for (let d = 1; d <= 9; d++) is(`Win+${d} opens app ${d} on the bar`, await decide(0x30 + d) === 'app:' + d)
is('Win+0 opens app 10', await decide(0x30) === 'app:10')
const shifted = { LEFT: 'screen:left', RIGHT: 'screen:right', M: 'restore-all', S: 'screenclip' }
for (const [k, v] of Object.entries(shifted)) is(`Win+Shift+${k} means ${v}`, await decide(V[k], { shift: true }) === v)
for (const k of ['L', 'P']) is(`Win+${k} is left to Windows`, await decide(V[k]) === null)
is('Win+V and Win+. are Workstation\'s own now (Windows\' need Explorer: typing.js)', await decide(V.V) === 'clipboard' && await decide(V.DOT) === 'emoji')
is('Win+Alt+R starts or stops a clip of the game (the Game Bar\'s own shortcut)', await decide(V.R, { alt: true }) === 'game-record')
is('Win+Alt+Print Screen takes a screenshot of the game (the Game Bar\'s own shortcut)', await decide(V.PRT, { alt: true }) === 'game-shot')
is('  with Ctrl or Shift as well, neither is ours', await decide(V.R, { alt: true, ctrl: true }) === null && await decide(V.PRT, { alt: true, shift: true }) === null)
is('Alt+Print Screen alone stays Windows\' own (the window in front, copied)', (await ask({ do: 'keys.decide', vk: V.PRT, alt: true })).data === null)
is('Win+Print Screen copies and saves every screen (Explorer did it; now Snip.cs)', await decide(V.PRT) === 'screenshot')
is('Ctrl+Shift+Win+E (the escape key) is never ours', await decide(V.E, { ctrl: true, shift: true }) === null)
for (const k of Object.keys(want)) is(`with Ctrl held, Win+${k} is left alone`, await decide(V[k], { ctrl: true }) === null)
for (const k of Object.keys(want)) if (k !== 'R') is(`with Alt held, Win+${k} is left alone`, await decide(V[k], { alt: true }) === null) /* Win+Alt+R is the Game Bar's clip key (above) */
for (const k of Object.keys(want)) is(`${k} without Win is not a shortcut`, (await ask({ do: 'keys.decide', vk: V[k] })).data === null)
for (let vk = 0x41; vk <= 0x5A; vk++) { const r = await decide(vk, { shift: true }); is(`Win+Shift+${String.fromCharCode(vk)} is only ours when listed`, r === null || ['restore-all', 'screenclip'].includes(r)) }

/* Snapping: a 1920x1040 work area; a window whose visible frame is 7 px inside its rect on the left, right and bottom (Windows 11). */
const work = { L: 0, T: 0, R: 1920, B: 1040 }, rect = { L: 93, T: 100, R: 907, B: 707 }, frame = { L: 100, T: 100, R: 900, B: 700 }
const snap = async (dir, w = work, f = frame, r = rect) => (await ask({ do: 'keys.snap', dir, work: w, frame: f, rect: r })).data
let s = await snap('left'); is('left half: the visible edge sits on the screen edge', s.L === -7 && s.T === 0 && s.R === 967 && s.B === 1047)
s = await snap('right'); is('right half starts at the middle', s.L === 953 && s.R === 1927 && s.T === 0 && s.B === 1047)
s = await snap('left', { L: 1920, T: 0, R: 4480, B: 1400 }); is('on a second screen it uses that screen', s.L === 1913 && s.R === 3200 + 7)
s = await snap('right', { L: -1280, T: 0, R: 0, B: 984 }); is('a screen to the left (negative positions) works', s.L === -640 - 7 && s.R === 7)
s = await snap('left', work, rect, rect); is('a window without invisible borders lands exactly on the half', s.L === 0 && s.R === 960 && s.B === 1040)
s = await snap('left', { L: 0, T: 60, R: 1920, B: 1080 }); is('a bar at the top is left uncovered', s.T === 60)
s = await snap('up'); is('up is left to Windows (maximise)', s.L === rect.L && s.R === rect.R)
for (let w = 800; w <= 7680; w += 160) { const t = await snap('left', { L: 0, T: 0, R: w, B: 1000 }, rect, rect), u = await snap('right', { L: 0, T: 0, R: w, B: 1000 }, rect, rect); is(`halves meet with no gap on a ${w} px screen`, t.R === u.L && t.L === 0 && u.R === w) }

a = await ask({ do: 'keys.do', action: 'desktop' }); is('test mode only says what a shortcut would do', a.data.would === 'desktop')
await ask({ do: 'quit' }); sock.destroy(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
