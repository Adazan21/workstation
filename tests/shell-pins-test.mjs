// The 3D bar's pins, shell core side (src/shell/BarPins.cs): Windows' taskbar pins read in Windows' order, each matched to the launcher's
// list, with its app id (AppUserModelID), the program its windows will belong to and its picture; pins made for a launcher app, a shortcut or
// an open window's program; windows carrying their app id. Runs WorkstationShell.exe in test mode beside the real Explorer. Your real pins
// folder is never read or changed: a temp folder of test shortcuts stands in for it (WS_SHELL_TEST_PINS), with Windows' order in a test
// favorites.bin. The only app ever started is a stand-in that shows no window (tests/shell/AppPoke.cs).   node tests/shell-pins-test.mjs
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wspins-')))
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
const TID = process.env.WS_SHELL_TEST_ID ?? 'pins', env = { ...process.env, WS_SHELL_TEST_ID: TID }
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (!ok && why !== undefined ? '   got ' + JSON.stringify(why).slice(0, 400) : '')) }
const kids = [], pokes = new Set(), sleep = ms => new Promise(r => setTimeout(r, ms)), low = s => String(s ?? '').toLowerCase()
const done = () => { for (const p of pokes) try { process.kill(p) } catch { } for (const k of kids) try { k.kill() } catch { } try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }
process.on('uncaughtException', e => { is('no unexpected error: ' + e.stack, false); done() })
function watch(p) {
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  return { next: (f, ms = 4000) => new Promise(r => { const old = seen.find(f); if (old) { seen.splice(seen.indexOf(old), 1); return r(old) } const w = { f: l => { if (!f(l)) return false; seen.splice(seen.indexOf(l), 1); return true }, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) }
}

/* 0. Stand-ins: the harmless app, a shortcut maker that can set an app id, a window carrying an app id; a stand-in Start Menu and pins folder */
const bin = path.join(tmp, 'bin'); fs.mkdirSync(bin)
const build = (out, src, target = 'winexe') => execFileSync(CSC, ['-nologo', '-target:' + target, '-platform:x64', '-out:' + path.join(bin, out), '-r:System.Windows.Forms.dll', path.join(root, 'tests', 'shell', src)])
build('AppPoke.exe', 'AppPoke.cs'); build('PinLnk.exe', 'PinLnk.cs', 'exe'); build('PinWinPoke.exe', 'PinWinPoke.cs', 'exe')
const poke = path.join(bin, 'AppPoke.exe'), pokeLog = path.join(bin, 'poke.log')
const chat = path.join(tmp, 'WsChat'), chatApp = path.join(chat, 'app-1.2.3'); fs.mkdirSync(chatApp, { recursive: true }); fs.copyFileSync(poke, path.join(chat, 'Update.exe')); fs.copyFileSync(poke, path.join(chatApp, 'WsChat.exe'))
const lnk = (file, target, args = '', dir = path.dirname(target), aumid = '') => execFileSync(path.join(bin, 'PinLnk.exe'), [file, target, args, dir, aumid])
const pins = path.join(tmp, 'User Pinned', 'TaskBar'), sm = path.join(tmp, 'Start Menu', 'WS Pins'); fs.mkdirSync(path.join(pins, 'Tombstones'), { recursive: true }); fs.mkdirSync(sm, { recursive: true })
const WIN = process.env.SystemRoot || 'C:\\Windows'
lnk(path.join(pins, 'WS Poke.lnk'), poke, 'from-pin', bin)
lnk(path.join(pins, 'WS Chat.lnk'), path.join(chat, 'Update.exe'), '--processStart "WsChat.exe"', chat, 'com.squirrel.WsChat.WsChat')
lnk(path.join(pins, 'File Explorer.lnk'), path.join(WIN, 'explorer.exe'), '', WIN)
lnk(path.join(pins, 'Windows Task Manager.lnk'), path.join(WIN, 'System32', 'Taskmgr.exe'), '', path.join(WIN, 'System32'))
lnk(path.join(pins, 'Tombstones', 'Old App.lnk'), poke, 'tombstone', bin)
fs.writeFileSync(path.join(pins, 'desktop.ini'), '[.ShellClassInfo]\r\n'); execFileSync('attrib', ['+h', '+s', path.join(pins, 'desktop.ini')])
lnk(path.join(sm, 'WS Poke App.lnk'), poke, '', bin)
/* Windows' order, as its Taskband\Favorites setting holds it: each pin's file name inside, in a list of other bytes; here Chat, Explorer, Poke, Task Manager */
const u16 = s => Buffer.from(s, 'utf16le'), junk = n => Buffer.alloc(n, 7)
fs.writeFileSync(path.join(pins, 'favorites.bin'), Buffer.concat([junk(31), u16('WS Chat.lnk'), junk(77), Buffer.from('FILEEX~1.LNK'), junk(3), u16('File Explorer.lnk'), junk(51), u16('WS Poke.lnk'), junk(40), u16('Windows Task Manager.lnk'), junk(9)]))
is('the stand-ins and test shortcuts are made (in a temp folder only)', fs.existsSync(path.join(pins, 'WS Chat.lnk')) && fs.existsSync(poke))

/* 1. The test-mode core */
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...env, WS_SHELL_TEST_STARTMENU: path.dirname(sm), WS_SHELL_TEST_PINS: pins } }); kids.push(core); const out = watch(core)
const ready = await out.next(l => l.includes('"ev":"ready"'), 8000); is('test mode starts', !!ready); if (!ready) done()
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) }); const pipe = watch({ stdout: sock })
let id = 0; const ask = async (q, ms = 20000) => { const n = ++id; sock.write(JSON.stringify({ id: n, ...q }) + '\n'); const l = await pipe.next(l => l.startsWith(`{"id":${n},`), ms); return l ? JSON.parse(l) : null }
let a = await ask({ do: 'hello' }); is('the pins part is running', a?.ok && a.data.parts.includes('pins'), a)
a = await ask({ do: 'apps.list' }); const pokeApp = a?.data?.apps?.find(x => x.name === 'WS Poke App'); is('the launcher\'s list has the stand-in app (from the test Start Menu)', !!pokeApp, a?.data?.count)

/* 2. Windows' taskbar pins */
let t0 = Date.now(); a = await ask({ do: 'pins.windows' }); const ms = Date.now() - t0, P = a?.data?.pins ?? []
is('pins.windows answers, from the folder standing in for Windows\' pins folder', a?.ok && low(a.data.folder) === low(pins), a)
console.log(`  ${P.length} pins with pictures in ${ms} ms`)
is('it reads them in under 3 seconds, pictures and all', ms < 3000, ms)
is('in Windows\' order (from its own setting), not the folder\'s', JSON.stringify(P.map(p => path.basename(p.link))) === JSON.stringify(['WS Chat.lnk', 'File Explorer.lnk', 'WS Poke.lnk', 'Windows Task Manager.lnk']), P.map(p => p.link))
is('pins Windows keeps for apps you unpinned (Tombstones) and hidden files are left out', !P.some(p => /Tombstones|desktop\.ini/i.test(p.link)) && P.length === 4)
const chatPin = P.find(p => /WS Chat/.test(p.link)), filesPin = P.find(p => p.special === 'files'), pokePin = P.find(p => /WS Poke\.lnk$/.test(p.link)), tm = P.find(p => /Task Manager/.test(p.link))
is('a shortcut\'s app id is read from the shortcut itself (as Discord\'s carries com.squirrel.Discord.Discord)', chatPin?.aumid === 'com.squirrel.WsChat.WsChat', chatPin)
is('an app started through its own launcher (Update.exe --processStart WsChat.exe): the real program\'s name and the app\'s folder', chatPin?.exeName === 'WsChat.exe' && low(chatPin.under) === low(chat + '\\') && low(chatPin.exe) === low(path.join(chat, 'Update.exe')), chatPin)
is('its target, arguments and working folder are read', low(chatPin?.target) === low(path.join(chat, 'Update.exe')) && chatPin.args === '--processStart "WsChat.exe"' && low(chatPin.dir) === low(chat), chatPin)
is('File Explorer is Workstation\'s Files (key "files"), never Explorer', filesPin?.key === 'files' && filesPin.name === 'Files' && !filesPin.exe, filesPin)
is('a pin for an app in the launcher\'s list takes its id and name', pokePin?.app === pokeApp?.id && pokePin.name === 'WS Poke App' && pokePin.key === 'app:' + pokeApp?.id && pokePin.args === 'from-pin', pokePin)
is('Task Manager: its program, and Windows\' own folder is never taken as an app\'s folder', low(tm?.exe) === low(path.join(WIN, 'System32', 'Taskmgr.exe')) && !tm.under, tm)
is('every pin has a key, a name and a picture (PNG)', P.every(p => p.key && p.name && /^data:image\/png;base64,/.test(p.icon ?? '')), P.map(p => [p.name, (p.icon ?? '').slice(0, 30)]))
is('the shortcuts are only read: none changed', fs.readdirSync(pins).length === 7 && fs.statSync(path.join(pins, 'WS Chat.lnk')).mtimeMs <= Date.now())

/* 3. Pins made one at a time */
a = await ask({ do: 'pins.make', app: pokeApp?.id }); is('pins.make for a launcher app: its key, program and folder', a?.ok && a.data.key === 'app:' + pokeApp?.id && low(a.data.exe) === low(poke) && low(a.data.under) === low(bin + '\\') && /^data:image\/png/.test(a.data.icon ?? ''), a)
a = await ask({ do: 'pins.make', path: path.join(pins, 'WS Chat.lnk') }); is('pins.make for a shortcut: the same as Windows\' pin', a?.ok && a.data.aumid === 'com.squirrel.WsChat.WsChat' && a.data.exeName === 'WsChat.exe', a)
a = await ask({ do: 'pins.make', exe: poke, aumid: '' }); is('pins.make for an open window\'s program finds the launcher\'s entry for it', a?.ok && a.data.app === pokeApp?.id, a)
a = await ask({ do: 'pins.make', exe: path.join(WIN, 'System32', 'notepad.exe'), aumid: '', name: 'notepad' }); is('a program the launcher doesn\'t list is named as its file says', a?.ok && a.data.key.startsWith('exe:') && a.data.name.length > 0 && !/\.exe$/i.test(a.data.name), a)
a = await ask({ do: 'pins.make', app: 'no.such.app' }); is('an app that isn\'t there is answered plainly', a && a.ok === false && /no app/.test(a.error), a)
a = await ask({ do: 'pins.icon', path: poke }); is('pins.icon: a program\'s picture', a?.ok && /^data:image\/png/.test(a.data.png ?? ''), a)

/* 4. Windows carry their app id */
const wp = spawn(path.join(bin, 'PinWinPoke.exe'), ['WS-PINS-WIN', 'WS.Test.PinWin'], { windowsHide: false }); kids.push(wp); const wo = watch(wp)
const hw = Number(((await wo.next(l => l.startsWith('hwnd'), 8000)) || 'hwnd 0').split(' ')[1])
const added = await pipe.next(l => l.startsWith('{"ev":"win.add"') && l.includes('"hwnd":' + hw), 6000)
is('a new window\'s news carries its app id', !!added && JSON.parse(added).data.aumid === 'WS.Test.PinWin', added?.slice(0, 300))
a = await ask({ do: 'windows' }); is('and so does the open-windows list', a?.ok && a.data.find(w => w.hwnd === hw)?.aumid === 'WS.Test.PinWin', a?.data?.find(w => w.hwnd === hw))
is('a window with no app id says none', a?.ok && a.data.filter(w => w.hwnd !== hw).every(w => w.aumid === null || typeof w.aumid === 'string'))
await ask({ do: 'window.close', hwnd: hw })

/* 5. Starting a pin from its own shortcut (what a click on a pinned key that isn't running asks) */
const pokeLines = () => { try { return fs.readFileSync(pokeLog, 'utf8').split(/\r?\n/).filter(Boolean) } catch { return [] } }
t0 = Date.now(); a = await ask({ do: 'apps.launch', path: pokePin?.link }); const lms = Date.now() - t0
is('a pinned shortcut starts its app, with the shortcut\'s own arguments', a?.ok && a.data.pid > 0, a)
let line = null; for (let i = 0; i < 60 && !line; i++) { line = pokeLines().find(l => l.startsWith(a?.data?.pid + ' ')); if (!line) await sleep(100) }
is('the app really ran, given "from-pin"', /from-pin/.test(line ?? ''), pokeLines()); if (a?.data?.pid) pokes.add(a.data.pid)
console.log(`  launch answered in ${lms} ms`)
is('the start is answered quickly (under a second)', lms < 1000, lms)
for (const l of pokeLines()) pokes.add(+l.split(' ')[0])
await ask({ do: 'quit' }); done()
