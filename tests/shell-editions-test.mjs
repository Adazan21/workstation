// The two editions, one product: the switch, the installer's choice, and updating in each edition, checked without changing how this PC
// starts. Every shell setting written here goes to the shell core's test key (HKCU\Software\WorkstationShellTest, removed at the end);
// your real setting is read before and after and must be exactly the same. Nothing signs out, no Explorer is touched, and Workstation
// itself is never started: the host's switch runs in a stand-in (tests/shell/EditionsPoke.cs), the core in test copies in temp folders.
//   1. the core: --install / --status / --remove in the test key, never pointing at a missing file, only removing its own value
//   2. the host's switch (src/Editions.cs): how it stands, switching both ways, a copy without the core, signing out only written down
//   3. a core update waiting as WorkstationShell.new.exe: it goes in at the next start and the old copy stands by; one that fails to start
//      (not a program, or ending at once) is put aside as .bad and the old core carries on; the same bad one is never tried again
//   4. the updater (app/update.mjs putInPlace) in each edition: the core replaced directly when it isn't running, waiting when it is,
//      checked to start first; same files left alone even when in use; nothing changed when a changed file is in use
//   5. the installer (Setup.exe /test, into temp folders): Whole desktop sets the test key only after installing, Alongside never does,
//      uninstalling removes it before any file, a failed or partial install never leaves it pointing at a missing file; its pages drawn
//   WS_SHELL_TEST_ID=editions node tests/shell-editions-test.mjs
import { spawn, spawnSync, execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
import { putInPlace } from '../app/update.mjs'
const root = path.resolve(import.meta.dirname, '..'), APP = path.join(root, 'app'), CORE = path.join(APP, 'WorkstationShell.exe'), tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wseditions-')))
const TID = process.env.WS_SHELL_TEST_ID || 'editions', TKEY = 'HKCU\\Software\\WorkstationShellTest', TWIN = TKEY + '\\Winlogon', REAL = 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon'
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || why === undefined ? '' : '   (got ' + String(typeof why === 'string' ? why : JSON.stringify(why)).slice(0, 500) + ')')) }
const kids = [], sleep = ms => new Promise(r => setTimeout(r, ms))
const reg = (...a) => spawnSync('reg', a, { encoding: 'utf8', windowsHide: true })
const realShell = () => { const r = reg('query', REAL, '/v', 'Shell'); return r.status === 0 ? r.stdout.replace(/\r/g, '').trim() : '(none)' }
const testShell = () => { const r = reg('query', TWIN, '/v', 'Shell'); const m = r.status === 0 && /Shell\s+REG_SZ\s+(.*)/.exec(r.stdout); return m ? m[1].trim() : null }
const UNKEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\WorkstationTest', hadUnEntry = reg('query', UNKEY).status === 0
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
const json = s => { try { return JSON.parse(s) } catch { return null } }
const run = (exe, args, env = {}) => { const r = spawnSync(exe, args, { encoding: 'utf8', timeout: 60000, windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID, ...env } }); return { code: r.status, out: r.stdout ?? '', j: json(r.stdout ?? '') } }
const done = () => {
  for (const k of kids) try { k.kill() } catch { }
  reg('delete', TKEY, '/f'); if (!hadUnEntry) reg('delete', UNKEY, '/f')
  is('the test key is gone at the end', reg('query', TKEY).status !== 0)
  is('your real shell setting is exactly as it was', realShell() === realBefore, realShell())
  setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }, 800)
}
process.on('uncaughtException', e => { is('no unexpected error: ' + e.stack, false); done() })
const realBefore = realShell(); reg('delete', TKEY, '/f')
is('the shell core is built', fs.existsSync(CORE))
if (!fs.existsSync(CORE)) done()
/* an app folder for a test copy of the core: the core, the version, and (unless told not to) a Workstation.exe beside it */
const folder = (name, { desk = true } = {}) => { const d = path.join(tmp, name, 'app'); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(CORE, path.join(d, 'WorkstationShell.exe')); fs.copyFileSync(path.join(APP, 'version.json'), path.join(d, 'version.json')); if (desk) fs.writeFileSync(path.join(d, 'Workstation.exe'), 'a stand-in: never run'); return d }
const version = JSON.parse(fs.readFileSync(path.join(APP, 'version.json'), 'utf8')).version

/* ---- 1. the core's own switch, in the test key */
let A = folder('one', { desk: false }), ex = path.join(A, 'WorkstationShell.exe')
let r = run(ex, ['--install', '--test'])
is('--install refuses when Workstation.exe is not beside the core, and sets nothing', r.code === 1 && /Workstation\.exe is missing/.test(r.j?.error) && testShell() === null, r)
fs.writeFileSync(path.join(A, 'Workstation.exe'), 'a stand-in')
r = run(ex, ['--install', '--test'])
is('--install --test sets the test key to this core, in quotes', r.code === 0 && testShell() === '"' + ex + '"', testShell())
r = run(ex, ['--status', '--test'])
is('--status --test reads the test key: ours, with the one version and the core\'s path', r.j?.ours === true && r.j.test === true && r.j.version === version && r.j.exe === ex, r.j)
is('your real setting did not change', realShell() === realBefore)
r = run(ex, ['--remove', '--test']); is('--remove --test gives the test key back', r.code === 0 && testShell() === null && run(ex, ['--status', '--test']).j?.ours === false, testShell())
reg('add', TWIN, '/v', 'Shell', '/t', 'REG_SZ', '/d', 'explorer.exe', '/f'); run(ex, ['--remove', '--test'])
is('--remove only ever removes its own value (someone else\'s shell stays)', testShell() === 'explorer.exe', testShell()); reg('delete', TWIN, '/v', 'Shell', '/f')

/* ---- 2. the host's switch, in its stand-in */
const H = path.join(tmp, 'host'), H2 = path.join(tmp, 'host-nocore'); fs.mkdirSync(H); fs.mkdirSync(H2)
try { execFileSync(CSC, ['-nologo', '-target:exe', '-out:' + path.join(H, 'EditionsPoke.exe'), '-r:System.Web.Extensions.dll', path.join(root, 'tests', 'shell', 'EditionsPoke.cs'), path.join(root, 'src', 'Editions.cs')], { stdio: 'pipe' }) } catch (e) { is('the host\'s switch compiles on its own', false, String(e.stdout)) }
fs.copyFileSync(path.join(H, 'EditionsPoke.exe'), path.join(H2, 'EditionsPoke.exe'))
for (const f of ['WorkstationShell.exe', 'version.json']) fs.copyFileSync(path.join(APP, f), path.join(H, f)); fs.writeFileSync(path.join(H, 'Workstation.exe'), 'a stand-in')
const poke = (dir, lines) => { const o = spawnSync(path.join(dir, 'EditionsPoke.exe'), [], { input: lines.join('\n') + '\nexit\n', encoding: 'utf8', timeout: 60000, windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } }); return (o.stdout ?? '').replace(/\r/g, '').split('\n').filter(Boolean).map(l => json(l) ?? l) }
let p = poke(H, ['state alongside', 'switch whole alongside'])
is('the Alongside edition: not the whole desktop now, nor next time, and the core is here', p[0]?.t === 'edition' && p[0].whole === false && p[0].set === false && p[0].can === true && p[0].version === version && p[0].test === true, p[0])
is('switching to the whole desktop sets the next sign-in (test key), and says so', p[1]?.did === 'whole' && p[1].set === true && p[1].whole === false && !p[1].error && testShell() === '"' + path.join(H, 'WorkstationShell.exe') + '"', [p[1], testShell()])
p = poke(H, ['state whole', 'switch alongside whole', 'signout'])
is('the whole-desktop edition: whole now and next time', p[0]?.whole === true && p[0].set === true, p[0])
is('going back gives the next sign-in to Explorer (test key gone)', p[1]?.did === 'alongside' && p[1].set === false && testShell() === null, [p[1], testShell()])
is('signing out is only written down by the stand-in', p[2] === 'would sign out', p[2])
p = poke(H2, ['state alongside', 'switch whole alongside'])
is('a copy without the shell core says it can\'t switch', p[0]?.can === false && p[0].set === false, p[0])
is('and switching says why, setting nothing', /missing/.test(p[1]?.error) && !p[1].did && testShell() === null, p[1])
is('your real setting did not change', realShell() === realBefore)

/* ---- 2b. Startup: the Startup folder's Workstation.lnk is never started by the core (no second copy) */
r = run(CORE, ['--startup-list']); const lnk = (r.j ?? []).filter(i => /^Workstation\.lnk$/i.test(i.name))
if (lnk.length) is('the Startup folder\'s Workstation.lnk is marked as ours, so the core skips it', lnk.every(i => i.ours === true), lnk)
else is('no Workstation.lnk in your Startup folders (the core\'s list reads them; nothing was added)', Array.isArray(r.j), r.out.slice(0, 200))
const src = fs.readFileSync(path.join(root, 'src', 'shell', 'Startup.cs'), 'utf8'), ws = fs.readFileSync(path.join(root, 'src', 'Workstation.cs'), 'utf8')
is('the core skips every startup item that is ours (Startup.cs)', /if \(!it\.on \|\| it\.ours\) continue;/.test(src))
is('a second Workstation.exe started while the whole desktop runs quits quietly', /if \(!first\) \{ if \(Process\.GetProcessesByName\("WorkstationShell"\)\.Length > 0\) return;/.test(ws))

/* ---- 3. a core update at the next start */
function watch(p) { const seen = [], waiters = []; readline.createInterface({ input: p.stdout }).on('line', l => { seen.push(l); for (const w of [...waiters]) if (w.f(l)) { waiters.splice(waiters.indexOf(w), 1); w.r(l) } }); return { seen, next: (f, ms = 8000) => new Promise(r => { const old = seen.find(f); if (old) return r(old); const w = { f, r }; waiters.push(w); setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); r(null) } }, ms) }) } }
const SID = TID + 'swap', swapEnv = { ...process.env, WS_SHELL_TEST_ID: SID, WS_SHELL_SWAP_TEST: '1' }
const ask = async (q, ms = 5000) => { const s = net.connect('\\\\.\\pipe\\workstation-shell-test' + SID); try { await new Promise((ok, no) => { s.once('connect', ok); s.once('error', no) }) } catch { return null } const w = watch({ stdout: s }); s.write(JSON.stringify({ id: 1, ...q }) + '\n'); const l = await w.next(l => l.startsWith('{"id":1,'), ms); s.destroy(); return l ? JSON.parse(l) : null }
const start = dir => { const k = spawn(path.join(dir, 'WorkstationShell.exe'), ['--test'], { env: swapEnv, windowsHide: true }); kids.push(k); return { k, out: watch(k), gone: false } }
const S = folder('swap'), cur = path.join(S, 'WorkstationShell.exe'), nxt = path.join(S, 'WorkstationShell.new.exe'), oldF = path.join(S, 'WorkstationShell.old.exe'), badF = path.join(S, 'WorkstationShell.bad.exe')
const orig = fs.readFileSync(CORE), fresh = Buffer.concat([orig, Buffer.from('\0a newer core, for the check')]), log = () => { try { return fs.readFileSync(path.join(tmp, 'swap', 'data', 'shell', 'shell-test' + SID + '.log'), 'utf8') } catch { return '' } }
const alive = k => k.exitCode === null && !k.killed
fs.writeFileSync(nxt, fresh)
let c = start(S), t0 = Date.now(), ready = await c.out.next(l => l.includes('"ev":"ready"'), 30000)
is('a new core waiting beside the old one goes in at the next start and comes up', !!ready, log())
is('the new one now has the core\'s name; the old one stepped aside as .old; nothing waits any more', fs.readFileSync(cur).equals(fresh) && fs.existsSync(oldF) && !fs.existsSync(nxt))
let h = await ask({ do: 'hello' }); is('the core answering is the new copy, not the one Windows started', h?.ok && h.data.pid !== c.k.pid, h)
await sleep(Math.max(0, 7000 - (Date.now() - t0)))
is('the old copy stays asleep after handing over (Windows started it as the shell; it must not end)', alive(c.k) && /took over; this copy sleeps until sign-out/.test(log()), log().slice(-400))
await ask({ do: 'quit' }); c.k.kill(); await sleep(1200)
c = start(S); ready = await c.out.next(l => l.includes('"ev":"ready"'), 15000)
is('at the start after, the old copy\'s file is cleared away', !!ready && !fs.existsSync(oldF) && fs.readFileSync(cur).equals(fresh))
await ask({ do: 'quit' }); await sleep(800)

fs.writeFileSync(cur, orig); fs.writeFileSync(nxt, 'this is not a program')
c = start(S); t0 = Date.now(); ready = await c.out.next(l => l.includes('"ev":"ready"'), 30000)
is('a new core that is not a program: the old one is put back and carries on as the core', !!ready && fs.readFileSync(cur).equals(orig) && !fs.existsSync(nxt), log().slice(-300))
is('the failed one is kept aside as .bad, and the reason written down', fs.existsSync(badF) && /did not take over: the old one is back/.test(log()) && /did not start/.test(JSON.parse(fs.readFileSync(path.join(tmp, 'swap', 'data', 'shell', 'guard.json'), 'utf8')).update ?? ''))
await ask({ do: 'quit' }); await sleep(800)
fs.writeFileSync(nxt, 'this is not a program'); c = start(S); ready = await c.out.next(l => l.includes('"ev":"ready"'), 15000)
is('the same failed update is never tried again (removed at once, the core starts as it is)', !!ready && !fs.existsSync(nxt) && fs.readFileSync(cur).equals(orig))
await ask({ do: 'quit' }); await sleep(800)
const Q = path.join(tmp, 'Quits.cs'); fs.writeFileSync(Q, 'class Q { static int Main() { return 1; } }')
try { execFileSync(CSC, ['-nologo', '-target:winexe', '-out:' + nxt, Q], { stdio: 'pipe' }) } catch (e) { is('a stand-in core that ends at once compiles', false, String(e.stdout)) }
c = start(S); t0 = Date.now(); ready = await c.out.next(l => l.includes('"ev":"ready"'), 30000)
is('a new core that ends at once: the old one is back within seconds, not after the full wait', !!ready && fs.readFileSync(cur).equals(orig) && Date.now() - t0 < 12000, Date.now() - t0)
await ask({ do: 'quit' }); await sleep(800)

/* ---- 4. the updater, in each edition */
const U = path.join(tmp, 'upd'), here = path.join(U, 'here'), from = path.join(U, 'src')
const put = (d, files) => { for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), v) } }
const fresh2 = Buffer.concat([orig, Buffer.from('\0update 0.3.3')])
/* the installed folder as before the update (a running core keeps its file: it is the original already), and the update beside it */
const reset = (core = fresh2) => {
  fs.rmSync(from, { recursive: true, force: true }); for (const f of ['WorkstationShell.new.exe', 'Workstation.new.exe', 'looks/new.js']) fs.rmSync(path.join(here, f), { force: true })
  put(here, { 'version.json': '{ "version": "0.3.1" }', 'engine.mjs': 'old engine', 'Workstation.exe': 'old desktop', 'Hands.exe': 'same hands', 'looks/x.js': 'old page', 'WebView2Loader.dll': 'the same library' }); try { fs.writeFileSync(path.join(here, 'WorkstationShell.exe'), orig) } catch { }
  put(from, { 'version.json': '{ "version": "0.3.3" }', 'engine.mjs': 'new engine', 'Workstation.exe': 'new desktop', 'Hands.exe': 'same hands', 'looks/x.js': 'new page', 'looks/new.js': 'a new file', 'WebView2Loader.dll': 'the same library', 'WorkstationShell.exe': core })
}
/* a file held open the way a running program holds its own files: others may read it, nobody may write it */
const hold = f => { const k = spawn('powershell.exe', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${f}', 'Open', 'Read', 'Read'); 'held'; Start-Sleep 60`], { windowsHide: true }); kids.push(k); return new Promise(r => { k.stdout.once('data', () => r(k)); setTimeout(() => r(k), 8000) }) }
const rd = f => { try { return fs.readFileSync(path.join(here, f), 'utf8') } catch { return null } }
reset(); let lockDll = await hold(path.join(here, 'WebView2Loader.dll')), out = null, err = null
try { out = putInPlace(from, here) } catch (e) { err = e.message }
is('the Alongside edition: an update goes in, a library in use but unchanged is simply left alone', !err && out?.changed === 6, err ?? out)
is('the core is not running there, so the new one replaces it directly (checked to start first)', fs.readFileSync(path.join(here, 'WorkstationShell.exe')).equals(fresh2) && !fs.existsSync(path.join(here, 'WorkstationShell.new.exe')) && out?.signin === false)
is('Workstation.exe waits beside the running one; changed and new files are in place; the version is one for both', rd('Workstation.new.exe') === 'new desktop' && rd('Workstation.exe') === 'old desktop' && rd('engine.mjs') === 'new engine' && rd('looks/new.js') === 'a new file' && /0\.3\.3/.test(rd('version.json')) && JSON.stringify(out?.restart) === '["Workstation.exe"]', out)
lockDll.kill()
reset(); const upd = spawn(path.join(here, 'WorkstationShell.exe'), ['--test'], { env: { ...process.env, WS_SHELL_TEST_ID: TID + 'upd' }, windowsHide: true }); kids.push(upd); await watch(upd).next(l => l.includes('"ev":"ready"'), 15000)
err = null; try { out = putInPlace(from, here) } catch (e) { err = e.message }
is('the whole-desktop edition (the core running): the update still goes in', !err && rd('engine.mjs') === 'new engine', err)
is('the running core is left alone; the new one waits as WorkstationShell.new.exe for the next sign-in, and the message says so', fs.readFileSync(path.join(here, 'WorkstationShell.exe')).equals(orig) && fs.readFileSync(path.join(here, 'WorkstationShell.new.exe')).equals(fresh2) && out?.signin === true)
reset(Buffer.from('not a program')); err = null
try { putInPlace(from, here) } catch (e) { err = e.message }
is('a new core that does not start stops the update before anything changes', /did not start/.test(err) && rd('engine.mjs') === 'old engine' && !fs.existsSync(path.join(here, 'WorkstationShell.new.exe')) && fs.readFileSync(path.join(here, 'WorkstationShell.exe')).equals(orig), err)
upd.kill(); await sleep(600)
reset(); const lockPage = await hold(path.join(here, 'looks', 'x.js')); err = null
try { putInPlace(from, here) } catch (e) { err = e.message }
is('a changed file in use: nothing is changed at all, and it says which', /looks.x\.js is in use/.test(err) && rd('engine.mjs') === 'old engine' && fs.readFileSync(path.join(here, 'WorkstationShell.exe')).equals(orig) && !fs.existsSync(path.join(here, 'Workstation.new.exe')), err)
lockPage.kill(); await sleep(300)
reset(); fs.rmSync(path.join(from, 'WorkstationShell.exe')); err = null
try { putInPlace(from, here) } catch (e) { err = e.message }
is('an update without the desktop\'s shell is refused where the shell is installed', /missing the desktop's shell/.test(err) && rd('engine.mjs') === 'old engine', err)
const DIST = path.join(root, 'dist', 'WorkstationSetup'), zip = path.join(DIST, 'workstation-app-' + version + '.zip')
if (fs.existsSync(zip)) {
  const names = spawnSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-tf', zip], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.replace(/\r/g, '').split('\n')
  is('the release\'s update zip holds the shell core, Workstation.exe and the one version.json', ['app/WorkstationShell.exe', 'app/Workstation.exe', 'app/version.json', 'app/engine.mjs'].every(n => names.includes(n)), names.slice(0, 5))
  is('and is the very same as the installer\'s core.zip', fs.readFileSync(zip).equals(fs.readFileSync(path.join(DIST, 'core.zip'))))
} else console.log('note  no installer build (build-installer.cmd): the update zip checks are skipped')

/* ---- 5. the installer, in test mode */
const SETUP = path.join(DIST, 'Setup.exe'), haveDeps = fs.existsSync(path.join(process.env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')) || fs.existsSync(path.join(os.homedir(), '.local', 'bin', 'claude.exe'))
if (!fs.existsSync(SETUP) || !haveDeps) { console.log('note  no installer build, or Claude Code not found (a test install would fetch it): the installer checks are skipped'); done() }
else {
  const setup = (...a) => { const l = path.join(tmp, 'setup-' + Math.random().toString(36).slice(2) + '.log'); const x = spawnSync(SETUP, [...a, '/log', l], { encoding: 'utf8', timeout: 240000, windowsHide: true }); return { code: x.status, log: fs.existsSync(l) ? fs.readFileSync(l, 'utf8') : '' } }
  const I1 = path.join(tmp, 'inst', 'one'), core1 = path.join(I1, 'app', 'WorkstationShell.exe')
  let s = setup('/test', I1, '/whole')
  is('a test install choosing Whole desktop installs', s.code === 0 && fs.existsSync(path.join(I1, 'app', 'Workstation.exe')) && fs.existsSync(core1), s.log.slice(-600))
  is('and sets the whole desktop in the test key only, pointing at its own core, after everything else', testShell() === '"' + core1 + '"' && s.log.indexOf('whole desktop set (test key)') > s.log.indexOf('Uninstaller: test entry') && s.log.indexOf('Uninstaller: test entry') > 0, [testShell(), s.log.slice(-400)])
  is('your real setting did not change', realShell() === realBefore)
  s = setup('/uninstall', I1, '/test')
  const gave = s.log.indexOf('given back to Explorer before any file was removed'), gone = s.log.indexOf('removed ' + I1)
  is('uninstalling removes the whole desktop first, then the files', s.code === 0 && testShell() === null && gave >= 0 && gone > gave && !fs.existsSync(path.join(I1, 'app')), s.log.slice(-500))
  const I2 = path.join(tmp, 'inst', 'two'); s = setup('/test', I2)
  is('Alongside (the default) never touches the shell setting', s.code === 0 && testShell() === null && !/whole desktop/.test(s.log), s.log.slice(-300))
  setup('/uninstall', I2, '/test')
  /* a download without the core: the install works, the whole desktop is not set */
  const P = path.join(tmp, 'pay'), PX = path.join(P, 'x'); fs.mkdirSync(PX, { recursive: true }); const TAR = path.join(process.env.SystemRoot, 'System32', 'tar.exe')
  spawnSync(TAR, ['-x', '-f', path.join(DIST, 'core.zip'), '-C', PX]); fs.rmSync(path.join(PX, 'app', 'WorkstationShell.exe')); spawnSync(TAR, ['-a', '-c', '-f', path.join(P, 'core.zip'), '-C', PX, 'app', 'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'README.txt'])
  const I3 = path.join(tmp, 'inst', 'three'); s = setup('/test', I3, '/whole', '/payload', P)
  is('a download without the shell core: installed, but the whole desktop is not set (nothing pointing at a missing file)', s.code === 0 && testShell() === null && /whole desktop not set/.test(s.log), [testShell(), s.log.slice(-400)])
  setup('/uninstall', I3, '/test')
  /* installing again over the whole desktop, and failing half way */
  const I4 = path.join(tmp, 'inst', 'four'); setup('/test', I4, '/whole'); const was = testShell()
  const D = path.join(tmp, 'damaged'); fs.mkdirSync(D); fs.writeFileSync(path.join(D, 'core.zip'), 'PK\x03\x04 a damaged download')
  s = setup('/test', I4, '/whole', '/payload', D)
  is('a reinstall over the whole desktop that fails: the setting was given back before any file changed', was === '"' + path.join(I4, 'app', 'WorkstationShell.exe') + '"' && s.code === 1 && testShell() === null && /Explorer until the install finishes/.test(s.log), [was, testShell(), s.log.slice(-400)])
  setup('/uninstall', I4, '/test')
  is('your real setting did not change', realShell() === realBefore)
  /* its pages, drawn without a window */
  const pics = path.join(tmp, 'pics'); spawnSync(SETUP, ['/render', pics], { timeout: 120000, windowsHide: true })
  const got = fs.existsSync(pics) ? fs.readdirSync(pics) : []
  is('the installer\'s pages draw to pictures without a window: the choice page both ways, done, removing', got.length === 18 && ['setup-2-choice-alongside.png', 'setup-3-choice-whole.png', 'setup-4-done-whole.png', 'setup-8-removing-whole.png'].every(n => got.includes(n) && fs.statSync(path.join(pics, n)).size > 20000), got)
  done()
}
