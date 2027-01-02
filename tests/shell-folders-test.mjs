// Folders part checks: --open/--select reach the shell core and become a "files.open" event, shell: and ::{CLSID} names are
// understood, the folder opener is written and undone exactly (in a test key nothing in Windows reads), and with no core the
// click would fall back to Explorer. Runs the test copy beside your real Explorer: no Explorer window is opened, caught or
// closed, and your real settings are only read.   WS_SHELL_TEST_ID=folders node tests/shell-folders-test.mjs
import { spawn, spawnSync, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wsfolders-'))
const TID = process.env.WS_SHELL_TEST_ID || '', TKEY = 'HKCU\\Software\\WorkstationShellTest', TC = TKEY + '\\Classes', undoFile = path.join(root, 'data', 'shell', 'folders-undo-test' + TID + '.json')
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || why === undefined ? '' : '   (got ' + JSON.stringify(why) + ')')) }
const kids = [], sleep = ms => new Promise(r => setTimeout(r, ms))
const reg = (...a) => spawnSync('reg', a, { encoding: 'utf8', windowsHide: true })
const cleanKey = () => { reg('delete', TKEY, '/f'); try { fs.rmSync(undoFile, { force: true }) } catch { } }
const done = () => { for (const k of kids) try { k.kill() } catch { } cleanKey(); is('the test key is gone at the end', reg('query', TKEY).status !== 0); fs.rmSync(tmp, { recursive: true, force: true }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }
process.on('uncaughtException', e => { is('no unexpected error: ' + e.message, false); done() })
if (!TID) console.log('note  WS_SHELL_TEST_ID is not set: other helpers\' test copies may clash with this one')

function watch(p) {
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  return { seen, next: (f, ms = 4000) => new Promise(r => { const old = seen.find(f); if (old) { seen.splice(seen.indexOf(old), 1); return r(old) } const w = { f: l => { if (!f(l)) return false; seen.splice(seen.indexOf(l), 1); return true }, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) }
}
/* Every --open/--select here carries --test: without it, a missing core would start a real Explorer window. */
const run = (args, verbatim) => { const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 20000, windowsHide: true, windowsVerbatimArguments: !!verbatim }); return { code: r.status, out: r.stdout } }
const realSnap = () => ['Folder\\shell\\open', 'Folder\\shell\\explore', 'CLSID\\{52205fd8-5dfb-447d-801a-d0b52f2e83e1}'].map(k => reg('query', 'HKCU\\Software\\Classes\\' + k, '/s').stdout || '').join('|')
const snap = () => (reg('query', TC, '/s').stdout || '').replace(/\r/g, '').trim()

/* 0. Built, and a clean start. */
is('the shell core is built', fs.existsSync(exe)); cleanKey()
const realBefore = realSnap()

/* 1. With no core running, --open and --select fall back to Explorer (printed in test mode, never started). */
let r = run(['--open', 'C:\\Windows', '--test']); let fb = (() => { try { return JSON.parse(r.out) } catch { return null } })()
is('with no core, --open falls back to Explorer', r.code === 5 && fb && fb.fallback === 'explorer.exe' && fb.args === 'C:\\Windows', r)
r = run(['--select', 'C:\\Program Files\\x y.txt', '--test']); fb = (() => { try { return JSON.parse(r.out) } catch { return null } })()
is('with no core, --select falls back to Explorer with the file picked', fb && fb.args === '/select,"C:\\Program Files\\x y.txt"', r)
r = run(['--test --open "C:\\"'], true); fb = (() => { try { return JSON.parse(r.out) } catch { return null } })()
is('a drive root in quotes, as Windows sends it ("C:\\"), is read right', fb && fb.args === 'C:\\', r)
r = run(['--open', '--test']); fb = (() => { try { return JSON.parse(r.out) } catch { return null } })()
is('--open with nothing (File Explorer itself) falls back to plain Explorer', fb && fb.args === '', r)

/* 2. The test core. */
const core = spawn(exe, ['--test'], { windowsHide: true }); kids.push(core); const out = watch(core)
const ready = await out.next(l => l.includes('"ev":"ready"'), 8000); is('test mode starts', !!ready)
if (!ready) done()
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) }); const pipe = watch({ stdout: sock })
let id = 0; const ask = async (q, ms) => { const n = ++id; sock.write(JSON.stringify({ id: n, ...q }) + '\n'); const l = await pipe.next(l => l.startsWith(`{"id":${n},`), ms); return l ? JSON.parse(l) : null }
const ev = (name, f = () => true, ms) => pipe.next(l => { if (!l.startsWith('{"ev":"' + name + '"')) return false; return f(JSON.parse(l).data) }, ms).then(l => l && JSON.parse(l).data)
let a = await ask({ do: 'hello' }); is('the folders part started', a?.data?.parts?.includes('folders'), a)
a = await ask({ do: 'files.status' }); is('in test mode the opener is off and nothing is caught', a?.ok && a.data.opener === false && a.data.catcher === false && a.data.test === true, a)

/* 3. Places: shell: names, ::{CLSID} names and paths. */
const place = async p => (await ask({ do: 'files.place', path: p }))?.data || {}
const win = process.env.WINDIR || 'C:\\WINDOWS', home = os.homedir()
const same = (x, y) => typeof x === 'string' && x.toLowerCase().replace(/\\$/, '') === y.toLowerCase().replace(/\\$/, '')
const cases = [
  ['C:\\Windows', p => p.kind === 'folder' && same(p.path, win) && p.files === true],
  ['c:/windows', p => p.kind === 'folder' && same(p.path, win)],
  ['"C:\\Windows"', p => p.kind === 'folder' && same(p.path, win)],
  ['C:', p => p.kind === 'folder' && p.path === 'C:\\'],
  ['C:\\', p => p.kind === 'folder' && p.path === 'C:\\'],
  ['%WINDIR%', p => p.kind === 'folder' && same(p.path, win)],
  ['file:///C:/Windows', p => p.kind === 'folder' && same(p.path, win)],
  ['C:\\Windows\\win.ini', p => p.kind === 'file' && same(p.path, win + '\\win.ini')],
  ['C:\\no\\such\\folder', p => p.kind === 'missing' && p.files === true && p.name === 'folder'],
  ['shell:Windows', p => p.kind === 'folder' && same(p.path, win)],
  ['shell:System', p => p.kind === 'folder' && same(p.path, win + '\\System32')],
  ['shell:UsersFilesFolder', p => p.kind === 'folder' && same(p.path, home)],
  ['shell:Profile', p => p.kind === 'folder' && same(p.path, home)],
  ['shell:Downloads', p => p.kind === 'folder' && fs.existsSync(p.path) && p.files === true],
  ['SHELL:downloads', p => p.kind === 'folder' && fs.existsSync(p.path)],
  ['shell:Desktop', p => p.kind === 'folder' && fs.existsSync(p.path)],
  ['shell:Personal', p => p.kind === 'folder' && fs.existsSync(p.path)],
  ['shell:AppData', p => p.kind === 'folder' && same(p.path, process.env.APPDATA)],
  ['shell:Local AppData', p => p.kind === 'folder' && same(p.path, process.env.LOCALAPPDATA)],
  ['shell:ProgramFiles', p => p.kind === 'folder' && same(p.path, process.env.ProgramFiles)],
  ['shell:Startup', p => p.kind === 'folder' && /Startup$/i.test(p.path)],
  ['shell:DocumentsLibrary', p => p.kind === 'folder' && fs.existsSync(p.path)],
  ['shell:RecycleBinFolder', p => p.kind === 'place' && p.place === 'recycle-bin' && p.files === true && !!p.name],
  ['shell:MyComputerFolder', p => p.place === 'this-pc' && p.files === true],
  ['shell:NetworkPlacesFolder', p => p.place === 'network' && p.files === true],
  ['shell:AppsFolder', p => p.place === 'apps' && p.files === false],
  ['shell:ControlPanelFolder', p => p.place === 'control-panel' && p.files === false],
  ['shell:PrintersFolder', p => p.place === 'printers' && p.files === false],
  ['::{21EC2020-3AEA-1069-A2DD-08002B30309D}\\::{2227A280-3AEA-1069-A2DE-08002B30309D}', p => p.place === 'printers'],
  ['::{26EE0668-A00A-44D7-9371-BEB064C98683}\\0', p => p.place === 'control-panel'],
  ['shell:Libraries', p => p.place === 'libraries' && p.files === false],
  ['shell:::{645FF040-5081-101B-9F08-00AA002F954E}', p => p.place === 'recycle-bin'],
  ['::{645FF040-5081-101B-9F08-00AA002F954E}', p => p.place === 'recycle-bin' && /^::\{645FF040/i.test(p.path)],
  ['::{645ff040-5081-101b-9f08-00aa002f954e}', p => p.place === 'recycle-bin'],
  ['::{20D04FE0-3AEA-1069-A2D8-08002B30309D}', p => p.place === 'this-pc'],
  ['::{F874310E-B6B7-47DC-BC84-B9E6B38F5903}', p => p.place === 'home'],
  ['::{52205fd8-5dfb-447d-801a-d0b52f2e83e1}', p => p.place === 'home'],
  ['::{26EE0668-A00A-44D7-9371-BEB064C98683}', p => p.place === 'control-panel' && p.files === false],
  ['::{F02C1A0D-BE21-4350-88B0-7367FC96EF3C}', p => p.place === 'network'],
  ['::{20D04FE0-3AEA-1069-A2D8-08002B30309D}\\C:\\', p => p.kind === 'folder' && p.path === 'C:\\'],
  ['::{00000000-0000-0000-0000-0000000000AB}', p => p.kind === 'place' && p.place === 'other' && p.files === false],
  ['shell:NoSuchPlaceAtAll', p => p.place === 'other' && p.files === false],
  ['', p => p.place === 'home' && p.files === true],
]
for (const [q, f] of cases) { const p = await place(q); is('place: ' + (q || '(nothing)') + ' → ' + (p.place || p.kind), f(p), p) }
const zip = path.join(tmp, 'z.zip'); fs.writeFileSync(zip, Buffer.from([0x50, 0x4b, 5, 6, ...new Array(18).fill(0)]))
let p = await place(zip); is('a zip file is a zip opened in Files, or a plain file where zip folders are switched off', (p.kind === 'zip' && p.files === true) || p.kind === 'file', p)

/* 4. Reading explorer.exe's command line, the way Explorer does. */
const xa = async c => (await ask({ do: 'files.explorer-args', command: c }))?.data || {}
const xcases = [
  ['/select,"C:\\Windows\\win.ini"', 'C:\\Windows', 'C:\\Windows\\win.ini'],
  ['/select,C:\\Windows\\win.ini', 'C:\\Windows', 'C:\\Windows\\win.ini'],
  ['/select, "C:\\Windows\\win.ini"', 'C:\\Windows', 'C:\\Windows\\win.ini'],
  ['/SELECT,C:\\Windows\\win.ini', 'C:\\Windows', 'C:\\Windows\\win.ini'],
  ['/separate,/select,C:\\Windows\\notepad.exe', 'C:\\Windows', 'C:\\Windows\\notepad.exe'],
  ['C:\\Windows', 'C:\\Windows', ''],
  ['"C:\\Program Files"', 'C:\\Program Files', ''],
  ['C:\\Program Files', 'C:\\Program Files', ''],
  ['/e,C:\\Windows', 'C:\\Windows', ''],
  ['/n,/e,"C:\\Program Files"', 'C:\\Program Files', ''],
  ['/root,C:\\Windows', 'C:\\Windows', ''],
  ['/factory,{75dff2b7-6936-4c06-a8bb-676a7b00b24b} -Embedding', '', ''],
  ['shell:Downloads', 'shell:Downloads', ''],
  ['::{645FF040-5081-101B-9F08-00AA002F954E}', '::{645FF040-5081-101B-9F08-00AA002F954E}', ''],
  ['"C:\\"', 'C:\\', ''],
  ['', '', ''],
]
for (const [c, pp, ss] of xcases) { const x = await xa(c); is('explorer ' + (c || '(nothing)') + ' → ' + (pp || '(nothing)') + (ss ? ' picking ' + ss : ''), x.path === pp && x.select === ss, x) }

/* 5. --open and --select reach the core, and the screen is told. */
r = run(['--open', 'C:\\Windows', '--test']); let e = await ev('files.open', d => d.from === 'open')
is('--open is passed to the core', r.code === 0, r); is('and the screen is told to open the folder', e && same(e.path, win) && e.kind === 'folder' && e.select === null, e)
r = run(['--select', 'C:\\Windows\\win.ini', '--test']); e = await ev('files.open', d => d.from === 'select')
is('--select opens the folder with the file picked', r.code === 0 && e && same(e.path, win) && same(e.select, win + '\\win.ini'), e)
r = run(['--test --open "C:\\"'], true); e = await ev('files.open', d => d.path === 'C:\\')
is('a drive root as Windows sends it opens the drive', r.code === 0 && !!e, r)
r = run(['--open', 'shell:RecycleBinFolder', '--test']); e = await ev('files.open', d => d.place === 'recycle-bin')
is('shell:RecycleBinFolder opens the Recycle Bin place', r.code === 0 && e && e.kind === 'place' && !!e.name, e)
r = run(['--open', 'C:\\Program Files', '--test']); e = await ev('files.open', d => d.path && /Program Files$/i.test(d.path))
is('a folder with a space in its name', r.code === 0 && !!e, r)
r = run(['--open', '--test']); e = await ev('files.open', d => d.place === 'home')
is('File Explorer itself (no folder) opens Home', r.code === 0 && !!e, r)
{ const noExplorer = (await ask({ do: 'apps.own', what: 'control' }))?.data?.now /* with no Explorer as the desktop (the whole-desktop edition, as on this PC) */
  r = run(['--open', 'shell:ControlPanelFolder', '--test'])
  if (noExplorer) { e = await ev('apps.handled', d => d.handled === 'winsettings'); is('Control Panel opens our Windows settings with no Explorer, never Explorer\'s window', r.code === 0 && !!e, r) }
  else { e = await ev('files.explorer', d => d.args === 'shell:ControlPanelFolder'); is('Control Panel is left to Explorer (announced, not started, in test mode)', r.code === 0 && !!e, r) } }
a = await ask({ do: 'files.open', path: 'C:\\Windows\\win.ini' }); e = await ev('files.open', d => d.from === 'screen')
is('opening a file opens its folder with it picked', a?.data?.shown === true && e && same(e.path, win) && same(e.select, win + '\\win.ini'), e)
a = await ask({ do: 'files.explorer', path: 'C:\\Windows' }); e = await ev('files.explorer', d => d.args === 'C:\\Windows')
is('files.explorer asks for real Explorer (only announced in test mode)', a?.ok && a.data.started === false && !!e, a)
a = await ask({ do: 'files.windows' }); is('the list of open Explorer windows can be read (read only)', a?.ok && Array.isArray(a.data) && a.data.every(w => typeof w.hwnd === 'number' && typeof w.path === 'string'), a)

/* 6. The folder opener, in the test key: written, then undone exactly. */
const cmdOf = k => { const m = (reg('query', TC + '\\' + k, '/ve').stdout || '').match(/REG_\w+\s+(.*)$/m); return m ? m[1].trim() : null }
const valOf = (k, n) => { const m = (reg('query', TC + '\\' + k, '/v', n).stdout || '').match(/REG_\w+\s*(.*)$/m); return m ? m[1].trim() : null }
const opener = async on => (await ask({ do: 'files.opener', on }))?.data
reg('add', TC, '/f')
let before = snap(); let st = await opener(true)
is('the opener is written', st?.opener === true && fs.existsSync(undoFile), st)
is('folders open with WorkstationShell.exe --open "%1"', cmdOf('Folder\\shell\\open\\command') === `"${exe}" --open "%1"`, cmdOf('Folder\\shell\\open\\command'))
is('and Explorer\'s own handler is hidden (empty DelegateExecute)', valOf('Folder\\shell\\open\\command', 'DelegateExecute') === '', valOf('Folder\\shell\\open\\command', 'DelegateExecute'))
is('the explore verb too', cmdOf('Folder\\shell\\explore\\command') === `"${exe}" --open "%1"` && valOf('Folder\\shell\\explore\\command', 'DelegateExecute') === '')
is('and File Explorer itself', cmdOf('CLSID\\{52205fd8-5dfb-447d-801a-d0b52f2e83e1}\\shell\\opennewwindow\\command') === `"${exe}" --open`)
is('your real settings are untouched', realSnap() === realBefore)
st = await opener(false); is('undone', st?.opener === false && !fs.existsSync(undoFile), st)
is('exactly as before: the keys it made are gone again', snap() === before, snap())

/* Something already there (another file manager's lines, Windows' own values): kept and put back exactly. */
const add = (k, n, t, d) => reg('add', TC + '\\' + k, ...(n === '' ? ['/ve'] : ['/v', n]), '/t', t, '/d', d, '/f')
add('Folder\\shell\\open\\command', '', 'REG_EXPAND_SZ', '"%LOCALAPPDATA%\\Other\\fm.exe" "%1"'); add('Folder\\shell\\open\\command', 'DelegateExecute', 'REG_SZ', '{11dbb47c-a525-400b-9e80-a54615a090c0}')
add('Folder\\shell\\open\\command', 'Extra', 'REG_DWORD', '5'); add('Folder\\shell\\open', 'MultiSelectModel', 'REG_SZ', 'Document')
add('Folder\\shell\\explore\\command', 'DelegateExecute', 'REG_SZ', '{11dbb47c-a525-400b-9e80-a54615a090c0}'); add('Folder\\shell\\other\\command', '', 'REG_SZ', 'x.exe')
before = snap(); st = await opener(true)
is('over another program\'s lines, ours are written', cmdOf('Folder\\shell\\open\\command') === `"${exe}" --open "%1"`)
is('values that are not ours stay', valOf('Folder\\shell\\open\\command', 'Extra') === '0x5' && valOf('Folder\\shell\\open', 'MultiSelectModel') === 'Document')
const saved = (() => { try { return JSON.parse(fs.readFileSync(undoFile, 'utf8')) } catch { return null } })()
is('what was there is saved first, with its type', saved?.entries?.[0]?.before?.['']?.kind === 'ExpandString' && saved.entries[0].before[''].data === '"%LOCALAPPDATA%\\Other\\fm.exe" "%1"', saved)
st = await opener(false); is('handed back exactly: same values, same types, nothing left over', snap() === before, snap())
is('REG_EXPAND_SZ is still REG_EXPAND_SZ, unexpanded', /REG_EXPAND_SZ\s+"%LOCALAPPDATA%\\Other\\fm.exe" "%1"/.test(snap()))

/* Applying twice keeps the first record: the second "before" would be our own lines. */
st = await opener(true); st = await opener(true); st = await opener(false)
is('applying twice still hands back the original', snap() === before)

/* Someone changes one value while ours are in: theirs is left, the rest is put back. */
st = await opener(true); add('Folder\\shell\\explore\\command', '', 'REG_SZ', 'someone-else.exe "%1"'); st = await opener(false)
is('a value someone else changed meanwhile is left as they set it', cmdOf('Folder\\shell\\explore\\command') === 'someone-else.exe "%1"')
is('and ours elsewhere are still undone exactly', cmdOf('Folder\\shell\\open\\command') === '"%LOCALAPPDATA%\\Other\\fm.exe" "%1"' && valOf('Folder\\shell\\open\\command', 'DelegateExecute') === '{11dbb47c-a525-400b-9e80-a54615a090c0}')
reg('delete', TC + '\\Folder\\shell\\explore\\command', '/ve', '/f'); before = snap()

/* 7. A core that dies without handing back (a crash): the next one still knows what was there. */
st = await opener(true); core.kill(); await new Promise(r => core.exitCode !== null ? r() : core.once('exit', r)); sock.destroy()
is('after a crash the record is still there', fs.existsSync(undoFile) && cmdOf('Folder\\shell\\open\\command') === `"${exe}" --open "%1"`)
const core2 = spawn(exe, ['--test'], { windowsHide: true }); kids.push(core2); const out2 = watch(core2)
is('a new test core starts', !!(await out2.next(l => l.includes('"ev":"ready"'), 8000)))
const sock2 = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock2.once('connect', r); sock2.once('error', j) }); const pipe2 = watch({ stdout: sock2 })
const ask2 = async q => { const n = ++id; sock2.write(JSON.stringify({ id: n, ...q }) + '\n'); const l = await pipe2.next(l => l.startsWith(`{"id":${n},`)); return l ? JSON.parse(l) : null }
a = await ask2({ do: 'files.opener', on: true }); a = await ask2({ do: 'files.opener', on: false })
is('and hands back what was there before the crash, not its own lines', snap() === before, snap())

/* 8. Stopping the core hands back too. */
a = await ask2({ do: 'files.opener', on: true }); a = await ask2({ do: 'quit' })
const code = await new Promise(r => { if (core2.exitCode !== null) r(core2.exitCode); core2.once('exit', r); setTimeout(() => r('still running'), 5000) })
is('the core quits', code === 0); is('and on its way out the opener is handed back', snap() === before && !fs.existsSync(undoFile), snap())
is('your real settings were never touched', realSnap() === realBefore)
sock2.destroy(); done()
