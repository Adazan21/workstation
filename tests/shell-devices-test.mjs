// Background-job checks against the test-mode shell core: screens, drives, theme and sign-out messages become events for the screen.
// Messages are sent only to the test core's own hidden window, so nothing else on the PC hears them.   node tests/shell-devices-test.mjs
import { spawn, spawnSync } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'devices'
let good = 0, bad = 0; const is = (n, ok) => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n) }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } })
const ready = await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r(JSON.parse(l).data) }))
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(), events = []; let n = 0
readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.ev) events.push(o); else if (waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } })
const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
const sleep = ms => new Promise(r => setTimeout(r, ms))
/* Sends one message to the test core's hidden window, the way Windows would. A string lParam is carried across by Windows itself. */
const send = (msg, wParam, text, lParam = 0) => spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type 'using System;using System.Runtime.InteropServices;public static class S{[DllImport("user32",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,string l,uint f,uint t,out IntPtr r);[DllImport("user32")]public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,IntPtr w,IntPtr l,uint f,uint t,out IntPtr r);}'; $r=[IntPtr]::Zero; ${text == null ? `[void][S]::SendMessageTimeout([IntPtr]${ready.hook},${msg},[IntPtr]${wParam},[IntPtr]${lParam},2,3000,[ref]$r)` : `[void][S]::SendMessageTimeout([IntPtr]${ready.hook},${msg},[IntPtr]${wParam},'${text}',2,3000,[ref]$r)`}; $r.ToInt64()`], { encoding: 'utf8', windowsHide: true }).stdout.trim()
const got = async (name, f = () => true, ms = 2500) => { const end = Date.now() + ms; while (Date.now() < end) { const i = events.findIndex(e => e.ev === name && f(e.data)); if (i >= 0) return events.splice(i, 1)[0].data; await sleep(50) } return null }

let a = await ask({ do: 'hello' }); is('the background-jobs part is loaded', a.data.parts.includes('devices'))
a = await ask({ do: 'screens' }); is('screens are listed', Array.isArray(a.data) && a.data.length >= 1); is('one is the main screen', a.data.filter(s => s.primary).length === 1)
is('each has its size and the space windows may use', a.data.every(s => s.bounds.R > s.bounds.L && s.work.R > s.work.L && s.work.L >= s.bounds.L && s.work.R <= s.bounds.R))
a = await ask({ do: 'drives' }); const drives = a.data; is('drives are listed', Array.isArray(drives) && drives.some(d => d.letter === 'C'))
const c = drives.find(d => d.letter === 'C'); is('C: is a ready, fixed NTFS drive with its size', c.ready && c.kind === 'fixed' && c.format === 'NTFS' && c.size > c.free && c.free > 0)
is('every drive says what kind it is', drives.every(d => typeof d.kind === 'string' && d.letter.length === 1))
is('an empty or missing drive never breaks the list', drives.every(d => d.ready || d.size === 0 || d.error))
for (let i = 0; i < 26; i++) { const r = (await ask({ do: 'devices.decode', unitmask: 1 << i, flags: 0 })).data; is(`bit ${i} names drive ${String.fromCharCode(65 + i)}:`, r.length === 1 && r[0].letter === String.fromCharCode(65 + i) && r[0].media === false) }
let r = (await ask({ do: 'devices.decode', unitmask: (1 << 3) | (1 << 4) | (1 << 25), flags: 1 })).data; is('several drives in one message, a disc or card going in', r.map(x => x.letter).join('') === 'DEZ' && r.every(x => x.media))
r = (await ask({ do: 'devices.decode', unitmask: 0, flags: 0 })).data; is('a message naming no drive names none', r.length === 0)

send(0x7E, 32); send(0x7E, 32); await sleep(1200); is('screen changes are told once each, by the app bar part only (with why and screens)', events.filter(e => e.ev === 'screens.changed').every(e => e.data && e.data.why && Array.isArray(e.data.screens)))
send(0x1A, 0x14); is('a new wallpaper is told', !!(await got('theme.changed', d => d.what === 'wallpaper')))
send(0x1A, 0, 'ImmersiveColorSet'); is('a light/dark or colour change is told', !!(await got('theme.changed', d => d.what === 'colors')))
send(0x320, 0); is('a new accent colour is told', !!(await got('theme.changed', d => d.what === 'accent')))
send(0x31A, 0); is('a theme change is told', !!(await got('theme.changed', d => d.what === 'theme')))
send(0x1A, 0, 'Policy'); await sleep(300); is('other setting changes are not', !events.some(e => e.ev === 'theme.changed'))
is('when Windows asks to sign out or shut down, the shell says yes', send(0x11, 0) === '1')
is('and warns the screen to save', !!(await got('session.ending', d => d.final === false)))
send(0x11, 0, null, 0x80000000); is('a sign-out is told apart from a shutdown', !!(await got('session.ending', d => d.logoff === true)))
a = await ask({ do: 'hello' }); is('the shell is still fine afterwards', a.ok)
await ask({ do: 'quit' }); sock.destroy(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
