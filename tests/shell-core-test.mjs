// Shell core checks. Runs WorkstationShell.exe in test mode beside the real Explorer, with a stand-in app window and a stand-in
// tray app, all off-screen and never taking the keyboard. Nothing on the real taskbar, tray or registry is touched.   node tests/shell-core-test.mjs
import { spawn, spawnSync, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wsshell-'))
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
let good = 0, bad = 0; const is = (n, ok) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n) }
const kids = [], sleep = ms => new Promise(r => setTimeout(r, ms)), done = () => { for (const k of kids) try { k.kill() } catch { } fs.rmSync(tmp, { recursive: true, force: true }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }
process.on('uncaughtException', e => { is('no unexpected error: ' + e.message, false); done() })

/* Lines from a program, with a way to wait for the next one that matches. */
function watch(p) {
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  return { seen, next: (f, ms = 4000) => new Promise(r => { const old = seen.find(f); if (old) { seen.splice(seen.indexOf(old), 1); return r(old) } const w = { f: l => { if (!f(l)) return false; seen.splice(seen.indexOf(l), 1); return true }, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) }
}
const run = (...a) => { const r = spawnSync(exe, a, { encoding: 'utf8', timeout: 20000, windowsHide: true }); return { code: r.status, out: r.stdout } }
const json = (...a) => { try { return JSON.parse(run(...a).out) } catch { return null } }

/* 0. Build the stand-ins. */
for (const n of ['TrayPoke', 'WinPoke']) execFileSync(CSC, ['-nologo', '-target:winexe', '-platform:x64', '-out:' + path.join(tmp, n + '.exe'), '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', path.join(root, 'tests', 'shell', n + '.cs')])
is('the shell core is built', fs.existsSync(exe))

/* 1. Read-only commands. */
const st = json('--status'); is('status answers', st && 'shell' in st)
/* this PC may be running the whole-desktop edition for real (its own account switched, no Explorer): then the checks that need Explorer as
   the desktop are skipped, and the real thing is never started from here (it would only find the running core's lock, but never try) */
const live = !!st && st.explorerDesktop === false && st.ours === true
if (live) console.log('note  this PC runs the whole-desktop edition (' + st.shell + '): the Explorer-only checks are skipped')
else { is('this account is not switched to it by a test', st && st.ours === false); is('Explorer is seen as the desktop here', st && st.explorerDesktop === true); is('the real thing refuses to start while Explorer is the desktop', run().code === 2) }
const list = json('--startup-list'); is('startup apps are listed', Array.isArray(list))
is('every entry says whether it is on', list.every(e => typeof e.on === 'boolean' && e.name && e.kind))
is('our own startup entry is marked ours, so it is never started twice', list.filter(e => /workstation(shell)?\.exe$/i.test(e.exe || '')).every(e => e.ours))
is('no entry would run a file that is not a program', list.every(e => !e.exe || e.file || /\.(exe|com|bat|cmd)$/i.test(e.exe) || !fs.existsSync(e.exe)))
const wins = json('--windows'); is('the open-windows list answers', Array.isArray(wins)); is('our own windows are never on it', wins.every(w => !/^WorkstationShell/.test(w.cls)))

/* 2. Reading startup commands the way Windows does, minus its unquoted-path mistake. */
const sp = path.join(tmp, 'a b'); fs.mkdirSync(sp); fs.copyFileSync(path.join(tmp, 'TrayPoke.exe'), path.join(sp, 'app.exe')); fs.writeFileSync(path.join(tmp, 'a'), 'not a program')
const split = c => json('--split', c) || {}
let s = split(`${sp}\\app.exe --x`); is('an unquoted path with a space finds the real program', s.exe === `${sp}\\app.exe` && s.args === '--x')
s = split(`${tmp}\\a b\\app.exe`); is('a stray file named like the first half is never taken as the program', s.exe === `${sp}\\app.exe`)
s = split(`${sp}\\app --y`); is('a program named without .exe is found', s.exe === `${sp}\\app.exe` && s.args === '--y')
s = split('"C:\\x y\\z.exe" -a -b'); is('a quoted path', s.exe === 'C:\\x y\\z.exe' && s.args === '-a -b')
s = split('C:\\nope dir\\gone.exe --h'); is('a program that was uninstalled is still named sensibly', s.exe === 'C:\\nope dir\\gone.exe' && s.args === '--h')
s = split('%WINDIR%\\notepad.exe'); is('environment names are filled in', /^[A-Z]:\\WINDOWS\\notepad\.exe$/i.test(s.exe))
s = split('foo bar'); is('a bare word and its argument', s.exe === 'foo' && s.args === 'bar')
s = split('C:\\Windows\\System32\\cmd.exe /c echo ran> C:\\x.txt'); is('a command with a > in it (not allowed in file names) is still read', /cmd\.exe$/i.test(s.exe) && s.args === '/c echo ran> C:\\x.txt')
s = split('"C:\\a|b\\x.exe" -y'); is('a quoted path with a character no file name may have does not break the list', s.exe === 'C:\\a|b\\x.exe')

/* 3. Test mode: its own pipe, beside Explorer. */
const core = spawn(exe, ['--test'], { windowsHide: true }); kids.push(core); const out = watch(core)
const ready = await out.next(l => l.includes('"ev":"ready"'), 8000); is('test mode starts', !!ready)
if (!ready) done()
const trayHwnd = JSON.parse(ready).data.tray; is('it has its own tray window, not Shell_TrayWnd', trayHwnd > 0 && JSON.parse(ready).data.test === true)
is('a second copy will not start', run('--test').code === 3)
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + (process.env.WS_SHELL_TEST_ID || '')); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) }); const pipe = watch({ stdout: sock })
let id = 0; const ask = async (q, ms) => { const n = ++id; sock.write(JSON.stringify({ id: n, ...q }) + '\n'); const l = await pipe.next(l => l.startsWith(`{"id":${n},`), ms); return l ? JSON.parse(l) : null }
const ev = (name, f = () => true, ms) => pipe.next(l => { if (!l.startsWith('{"ev":"' + name + '"')) return false; return f(JSON.parse(l).data) }, ms)
let a = await ask({ do: 'hello' }); is('the pipe answers', a && a.ok && a.data.test === true)
a = await ask({ do: 'status' }); is('status over the pipe', a && a.ok && a.data.ours === false)
a = await ask({ do: 'explorer' }); is('test mode never hands over to Explorer', a && a.ok && a.data === false)
a = await ask({ do: 'nonsense' }); is('an unknown request is refused plainly', a && a.ok === false && /unknown/.test(a.error))
sock.write('not json\n'); a = await ask({ do: 'hello' }); is('a garbled line is ignored, and the next works', a && a.ok)
a = await ask({ do: 'startup' }); is('startup list over the pipe', a && a.ok && Array.isArray(a.data))
{ /* each request is answered on its own: a slow one (quick.state fresh reads every screen's brightness first) never holds up the next */
  const n = ++id, t0 = Date.now(); sock.write(JSON.stringify({ id: n, do: 'quick.state', fresh: true }) + '\n')
  a = await ask({ do: 'hello' }, 5000); const helloMs = Date.now() - t0; const slow = await pipe.next(l => l.startsWith(`{"id":${n},`), 30000)
  is('a slow request does not hold up the next one: hello answers at once', a?.ok && helloMs < 1500, helloMs); is('and the slow one is answered too', !!slow && JSON.parse(slow).ok === true, slow?.slice(0, 200))
}

/* 4. Open windows. */
const wp = spawn(path.join(tmp, 'WinPoke.exe'), ['WS-SHELL-TEST'], { windowsHide: false }); kids.push(wp); const wo = watch(wp)
const hw = (await wo.next(l => l.startsWith('hwnd'), 8000) || 'hwnd 0 0 0').split(' ').slice(1).map(Number)
is('the stand-in window opened', hw[0] > 0)
const added = await ev('win.add', d => d.hwnd === hw[0], 4000); is('a new window is announced', !!added)
is('with its title and program', added && JSON.parse(added).data.title === 'WS-SHELL-TEST-WIN' && JSON.parse(added).data.app === 'WinPoke')
a = await ask({ do: 'windows' }); const ws = a?.data || []
is('it is on the list', ws.some(w => w.hwnd === hw[0])); is('a tool window is not', !ws.some(w => w.hwnd === hw[1])); is('an owned window (a dialog) is not', !ws.some(w => w.hwnd === hw[2]))
a = await ask({ do: 'window.minimize', hwnd: hw[0] }); is('minimise is passed on', a?.data === true && !!(await wo.next(l => l === 'minimize WS-SHELL-TEST-WIN')))
a = await ask({ do: 'window.close', hwnd: hw[0] }); is('close asks the window, as its X button would', a?.data === true && !!(await wo.next(l => l === 'closed WS-SHELL-TEST-WIN')))
is('and its going is announced', !!(await ev('win.remove', d => d.hwnd === hw[0], 4000)))
await new Promise(r => wp.exitCode !== null ? r() : wp.once('exit', r)); a = await ask({ do: 'window.close', hwnd: hw[0] }); is('a window that is gone cannot be closed again', a?.data === false || console.log('  got', JSON.stringify(a)))
a = await ask({ do: 'window.focus', hwnd: 12345 }); is('a made-up window is refused', a?.data === false)
is('the stand-in\'s windows were never maximised (test mode acts only on windows a check names)', !wo.seen.some(l => l.startsWith('maximize')))

/* 4b. Apps open full screen (Fill.cs): which new windows are maximised, once, after they settle. The stand-ins only say they were asked. */
a = await ask({ do: 'windows.fill' }); is('open apps full screen is on by default', a?.ok && a.data.on === true, a)
const fp = spawn(path.join(tmp, 'WinPoke.exe'), ['WS-FILL', 'fill'], { windowsHide: false, stdio: ['pipe', 'pipe', 'ignore'] }); kids.push(fp); const fo = watch(fp)
a = await ask({ do: 'fill.test', pids: [fp.pid] }); is('a check names its own program to the core', a?.data === 1)
const fillEv = (h, did, ms = 4000) => ev('win.fill', d => d.hwnd === h && d.did === did, ms).then(l => l && JSON.parse(l).data)
const t0 = Date.now(); fp.stdin.write('go\n'); const fh = ((await fo.next(l => l.startsWith('fill '), 8000)) || 'fill').split(' ').slice(1).map(Number)
const [fWin, fFixed, fDlg, fResize, fMoved, fKeep, fTop] = fh; is('the stand-in windows opened', fh.length === 7 && fh.every(h => h > 0))
let fe = await fillEv(fWin, 'waiting'); is('a normal window that opened behind the one in front waits for the front (never pulled over your work)', !!fe, fe)
is('and it was left to settle first', Date.now() - t0 >= 150)
for (const [h, why, name] of [[fFixed, /fixed size/, 'a fixed-size window (no sizing border, no maximise box)'], [fDlg, /dialog/, 'a dialog'], [fMoved, /moved or resized/, 'one you start dragging as it opens'], [fKeep, /keeps its own size/, 'one that asks to keep its size (Calculator, Clock)'], [fTop, /on top/, 'an always-on-top window']]) {
  fe = await fillEv(h, 'left'); is(name + ' is left as it is', !!fe && why.test(fe.why), fe)
}
fe = await fillEv(fResize, 'waiting', 5000); is('an app putting back its own saved size is waited for', !!fe, fe)
a = await ask({ do: 'fill.test.front', hwnd: fWin }); const fm = await fillEv(fWin, 'maximised')
is('when the normal window comes to the front it is maximised', !!fm && !!(await fo.next(l => l === 'maximize WS-FILL-WIN', 3000)), fm)
a = await ask({ do: 'fill.test.front', hwnd: fResize }); fe = await fillEv(fResize, 'maximised'); const wide = fe?.rect && fm?.rect ? (fe.rect[2] - fe.rect[0]) / (fm.rect[2] - fm.rect[0]) : 0
is('the one that put its size back is maximised after it settled, not halfway (its last size: 580 wide, against 300)', !!fe && !!(await fo.next(l => l === 'maximize WS-FILL-RESIZE', 3000)) && wide > 1.85, [fe, wide])
a = await ask({ do: 'fill.test.front', hwnd: fWin }); a = await ask({ do: 'fill.test.front', hwnd: fFixed }); await sleep(700)
is('only once: a window you restore afterwards is never maximised again', !(await fo.next(l => l.startsWith('maximize'), 300)))
a = await ask({ do: 'windows.fill', on: false }); is('it can be switched off', a?.ok && a.data.on === false)
const fp2 = spawn(path.join(tmp, 'WinPoke.exe'), ['WS-FILL2', 'fill'], { windowsHide: false, stdio: ['pipe', 'pipe', 'ignore'] }); kids.push(fp2); const fo2 = watch(fp2)
await ask({ do: 'fill.test', pids: [fp2.pid] }); fp2.stdin.write('go\n'); const fh2 = ((await fo2.next(l => l.startsWith('fill '), 8000)) || 'fill').split(' ').slice(1).map(Number)
await sleep(800); await ask({ do: 'fill.test.front', hwnd: fh2[0] }); await sleep(500)
is('switched off, new windows keep their own size', fh2.length === 7 && !(await fo2.next(l => l.startsWith('maximize'), 300)) && !(await ev('win.fill', d => fh2.includes(d.hwnd), 200)))
a = await ask({ do: 'windows.fill', on: true }); is('and on again', a?.ok && a.data.on === true)
for (const p of [fp, fp2]) try { p.kill() } catch { }

/* 5. Tray icons. */
const tp = spawn(path.join(tmp, 'TrayPoke.exe'), [String(trayHwnd)], { windowsHide: true }); kids.push(tp); const to = watch(tp)
const owner = Number(((await to.next(l => l.startsWith('owner'), 8000)) || 'owner 0').split(' ')[1]); is('the stand-in tray app started', owner > 0)
const poke = async c => { tp.stdin.write(c + '\n'); const l = await to.next(l => l.startsWith('sent ' + c.split(' ')[0])); return l ? Number(l.split(' ')[2]) : null }
const key = 'w:' + owner + ':1'
is('adding an icon is accepted', await poke('add 1 Hello') === 1)
let e = await ev('tray.add', d => d.key === key); let d = e && JSON.parse(e).data
is('the icon is announced with its tip', d && d.tip === 'Hello'); is('and its picture', d && /^data:image\/png;base64,.{100}/.test(d.png)); is('and its app', d && d.app === 'TrayPoke')
is('the same icon twice is refused, as Windows does', await poke('add 1 Again') === 0)
is('changing it is accepted', await poke('modify 1 Changed') === 1); e = await ev('tray.change', d => d.key === key); is('the change is announced', e && JSON.parse(e).data.tip === 'Changed')
a = await ask({ do: 'tray' }); is('it is in the tray list', a?.data?.some(t => t.key === key && t.tip === 'Changed'))
a = await ask({ do: 'tray.click', key, button: 'left' }); is('a click is passed to the app', a?.data === true)
is('an older app gets its id and the mouse messages', !!(await to.next(l => l === 'cb 1 513')) && !!(await to.next(l => l === 'cb 1 514')))
is('asking for version 4 is accepted', await poke('version4 1') === 1)
a = await ask({ do: 'tray.click', key, button: 'right', x: 100, y: 200 }); is('a right click is passed on', a?.data === true)
const xy = (200 << 16) | 100; is('a version 4 app gets where, and its id beside the message', !!(await to.next(l => l === `cb ${xy} ${(1 << 16) | 0x205}`)))
is('and the context-menu message, so its own menu opens', !!(await to.next(l => l === `cb ${xy} ${(1 << 16) | 0x7B}`)))
a = await ask({ do: 'tray.click', key: 'w:1:1', button: 'left' }); is('a click on an icon that does not exist does nothing', a?.data === false)
is('hiding an icon is accepted', await poke('hide 1') === 1); e = await ev('tray.change', d => d.key === key); is('and it is marked hidden', e && JSON.parse(e).data.hidden === true)
is('an old app\'s shorter message is read', await poke('short 2 Old') === 1); e = await ev('tray.add', d => d.key === 'w:' + owner + ':2'); is('with its tip', e && JSON.parse(e).data.tip === 'Old')
is('a message without the tray signature is refused', await poke('badsig 3 Bad') === 0)
is('an icon known by its GUID is accepted', await poke('guid - Guided') === 1); is('and kept by its GUID', !!(await ev('tray.add', d => d.key.startsWith('g:1b7c2f2e'))))
is('changing an icon that is not there is refused', await poke('modify 5 Nope') === 0)
is('removing an icon is accepted', await poke('delete 1') === 1); is('and its going is announced', !!(await ev('tray.remove', d => d.key === key)))
tp.stdin.write('exit\n'); await new Promise(r => tp.once('exit', r))
is('when an app quits without removing its icons, they go', !!(await ev('tray.remove', d => d.key === 'w:' + owner + ':2', 8000)))
await sleep(200); a = await ask({ do: 'tray' }); is('the tray list is empty again', a && a.ok && !a.data.some(t => t.key.includes(':' + owner + ':') || t.key.startsWith('g:1b7c2f2e')))

/* 6. Leaving. */
a = await ask({ do: 'quit' }); is('test mode quits on request', a?.data === true)
const code = await new Promise(r => { if (core.exitCode !== null) r(core.exitCode); core.once('exit', r); setTimeout(() => r('still running'), 5000) }); is('and is gone', code === 0)
is('test mode never wrote the safety counter', !fs.existsSync(path.join(root, 'data', 'shell', 'guard.json')) || json('--status').guard.failedStarts === 0)
is('this account\'s shell setting is just as it was before the test', json('--status').shell === st.shell)
sock.destroy(); done()
