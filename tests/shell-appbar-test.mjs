// App bar checks: docked toolbars, the work area, "where is my tray icon?" and full-screen apps. Runs WorkstationShell.exe in test
// mode beside the real Explorer, on made-up screens far off the real ones. Docked toolbars ask through Windows' own SHAppBarMessage
// from 64- and 32-bit stand-ins on a private desktop that is never shown, and with hand-built messages. Nothing on the real taskbar,
// work area or registry is touched, and nothing takes the keyboard.   node tests/shell-appbar-test.mjs
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
process.env.WS_SHELL_TEST_ID ??= 'appbar'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wsappbar-'))
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n); if (!ok && why !== undefined) console.log('      got ' + JSON.stringify(why)) }
const kids = [], sleep = ms => new Promise(r => setTimeout(r, ms))
const done = () => { for (const k of kids) try { k.stdin?.end(); k.kill() } catch { } setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }, 300) }
process.on('uncaughtException', e => { is('no unexpected error: ' + e.message, false); done() })

/* Lines from a program, with a way to wait for the next one that matches. */
function watch(p) {
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  return { seen, next: (f, ms = 4000) => new Promise(r => { const old = seen.find(f); if (old) { seen.splice(seen.indexOf(old), 1); return r(old) } const w = { f: l => { if (!f(l)) return false; seen.splice(seen.indexOf(l), 1); return true }, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) }
}
const rect = (L, T, R, B) => ({ L, T, R, B }), same = (a, b) => !!a && !!b && a.L === b.L && a.T === b.T && a.R === b.R && a.B === b.B

/* 0. Build the stand-ins, 64- and 32-bit. */
const poke = { 64: path.join(tmp, 'AppBarPoke64.exe'), 32: path.join(tmp, 'AppBarPoke32.exe') }
for (const bits of [64, 32]) execFileSync(CSC, ['-nologo', '-platform:' + (bits === 64 ? 'x64' : 'x86'), '-out:' + poke[bits], path.join(root, 'tests', 'shell', 'AppBarPoke.cs')])
is('the shell core is built', fs.existsSync(exe)); is('the 64- and 32-bit stand-ins are built', fs.existsSync(poke[64]) && fs.existsSync(poke[32]))

/* 1. Test mode, and its pipe. */
const core = spawn(exe, ['--test'], { windowsHide: true }); kids.push(core); const out = watch(core)
const ready = await out.next(l => l.includes('"ev":"ready"'), 8000); is('test mode starts', !!ready)
if (!ready) done()
const { tray, hook } = JSON.parse(ready).data
/* "ready" comes just before the pipe opens, so try for a moment. */
let sock; for (let i = 0; i < 40 && !sock; i++) { const c = net.connect('\\\\.\\pipe\\workstation-shell-test' + process.env.WS_SHELL_TEST_ID); if (await new Promise(r => { c.once('connect', () => r(true)); c.once('error', () => r(false)) })) sock = c; else await sleep(100) }
is('its pipe opens', !!sock); if (!sock) done()
const pipe = watch({ stdout: sock })
let id = 0; const ask = async (q, ms) => { const n = ++id; sock.write(JSON.stringify({ id: n, ...q }) + '\n'); const l = await pipe.next(l => l.startsWith(`{"id":${n},`), ms); return l ? JSON.parse(l) : null }
const ev = (name, f = () => true, ms) => pipe.next(l => { if (!l.startsWith('{"ev":"' + name + '"')) return false; return f(JSON.parse(l).data) }, ms)
const state = async () => (await ask({ do: 'appbar.state' }))?.data
const fresh = () => { pipe.seen.length = 0 } /* forget events seen so far, so the next wait only sees new ones */
let a = await ask({ do: 'hello' }); is('the app bar part started', a?.data?.parts?.includes('appbar'), a?.data?.parts)

let s = await state(); const realBefore = s?.screens?.map(m => ({ device: m.device, current: m.current }))
is('it reports this PC\'s screens', s && s.screens.length > 0 && s.screens.every(m => m.device && m.rect && m.work && m.current))
is('test mode says it never sets the work area', s && s.test === true && s.setsWorkArea === false)

/* 2. Made-up screens, far off the real ones: A (main, 1920x1080) and B (1280x1024 at 150%) beside it. */
const A = rect(-30000, -20000, -28080, -18920), B = rect(-28080, -20000, -26800, -18976)
fresh(); a = await ask({ do: 'appbar.test.monitors', monitors: [{ device: 'TEST-A', rect: A, primary: true }, { device: 'TEST-B', rect: B, dpi: 144 }] })
is('made-up screens are taken in test mode', a?.ok && a.data.screens.length === 2, a)
is('and the screen is told the screens changed', !!(await ev('screens.changed', d => d.screens.length === 2 && d.screens[0].device === 'TEST-A')))
s = await state(); const sA = () => s.screens.find(m => m.device === 'TEST-A'), sB = () => s.screens.find(m => m.device === 'TEST-B')
is('with no bar, the work area is the whole screen', same(sA().work, A) && same(sB().work, B)); is('scaling is reported', sB().dpi === 144)

/* 3. The 3D bar as the taskbar. */
const barA = rect(A.L, A.B - 48, A.R, A.B)
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA }] }); is('bar.set is accepted', a?.ok && a.data.changed === true, a)
s = await state(); is('the bar\'s room is kept free: maximised windows stop above it', same(sA().work, rect(A.L, A.T, A.R, barA.T)), sA())
is('a screen without the bar keeps all of it', same(sB().work, B))
is('the work area change is announced', !!(await ev('appbar.changed', d => d.screens.some(m => m.device === 'TEST-A' && m.work.B === barA.T))))
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA }] }); is('the same bar again changes nothing', a?.ok && a.data.changed === false)
a = await ask({ do: 'bar.set', screens: [{ rect: A, edge: 'bottom', bar: { left: barA.L, top: barA.T + 0.4, right: barA.R, bottom: barA.B } }] }); is('a screen can be named by its rectangle, and fractions are rounded', a?.ok && a.data.changed === false, a)
a = await ask({ do: 'bar.set' }); is('bar.set without screens is refused plainly', a && a.ok === false && /screens/.test(a.error))
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'middle', bar: barA }] }); is('an edge that is not one is refused', a && a.ok === false && /edge/.test(a.error))
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA }, { device: 'GONE', bar: barA }] }); is('a screen that is not there is reported, not fatal', a?.ok && a.data.unknown.includes('GONE'))

/* 4. Docked toolbars through Windows' own SHAppBarMessage: a private desktop whose Shell_TrayWnd hands on to the test core. */
const desk = 'WsAppBarTest' + process.env.WS_SHELL_TEST_ID + process.pid
const relay = spawn(poke[64], ['relay', desk, String(tray)], { windowsHide: true }); kids.push(relay); const ro = watch(relay)
is('the private desktop and its stand-in tray are up', !!(await ro.next(l => l.startsWith('relay '), 8000)))
function bar(bits, mode) {
  const p = spawn(poke[bits], ['bar', mode, mode === 'real' ? desk : String(tray)], { windowsHide: true }); kids.push(p); const o = watch(p)
  const b = { p, o, hwnd: 0, pid: 0 }
  b.ready = o.next(l => l.startsWith('bar '), 8000).then(l => { if (l) [b.hwnd, b.pid] = l.split(' ').slice(1).map(Number); return !!l })
  b.do = async c => { p.stdin.write(c + '\n'); const l = await o.next(l => l.startsWith('ok ' + c.split(' ')[0] + ' '), 6000); if (!l) return null; const n = l.split(' ').slice(2).map(Number); return { r: n[0], edge: n[1], rc: rect(n[2], n[3], n[4], n[5]) } }
  b.cb = (what, l, ms = 3000) => o.next(x => x === `cb ${what} ${l}`, ms)
  b.quiet = () => { o.seen.length = 0 }
  return b
}
const r64 = bar(64, 'real'), r32 = bar(32, 'real'); is('64- and 32-bit docked toolbars start on the private desktop', await r64.ready && await r32.ready)
const R = (b, x) => `${x.L} ${x.T} ${x.R} ${x.B}`
let t = await r64.do('taskbar'); is('64-bit: "where is the taskbar?" answers the bar\'s place and edge', t?.r === 1 && t.edge === 3 && same(t.rc, barA), t)
t = await r32.do('taskbar'); is('32-bit: the same answer', t?.r === 1 && t.edge === 3 && same(t.rc, barA), t)
is('the message arrives as 64 bytes from both', ro.seen.filter(l => l.startsWith('fwd 0 64 5 1')).length >= 2, ro.seen.slice(-3))
t = await r64.do('state'); is('the taskbar state: always on top, not hiding', t?.r === 2, t)
t = await r64.do('new'); is('a docked toolbar is registered', t?.r === 1); t = await r64.do('new'); is('twice is refused, as Explorer does', t?.r === 0)
t = await r64.do(`query 0 ${R(0, rect(A.L, A.T, A.L + 100, A.B))}`); is('asking for the left edge: it is told to stop above the 3D bar', t?.r === 1 && same(t.rc, rect(A.L, A.T, A.L + 100, barA.T)), t)
t = await r64.do(`set 0 ${R(0, rect(A.L, A.T, A.L + 100, A.B))}`); is('taking the left edge', t?.r === 1 && same(t.rc, rect(A.L, A.T, A.L + 100, barA.T)), t)
s = await state(); is('its room comes off the work area', same(sA().work, rect(A.L + 100, A.T, A.R, barA.T)), sA().work)
is('it is listed with its program', s.bars.some(b => b.hwnd === r64.hwnd && b.app === 'AppBarPoke64' && b.edge === 'left' && b.screen === 'TEST-A'))
r64.quiet()
t = await r32.do('new'); is('a 32-bit docked toolbar is registered', t?.r === 1)
t = await r32.do(`query 0 ${R(0, rect(A.L, A.T, A.L + 80, A.B))}`); is('a second one on the same edge stacks inside the first', t?.r === 1 && t.rc.L === A.L + 100 && t.rc.B === barA.T, t)
t = await r32.do(`set 0 ${R(0, rect(A.L + 100, A.T, A.L + 180, A.B))}`); is('and takes its place there', t?.r === 1 && same(t.rc, rect(A.L + 100, A.T, A.L + 180, barA.T)), t)
s = await state(); is('both come off the work area', sA().work.L === A.L + 180)
is('the first toolbar is told things moved (ABN_POSCHANGED), across 32/64 bits and desktops', !!(await r64.cb(1, 0)))
t = await r32.do(`query 1 ${R(0, rect(A.L, A.T, A.R, A.T + 30))}`); is('a top toolbar spans the screen: left toolbars give way to it, not it to them', t?.r === 1 && same(t.rc, rect(A.L, A.T, A.R, A.T + 30)), t)
t = await r32.do(`query 0 ${R(0, rect(B.L, B.T, B.L + 50, B.B))}`); is('on the other screen nothing is in the way', t?.r === 1 && same(t.rc, rect(B.L, B.T, B.L + 50, B.B)), t)

r64.quiet(); r32.quiet()
const barA2 = rect(A.L, A.B - 60, A.R, A.B)
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA2 }] })
is('when the 3D bar moves, every docked toolbar is told', !!(await r64.cb(1, 0)) && !!(await r32.cb(1, 0)))
t = await r64.do(`set 0 ${R(0, rect(A.L, A.T, A.L + 100, A.B))}`); is('and refits around it', same(t?.rc, rect(A.L, A.T, A.L + 100, barA2.T)), t)
s = await state(); is('the work area follows', same(sA().work, rect(A.L + 180, A.T, A.R, barA2.T)), sA().work)

/* Auto-hiding toolbars: one per edge of each screen. */
t = await r64.do('sethide 1 1'); is('an auto-hiding toolbar takes the top edge', t?.r === 1)
t = await r32.do('sethide 1 1'); is('a second one on that edge is refused', t?.r === 0)
t = await r32.do('gethide 1'); is('"who hides at the top?" names the first', t?.r === r64.hwnd, t)
t = await r32.do(`sethideex 1 1 ${R(0, B)}`); is('the top of the other screen is still free', t?.r === 1)
t = await r64.do(`gethideex 1 ${R(0, B)}`); is('and is named there', t?.r === r32.hwnd, t)
t = await r64.do('gethide 3'); is('nobody hides at the bottom', t?.r === 0)
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA2, autohide: true }] })
is('when the 3D bar hides itself, toolbars are told the state changed (ABN_STATECHANGE)', !!(await r64.cb(0, 0)))
t = await r64.do('state'); is('and the taskbar state says auto-hide', t?.r === 3, t)
t = await r64.do('gethide 3'); is('the bottom is held by the 3D bar itself', t?.r === tray, t)
s = await state(); is('an auto-hiding bar keeps no room', sA().work.B === A.B)
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA2, reserve: false }] }); s = await state()
is('a floating bar (reserve: false) keeps no room either', sA().work.B === A.B && sA().bar.reserve === false)
t = await r64.do('taskbar'); is('but still answers where it is', same(t?.rc, barA2))
a = await ask({ do: 'bar.set', screens: [{ device: 'TEST-A', edge: 'bottom', bar: barA2 }] })
t = await r64.do('sethide 1 0'); is('giving up the top edge', t?.r === 1); t = await r32.do('gethide 1'); is('leaves it free', t?.r === 0)

/* Other questions. */
fresh(); const asked = ev('bar.setstate', d => d.autohide === true)
t = await r64.do('setstate 1'); is('an app asking the taskbar to auto-hide is accepted', t?.r === 1); is('and the screen is asked (bar.setstate)', !!(await asked))
t = await r64.do('activate'); is('activate answers', t?.r === 1); t = await r64.do('moved'); is('window-moved answers', t?.r === 1)

/* 5. "Where is my tray icon?" through Windows' own Shell_NotifyIconGetRect. */
const icon = rect(-29000, -18960, -28976, -18936)
a = await ask({ do: 'tray.rects', rects: { [`w:${r64.hwnd}:7`]: icon, 'g:1b7c2f2e-5c51-4a52-9d1e-2b9b8f3a4c11': rect(10, 20, 30, 40) } }); is('tray.rects is accepted', a?.data?.count === 2, a)
t = await r64.do('iconrect 7'); is('64-bit: Windows\' own Shell_NotifyIconGetRect finds the icon where the screen drew it', t?.r === 0 && same(t.rc, icon), t)
t = await r32.do('iconrect 7'); is('32-bit: an icon of another app is not found', t?.r !== 0, t)
t = await r64.do('iconrect 8'); is('an unknown icon is not found', t?.r !== 0, t)
t = await r32.do('iconguid 1b7c2f2e-5c51-4a52-9d1e-2b9b8f3a4c11'); is('an icon known by its GUID', t?.r === 0 && same(t.rc, rect(10, 20, 30, 40)), t)
a = await ask({ do: 'tray.rects' }); is('tray.rects without rects is refused plainly', a && a.ok === false)

/* Leaving: removed, or gone without a word. */
r64.quiet()
t = await r32.do('remove'); is('a toolbar is removed', t?.r === 1)
is('the others are told', !!(await r64.cb(1, 0)))
s = await state(); is('and its room is given back', same(sA().work, rect(A.L + 100, A.T, A.R, barA2.T)), sA().work)
fresh(); r64.p.kill(); is('a toolbar whose app ends without a word', !!(await ev('appbar.changed', d => !d.bars.length, 5000)))
s = await state(); is('gives its room back too', same(sA().work, rect(A.L, A.T, A.R, barA2.T)), sA().work)
r32.p.stdin.write('exit\n')

/* 6. Hand-built messages straight to the test tray window, from 64- and 32-bit stand-ins. */
for (const bits of [64, 32]) {
  const w = bar(bits, 'raw'); await w.ready
  t = await w.do('new'); is(`hand-built ${bits}-bit: registered`, t?.r === 1)
  t = await w.do(`set 2 ${R(0, rect(B.R - 120, B.T, B.R, B.B))}`); is(`hand-built ${bits}-bit: the answer comes back through its own shared memory`, t?.r === 1 && same(t.rc, rect(B.R - 120, B.T, B.R, B.B)), t)
  s = await state(); is(`hand-built ${bits}-bit: the right edge of screen B is kept free`, sB().work.R === B.R - 120)
  t = await w.do('taskbar'); is(`hand-built ${bits}-bit: where is the taskbar`, t?.r === 1 && t.edge === 3 && same(t.rc, barA2), t)
  t = await w.do('badsize'); is(`hand-built ${bits}-bit: a message of the wrong size is refused`, t?.r === 0)
  t = await w.do('badinner'); is(`hand-built ${bits}-bit: a message with the wrong inner size is refused`, t?.r === 0)
  t = await w.do('iconrect 7'); is(`hand-built ${bits}-bit: an unknown icon answers 0`, t?.r === 1 && same(t.rc, rect(0, 0, 0, 0)))
  t = await w.do('remove'); is(`hand-built ${bits}-bit: removed`, t?.r === 1)
  w.p.stdin.write('exit\n')
}
a = await ask({ do: 'hello' }); is('the core is still fine after the odd messages', a?.ok)

/* 7. Full screen: a window covering screen A (made up, so it is off every real screen), shown without taking focus. */
const w = bar(64, 'raw'); await w.ready; await w.do('new'); await w.do(`set 1 ${R(0, rect(A.L, A.T, A.R, A.T + 40))}`); w.quiet()
fresh(); const f = spawn(poke[64], ['full', String(A.L), String(A.T), String(A.R), String(A.B)], { windowsHide: true }); kids.push(f); const fo = watch(f)
const fh = Number(((await fo.next(l => l.startsWith('full '), 8000)) || 'full 0').split(' ')[1]); is('the full-screen stand-in is up', fh > 0)
let e = await ev('fullscreen', d => d.device === 'TEST-A' && d.on, 5000); is('a window covering the whole screen is seen as full screen', !!e)
is('with its window and app', e && JSON.parse(e).data.hwnd === fh && JSON.parse(e).data.app === 'AppBarPoke64')
is('the docked toolbar on that screen is told (ABN_FULLSCREENAPP on)', !!(await w.cb(2, 1, 4000)))
s = await state(); is('the state shows it', sA().fullscreen === true && sB().fullscreen === false)
const fcmd = async c => { f.stdin.write(c + '\n'); return fo.next(l => l === 'done ' + c.split(' ')[0]) }
await fcmd(`style ${0x80000000 + 0x10000000 + 0x01000000 + 0x00040000}`) /* maximised, with a sizing border but no title bar of Windows' (Chrome, VS Code): an app under the bar, which keeps no strip */
is('a maximised app with only a sizing border covering the screen is not taken for a full-screen game', !!(await ev('fullscreen', d => d.device === 'TEST-A' && !d.on, 5000)))
await fcmd(`style ${0x80000000 + 0x10000000}`); is('borderless again (a game): full screen', !!(await ev('fullscreen', d => d.device === 'TEST-A' && d.on, 5000))); await sleep(300); w.quiet()
await fcmd(`front ${A.L + 100} ${A.T + 100} ${A.L + 1500} ${A.T + 900}`)
is('a big window in front ends full screen', !!(await ev('fullscreen', d => d.device === 'TEST-A' && !d.on, 5000)))
is('and the toolbar is told (ABN_FULLSCREENAPP off)', !!(await w.cb(2, 0, 4000)))
await fcmd('nofront'); is('when it goes, full screen is back', !!(await ev('fullscreen', d => d.device === 'TEST-A' && d.on, 5000)))
await fcmd(`front ${A.L + 100} ${A.T + 100} ${A.L + 300} ${A.T + 200}`); await sleep(2500); s = await state()
is('a small pop-up in front does not end it', sA().fullscreen === true); await fcmd('nofront')
await fcmd(`move ${A.L} ${A.T} ${A.R} ${A.B - 100}`); is('a window that no longer covers it all is not full screen', !!(await ev('fullscreen', d => d.device === 'TEST-A' && !d.on, 5000)))
await fcmd(`move ${B.L} ${B.T} ${B.R} ${B.B}`); is('full screen on the other screen is told for that screen', !!(await ev('fullscreen', d => d.device === 'TEST-B' && d.on, 5000)))
s = await state(); is('and only that one', sA().fullscreen === false && sB().fullscreen === true)
await fcmd('hide'); is('hiding it ends it', !!(await ev('fullscreen', d => d.device === 'TEST-B' && !d.on, 5000)))
f.stdin.write('exit\n'); w.p.stdin.write('remove\n'); await w.o.next(l => l.startsWith('ok remove')); w.p.stdin.write('exit\n')

/* 8. Screens or scaling changing: Windows tells the core's hidden window. */
fresh(); const sent = spawn(poke[64], ['send', String(hook), String(0x7E), '32'], { windowsHide: true }); const so = watch(sent)
is('a display change reaches the core', (await so.next(l => l.startsWith('sent'), 6000)) === 'sent 0')
is('and the screen is told to measure the bar again', !!(await ev('screens.changed', d => d.why === 'display', 4000)))
spawn(poke[64], ['send', String(hook), String(0x1A), String(0x2F)], { windowsHide: true }); await sleep(800)
s = await state(); is('a work-area setting change in test mode changes nothing', s && same(sA().work, rect(A.L, A.T, A.R, barA2.T)))

/* 9. Back to the real screens: this PC's work areas were never touched. */
a = await ask({ do: 'appbar.test.monitors', monitors: [] }); is('back to the real screens', a?.ok && !a.data.screens.some(m => m.device.startsWith('TEST-')))
s = await state(); is('every real work area is exactly as before', realBefore && s.screens.length === realBefore.length && s.screens.every(m => same(m.current, realBefore.find(x => x.device === m.device)?.current)), s.screens.map(m => m.current))
is('the work area as first found is remembered, for handing back', s.screens.every(m => same(m.original, m.current)))
a = await ask({ do: 'bar.set', screens: [] }); is('the bar can be taken off every screen', a?.ok && a.data.state.screens.every(m => !m.bar))

a = await ask({ do: 'quit' }); is('test mode quits on request', a?.data === true)
const code = await new Promise(r => { if (core.exitCode !== null) r(core.exitCode); core.once('exit', r); setTimeout(() => r('still running'), 5000) }); is('and is gone', code === 0)
sock.destroy(); done()
