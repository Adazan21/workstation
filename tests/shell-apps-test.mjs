// Launcher, Run box and power menu checks. Runs WorkstationShell.exe in test mode beside the real Explorer. Nothing real is started
// on this PC: the only app ever launched is a stand-in built in a temp folder that shows no window and never takes the keyboard,
// and power answers are always dry (test mode never powers anything). The Start Menu is never touched: a temp folder stands in
// for a third Start Menu folder (WS_SHELL_TEST_STARTMENU).   node tests/shell-apps-test.mjs
import { spawn, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsapps-'))) /* the long name: Windows answers with long names */
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
const TID = process.env.WS_SHELL_TEST_ID ?? 'apps', env = { ...process.env, WS_SHELL_TEST_ID: TID }
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (!ok && why !== undefined ? '   got ' + JSON.stringify(why).slice(0, 300) : '')) }
const kids = [], pokes = new Set(), sleep = ms => new Promise(r => setTimeout(r, ms))
const done = () => { for (const p of pokes) try { process.kill(p) } catch { } for (const k of kids) try { k.kill() } catch { } try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }
process.on('uncaughtException', e => { is('no unexpected error: ' + e.stack, false); done() })
const low = s => (s ?? '').toLowerCase(), same = (a, b) => low(a) === low(b)

function watch(p) {
  const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } })
  return { seen, next: (f, ms = 4000) => new Promise(r => { const old = seen.find(f); if (old) { seen.splice(seen.indexOf(old), 1); return r(old) } const w = { f: l => { if (!f(l)) return false; seen.splice(seen.indexOf(l), 1); return true }, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) }
}

/* 0. The stand-in app, a stand-in Start Menu folder, and shortcuts to it. */
const pokeDir = path.join(tmp, 'poke'), poke = path.join(pokeDir, 'AppPoke.exe'), pokeLog = path.join(pokeDir, 'poke.log'); fs.mkdirSync(pokeDir)
execFileSync(CSC, ['-nologo', '-target:winexe', '-platform:x64', '-out:' + poke, '-r:System.Windows.Forms.dll', path.join(root, 'tests', 'shell', 'AppPoke.cs')])
is('the stand-in app is built', fs.existsSync(poke))
const sm = path.join(tmp, 'Start Menu'), smDir = path.join(sm, 'WS Test Folder'); fs.mkdirSync(smDir, { recursive: true })
function shortcut(file, target, args = '') {
  const ps = `$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath = $env:TGT; $s.Arguments = $env:ARG; $s.WorkingDirectory = (Split-Path $env:TGT); $s.Save()`
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, LNK: file, TGT: target, ARG: args }, windowsHide: true })
}
const lnk = path.join(smDir, 'WS Poke App.lnk'); shortcut(lnk, poke, 'from-shortcut')
shortcut(path.join(smDir, 'Uninstall WS Poke.lnk'), poke, 'uninstall')
const folderLnk = path.join(tmp, 'to-folder.lnk'); shortcut(folderLnk, pokeDir)
fs.writeFileSync(path.join(sm, 'WS Web Page.url'), '[InternetShortcut]\r\nURL=https://example.com/\r\n')
is('the stand-in shortcuts are made', fs.existsSync(lnk) && fs.existsSync(folderLnk))
const pokeLines = () => { try { return fs.readFileSync(pokeLog, 'utf8').split(/\r?\n/).filter(Boolean) } catch { return [] } }
const pokeRan = async (pid, word, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { const l = pokeLines().find(l => l.startsWith(pid + ' ') && (!word || l.includes(word))); if (l) return l; await sleep(100) } return null }
const killPoke = pid => { if (pid > 0) { pokes.add(pid); try { process.kill(pid) } catch { } } }

/* 1. The test-mode core. */
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...env, WS_SHELL_TEST_STARTMENU: sm } }); kids.push(core); const out = watch(core)
const ready = await out.next(l => l.includes('"ev":"ready"'), 8000); is('test mode starts', !!ready)
if (!ready) done()
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) }); const pipe = watch({ stdout: sock })
let id = 0; const ask = async (q, ms = 15000) => { const n = ++id; sock.write(JSON.stringify({ id: n, ...q }) + '\n'); const l = await pipe.next(l => l.startsWith(`{"id":${n},`), ms); return l ? JSON.parse(l) : null }
const ev = (name, f = () => true, ms) => pipe.next(l => { if (!l.startsWith('{"ev":"' + name + '"')) return false; return f(JSON.parse(l).data) }, ms)
let a = await ask({ do: 'hello' }); is('the new parts are running', a?.ok && ['apps', 'run', 'power'].every(p => a.data.parts.includes(p)), a)

/* 2. The app list. */
let t0 = Date.now(); a = await ask({ do: 'apps.list' }); const listMs = Date.now() - t0; const L = a?.data, apps = L?.apps ?? []
is('apps.list answers', a?.ok && Array.isArray(apps), a); console.log(`  ${apps.length} apps from ${L?.source}, read in ${L?.ms} ms (answer in ${listMs} ms)`)
is('it comes from Windows\' own Applications folder', /^appsfolder/.test(L?.source), L?.source)
is('the list is ready', L?.ready === true); is('with no trouble', !L?.trouble, L?.trouble)
is('it has lots of apps', apps.length > 40, apps.length); is('the count matches', L?.count === apps.length)
is('it is read in under 8 seconds', L?.ms < 8000, L?.ms)
is('every app has an id, a name and a kind (desktop, store, or workstation for our own: OwnApps.cs)', apps.every(x => x.id && x.name && (x.kind === 'desktop' || x.kind === 'store' || x.kind === 'workstation')), apps.find(x => !(x.id && x.name)))
is('ids are unique', new Set(apps.map(x => x.id)).size === apps.length)
const unsorted = apps.findIndex((x, i) => i > 0 && apps[i - 1].name.localeCompare(x.name, undefined, { sensitivity: 'base' }) > 0); is('sorted by name', unsorted < 0, unsorted > 0 && [apps[unsorted - 1].name, apps[unsorted].name])
is('the list stays small (no pictures inside unless asked)', JSON.stringify(a).length < 600 * apps.length && !apps.some(x => /^data:/.test(x.icon || '')))
const SETTINGS = 'windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel'
const st = apps.find(x => x.id === SETTINGS); is('Settings is there by its app id', !!st)
is('Settings is a Store app with its package', st?.kind === 'store' && st.aumid === SETTINGS && st.package === 'windows.immersivecontrolpanel_cw5n1h2txyewy', st)
is('Settings is named Settings', st?.name === 'Settings', st?.name)
const stores = apps.filter(x => x.kind === 'store'), desks = apps.filter(x => x.kind === 'desktop')
is('there are Store apps', stores.length > 5, stores.length); is('and desktop apps', desks.length > 10, desks.length)
is('every Store app has its app id and package', stores.every(x => x.aumid && x.aumid.includes('!') && x.package && x.aumid.startsWith(x.package + '!')), stores.find(x => !x.package))
is('Store app ids are the same as their app ids', stores.every(x => x.id === x.aumid))
const cmdApp = apps.find(x => x.id === '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\cmd.exe'); is('Command Prompt is there by Windows\' own id', !!cmdApp)
is('its program is cmd.exe', cmdApp && /\\system32\\cmd\.exe$/i.test(cmdApp.target), cmdApp)
is('its shortcut is known', cmdApp && cmdApp.link && fs.existsSync(cmdApp.link), cmdApp?.link)
is('and the folder it is in on Start', cmdApp && typeof cmdApp.folder === 'string' && cmdApp.folder.length > 0, cmdApp?.folder)
const progDirs = [path.join(process.env.ProgramData, 'Microsoft\\Windows\\Start Menu'), path.join(process.env.APPDATA, 'Microsoft\\Windows\\Start Menu'), sm].map(low)
is('every shortcut is in a Start Menu folder', desks.filter(x => x.link).every(x => progDirs.some(d => low(x.link).startsWith(d + '\\'))), desks.find(x => x.link && !progDirs.some(d => low(x.link).startsWith(d + '\\'))))
is('every shortcut-based app has a folder (or "" for the top)', desks.filter(x => x.link).every(x => typeof x.folder === 'string'))
is('nearly every desktop app has its shortcut', desks.filter(x => x.link).length >= desks.length * 0.9, desks.filter(x => !x.link).map(x => x.name))
is('a Start folder is never a full path', apps.every(x => !x.folder || !/^[a-z]:\\/i.test(x.folder)))
is('Store apps have no shortcut', stores.every(x => !x.link))
const edge = apps.find(x => x.id === 'MSEdge'); if (edge) is('Edge keeps its own app id', edge.aumid === 'MSEdge' && /msedge\.exe$/i.test(edge.target), edge)
is('an app named by its own id keeps it (no made-up path ids as app ids)', desks.every(x => !x.aumid || !/^\{|^[a-z]:\\|^Microsoft\.AutoGenerated/i.test(x.aumid)), desks.find(x => x.aumid && /^\{/.test(x.aumid)))
const fe = apps.find(x => x.id === 'Microsoft.Windows.Explorer'); if (fe) is('File Explorer is marked as Workstation\'s Files', fe.special === 'files', fe)
const rd = apps.find(x => x.id === 'Microsoft.Windows.Shell.RunDialog'); if (rd) is('Run is marked as the Run box', rd.special === 'run', rd)
is('only the known kinds of special items (Files, Run, and our own Windows settings, Calculator, Clock, Screen snip, Get apps, Windows Security, Backup, Sticky notes, Sound recorder, Camera, Photos, Music, Videos)', apps.every(x => !x.special || ['files', 'run', 'winsettings', 'calc', 'clock', 'snip', 'store', 'security', 'backup', 'stickies', 'recorder', 'camera', 'photos', 'music', 'video'].includes(x.special)), apps.filter(x => x.special).map(x => x.special))
is('Windows\' Settings opens our own Windows settings (it can\'t show without Explorer: Activate.cs)', st?.special === 'winsettings', st)

/* 2b. Links and apps Windows can only show with Explorer open ours instead (Activate.cs). apps.own is pure: it works out, never opens. */
const OWN = [['ms-settings:', 'winsettings', 'display'], ['ms-settings:display', 'winsettings', 'display'], ['MS-SETTINGS:Display', 'winsettings', 'display'], ['ms-settings:display?activationSource=x', 'winsettings', 'display'],
  ['ms-settings:nightlight', 'winsettings', 'display'], ['ms-settings:personalization-background', 'winsettings', 'look'], ['ms-settings:colors', 'winsettings', 'look'], ['ms-settings:taskbar', 'winsettings', 'look'],
  ['ms-settings:appsfeatures', 'winsettings', 'apps'], ['ms-settings:appsfeatures-app', 'winsettings', 'apps'], ['ms-settings:startupapps', 'winsettings', 'startup'], ['ms-settings:defaultapps', 'winsettings', 'defaults'],
  ['ms-settings:windowsupdate', 'winsettings', 'update'], ['ms-settings:windowsupdate-action', 'winsettings', 'update'], ['ms-settings:storagesense', 'winsettings', 'storage'], ['ms-settings:dateandtime', 'winsettings', 'time'],
  ['ms-settings:regionlanguage', 'winsettings', 'time'], ['ms-settings:mousetouchpad', 'winsettings', 'input'], ['ms-settings:devices-touchpad', 'winsettings', 'input'], ['ms-settings:typing', 'winsettings', 'input'],
  ['ms-settings:yourinfo', 'winsettings', 'account'], ['ms-settings:signinoptions', 'winsettings', 'account'], ['ms-settings:privacy', 'winsettings', 'privacy'], ['ms-settings:privacy-webcam', 'winsettings', 'privacy'],
  ['ms-settings:privacy-microphone', 'winsettings', 'privacy'], ['ms-settings:windowsdefender', 'winsettings', 'security'], ['ms-settings:backup', 'winsettings', 'backup'], ['ms-settings:about', 'winsettings', 'display'],
  ['ms-settings:network-wifi', 'winsettings', 'wifi'], ['ms-settings:network-wifisettings', 'winsettings', 'wifi'], ['ms-settings:network-status', 'winsettings', 'network'], ['ms-settings:network-proxy', 'winsettings', 'network'], ['ms-settings:network-vpn', 'winsettings', 'network'],
  ['ms-settings:bluetooth', 'winsettings', 'bluetooth'], ['ms-settings:connecteddevices', 'winsettings', 'bluetooth'], ['ms-settings:batterysaver', 'winsettings', 'power'], ['ms-settings:batterysaver-settings', 'winsettings', 'power'], ['ms-settings:powersleep', 'winsettings', 'power'],
  ['ms-settings:network-airplanemode', 'winsettings', 'network'], ['ms-settings:network-mobilehotspot', 'quick', null], ['ms-settings-wifi:', 'winsettings', 'wifi'], ['ms-settings-bluetooth:', 'winsettings', 'bluetooth'], ['ms-settings:sound', 'sound', null], ['ms-settings:apps-volume', 'sound', null], ['ms-settings:notifications', 'notifications', null],
  ['ms-windows-store:', 'store', null], ['ms-windows-store://pdp/?productid=9NBLGGH4NNS1', 'store', null], ['ms-screenclip:', 'snip', null], ['ms-screenclip:?source=x', 'snip', null], ['calculator:', 'calc', null], ['ms-clock:', 'clock', null],
  ['windowsdefender:', 'security', null], ['ms-actioncenter:', 'notifications', null], ['ms-availablenetworks:', 'quick', null], ['ms-photos:', 'photos', null], ['mswindowsmusic:', 'music', null], ['mswindowsvideo:', 'video', null],
  [SETTINGS, 'winsettings', 'display'], ['shell:AppsFolder\\' + SETTINGS, 'winsettings', 'display']]
for (const [w, h, pg] of OWN) { a = await ask({ do: 'apps.own', what: w }); is(`ours opens ${w}: ${h}${pg ? ' ' + pg : ''}`, a?.ok && a.data?.handled === h && (a.data.page ?? null) === pg && !!a.data.name, a) }
for (const w of ['mailto:someone@example.com', 'https://example.com', 'http://127.0.0.1/', 'spotify:track:1', 'microsoft-edge:https://example.com', 'steam://run/1', 'ms-paint:', 'C:\\Windows\\notepad.exe', 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App', 'notasettings:display', '', 'ms-settingsx:display'])
  { a = await ask({ do: 'apps.own', what: w }); is(`Windows opens ${w || '(nothing)'} itself`, a?.ok && a.data === null, a) }
/* Control Panel and Windows Tools are Explorer's own windows: ours open, explorer.exe is never started (the proof run saw Explorer's window flash) */
const TOOLS = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Administrative Tools')
for (const w of ['Microsoft.Windows.ControlPanel', 'control', 'Control.exe', 'C:\\Windows\\System32\\control.exe', 'shell:ControlPanelFolder', '::{26EE0668-A00A-44D7-9371-BEB064C98683}', 'shell:::{26EE0668-A00A-44D7-9371-BEB064C98683}',
  '::{21EC2020-3AEA-1069-A2DD-08002B30309D}', '::{26EE0668-A00A-44D7-9371-BEB064C98683}\\3\\::{F2DDFC82-8F12-4CDD-B7DC-D4FE1425AA4D}'])
{ a = await ask({ do: 'apps.own', what: w }); is(`Control Panel (${w}) opens our Windows settings`, a?.ok && a.data?.handled === 'winsettings' && a.data.page === 'display', a) }
for (const w of ['Microsoft.Windows.AdministrativeTools', 'shell:::{D20EA4E1-3957-11d2-A40B-0C5020524153}', 'C:\\Windows\\explorer.exe shell:::{D20EA4E1-3957-11d2-A40B-0C5020524153}', 'shell:Common Administrative Tools', 'control admintools', 'control.exe admintools'])
{ a = await ask({ do: 'apps.own', what: w }); is(`Windows Tools (${w}) opens its folder in Files`, a?.ok && a.data?.handled === 'files' && a.data.page?.toLowerCase() === TOOLS.toLowerCase(), a) }
is('  and that folder is there, with the tools in it', fs.existsSync(TOOLS) && fs.readdirSync(TOOLS).some(f => f.endsWith('.lnk')))
for (const w of ['controller.exe', 'C:\\Games\\control\\Control.exe --dx12', 'mission control', 'control-center:']) { a = await ask({ do: 'apps.own', what: w }); is(`but ${w} is left to Windows`, a?.ok && a.data === null, a) }
/* Click to Do is shown by Explorer's own host (an app extension in its manifest): refused at once, never "working" with nothing on the screen */
if (new Set(apps.filter(x => x.kind === 'store').map(x => x.package)).has('MicrosoftWindows.Client.CoreAI_cw5n1h2txyewy')) { a = await ask({ do: 'apps.kind', what: 'MicrosoftWindows.Client.CoreAI_cw5n1h2txyewy!ClickToDoApp' }); is('Click to Do is part of Explorer\'s own shell: it can\'t show without Explorer', a?.ok && a.data.needsExplorer === true, a)
  if ((await ask({ do: 'apps.own', what: 'ms-settings:display' }))?.data?.now) is('  and with no Explorer it says so at once, plainly', /part of Windows' own shell/.test(a.data.cantShow ?? ''), a) }
/* a start counts as opened only once a window of it shows (LaunchSeen.cs): the decision, on made-up windows and processes */
const seen = async (q) => (await ask({ do: 'launcher.test.seen', ...q }))?.data?.seen
const B = { windows: [1, 2], pids: [10, 11, 12], front: 1 }, PR = [{ pid: 10, parent: 0, exe: 'explorer.exe' }, { pid: 11, parent: 0, exe: 'msedge.exe' }, { pid: 12, parent: 0, exe: 'Workstation.exe' }]
is('a process that shows no window is not opened', await seen({ before: B, windows: [{ h: 1, pid: 10 }, { h: 2, pid: 11 }], procs: [...PR, { pid: 20, parent: 12, exe: 'ClickToDo.exe' }], pid: 20, front: 1 }) === 0)
is('  nor is one whose window is hidden, cloaked by Windows, or tiny', await seen({ before: B, windows: [{ h: 5, pid: 20, visible: false }, { h: 6, pid: 20, cloaked: true }, { h: 7, pid: 20, w: 10, ht: 10 }], procs: [...PR, { pid: 20, parent: 12 }], pid: 20 }) === 0)
is('its own new window opens it', await seen({ before: B, windows: [{ h: 1, pid: 10 }, { h: 9, pid: 20 }], procs: [...PR, { pid: 20, parent: 12, exe: 'poke.exe' }], pid: 20 }) === 20)
is('a window of a program it started (a launcher\'s child) opens it', await seen({ before: B, windows: [{ h: 9, pid: 21 }], procs: [...PR, { pid: 20, parent: 12, exe: 'launch.exe' }, { pid: 21, parent: 20, exe: 'game.exe' }], pid: 20 }) === 21)
is('a second copy handing over to the one running: that program\'s new window opens it', await seen({ before: B, windows: [{ h: 2, pid: 11 }, { h: 9, pid: 11 }], procs: [...PR, { pid: 20, parent: 12, exe: 'C:\\Edge\\msedge.exe' }], pid: 20, exe: 'C:\\Program Files\\Edge\\msedge.exe' }) === 11)
is('  or its window already there coming to the front', await seen({ before: B, windows: [{ h: 2, pid: 11 }], procs: PR, pid: 20, exe: 'msedge.exe', front: 2 }) === 11)
is('an unrelated program\'s new window does not count', await seen({ before: B, windows: [{ h: 9, pid: 30 }], procs: [...PR, { pid: 20, parent: 12, exe: 'poke.exe' }, { pid: 30, parent: 12, exe: 'other.exe' }], pid: 20 }) === 0)
is('a Store app: a window of its package opens it', await seen({ before: B, windows: [{ h: 9, pid: 40 }], procs: [...PR, { pid: 40, parent: 5, exe: 'App.exe' }], pid: 0, family: [40] }) === 40)
is('handed to a running app (no process): a program started since, with a window, opens it', await seen({ before: B, windows: [{ h: 9, pid: 50 }], procs: [...PR, { pid: 50, parent: 3, exe: 'x.exe' }], pid: 0 }) === 50)
is('  but not the windows of programs that were already running', await seen({ before: B, windows: [{ h: 9, pid: 12 }], procs: PR, pid: 0 }) === 0)

/* Store apps of the older kind (their window is a CoreWindow Explorer frames) are told apart from plain-window ones by their manifest (StoreKind) */
const pkgs = new Set(apps.filter(x => x.kind === 'store').map(x => x.package))
for (const [id, older] of [[SETTINGS, true], ['Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', true], ['Microsoft.WindowsAlarms_8wekyb3d8bbwe!App', true], ['SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify', false], ['Microsoft.WindowsNotepad_8wekyb3d8bbwe!App', false], ['Microsoft.WindowsTerminal_8wekyb3d8bbwe!App', false]]) {
  if (!pkgs.has(id.split('!')[0])) continue
  a = await ask({ do: 'apps.kind', what: id }); is(`${id.split('_')[0]} is ${older ? 'an older Store app that only shows with Explorer' : 'a plain-window Store app that opens without Explorer'}`, a?.ok && a.data.appId === id && a.data.needsExplorer === older, a)
}
a = await ask({ do: 'apps.kind', what: 'ms-settings:display' }); is('a link is traced to the Store app that opens it (Settings, the older kind)', a?.ok && a.data.appId === SETTINGS && a.data.needsExplorer === true, a)
a = await ask({ do: 'apps.kind', what: 'C:\\Windows\\System32\\cmd.exe' }); is('a plain program is no Store app', a?.ok && a.data.appId === null && a.data.needsExplorer === false && a.data.cantShow === null, a)
a = await ask({ do: 'apps.kind', what: 'Nobody.NoSuchApp_123!App' }); is('a Store app that isn\'t installed is not called the older kind (Windows is asked)', a?.ok && a.data.needsExplorer === false, a)
const ownNow = (await ask({ do: 'apps.own', what: 'ms-settings:display' }))?.data?.now; console.log(`  ours open them now: ${ownNow} (false while Explorer is the desktop)`)
is('uninstallers and readmes are marked minor, as the screen leaves them out', apps.filter(x => /uninstall|readme/i.test(x.name)).every(x => x.minor === true))
is('ordinary apps are not minor', !st?.minor && !cmdApp?.minor)
const mine = apps.find(x => same(x.link, lnk)); is('a shortcut in the extra Start Menu folder is listed', !!mine)
is('with its name', mine?.name === 'WS Poke App', mine?.name); is('its folder', mine?.folder === 'WS Test Folder', mine?.folder)
is('its program and arguments', same(mine?.target, poke) && mine?.args === 'from-shortcut', mine); is('as a desktop app', mine?.kind === 'desktop')
is('marked as found in the Start Menu folders', mine?.from === 'startmenu')
const un = apps.find(x => x.name === 'Uninstall WS Poke'); is('its uninstaller is listed and minor', un?.minor === true, un)
const web = apps.find(x => x.name === 'WS Web Page'); is('a web shortcut is listed', !!web, apps.filter(x => /WS /.test(x.name)).map(x => x.name)); is('with its address', web?.target === 'https://example.com/', web); is('at the top of Start (no folder)', web?.folder === '', web?.folder)
is('a web shortcut is minor', web?.minor === true)
for (const x of apps.slice(0, 400)) if (x.kind === 'desktop' && x.link) is('shortcut exists: ' + x.name, fs.existsSync(x.link))

/* 3. Pictures. */
function png(buf) {
  if (!buf || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) return null
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), depth = buf[24], type = buf[25]; const idat = []; let p = 8
  while (p < buf.length) { const len = buf.readUInt32BE(p), kind = buf.toString('ascii', p + 4, p + 8); if (kind === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len)); p += 12 + len }
  let raw; try { raw = zlib.inflateSync(Buffer.concat(idat)) } catch { return null }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0; return { w, h, depth, type, ok: bpp > 0 && raw.length === h * (1 + w * bpp), raw, bpp }
}
let withIcons = apps.filter(x => x.icon).length; t0 = Date.now()
is('new pictures are announced when ready', !!(await ev('apps.changed', d => d.why === 'icons', 90000))) /* the stand-in shortcuts are new every run, so there are always some */
a = await ask({ do: 'apps.list' }); withIcons = a?.data?.apps?.filter(x => x.icon).length ?? 0
const apps2 = a?.data?.apps ?? apps; console.log(`  ${withIcons} of ${apps2.length} have pictures (${Date.now() - t0} ms to finish)`)
is('nearly every app has a picture', withIcons >= apps2.length * 0.9, withIcons)
const iconDir = low(path.join(root, 'data', 'shell', 'icons'))
is('pictures are files in data\\shell\\icons', apps2.filter(x => x.icon).every(x => low(path.dirname(x.icon)) === iconDir && fs.existsSync(x.icon)))
let decoded = 0, square = 0, alpha = 0, notBlank = 0; const icons = apps2.filter(x => x.icon)
for (const x of icons) { const p = png(fs.readFileSync(x.icon)); if (p?.ok) decoded++; if (p && p.w === p.h && p.w >= 32 && p.w <= 256) square++; if (p?.type === 6) alpha++; if (p?.ok && p.raw.some((v, i) => i % (1 + p.w * p.bpp) !== 0 && v !== 0)) notBlank++ }
is('every picture decodes as PNG', decoded === icons.length, icons.length - decoded)
is('every picture is square and a sensible size', square === icons.length, icons.length - square)
is('pictures keep see-through edges (RGBA)', alpha === icons.length, icons.length - alpha)
is('no picture is blank', notBlank === icons.length, icons.length - notBlank)
const st2 = apps2.find(x => x.id === SETTINGS); const spng = st2?.icon && png(fs.readFileSync(st2.icon)); is('Settings has a 64-pixel picture', spng?.ok && spng.w === 64, spng && { w: spng.w })
if (spng?.ok) { const corner = spng.raw[1 + 3], mid = spng.raw[(32 * (1 + 64 * 4)) + 1 + 32 * 4 + 3]; is('Settings\' picture is see-through at the corner and solid in the middle', corner < 40 && mid > 200, { corner, mid }) }
a = await ask({ do: 'apps.icon', app: SETTINGS }); const dataUrl = a?.data?.png
is('one picture can be asked for as a data address', a?.ok && /^data:image\/png;base64,/.test(dataUrl || ''), a)
is('and it is the same picture as the file', dataUrl && st2?.icon && Buffer.from(dataUrl.split(',')[1], 'base64').equals(fs.readFileSync(st2.icon)))
a = await ask({ do: 'apps.icon', app: 'no.such.app!x' }); is('a picture for an unknown app is refused', a && a.ok === false)
const mineIcon = apps2.find(x => same(x.link, lnk))?.icon; is('the stand-in shortcut has a picture too', mineIcon && png(fs.readFileSync(mineIcon))?.ok)
a = await ask({ do: 'apps.list', icons: 'data' }, 30000); is('the whole list with pictures inside can be asked for', a?.ok && a.data.apps.filter(x => x.icon).every(x => x.icon.startsWith('data:image/png;base64,')))
const iconFiles = fs.readdirSync(iconDir).length; a = await ask({ do: 'apps.refresh' }); await sleep(3500)
is('reading the list again makes no new pictures (they are kept)', fs.readdirSync(iconDir).length === iconFiles)

/* 4. Installs and removals. */
const lnk2 = path.join(smDir, 'WS Poke Two.lnk'); shortcut(lnk2, poke, 'two')
let e = await ev('apps.changed', d => d.why === 'installed' && d.added.some(x => x.name === 'WS Poke Two'), 15000); is('a new app is announced', !!e)
let ed = e && JSON.parse(e).data; is('with its id and name, and the new count', ed && ed.added.length >= 1 && ed.count === apps2.length + 1, ed)
a = await ask({ do: 'apps.list' }); const two = a?.data?.apps?.find(x => x.name === 'WS Poke Two'); is('and it is on the list', !!two && two.args === 'two')
fs.rmSync(lnk2); e = await ev('apps.changed', d => d.why === 'removed' && d.removed.some(x => x.name === 'WS Poke Two'), 15000); is('a removed app is announced', !!e)
a = await ask({ do: 'apps.list' }); is('and it is gone from the list', a?.ok && !a.data.apps.some(x => x.name === 'WS Poke Two'))
fs.renameSync(path.join(smDir, 'Uninstall WS Poke.lnk'), path.join(smDir, 'WS Poke Renamed.lnk'))
e = await ev('apps.changed', d => d.added.some(x => x.name === 'WS Poke Renamed') || d.why === 'changed', 15000); is('a renamed shortcut is noticed', !!e)

/* 5. Starting apps (only the stand-in). Every start runs off the desktop's thread (Launcher.cs): the answer has the process id once
   Windows says, or says pending after a second, and then apps.launched {app, from, pid, ok} tells how it went. */
const outcome = (app, from) => ev('apps.launched', d => d.app === app && d.from === from, 20000).then(l => l && JSON.parse(l).data)
const pidOf = async (a, from) => { const d = a?.data; if (!a?.ok || !d) return 0; const one = d.launch ?? d; if (!one.pending) return one.pid; return (await outcome(d.launch ? d.launch.id : from === 'run' ? d.text : d.id, from))?.pid ?? 0 }
let t1 = Date.now(); a = await ask({ do: 'apps.launch', app: mine?.id }); const answerMs = Date.now() - t1; const lo = await outcome(mine?.id, 'apps'); let pid = a?.data?.pending ? (lo?.pid ?? 0) : a?.data?.pid
is('a listed app starts from its shortcut', a?.ok && pid > 0, a); is('started the shortcut way', a?.data?.how === 'shortcut', a?.data)
is('the answer comes within about a second, done or not', answerMs < 2500, answerMs)
is('and the start is reported (apps.launched) with the same process id', lo?.ok === true && lo.pid === pid && lo.how === 'shortcut' && lo.error === null, lo)
is('the process id is the app\'s own', !!(await pokeRan(pid, 'from-shortcut')), pokeLines()); killPoke(pid)
a = await ask({ do: 'apps.launch', path: lnk }); pid = await pidOf(a, 'apps'); is('a shortcut file starts by its path', a?.ok && pid > 0 && !!(await pokeRan(pid, 'from-shortcut')), a); killPoke(pid)
a = await ask({ do: 'apps.launch', path: poke, args: 'by-path "two words"' }); pid = await pidOf(a, 'apps'); is('a program starts by its path, with arguments', a?.ok && pid > 0 && !!(await pokeRan(pid, 'by-path two words')), a); killPoke(pid)
a = await ask({ do: 'apps.launch', app: 'no such app' }); is('an unknown app is refused plainly', a && a.ok === false && /no app/.test(a.error), a)
a = await ask({ do: 'apps.launch', path: path.join(tmp, 'nothing.exe') }); is('a missing file is refused', a && a.ok === false && /not found/.test(a.error), a)
a = await ask({ do: 'apps.launch', path: pokeDir }); is('a folder is handed to Workstation\'s Files, not opened', a?.ok && a.data.handled === 'files' && !a.data.pid, a)
if (fe) { a = await ask({ do: 'apps.launch', app: fe.id }); is('File Explorer is handed to Workstation\'s Files', a?.ok && a.data.handled === 'files' && !a.data.pid, a) }
if (rd) { a = await ask({ do: 'apps.launch', app: rd.id }); is('Run is handed to the Run box', a?.ok && a.data.handled === 'run', a) }

/* 6. The list made by hand (what happens if Windows' Applications folder can't be read). */
a = await ask({ do: 'apps.scan' }, 30000); const S = a?.data?.apps ?? []
is('the hand-made list works', a?.ok && a.data.source === 'scan' && S.length > 20, a?.error ?? a?.data?.count)
is('it finds Store apps from their packages', S.filter(x => x.kind === 'store').length >= stores.length * 0.5, S.filter(x => x.kind === 'store').length)
is('it finds Settings', S.some(x => x.id === SETTINGS), S.filter(x => /immersive/i.test(x.id)))
is('Store names are read from the packages (not left as ms-resource)', S.filter(x => x.kind === 'store').every(x => !/^ms-resource/i.test(x.name)), S.find(x => /^ms-resource/i.test(x.name)))
is('it finds Command Prompt with the same id', S.some(x => x.id === cmdApp?.id))
const sameIds = desks.filter(x => S.some(y => y.id === x.id)).length; is('most desktop apps get the same id either way', sameIds >= desks.length * 0.6, sameIds + ' of ' + desks.length)
is('it finds the stand-in shortcut', S.some(x => same(x.link, lnk)))
is('every hand-made Store id has its package', S.filter(x => x.kind === 'store').every(x => x.aumid?.startsWith(x.package + '!')))

/* 7. The Run box: what each thing would do (reads only). */
const R = async text => (await ask({ do: 'run.resolve', text }))?.data ?? {}
const W = process.env.SystemRoot || 'C:\\Windows', S32 = path.join(W, 'System32'), HOME = os.homedir()
let r = await R(''); is('run: empty', r.kind === 'empty'); r = await R('   '); is('run: only spaces is empty', r.kind === 'empty')
r = await R('notepad'); is('run: notepad is a program', r.kind === 'program' && /notepad\.exe$/i.test(r.exe) && r.found === 'search', r)
r = await R('cmd /k echo hi'); is('run: a command with switches', r.kind === 'program' && same(r.exe, path.join(S32, 'cmd.exe')) && r.args === '/k echo hi', r)
r = await R('cmd    /c   dir'); is('run: extra spaces before arguments', r.kind === 'program' && r.args === '/c   dir', r)
r = await R('CMD'); is('run: names are not case sensitive', r.kind === 'program' && same(r.exe, path.join(S32, 'cmd.exe')), r)
r = await R('cmd.exe'); is('run: a name with its ending', r.kind === 'program' && same(r.exe, path.join(S32, 'cmd.exe')), r)
r = await R('"cmd" /c ver'); is('run: a quoted name', r.kind === 'program' && r.args === '/c ver', r)
r = await R(`"${S32}\\cmd.exe" /c dir`); is('run: a quoted full path with arguments', r.kind === 'program' && same(r.exe, path.join(S32, 'cmd.exe')) && r.args === '/c dir' && r.found === 'path', r)
r = await R(`${S32}\\cmd.exe /c dir`); is('run: an unquoted full path with arguments', r.kind === 'program' && r.args === '/c dir', r)
r = await R('%windir%'); is('run: environment names are filled in', r.kind === 'folder' && same(r.path, W), r)
r = await R('%WINDIR%\\System32'); is('run: an environment name inside a path', r.kind === 'folder' && same(r.path, S32), r)
r = await R('%temp%'); is('run: %temp% is a folder', r.kind === 'folder' && fs.existsSync(r.path), r)
r = await R('%USERPROFILE%'); is('run: your user folder', r.kind === 'folder' && same(r.path, HOME), r)
r = await R('%ProgramFiles%'); is('run: Program Files', r.kind === 'folder' && fs.existsSync(r.path), r)
r = await R('%nosuchvariable%'); is('run: an unknown environment name is not found', r.kind === 'unknown', r)
r = await R('C:\\'); is('run: a drive', r.kind === 'folder' && same(r.path, 'C:\\'), r)
r = await R('C:'); is('run: a drive without its slash', r.kind === 'folder' && same(r.path, 'C:\\'), r)
r = await R('c:/windows'); is('run: forward slashes', r.kind === 'folder' && same(r.path, W), r)
r = await R('\\'); is('run: "\\" is the top of your drive', r.kind === 'folder' && same(r.path, path.parse(HOME).root), r)
r = await R('.'); is('run: "." is your user folder', r.kind === 'folder' && same(r.path, HOME), r)
r = await R('..'); is('run: ".." is the folder above it', r.kind === 'folder' && same(r.path, path.dirname(HOME)), r)
r = await R('~'); is('run: "~" is your user folder', r.kind === 'folder' && same(r.path, HOME), r)
r = await R(`"${W}"`); is('run: a quoted folder', r.kind === 'folder' && same(r.path, W), r)
r = await R(`${W}\\win.ini`); is('run: a file opens with its app', r.kind === 'file' && same(r.path, path.join(W, 'win.ini')) && !!r.opensWith, r)
r = await R(`${W}\\nothing-here-at-all.txt`); is('run: a missing file is not found', r.kind === 'unknown' && /can't find/.test(r.error), r)
r = await R('services.msc'); is('run: a console file found by name', r.kind === 'file' && /services\.msc$/i.test(r.path) && !!r.opensWith, r)
r = await R('ms-settings:'); is('run: ms-settings: is a link', r.kind === 'protocol' && r.scheme === 'ms-settings', r)
r = await R('ms-settings:display'); is('run: a Settings page', r.kind === 'protocol' && r.url === 'ms-settings:display', r)
r = await R('MS-SETTINGS:sound'); is('run: link names are not case sensitive', r.kind === 'protocol' && r.scheme === 'ms-settings', r)
r = await R('https://example.com/a?b=c'); is('run: a web address', r.kind === 'url' && r.url === 'https://example.com/a?b=c', r)
r = await R('http://example.com'); is('run: http', r.kind === 'url', r)
r = await R('www.example.com'); is('run: www. becomes a web address', r.kind === 'url' && r.url === 'http://www.example.com', r)
r = await R('mailto:someone@example.com'); is('run: mailto: is a link', r.kind === 'protocol' && r.scheme === 'mailto', r)
r = await R('nosuchscheme123:hello'); is('run: a link nothing opens', r.kind === 'unknown' && /No app/.test(r.error), r)
r = await R(`file:///${W.replace(/\\/g, '/')}`); is('run: a file: address is a path', r.kind === 'folder' && same(r.path, W), r)
r = await R('shell:Downloads'); is('run: shell:Downloads is a folder', r.kind === 'folder' && fs.existsSync(r.path) && r.name === 'shell:Downloads', r)
r = await R('shell:desktop'); is('run: shell:desktop', r.kind === 'folder' && fs.existsSync(r.path), r)
r = await R('shell:Personal'); is('run: shell:Personal (Documents)', r.kind === 'folder' && fs.existsSync(r.path), r)
r = await R('shell:startup'); is('run: shell:startup', r.kind === 'folder' && /Startup$/i.test(r.path), r)
r = await R('shell:programs'); is('run: shell:programs', r.kind === 'folder' && /Programs$/i.test(r.path), r)
r = await R('shell:windows'); is('run: shell:windows', r.kind === 'folder' && same(r.path, W), r)
r = await R('shell:system'); is('run: shell:system', r.kind === 'folder' && same(r.path, S32), r)
r = await R('shell:appdata'); is('run: shell:appdata', r.kind === 'folder' && same(r.path, process.env.APPDATA), r)
r = await R('shell:Local AppData'); is('run: shell names with a space', r.kind === 'folder' && same(r.path, process.env.LOCALAPPDATA), r)
r = await R('shell:RecycleBinFolder'); is('run: the Recycle Bin is a place for Files', r.kind === 'shell' && /645FF040/i.test(r.parsing) && !!r.label, r)
r = await R('shell:MyComputerFolder'); is('run: This PC is a place for Files', r.kind === 'shell' && /20D04FE0/i.test(r.parsing), r)
r = await R('shell:ControlPanelFolder'); is(ownNow ? 'run: Control Panel opens our Windows settings (no Explorer here)' : 'run: Control Panel is a place', ownNow ? r.handled === 'winsettings' : r.kind === 'shell', r)
r = await R('::{20D04FE0-3AEA-1069-A2D8-08002B30309D}'); is('run: a ::{} place', r.kind === 'shell' && !!r.label, r)
r = await R('shell:nosuchplace'); is('run: an unknown shell: name', r.kind === 'unknown', r)
r = await R('shell:AppsFolder\\' + SETTINGS); is('run: shell:AppsFolder\\<id> is that app', r.kind === 'app' && r.id === SETTINGS, r)
r = await R('control'); is(ownNow ? 'run: control opens our Windows settings, never control.exe (no Explorer here)' : 'run: control', ownNow ? r.handled === 'winsettings' && r.kind === 'protocol' : r.kind === 'program' && /control\.exe$/i.test(r.exe), r)
r = await R('nonsenseword12345'); is('run: an unknown word', r.kind === 'unknown' && /can't find/.test(r.error), r)
r = await R('nonsense word'); is('run: an unknown command with an argument', r.kind === 'unknown', r)
r = await R(path.join(tmp, 'nope', 'nothing.exe')); is('run: a missing program', r.kind === 'unknown', r)
r = await R(folderLnk); is('run: a shortcut to a folder is that folder', r.kind === 'folder' && same(r.path, pokeDir) && same(r.via, folderLnk), r)
r = await R(lnk); is('run: a shortcut to a program is a file to open', r.kind === 'file' && same(r.path, lnk), r)
r = await R(poke); is('run: a program by its full path', r.kind === 'program' && same(r.exe, poke) && r.args === '' && r.found === 'path', r)
/* paths with spaces, and the stray-file trap (a file named like the first half of a path, as "C:\Users\hitlers" on this PC) */
const sp = path.join(tmp, 'a b'); fs.mkdirSync(sp); fs.copyFileSync(poke, path.join(sp, 'app.exe')); fs.writeFileSync(path.join(tmp, 'a'), 'not a program')
r = await R(`${sp}\\app.exe --x`); is('run: an unquoted path with a space finds the real program', r.kind === 'program' && same(r.exe, path.join(sp, 'app.exe')) && r.args === '--x', r)
r = await R(`${sp}\\gone.exe --x`); is('run: a stray file named like the first half is never taken', r.kind === 'unknown' || !same(r.path ?? r.exe, path.join(tmp, 'a')), r)
r = await R(`${tmp}\\a`); is('run: but that file by its own name opens', r.kind === 'file' && same(r.path, path.join(tmp, 'a')), r)
r = await R(sp); is('run: a folder with a space, unquoted', r.kind === 'folder' && same(r.path, sp), r)
r = await R(`${sp}\\app --y`); is('run: a program named without .exe', r.kind === 'program' && same(r.exe, path.join(sp, 'app.exe')) && r.args === '--y', r)
/* App Paths: programs that register their own name, such as chrome or winword */
const appPaths = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $o=@(); foreach($h in 'HKCU','HKLM'){ Get-ChildItem \"$($h):\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\" -ErrorAction SilentlyContinue | ForEach-Object { $v = (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).'(default)'; if ($v) { $o += [pscustomobject]@{ n = $_.PSChildName; v = [Environment]::ExpandEnvironmentVariables($v.Trim('\"')) } } } }; ConvertTo-Json @($o) -Compress"], { encoding: 'utf8', windowsHide: true }) || '[]')
const pathDirs = [S32, W, ...(process.env.PATH || '').split(';').filter(Boolean)], exts = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
const listing = new Map(), names = d => { if (!listing.has(d)) { let s; try { s = new Set(fs.readdirSync(d).map(low)) } catch { s = new Set() } listing.set(d, s) } return listing.get(d) } /* app aliases (WindowsApps) are links node can't stat, so look at the folder's list */
const onPath = n => pathDirs.some(d => path.extname(n) ? names(d).has(low(n)) : exts.some(e => names(d).has(low(n + e))))
const seenAP = new Set(); let apChecked = 0
for (const { n, v } of appPaths) {
  if (!/\.exe$/i.test(n) || seenAP.has(low(n)) || !fs.existsSync(v) || /\s/.test(n)) continue; seenAP.add(low(n)); const bare = n.replace(/\.exe$/i, ''); if (onPath(bare)) continue
  r = await R(bare); is(`run: App Paths name "${bare}"`, r.kind === 'program' && same(r.exe, v) && r.found === 'apppaths', r); apChecked++
}
is('run: some App Paths names were checked', apChecked > 0, apChecked)
/* every program in System32 by its bare name */
const sysExes = fs.readdirSync(S32).filter(f => /\.exe$/i.test(f) && !/\s/.test(f)).sort()
let sysChecked = 0
for (const f of sysExes) {
  const bare = f.slice(0, -4); if (fs.existsSync(path.join(S32, bare + '.com')) || fs.existsSync(path.join(S32, bare))) continue
  if (ownNow && bare.toLowerCase() === 'control') continue /* Control Panel opens ours with no Explorer (checked above) */
  r = await R(bare); is(`run: ${bare}`, r.kind === 'program' && same(r.exe, path.join(S32, f)), r); sysChecked++
  if (sysChecked % 4 === 0) { r = await R(bare + ' --some-arg 1'); is(`run: ${bare} with arguments`, r.kind === 'program' && same(r.exe, path.join(S32, f)) && r.args === '--some-arg 1', r) }
}
/* every folder in Windows by its full path, and by %windir% */
for (const d of fs.readdirSync(W, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort().slice(0, 150)) {
  r = await R(path.join(W, d)); is(`run: folder ${d}`, r.kind === 'folder' && same(r.path, path.join(W, d)), r)
  r = await R(`%windir%\\${d}`); is(`run: folder %windir%\\${d}`, r.kind === 'folder' && same(r.path, path.join(W, d)), r)
}
/* web addresses and links of many shapes */
for (const u of ['https://example.com', 'https://example.com/path/to/page.html', 'http://localhost:8080/', 'https://a.b.c/?q=1&r=2#top', 'ftp://example.com/file.txt', 'HTTPS://EXAMPLE.COM'])
  { r = await R(u); is('run: web address ' + u, r.kind === 'url' && r.url === u, r) }
for (const p of ['display', 'sound', 'network', 'bluetooth', 'personalization', 'apps-volume', 'windowsupdate', 'about', 'privacy', 'taskbar', 'dateandtime', 'mousetouchpad', 'notifications', 'powersleep', 'storagesense'])
  { r = await R('ms-settings:' + p); is('run: Settings page ' + p, r.kind === 'protocol' && r.url === 'ms-settings:' + p && !!r.opensWith, r) }
r = await R('  notepad  '); is('run: spaces around are ignored', r.kind === 'program' && r.text === 'notepad', r)

/* 8. The Run box doing things: folders go to Files; the stand-in program runs. */
const G = async (text, extra = {}) => { const a = await ask({ do: 'run.go', text, ...extra }); const d = a?.data ?? {}; if (d.launch?.pending) d.launch.pid = await pidOf(a, 'run'); else if (d.pending) d.pid = await pidOf(a, 'run'); return d }
r = await G(W); is('run.go: a folder is not opened in Explorer: the screen is told to show it in Files', r.kind === 'folder' && r.open === 'files' && r.done === true && r.pid === 0, r)
r = await G('shell:RecycleBinFolder'); is('run.go: a shell place goes to Files too', r.kind === 'shell' && r.open === 'files', r)
r = await G(`"${poke}" run-box "with spaces"`); pid = r.pid; is('run.go: a program with arguments runs', r.kind === 'program' && r.done === true && pid > 0, r)
is('run.go: it got its arguments, and its process id is known', !!(await pokeRan(pid, 'run-box with spaces')), pokeLines()); killPoke(pid)
r = await G(`${sp}\\app --z`); pid = r.pid; is('run.go: an unquoted path with a space runs the right program', r.done === true && pid > 0, r); killPoke(pid)
r = await G('shell:AppsFolder\\' + mine?.id); pid = r.launch?.pid; is('run.go: shell:AppsFolder\\<id> starts that app', r.kind === 'app' && r.done === true && pid > 0 && !!(await pokeRan(pid, 'from-shortcut')), r); killPoke(pid)
r = await G('nonsenseword12345'); is('run.go: an unknown word does nothing and says why', r.done === false && /can't find/.test(r.error), r)
r = await G(''); is('run.go: empty does nothing', r.done === false && !!r.error, r)
/* links Windows can't show without Explorer: ours, at once, never Windows' 45-second wait (Activate.cs) */
a = await ask({ do: 'apps.launch', app: SETTINGS }); is('apps.launch of Windows\' Settings opens our own Windows settings', a?.ok && a.data.handled === 'winsettings' && !a.data.pid, a)
if (ownNow && pkgs.has('Microsoft.WindowsAlarms_8wekyb3d8bbwe')) { /* Alarms is ours too (clock); an older Store app with no stand-in of ours is refused at once, never started hidden */
  a = await ask({ do: 'apps.kind', what: 'Microsoft.WindowsAlarms_8wekyb3d8bbwe!App' }); is('with no Explorer, it says at once why an older Store app can\'t open', a?.ok && /older Store apps/.test(a.data.cantShow ?? ''), a)
}
if (ownNow) {
  r = await R('ms-settings:privacy-webcam'); is('run: a Settings page says ours opens it', r.kind === 'protocol' && r.handled === 'winsettings' && r.page === 'privacy' && r.own === 'Privacy' && r.opensWith === 'Privacy', r)
  for (const [u, h, pg] of [['ms-settings:display', 'winsettings', 'display'], ['ms-settings:windowsupdate', 'winsettings', 'update'], ['ms-windows-store:home', 'store', null], ['ms-screenclip:', 'snip', null], ['calculator:', 'calc', null], ['ms-settings:bluetooth', 'winsettings', 'bluetooth']]) {
    const e = ev('apps.handled', d => d.app === u && d.from === 'run', 3000), t = Date.now(); r = await G(u); const ms = Date.now() - t, told = await e
    is(`run.go ${u}: ours (${h}), answered at once (${ms} ms)`, r.done === true && r.handled === h && (r.page ?? null) === pg && r.pid === 0 && !r.pending && ms < 1000, r)
    is(`  and the screen is told to open it (apps.handled)`, !!told && JSON.parse(told).data.handled === h && (JSON.parse(told).data.page ?? null) === pg, told)
  }
}

/* 9. Power: always dry in test mode. */
a = await ask({ do: 'power.options' }); const P = a?.data
is('power.options answers', a?.ok && Array.isArray(P?.menu) && Array.isArray(P?.account), a)
is('the menu has shut down and restart', ['shutdown', 'restart'].every(x => P.menu.some(m => m.action === x)), P?.menu)
is('the account menu has sign out', P.account.some(m => m.action === 'signout'))
is('every item has a label', [...P.menu, ...P.account].every(m => m.label && m.action))
is('sleep says whether it can', typeof P.sleep?.can === 'boolean' && typeof P.sleep.shown === 'boolean')
is('hibernate says whether it is switched on', typeof P.hibernate?.can === 'boolean')
is('hibernate is only on the menu when switched on', !P.menu.some(m => m.action === 'hibernate') || P.hibernate.can)
is('the update state is reported', typeof P.update?.pending === 'boolean' && Array.isArray(P.update.from) && !!P.update.how, P?.update)
is('update items show exactly when an update waits', P.menu.some(m => m.action === 'update-restart') === P.update.pending && P.menu.some(m => m.action === 'update-shutdown') === P.update.pending)
is('pending is backed by a named reason', P.update.pending === P.update.from.length > 0)
is('fast startup and restart-apps settings are read', typeof P.shutdown?.fastStartup === 'boolean' && typeof P.restart?.restartApps === 'boolean')
is('Start\'s order: sleep before shut down before restart', (() => { const i = x => P.menu.findIndex(m => m.action === x); return (i('sleep') < 0 || i('sleep') < i('shutdown')) && i('shutdown') < i('restart') })())
console.log(`  power here: menu ${P.menu.map(m => m.action).join(', ')}; update waiting: ${P.update.pending} ${P.update.from.join('; ')}`)
const D = async (action, extra = {}) => ask({ do: 'power.do', action, ...extra })
for (const act of ['restart', 'shutdown', 'update-restart', 'update-shutdown', 'signout', 'lock', 'switchuser', 'sleep']) {
  a = await D(act); is(`power ${act}: test mode only says what it would do`, a?.ok && a.data.dry === true && a.data.done === false && a.data.action === act && !!a.data.call, a)
}
a = await D('restart', { dry: false }); is('power: asking for a real one in test mode is still dry', a?.ok && a.data.dry === true && a.data.done === false, a)
a = await D('restart'); is('power restart: InitiateShutdown with the restart flag', a.data.call === 'InitiateShutdown' && (parseInt(a.data.flags, 16) & 0x4) && !(parseInt(a.data.flags, 16) & 0x40), a.data)
a = await D('shutdown'); is('power shut down: InitiateShutdown with the power-off flag, never installing updates', (parseInt(a.data.flags, 16) & 0x8) && !(parseInt(a.data.flags, 16) & 0x40), a.data)
is('power shut down: fast startup when it is on', !!(parseInt(a.data.flags, 16) & 0x200) === P.shutdown.fastStartup, a.data)
a = await D('update-restart'); is('power update and restart: installs updates first', (parseInt(a.data.flags, 16) & 0x44) === 0x44, a.data)
is('power update and restart: says whether updates wait', a.data.updates === P.update.pending, a.data)
a = await D('update-shutdown'); is('power update and shut down: installs updates first, full shut down', (parseInt(a.data.flags, 16) & 0x48) === 0x48 && !(parseInt(a.data.flags, 16) & 0x200), a.data)
a = await D('lock'); is('power lock: LockWorkStation', a.data.call === 'LockWorkStation', a.data)
a = await D('signout'); is('power sign out: ExitWindowsEx', /ExitWindowsEx/.test(a.data.call), a.data)
a = await D('switchuser'); is('power switch user: disconnects this session, staying signed in', /WTSDisconnectSession/.test(a.data.call), a.data)
a = await D('sleep'); is('power sleep: the right kind for this PC', /SetSuspendState|modern standby/.test(a.data.call), a.data)
a = await D('hibernate'); is('power hibernate: dry when switched on, refused when not', P.hibernate.can ? a?.ok && a.data.dry === true : a?.ok === false && /Hibernate/.test(a.error), a)
a = await D('explode'); is('power: an unknown action is refused', a?.ok === false && /unknown power action/.test(a.error), a)
a = await D(''); is('power: no action is refused', a?.ok === false, a)
a = await D('RESTART'); is('power: actions are not case sensitive', a?.ok && a.data.action === 'restart' && a.data.dry === true, a)

/* 10. Leaving. */
a = await ask({ do: 'quit' }); is('test mode quits on request', a?.data === true)
const code = await new Promise(r => { if (core.exitCode !== null) r(core.exitCode); core.once('exit', r); setTimeout(() => r('still running'), 5000) }); is('and is gone', code === 0, code)
const lines = pokeLines(); is('the stand-in ran only when asked', lines.length >= 5 && lines.every(l => /from-shortcut|by-path|run-box|--z/.test(l)), lines)
sock.destroy(); done()
