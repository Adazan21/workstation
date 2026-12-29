// Make space (app/space.mjs, in Scan and optimise): what can move, measured and ranked; copy, check, the switch with a link left behind; Stop putting it all back;
// refusing while something is open or running, or when the other drive is too small; the undo record and Move back. All in this test's own temp folder, never your real folders;
// the admin and registry steps go to a stand-in runner. Then the real engine and the real page in muted headless Edge.   node tests/pc-scan-space-test.mjs
if (typeof WebSocket === 'undefined') { const { spawnSync } = await import('node:child_process'); const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { measure, steamGames, epicGames, candidates, rank, scoreOf, copyTree, verify, spaceKeeper, size } from '../app/space.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), GB = 2 ** 30, MB = 2 ** 20, U = 4 * MB /* the test's "gigabyte": small, so nothing big is written to your disk */, DAY = 864e5
import * as S2 from '../app/space.mjs'
const { pickedOf, movedLines } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../app/looks/shared/scan.js', import.meta.url), 'utf8')))
let good = 0, bad = 0; const is = (n, ok, got) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || got === undefined ? '' : '  ' + JSON.stringify(got).slice(0, 400))) }
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcspace-'))), at = (...p) => path.join(tmp, ...p), nap = ms => new Promise(r => setTimeout(r, ms)), D = tmp.slice(0, 1).toUpperCase()
const mk = (p, bytes = 10, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); if (text != null) fs.writeFileSync(p, text); else { fs.writeFileSync(p, ''); if (bytes) fs.truncateSync(p, bytes) } return p }
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }

// ---- the fake PC, all in the temp folder
const home = at('home'), pf = at('pf'), pd = at('pd'), steam = at('steam')
mk(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 0, `"libraryfolders"\n{\n "0" { "path" "${steam.replace(/\\/g, '\\\\')}" }\n}`)
mk(path.join(steam, 'steamapps', 'appmanifest_1.acf'), 0, `"AppState" { "name" "Old Quest" "installdir" "OldQuest" "LastPlayed" "${Math.round((Date.now() - 200 * DAY) / 1000)}" }`)
mk(path.join(steam, 'steamapps', 'appmanifest_2.acf'), 0, `"AppState" { "name" "New Racer" "installdir" "NewRacer" "LastPlayed" "${Math.round((Date.now() - DAY) / 1000)}" }`)
mk(path.join(steam, 'steamapps', 'common', 'OldQuest', 'data.pak'), 3 * U); mk(path.join(steam, 'steamapps', 'common', 'NewRacer', 'data.pak'), 3 * U)
mk(path.join(pd, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', 'a.item'), 0, JSON.stringify({ DisplayName: 'Sky Fort', InstallLocation: at('epic', 'SkyFort') })); mk(at('epic', 'SkyFort', 'x.bin'), 1 * U)
mk(path.join(home, 'Videos', 'holiday.mp4'), 2 * U); mk(path.join(home, 'Documents', 'small.txt'), 100)
mk(path.join(home, '.ollama', 'models', 'm.gguf'), 4 * U); mk(path.join(home, 'AppData', 'Local', 'npm-cache', 'x'), MB / 2)
mk(path.join(pf, 'BigApp', 'big.dat'), 2 * U); mk(path.join(pf, 'Microsoft Office', 'o.dat'), 3 * U); mk(path.join(pf, 'NVIDIA Corporation', 'n.dat'), 2 * U); mk(path.join(pf, 'Workstation', 'w.dat'), 2 * U)
mk(path.join(pf, 'SysApp', 'kernel.sys'), 3 * U); mk(path.join(pf, 'DriverApp', 'svc.exe'), 3 * U); mk(path.join(home, 'Projects', 'repo', '.git', 'HEAD'), 10); mk(path.join(home, 'Projects', 'repo', 'big.bin'), U)
const od = at('home', 'OneDrive'); mk(path.join(od, 'Pictures', 'p.jpg'), U)
const facts = { steam, onedrive: [od], services: ['"' + path.join(pf, 'DriverApp', 'svc.exe') + '" -k test', 'System32\\drivers\\ntfs.sys'], known: { Personal: { raw: '%USERPROFILE%\\Documents', path: path.join(home, 'Documents') }, 'My Video': { raw: '%USERPROFILE%\\Videos', path: path.join(home, 'Videos') }, 'My Pictures': { raw: '%OneDrive%\\Pictures', path: path.join(od, 'Pictures') }, 'My Music': { raw: '%USERPROFILE%\\Projects', path: path.join(home, 'Projects') } }, volumes: [{ letter: D, free: 20 * GB, size: 200 * GB }, { letter: 'Q', free: 500 * GB, size: 1000 * GB }, { letter: 'R', free: 1 * GB, size: 100 * GB }] }
const env = { ...process.env, USERPROFILE: home, SystemRoot: 'C:\\Windows', ProgramFiles: pf, 'ProgramFiles(x86)': '', ProgramW6432: '', ProgramData: pd }

// ---- what can move
let m = await measure(path.join(steam, 'steamapps', 'common')); is('measuring: bytes and files', m.bytes === 6 * U && m.files === 2)
const sg = steamGames(steam); is('Steam: its games from the library, with when each was last played', sg.length === 2 && sg.find(g => g.name === 'Old Quest')?.played > 0)
is('Epic: its games from the launcher\'s manifests', epicGames(pd)[0]?.name === 'Sky Fort')
const C = await candidates(D, { facts, env, never: [at('ws')], pfs: [pf], programData: pd, min: U / 2 }), names = C.list.map(c => c.name).sort()
is('found: the two games, the Epic game, Videos, the AI models, a big program', names.join('|') === ['BigApp', 'New Racer', 'Old Quest', 'Sky Fort', 'Videos', "Ollama's AI models"].sort().join('|'), names)
is('never offered: small things, Microsoft\'s and the graphics driver\'s programs, anything named Workstation', !names.some(n => /Documents|npm|Microsoft|NVIDIA|Workstation/.test(n)))
is('a OneDrive folder and a folder with .git are warnings, not choices', C.warn.some(w => w.name === 'Pictures' && /OneDrive/.test(w.why)) && C.warn.some(w => /\.git/.test(w.why)), C.warn)
const vid = C.list.find(c => c.name === 'Videos'); is('each says what it is, how safe, how it moves, and the measured size', vid.bytes === 2 * U && vid.how === 'relocate' && /Location tab/.test(vid.safety) && C.list.find(c => c.name === 'BigApp').risk === 'medium' && C.list.find(c => c.name === 'BigApp').admin && /last played 7 months ago/.test(C.list.find(c => c.name === 'Old Quest').lastText))
let R = rank(C.list, 5 * U); is('ranked: big, safe and not used lately first (the game unplayed for months beats freshly used models)', R[0].name === 'Old Quest' && R.findIndex(c => c.name === "Ollama's AI models") < R.findIndex(c => c.name === 'BigApp') && R.findIndex(c => c.name === 'Old Quest') < R.findIndex(c => c.name === 'New Racer') && scoreOf(C.list.find(c => c.name === 'BigApp')) < scoreOf(C.list.find(c => c.name === 'Old Quest')), R.map(c => c.name))
is('the best set to reach 5 GB is ticked, nothing more', R.filter(c => c.picked).reduce((a, c) => a + c.bytes, 0) >= 5 * U && R.filter(c => c.picked).length === 2, R.filter(c => c.picked).map(c => c.name))
is('not enough to reach it: everything is ticked', rank(C.list, 500 * U).every(c => c.picked))
is('the running total on the page', pickedOf([{ id: 'a', bytes: 38 * GB }, { id: 'b', bytes: GB }], new Map([['a', true]]), 40 * GB).text === '38.0 GB of 40.0 GB picked' && /enough/.test(pickedOf([{ id: 'a', bytes: 41 * GB }], new Map([['a', true]]), 40 * GB).text))

// ---- copy and check
const S1 = at('copy', 'src'); for (let i = 0; i < 20; i++) mk(path.join(S1, 'd' + (i % 3), 'f' + i + '.txt'), 0, 'file ' + i); fs.mkdirSync(path.join(S1, 'empty'))
const L = await copyTree(S1, at('copy', 'dst')); is('copy: every file and folder, the same times', L.length === 24 && fs.readFileSync(at('copy', 'dst', 'd1', 'f4.txt'), 'utf8') === 'file 4' && fs.existsSync(at('copy', 'dst', 'empty')) && Math.abs(fs.statSync(at('copy', 'dst', 'd1', 'f4.txt')).mtimeMs - fs.statSync(path.join(S1, 'd1', 'f4.txt')).mtimeMs) < 2)
is('check: a good copy passes', await verify(S1, at('copy', 'dst'), L) === null)
fs.writeFileSync(at('copy', 'dst', 'd1', 'f4.txt'), 'file X'); is('check: a changed file is caught by its fingerprint', /not the same/.test(await verify(S1, at('copy', 'dst'), L)))
fs.rmSync(at('copy', 'dst', 'd2', 'f5.txt')); is('check: a missing file is caught', /19 files/.test(await verify(S1, at('copy', 'dst'), L)))
let threw = ''; try { await copyTree(S1, at('copy', 'dst')) } catch (e) { threw = e.code } is('copy never writes over something already there', threw === 'EEXIST')

// ---- the keeper: move, refuse, stop, move back
function rig(o = {}) { const r = { said: [], toasts: [], ps: [], procs: [] }
  r.k = spaceKeeper({ data: o.data ?? at('data'), startIn: o.startIn ?? false, copy: o.copy, min: U / 2, env, never: [at('ws')], pfs: [pf], programData: pd, say: x => { r.said.push(x); o.onSay?.(x, r) }, toast: t => r.toasts.push(t), facts: async () => facts, procs: async () => r.procs, base: (to, from) => at('drive-' + to, 'Moved from ' + from), rename: o.rename,
    ps: { run: async (s, x = {}) => { r.ps.push({ s, admin: !!x.admin }); if (o.ps) return o.ps(s, x); return 'OK' } } }); fs.mkdirSync(at('data'), { recursive: true }); return r }
let K = rig(); await K.k.drives(); await K.k.find({ from: D, need: 1, to: '' })
is('find: the other drive with the most room is the default', K.k.state().to === 'Q' && K.k.state().phase === 'ready' && K.k.state().list.length === 6)
is('find says each step as it goes', K.said.filter(x => x.phase === 'finding' && x.step).map(x => x.step).join('|') === 'Looking…|Looking at your games…|Looking at your folders…|Looking at AI models and caches…|Looking at big programs…')
const game = () => K.k.state().list.find(c => c.name === 'Old Quest') ?? { id: 'gone' }
K.procs = [{ name: 'steam', path: 'C:\\Steam\\steam.exe' }]; let done = await K.k.move({ ids: [game().id], to: 'Q' })
is('refused while its launcher is running, and nothing changed', done[0].state === 'failed' && /steam is running/.test(done[0].why) && fs.existsSync(path.join(steam, 'steamapps', 'common', 'OldQuest', 'data.pak')) && !isLink(path.join(steam, 'steamapps', 'common', 'OldQuest')) && !fs.existsSync(at('drive-Q')))
K.procs = [{ name: 'quest', path: path.join(steam, 'steamapps', 'common', 'OldQuest', 'quest.exe') }]; done = await K.k.move({ ids: [game().id], to: 'Q' }); is('refused while a program inside it is running', done[0].state === 'failed' && /quest is running/.test(done[0].why))
K.procs = []; done = await K.k.move({ ids: [game().id], to: 'R' }); is('refused when the other drive has too little room', done[0].state === 'failed' && /has 1\.0 GB free/.test(done[0].why))
const src = path.join(steam, 'steamapps', 'common', 'OldQuest'); done = await K.k.move({ ids: [game().id], to: 'Q' }); const mv = done[0], dst = at('drive-Q', 'Moved from ' + D, 'Steam', 'OldQuest')
is('moved: copied to the other drive, and a link left at the old place', mv.state === 'moved' && fs.statSync(path.join(dst, 'data.pak')).size === 3 * U && isLink(src) && fs.realpathSync.native(src).toLowerCase() === dst.toLowerCase(), mv)
is('the game still opens through the link; the original is gone', fs.statSync(path.join(src, 'data.pak')).size === 3 * U && !fs.readdirSync(path.dirname(src)).some(n => /moving-/.test(n)))
is('progress was shown, with what is left', K.said.some(x => x.moving?.name === 'Old Quest' && x.moving.total === 3 * U))
is('an undo record is kept', JSON.parse(fs.readFileSync(at('data', 'pcscan-moves.json'), 'utf8')).some(x => x.id === mv.id && x.from === src && x.to === dst && x.state === 'moved'))
is('it leaves the list, and a note says what was freed', !K.k.state().list.some(c => c.name === 'Old Quest') && K.toasts.some(t => /Moved 1: 12 MB freed/.test(t)))
await K.k.back(mv.id); const rec = K.k.state().moves.find(x => x.id === mv.id)
is('Move back: the folder is real again at its old place, the copy on the other drive is gone', rec.state === 'moved back' && !isLink(src) && fs.statSync(path.join(src, 'data.pak')).size === 3 * U && !fs.existsSync(dst), rec)

// your folder: Windows told its new place (stand-in runner), and told the old one on Move back
const v = () => K.k.state().list.find(c => c.name === 'Videos'); K.ps.length = 0; done = await K.k.move({ ids: [v().id], to: 'Q' })
is('your Videos folder: moved, a link left, and Windows told its new place (User Shell Folders)', done[0].state === 'moved' && isLink(path.join(home, 'Videos')) && K.ps.some(x => /User Shell Folders' -Name 'My Video' -Value '.*Your folders\\Videos' -Type ExpandString/.test(x.s) && !x.admin), K.ps.map(x => x.s.slice(0, 200)))
K.ps.length = 0; await K.k.back(done[0].id); is('Move back tells Windows the old place again', K.ps.some(x => /-Name 'My Video' -Value '%USERPROFILE%\\Videos'/.test(x.s)) && !isLink(path.join(home, 'Videos')) && fs.existsSync(path.join(home, 'Videos', 'holiday.mp4')))

// something open inside: the switch fails, so nothing is changed
const ep = () => K.k.state().list.find(c => c.name === 'Sky Fort'), held = spawn('powershell', ['-NoProfile', '-Command', `$h=[IO.File]::Open('${at('epic', 'SkyFort', 'x.bin')}','Open','Read','Read'); Write-Output ready; Start-Sleep 30`], { stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise(r => held.stdout.once('data', r))
done = await K.k.move({ ids: [ep().id], to: 'Q' }); held.kill(); spawnSync('taskkill', ['/PID', String(held.pid), '/T', '/F'], { windowsHide: true })
is('a file in use: refused at the switch, the copy removed, the original untouched', done[0].state === 'failed' && /open/.test(done[0].why) && !fs.existsSync(at('drive-Q', 'Moved from ' + D, 'Epic Games', 'SkyFort')) && fs.statSync(at('epic', 'SkyFort', 'x.bin')).size === 1 * U && !isLink(at('epic', 'SkyFort')), done[0])

// Stop: everything back where it was
const many = at('home', '.cache', 'huggingface'); for (let i = 0; i < 60; i++) mk(path.join(many, 'm' + i + '.bin'), MB / 4)
let K2 = rig({ copy: (a, b, x) => copyTree(a, b, x) /* the Node copy: stops at a known point */, onSay: (x, r) => { if (x.moving?.done > 0 && !r.stopped) { r.stopped = true; r.k.act['space.stop']() } } }); await K2.k.drives(); await K2.k.find({ from: D, need: 1, to: 'Q' })
const hf = K2.k.state().list.find(c => /Hugging Face/.test(c.name)); done = await K2.k.move({ ids: [hf.id], to: 'Q' })
is('Stop during the copy: the partial copy is removed and the original is untouched', done[0].state === 'stopped' && /back where it was/.test(done[0].why) && !fs.existsSync(at('drive-Q', 'Moved from ' + D, 'Caches', 'huggingface')) && fs.readdirSync(many).length === 60 && !isLink(many), done[0])

// a program in Program Files: Windows' prompt only when Windows says no (stand-in runner doing the elevated part)
let K3 = rig({ rename: async (a, b) => { if (a.startsWith(pf)) { const e = Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e } return fs.promises.rename(a, b) },
  ps: (s, x) => { const r = s.match(/Rename-Item -LiteralPath '([^']+)' -NewName '([^']+)'; New-Item -ItemType Junction -Path '([^']+)' -Target '([^']+)'/); if (x.admin && r) { fs.renameSync(r[1], path.join(path.dirname(r[1]), r[2])); fs.symlinkSync(r[4], r[3], 'junction') } const d = s.match(/\$root='([^']+)'; \$files=/); if (x.admin && d) fs.rmSync(d[1], { recursive: true, force: true }); return 'OK' } })
await K3.k.drives(); await K3.k.find({ from: D, need: 1, to: 'Q' }); done = await K3.k.move({ ids: [K3.k.state().list.find(c => c.name === 'BigApp').id], to: 'Q' })
is('a program folder Windows protects: the switch goes through Windows\' prompt (admin), and a link is left', done[0].state === 'moved' && done[0].how === 'admin' && K3.ps.some(x => x.admin && /New-Item -ItemType Junction/.test(x.s)) && isLink(path.join(pf, 'BigApp')), [done[0], K3.ps.map(x => x.admin + ' ' + x.s.slice(0, 120))])
/* Windows' prompt renames the original but the link fails: the original goes back whole before the copy is removed, and nothing is lost */
mk(path.join(pf, 'HalfApp', 'h.dat'), 2 * U); let K4 = rig({ rename: async (a, b) => { if (a.startsWith(pf)) { const e = Error('EPERM: operation not permitted'); e.code = 'EPERM'; throw e } return fs.promises.rename(a, b) },
  ps: (s, x) => { const r = s.match(/Rename-Item -LiteralPath '([^']+)' -NewName '([^']+)'; New-Item/); if (x.admin && r) { fs.renameSync(r[1], path.join(path.dirname(r[1]), r[2])); throw Error('the junction could not be made') } return 'OK' } })
await K4.k.drives(); await K4.k.find({ from: D, need: 1, to: 'Q' }); done = await K4.k.move({ ids: [K4.k.state().list.find(c => c.name === 'HalfApp').id], to: 'Q' })
is('a half-done switch puts the original back whole, then removes the copy', done[0].state === 'failed' && !isLink(path.join(pf, 'HalfApp')) && fs.statSync(path.join(pf, 'HalfApp', 'h.dat')).size === 2 * U && !fs.readdirSync(pf).some(n => /\.moving-/.test(n)) && !fs.existsSync(at('drive-Q', 'Moved from ' + D, 'Programs', 'HalfApp')), [done[0], fs.readdirSync(pf)])
/* a folder Windows will not let go of (Program Files without admin): one bounded pass that gives up fast, never Node's retrying rm, which once spun three cores for 78 minutes */
{ const { removeOnce } = await import('../app/space.mjs'), { execFileSync } = await import('node:child_process'), who = process.env.USERNAME, deep = at('locked', ...Array.from({ length: 8 }, (_, i) => 'd' + i)), held = path.join(deep, 'held.bin'); fs.mkdirSync(deep, { recursive: true })
  for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(at('locked'), 'f' + i + '.txt'), 'x'); fs.writeFileSync(held, 'x'); const ic = a => { try { execFileSync('icacls', a, { stdio: 'ignore' }) } catch {} }
  ic([held, '/deny', who + ':(D)']); ic([deep, '/deny', who + ':(DC)']); const t0 = Date.now(), gone = await removeOnce(at('locked')), ms = Date.now() - t0; ic([deep, '/remove:d', who]); ic([held, '/remove:d', who])
  is('a folder that will not go: removeOnce gives up in one quick pass, and leaves the refused file', gone === false && ms < 5000 && fs.existsSync(held), { gone, ms })
  is('and once Windows allows it, removeOnce takes it all', await removeOnce(at('locked')) === true && !fs.existsSync(at('locked'))) }
{ const { removeOnce } = await import('../app/space.mjs'), out = at('outside-keep'), tree = at('linked-tree'); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'keep.txt'), 'k'); fs.mkdirSync(path.join(tree, 'sub'), { recursive: true }); fs.writeFileSync(path.join(tree, 'sub', 'a.txt'), 'a'); fs.symlinkSync(out, path.join(tree, 'sub', 'link'), 'junction')
  is('removeOnce never goes through a link: the folder it points at is kept', await removeOnce(tree) === true && fs.existsSync(path.join(out, 'keep.txt'))) }
is('a restart mid-move is said honestly', (() => { const f = at('data', 'pcscan-moves.json'), l = JSON.parse(fs.readFileSync(f, 'utf8')); l.push({ id: 'zz', name: 'Half', state: 'moving' }); fs.writeFileSync(f, JSON.stringify(l)); return /restarted part-way/.test(rig().k.state().moves.find(x => x.id === 'zz').why) })())

// ---- folders holding a driver or a service are never offered
is('services\' and drivers\' programs, from every way Windows writes them', S2.binsOf(['"C:\\Program Files\\A b\\svc.exe" -k net', '\\??\\C:\\Program Files\\V\\drv.sys', 'System32\\drivers\\x.sys', '\\SystemRoot\\System32\\y.sys', 'C:\\Tools\\plain.exe /run'], { SystemRoot: 'C:\\Windows' }).join('|') === 'C:\\Program Files\\A b\\svc.exe|C:\\Program Files\\V\\drv.sys|C:\\Windows\\System32\\drivers\\x.sys|C:\\Windows\\System32\\y.sys|C:\\Tools\\plain.exe')
is('a folder with a .sys file, or one a service runs from, stays: greyed, with the reason', C.warn.some(w => w.name === 'SysApp' && w.why === S2.DRIVER && w.driver) && C.warn.some(w => w.name === 'DriverApp' && w.why === S2.DRIVER) && !C.list.some(c => /SysApp|DriverApp/.test(c.name)), C.warn)

// ---- robocopy: fast, stoppable, its exit codes read right; the Node copy still there as the fallback
const RB = at('rb', 'src'); for (let i = 0; i < 30; i++) mk(path.join(RB, 'd' + (i % 4), 'f' + i + '.bin'), 0, 'robocopy file ' + i); mk(path.join(RB, 'app.exe'), 0, 'MZ fake program')
let prog = 0; const rc = await S2.robocopy(RB, at('rb', 'dst'), { progress: b => { prog = b } }); is('robocopy copies everything (exit code under 8 is success)', rc < 8 && await S2.verify(RB, at('rb', 'dst'), await S2.filesOf(RB)) === null)
threw = ''; try { await S2.robocopy(at('rb', 'nothing-here'), at('rb', 'dst2')) } catch (e) { threw = e.message } is('a robocopy failure (code 8 and up) is a failure, not a success', /robocopy stopped with code (8|16)/.test(threw), threw)
threw = ''; try { await S2.robocopy(RB, at('rb', 'dst')) } catch (e) { threw = e.message } is('robocopy never writes over something already there', /already at/.test(threw))
const BIG = at('rb', 'big'); for (let i = 0; i < 300; i++) mk(path.join(BIG, 'b' + i + '.bin'), MB); { const ac = new AbortController(); setTimeout(() => ac.abort(), 60); threw = ''; try { await S2.robocopy(BIG, at('rb', 'bigdst'), { signal: ac.signal }) } catch (e) { threw = e.message } is('Stop ends robocopy (its whole process tree)', threw === 'stopped', threw) }
is('the robocopy switches as agreed', S2.ROBO_ARGS.join(' ') === '/E /COPY:DAT /DCOPY:DAT /MT:16 /R:1 /W:1 /XJ /NFL /NDL /NP /BYTES')
const fake = [...Array(500)].map((_, i) => ({ rel: i < 5 ? 'p' + i + '.exe' : i < 8 ? 'l' + i + '.dll' : i < 9 ? 'd.sys' : i < 100 ? 's' + i + '.txt' : 'big' + i + '.pak', size: i < 100 ? 1000 : 5 * MB }))
const smp = S2.sampleOf(fake); is('fingerprints: every program, library and driver, every small file, and 200 of the rest', smp.filter(x => /\.(exe|dll|sys)$/.test(x.rel)).length === 9 && smp.filter(x => /\.txt$/.test(x.rel)).length === 91 && smp.filter(x => /\.pak$/.test(x.rel)).length === 200)
is('the main programs: .exe at the top and one level down, up to 10', S2.mainExes([{ rel: 'a.exe', size: 1 }, { rel: 'bin\\b.exe', size: 1 }, { rel: 'bin\\deep\\c.exe', size: 1 }, { rel: 'x.dll', size: 1 }]).join() === 'a.exe,bin\\b.exe')

// ---- the still-works check, right after a move and on Check it (a stand-in answers for Windows' signatures and folder settings)
let signer = 'Test Co'; const sigPs = (s, x) => { if (/Get-AuthenticodeSignature/.test(s)) { const files = [...(s.match(/foreach\(\$f in @\(([^)]*)\)\)/)?.[1] ?? '').matchAll(/'((?:[^']|'')+)'/g)].map(m => m[1].replace(/''/g, "'")); return JSON.stringify({ sigs: Object.fromEntries(files.map(f => [f, { status: 'Valid', by: signer }])) }) } if (/GetFolderPath|shell:Downloads/.test(s)) return JSON.stringify(knownAns); return 'OK' }; let knownAns = {}
mk(path.join(pf, 'CheckApp', 'main.exe'), 0, 'MZ main'); mk(path.join(pf, 'CheckApp', 'bin', 'helper.exe'), 0, 'MZ helper'); mk(path.join(pf, 'CheckApp', 'data.pak'), 3 * U)
const K5 = rig({ ps: sigPs }); await K5.k.drives(); await K5.k.find({ from: D, need: 1, to: 'Q' }); done = await K5.k.move({ ids: [K5.k.state().list.find(c => c.name === 'CheckApp').id], to: 'Q' }); const m5 = done[0]
is('after the move: checked, still works (link, files, programs signed as before)', m5.state === 'moved' && m5.check?.ok && m5.check.text === 'Checked: still works (link, 3 files, 2 programs signed as before)', m5.check)
is('the signatures were recorded before the copy', m5.before?.exes?.length === 2 && m5.before.exes.every(e => e.status === 'Valid' && e.by === 'Test Co') && m5.before.files === 3)
is('how long the copy and the check took is kept, and shown', typeof m5.copyMs === 'number' && typeof m5.checkMs === 'number' && /^Copied in .+, checked in .+$/.test(movedLines(m5).times) && /Checked: still works/.test(movedLines(m5).check))
signer = 'Someone Else'; let ck = await K5.k.check(m5.id); is('Check it: a program signed by someone else now is reported', !ck.ok && /main\.exe is signed differently now \(Valid, Someone Else\)/.test(ck.text) && /Move back puts it right/.test(ck.text), ck); signer = 'Test Co'
fs.rmSync(path.join(m5.to, 'data.pak')); ck = await K5.k.check(m5.id); is('Check it: a file gone through the link is reported with the counts', !ck.ok && /through the link it has 2 files/.test(ck.text), ck); mk(path.join(m5.to, 'data.pak'), 3 * U)
ck = await K5.k.check(m5.id); is('and it passes again once it is whole', ck.ok)
const gq = () => K5.k.state().list.find(c => c.name === 'New Racer'); done = await K5.k.move({ ids: [gq().id], to: 'Q' }); is('a Steam game: its manifest still points at the old place, so the check passes', done[0].check?.ok && /manifest/.test(done[0].check.text), done[0].check)
fs.renameSync(path.join(steam, 'steamapps', 'appmanifest_2.acf'), path.join(steam, 'steamapps', 'appmanifest_2.acf.off')); ck = await K5.k.check(done[0].id); fs.renameSync(path.join(steam, 'steamapps', 'appmanifest_2.acf.off'), path.join(steam, 'steamapps', 'appmanifest_2.acf'))
is('a Steam game whose manifest is gone: reported', !ck.ok && /manifest no longer points/.test(ck.text), ck)
mk(path.join(home, 'Music', 'song.mp3'), 2 * U); facts.known['My Music'] = { raw: '%USERPROFILE%\\Music', path: path.join(home, 'Music') }; await K5.k.drives(); await K5.k.find({ from: D, need: 1, to: 'Q' })
const mu = K5.k.state().list.find(c => c.name === 'Music'), muTo = at('drive-Q', 'Moved from ' + D, 'Your folders', 'Music'); knownAns = { reg: muTo, shell: muTo }; done = await K5.k.move({ ids: [mu.id], to: 'Q' })
is('your folder: Windows\' setting and Explorer both find the new place', done[0].check?.ok && /Windows knows its new place/.test(done[0].check.text), done[0].check)
knownAns = { reg: path.join(home, 'Music'), shell: path.join(home, 'Music') }; ck = await K5.k.check(done[0].id); is('your folder: Windows still set to the old place is reported', !ck.ok && /Windows' folder setting is/.test(ck.text), ck)
fs.unlinkSync(path.join(pf, 'CheckApp')); ck = await K5.k.check(m5.id); is('the link gone: reported plainly', !ck.ok && /link at .* is not there/.test(ck.text), ck); fs.symlinkSync(m5.to, path.join(pf, 'CheckApp'), 'junction')
is('nothing was ever started: only reads (opening for reading, signatures, settings)', !K5.ps.some(x => /Start-Process(?! -FilePath .*RunAs)|Invoke-Item|& '/.test(x.s) && !/\.exe'\s*$/.test(x.s)))

// ---- leftovers: only ever that move's own .moving-<id> folder; tried again quietly; cleared at the next restart only when asked
const LD = at('left'), ok8 = 'aaaabbbb', lk8 = 'ccccdddd'; const recs = [{ id: ok8, name: 'Gone soon', state: 'moved', from: path.join(LD, 'AppA'), to: at('nowhere'), left: path.join(LD, 'AppA.moving-' + ok8) }, { id: lk8, name: 'Held', state: 'moved', from: path.join(LD, 'AppB'), to: at('nowhere'), left: path.join(LD, 'AppB.moving-' + lk8) }, { id: 'eeeeffff', name: 'Wrong', state: 'moved', from: path.join(LD, 'AppC'), to: at('nowhere'), left: path.join(LD, 'Precious') }]
mk(path.join(recs[0].left, 'x.dat'), MB); mk(path.join(recs[1].left, 'drv.sys'), 3 * MB); mk(path.join(LD, 'Precious', 'keep.doc'), 0, 'mine'); fs.mkdirSync(at('ldata'), { recursive: true }); fs.writeFileSync(at('ldata', 'pcscan-moves.json'), JSON.stringify(recs))
const hold = spawn('powershell', ['-NoProfile', '-Command', `$h=[IO.File]::Open('${path.join(recs[1].left, 'drv.sys')}','Open','Read','Read'); Write-Output ready; Start-Sleep 30`], { stdio: ['ignore', 'pipe', 'ignore'] }); await new Promise(r => hold.stdout.once('data', r))
const KL = rig({ data: at('ldata'), startIn: 20, ps: (s, x) => /MoveFileEx/.test(s) ? 'SCHEDULED 1' : 'OK' }); await nap(800)
const lv = id => KL.k.state().moves.find(x => x.id === id)
is('on start, a leftover that can go now is cleared, and its note with it', !fs.existsSync(recs[0].left) && !lv(ok8).left && lv(ok8).cleared)
is('one still held (a driver loaded) stays, with its size shown on the row', fs.existsSync(path.join(recs[1].left, 'drv.sys')) && lv(lk8).stuck?.bytes === 3 * MB && movedLines(lv(lk8)).stuck === '3 MB still on ' + D + ': until a restart', [lv(lk8), movedLines(lv(lk8))])
is('a record pointing anywhere but its own .moving-<id> folder: never touched', fs.existsSync(path.join(LD, 'Precious', 'keep.doc')) && lv('eeeeffff').left)
is('no Windows prompt on its own: nothing ran as admin', !KL.ps.some(x => x.admin))
await KL.k.clearAtRestart(lk8); is('"Finish clearing at next restart": one admin step, MoveFileEx for that exact folder only', KL.ps.filter(x => x.admin).length === 1 && KL.ps.find(x => x.admin).s.includes("$root='" + recs[1].left + "'") && /MoveFileEx\(\$f, \$null, 4\)/.test(KL.ps.find(x => x.admin).s) && lv(lk8).scheduled && /set to clear at the next restart/.test(movedLines(lv(lk8)).stuck))
await KL.k.clearAtRestart('eeeeffff'); is('and it refuses any other folder', KL.ps.filter(x => x.admin).length === 1)
hold.kill(); spawnSync('taskkill', ['/PID', String(hold.pid), '/T', '/F'], { windowsHide: true }); await nap(300); await KL.k.drives(); await nap(300)
is('once free (as after a restart), opening Make space clears it and the note goes', !fs.existsSync(recs[1].left) && !lv(lk8).left && !lv(lk8).stuck)

// ---- the one-time check of moves made before this check existed (read-only)
const OD = at('olddata'), oldTo = at('old', 'moved'), oldFrom = at('old', 'Prog'); mk(path.join(oldTo, 'run.exe'), 0, 'MZ'); mk(path.join(oldTo, 'big.dat'), MB); fs.symlinkSync(oldTo, oldFrom, 'junction'); fs.mkdirSync(OD, { recursive: true }); fs.writeFileSync(path.join(OD, 'pcscan-moves.json'), JSON.stringify([{ id: '12345678', name: 'Old one', kind: 'program', state: 'moved', from: oldFrom, to: oldTo, bytes: MB + 2 }]))
const KO = rig({ data: OD, startIn: 10, ps: sigPs }); await nap(600); is('moves made before: checked once on start, read-only', KO.k.state().moves[0].check?.ok && /still works \(link, 2 files, 1 program open, 1 signed\)/.test(KO.k.state().moves[0].check.text) && !KO.ps.some(x => x.admin), KO.k.state().moves[0].check)

// ---- the real engine and the real page (muted headless Edge, signed out, a fresh profile); the engine's stand-ins move only inside its data folder
{ const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f)), LOOKS = path.join(HERE, '..', 'app', 'looks')
  if (!EDGE) is('headless Edge is there (skipped)', true)
  else { const data = at('pg', 'data'), ph = at('pg', 'home'); for (const d of [data, path.join(ph, '.claude', 'projects'), path.join(ph, 'Desktop')]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, setupDone: true, voice: false })); mk(path.join(ph, '.nuget', 'packages', 'big.nupkg'), 6 * MB)
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
    const web = http.createServer((qq, ss) => { const f = path.join(LOOKS, decodeURIComponent(new URL(qq.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { ss.writeHead(404); return ss.end() } ss.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(ss) }).listen(0)
    const E = spawn(process.execPath, [path.join(HERE, '..', 'app', 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_BRAIN: at('pg', 'brain'), APPDATA: at('pg'), LOCALAPPDATA: at('pg'), USERPROFILE: ph, HOME: ph, HOMEPATH: ph }, stdio: ['pipe', 'pipe', 'pipe'] }); let errs = ''; E.stderr.on('data', d => { errs += d })
    const prof = at('pg', 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' })
    const sent = [], logs = []
    try { let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
      const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
      let n = 0; const waits = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return } if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const p = m.params.payload; if (p[0] === 'E') { const o = JSON.parse(p.slice(1)); sent.push(o); if (!/^(signin|spotify\.login|pcscan\.open)/.test(o.t)) E.stdin.write(p.slice(1) + '\n') } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text) }
      const cdp = (method, params = {}) => new Promise(r => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
      const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
      const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` }), until = async (x, ms = 60000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(x).catch(() => null); if (v) return v; await nap(200) } return null }
      await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
      readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
      await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1500); E.stdin.write('{"t":"hello"}\n')
      await until('!!document.querySelector(".panel[data-id=pc]")'); await js('document.querySelector(".panel[data-id=pc] h2 button")?.click()'); await until('!!document.querySelector(".psc-go")'); await js('document.querySelector(".psc-go").click()'); await until('!!document.querySelector(".psc")')
      await js('[...document.querySelectorAll(".psc .btn")].find(b => b.textContent === "Make space").click()'); const form = await until('document.querySelectorAll(".psc-space select option").length >= 2 && document.querySelector(".psc-space").innerText + [...document.querySelectorAll(".psc-space select option")].map(o => o.textContent).join("|")')
      is('page: Make space opens with the drives and their free space, the other drive chosen to move to', !!form && /Needs room/.test(form) && /Q: Test target \(80\.0 GB free/.test(form) && await js('document.querySelectorAll(".psc-space select")[1].value') === 'Q', form)
      await js(`(() => { document.querySelector('.psc-space input[type=number]').value = '1'; [...document.querySelectorAll('.psc-space .btn')].find(b => b.textContent === 'Find what to move').click() })()`)
      const row = await until('[...document.querySelectorAll(".psc-row")].find(r => /NET packages/.test(r.innerText))?.innerText'); is('page: the list comes, measured, with what it is, how safe, and the tick', !!row && /6 MB/.test(row) && /Safe move/.test(row) && await js('[...document.querySelectorAll(".psc-row")].find(r => /NET packages/.test(r.innerText)).querySelector("input").checked') === true, row)
      if (process.env.KEEP_LIST) { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.KEEP_LIST, Buffer.from(r.result.data, 'base64')) }
      is('page: the running total', /6 MB of 1\.0 GB picked/.test(await js('document.querySelector(".psc-space .psc-total b").innerText')))
      await js('[...document.querySelectorAll(".psc-space .btn.main")].find(b => /^Move 1 to Q/.test(b.textContent)).click()'); const moved = await until('[...document.querySelectorAll(".psc-moved")].find(r => /NET packages/.test(r.innerText) && /Move back/.test(r.innerText))?.innerText')
      is('page: Move copies it (inside the test\'s data folder), leaves a link, and it is listed with Move back, Check it and its check', !!moved && /Check it/.test(moved) && /Checked: still works \(link, 1 files?/.test(moved) && /Copied in/.test(moved) && isLink(path.join(ph, '.nuget', 'packages')) && fs.existsSync(path.join(data, 'pcscan-test', 'drive-Q')), moved)
      if (process.env.KEEP_PAGE) { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.KEEP_PAGE, Buffer.from(r.result.data, 'base64')) } /* a look at it: KEEP_PAGE=file.png */
      await js('[...[...document.querySelectorAll(".psc-moved")].find(r => /NET packages/.test(r.innerText)).querySelectorAll(".btn")].find(b => b.textContent === "Move back").click()'); const back = await until('[...document.querySelectorAll(".psc-moved")].find(r => /Moved back to/.test(r.innerText))?.innerText')
      is('page: Move back puts it back', !!back && !isLink(path.join(ph, '.nuget', 'packages')) && fs.statSync(path.join(ph, '.nuget', 'packages', 'big.nupkg')).size === 6 * MB, back)
      is('page: no errors in the page', !logs.length, logs.join('\n').slice(0, 600))
    } catch (e) { is('page run', false, e.message + ' ' + errs.slice(-400)) }
    finally { try { ed.kill() } catch {} spawnSync('taskkill', ['/PID', String(ed.pid), '/T', '/F'], { windowsHide: true }); E.stdin.end(); web.close(); await nap(800) } } }

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
