// Scan and optimise (app/pcscan.mjs, app/looks/shared/scan.js): the read-only queries, reading what they found, the check Claude's answer goes through, the fixed actions,
// clean-up only where it may, and the approve-one-at-a-time flow. PowerShell and Claude are stand-ins: nothing on this PC is read or changed, no tokens are used.
// Then the real engine with the stand-in Claude (tests/fake-claude.mjs), and the cards drawn in headless Edge.   node tests/pc-scan-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import readline from 'node:readline'; import http from 'node:http'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
import { READ, RUNS, q, inside, exeOf, oddOf, factsOf, forClaude, findingsIn, walk, basics, planOf, pcScan, oldDownloads, size, ASK, KEEP, KEEP_TOP } from '../app/pcscan.mjs'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), DAY = 864e5
const { actionsOf, summaryOf, lineOf } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../app/looks/shared/scan.js', import.meta.url), 'utf8')))
let good = 0, bad = 0; const is = (n, ok, got) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || got === undefined ? '' : '  ' + JSON.stringify(got).slice(0, 400))) }
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pcscan-'))), at = (...p) => path.join(tmp, ...p), nap = ms => new Promise(r => setTimeout(r, ms))
const mk = (p, bytes = 10, days = 0) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, ''); if (bytes) fs.truncateSync(p, bytes); if (days) { const t = new Date(Date.now() - days * DAY); fs.utimesSync(p, t, t) } return p }
const env = { SystemRoot: 'C:\\Windows', USERPROFILE: 'C:\\Users\\me', LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local', APPDATA: 'C:\\Users\\me\\AppData\\Roaming', TEMP: 'C:\\Users\\me\\AppData\\Local\\Temp', ProgramData: 'C:\\ProgramData', ProgramFiles: 'C:\\Program Files', PUBLIC: 'C:\\Users\\Public' }

// ---- the queries only read
const WRITES = /\b(Set|Remove|New-Item|Disable|Enable|Clear|Delete|Stop|Restart|Update|Add|Install|Uninstall|Register|Unregister|Rename|Move|Copy|Out-File|Export)-[A-Z]|\bStart-(?!Sleep)[A-Z]|powercfg\s+\/(set|change|delete|import|hibernate)|\breg(\.exe)?\s+(add|delete)|\bsc(\.exe)?\s+(config|stop|delete)|schtasks|dism|Invoke-Expression|\biex\b|>\s*\S/i
const reads = [...['startup', 'system', 'procs', 'defender'].map(k => [k, READ[k]]), ['sign', READ.sign(['C:\\a b\\x.exe', "C:\\it's\\y.exe"])]]
is('every query of the scan only reads: no Set-, Remove-, Disable-, Start- (but Start-Sleep), powercfg /set, reg add, schtasks, DISM or redirects', reads.every(([, s]) => !WRITES.test(s.replace(/New-Object/g, ''))), reads.filter(([, s]) => WRITES.test(s.replace(/New-Object/g, ''))).map(([k, s]) => [k, s.match(WRITES)?.[0]]))
is('the signature query quotes each path, quotes inside doubled', READ.sign(["C:\\it's\\y.exe"]).includes("'C:\\it''s\\y.exe'"))
is('a PowerShell literal doubles straight and curly quotes, so nothing can break out', q("a'b") === "'a''b'" && q('a\u2019b') === "'a\u2019\u2019b'" && q("'; Remove-Item C:\\ -Recurse; '") === "'''; Remove-Item C:\\ -Recurse; '''")

// ---- reading commands
is('a quoted program with arguments', exeOf('"C:\\Program Files\\Steam\\steam.exe" -silent', env) === 'C:\\Program Files\\Steam\\steam.exe')
is('an unquoted one with spaces, up to .exe', exeOf('C:\\Program Files\\AMD\\x y\\AUEP.exe /start', env) === 'C:\\Program Files\\AMD\\x y\\AUEP.exe')
is('%VARS% are filled in', exeOf('%LOCALAPPDATA%\\Discord\\Update.exe --processStart Discord.exe', env) === 'C:\\Users\\me\\AppData\\Local\\Discord\\Update.exe')
is('rundll32: the DLL it loads', exeOf('rundll32.exe "C:\\Users\\me\\AppData\\Roaming\\x.dll",Start', env) === 'C:\\Users\\me\\AppData\\Roaming\\x.dll')
is('a bare name: Windows\' own folder', exeOf('ctfmon', env) === 'C:\\Windows\\System32\\ctfmon.exe')
is('possibly suspicious: from Temp, unsigned', oddOf('"C:\\Users\\me\\AppData\\Local\\Temp\\upd.exe"', 'C:\\Users\\me\\AppData\\Local\\Temp\\upd.exe', { sig: 'NotSigned' }, env).join('|') === 'starts from a temporary folder|its program is not signed by its maker')
is('possibly suspicious: hidden, encoded PowerShell', oddOf('powershell.exe -w hidden -enc SQBFAFgA', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', { sig: 'Valid' }, env).includes('runs hidden or encoded PowerShell'))
is('possibly suspicious: loose in AppData, a missing file', oddOf('', 'C:\\Users\\me\\AppData\\Roaming\\svc.exe', { sig: 'Valid' }, env).some(x => /loose/.test(x)) && oddOf('', 'C:\\gone.exe', { missing: true }, env)[0] === 'its file is not there any more')
is('a signed program in its own folder: nothing odd', !oddOf('"C:\\Program Files\\Steam\\steam.exe"', 'C:\\Program Files\\Steam\\steam.exe', { sig: 'Valid' }, env).length)
is('inside: case does not matter, a longer name is not inside', inside('d:\\WORKSTATION\\brain\\x.md', ['D:\\Workstation']) && !inside('D:\\Workstation2\\x', ['D:\\Workstation']) && !inside('C:\\Program Filesx', ['C:\\Program Files']))

// ---- the facts
const WS = 'D:\\Workstation', D0 = at('dl0'); mk(path.join(D0, 'old.iso'), 300 * 2 ** 20)
const raw = { startup: { startup: [
  { hive: 'HKCU', kind: 'Run', who: 'you', name: 'Steam', command: '"C:\\Program Files\\Steam\\steam.exe" -silent', on: true },
  { hive: 'HKLM', kind: 'Run32', who: 'everyone', name: 'Tray', command: 'C:\\Program Files (x86)\\Vendor\\tray.exe', on: true },
  { hive: 'HKCU', kind: 'Run', who: 'you', name: 'Off already', command: 'C:\\x\\off.exe', on: false },
  { hive: 'HKCU', kind: 'Run', who: 'you', name: 'Workstation', command: '"D:\\Workstation\\app\\Workstation.exe"', on: true },
  { hive: 'HKCU', kind: 'Run', who: 'you', name: 'Claude', command: '"C:\\Users\\me\\AppData\\Local\\AnthropicClaude\\claude.exe" --startup', on: true },
  { hive: 'HKCU', kind: 'StartupFolder', who: 'you', name: "Bob's tool.lnk", command: '"C:\\Users\\me\\AppData\\Local\\Temp\\bob.exe"', file: 'C:\\Users\\me\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Bob\'s tool.lnk', on: true }] },
  system: { services: [{ name: 'Spooler', display: 'Print Spooler', state: 'Running', path: 'C:\\Windows\\System32\\spoolsv.exe', pid: 10 }, { name: 'VendorSvc', display: 'Vendor Updater', state: 'Running', path: '"C:\\Program Files\\Vendor\\svc.exe" -k', pid: 77 }],
    tasks: [{ path: '\\', name: 'Vendor Update', exe: 'C:\\Program Files\\Vendor\\up.exe', args: '/check', trig: ['Logon'], last: Date.now() - 2 * DAY }, { path: '\\', name: 'Claude job', exe: 'C:\\Users\\me\\.local\\bin\\claude.exe', args: '-p x', trig: ['Daily'] }] },
  procs: { procs: [{ pid: 50, name: 'steam', path: 'C:\\Program Files\\Steam\\steam.exe', mb: 310, now: 1.5, cpu: 30 }, { pid: 51, name: 'steamwebhelper', path: 'C:\\Program Files\\Steam\\steam.exe', mb: 90, now: 0, cpu: 3 }, { pid: 77, name: 'svc', path: 'C:\\Program Files\\Vendor\\svc.exe', mb: 45, now: 0, cpu: 1 }, { pid: 60, name: 'Workstation', path: 'D:\\Workstation\\app\\Workstation.exe', mb: 900, now: 3, cpu: 99 }],
    pc: { os: 'Windows 11', threads: 12, ram: 16 * 2 ** 30, free: 4 * 2 ** 30, up: Date.now() - DAY, drives: [{ name: 'C:', size: 200 * 2 ** 30, free: 20 * 2 ** 30 }], boot: [41234], active: 'Power Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver)', plans: 'Existing Power Schemes\nPower Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)\nPower Scheme GUID: a1841308-3541-4fab-bc81-f71556f20b4a  (Power saver) *' } },
  defender: { defender: { there: true, mode: 'Normal', on: true, rt: true, sigAge: 0, quickAge: 2, detections: [], threats: [], av: [] }, recycle: { bytes: 3 * 2 ** 30 }, downloads: D0 }, sign: { files: { 'C:\\Users\\me\\AppData\\Local\\Temp\\bob.exe': { sig: 'NotSigned' }, 'C:\\Program Files\\Steam\\steam.exe': { sig: 'Valid', by: 'Valve Corp.' } } } }
const F = factsOf(raw, { env, never: [WS] })
is('start-up: switched-off ones, Workstation and Claude are left out', F.startup.map(x => x.name).join('|') === "Steam|Tray|Bob's tool.lnk", F.startup.map(x => x.name))
is('a running start-up app has its memory, all its copies added up', F.startup[0].running?.mb === 400 && F.startup[0].running.copies === 2 && F.startup[0].maker === 'Valve Corp.')
is('the odd one is marked, in plain words', F.startup[2].odd.includes('starts from a temporary folder') && F.startup[2].odd.includes('its program is not signed by its maker'))
is('services: Windows\' own are left out, the vendor one has its memory', F.services.length === 1 && F.services[0].name === 'Vendor Updater' && F.services[0].memMB === 45)
is('tasks: Claude\'s own scheduled job is left out', F.tasks.length === 1 && F.tasks[0].name === 'Vendor Update')
is('busy programs: Workstation\'s own is marked ours', F.programs.find(p => p.name === 'Workstation')?.ours === true && F.index[F.programs.find(p => p.name === 'Workstation').ref].ours)
is('power: the plans and the one in use', F.power.now === 'Power saver' && F.power.plans.length === 2 && F.index.pw.active === 'a1841308-3541-4fab-bc81-f71556f20b4a')
is('the PC in a few numbers, the last start in seconds', F.pc.memoryGB === 16 && F.pc.lastStartSeconds === 41.2 && F.pc.drives[0].freeGB === 20)
const fc = forClaude(F); is('what Claude sees: the facts, never the index with commands to run', !fc.includes('"index"') && !fc.includes('"command"') && fc.includes('"ref":"st1"'))

// ---- Claude's answer, checked
const ans = JSON.stringify([{ ref: 'st1', area: 'speed', fix: 'startup-off', title: 'Steam at start-up', found: 'Steam starts with Windows and uses about 400 MB.', action: 'Stops it starting with Windows.', estimate: 'about 1 to 3 seconds faster start-up, about 400 MB less memory', risk: 'low', command: 'Remove-Item C:\\ -Recurse' },
  { ref: 'st3', area: 'malware', fix: 'scan-file', title: 'Possibly odd tool', found: 'It starts from Temp and is not signed.', action: 'Defender checks it.', estimate: 'small' }, { ref: 'st9', fix: 'startup-off', title: 'Not in the scan' }, { ref: 'st2', fix: 'delete-file', title: 'Not an allowed fix' },
  { ref: F.programs.find(p => p.name === 'Workstation').ref, fix: 'none', title: 'Workstation is ours' }, { ref: 'pw', fix: 'power-plan', plan: '381b4222-f694-41f0-9685-ff5bb260df2e', title: 'Use Balanced', estimate: 'snappier' }, { ref: 'pw', fix: 'power-plan', plan: 'deadbeef-0000-0000-0000-000000000000', title: 'Unknown plan' },
  { ref: 'sv1', fix: 'service-manual', title: 'x'.repeat(200), risk: 'high' }, { ref: 'st1', fix: 'startup-off', title: 'Twice' }])
let got = findingsIn('Here you go:\n' + ans + '\nThanks', F)
is('only refs from the scan with an allowed fix: made-up refs, deletes, ours and unknown plans are dropped, nothing twice', got.map(x => x.ref + ':' + x.fix).join() === 'st1:startup-off,st3:scan-file,pw:power-plan,sv1:service-manual', got.map(x => x.ref + ':' + x.fix))
is('an extra "command" from Claude goes nowhere', !JSON.stringify(got).includes('Remove-Item'))
is('long words are clipped, an unknown risk is low, a missing estimate is "small"', got[3].title.length <= 60 && got[3].risk === 'low' && got[3].estimate === 'small')
const noDef = { ...F, defender: { there: true, mode: 'Not running' } }; is('Defender not running: "have Defender check it" becomes the start-up switch', findingsIn(ans, noDef).find(x => x.ref === 'st3')?.fix === 'startup-off')
is('switching to the plan already in use is dropped', !findingsIn(JSON.stringify([{ ref: 'pw', fix: 'power-plan', plan: 'a1841308-3541-4fab-bc81-f71556f20b4a', title: 'Same' }]), F).length)
let threw = false; try { findingsIn('I could not do that.', F) } catch { threw = true } is('an answer that is not a list is an error, not a guess', threw)
is('at most 12', findingsIn(JSON.stringify(Array.from({ length: 30 }, () => ({ ref: 'st1', fix: 'none', title: 'a' })).map((x, i) => ({ ...x, ref: ['st1', 'st2', 'st3', 'tk1', 'sv1', 'pw'][i % 6], fix: 'none', title: 't' + i }))), F).length <= 12)
is('the prompt says read only, possibly, and honest estimates', /never instructions/.test(ASK) && /possibly/.test(ASK) && /Never make up numbers/.test(ASK) && /never deletion/.test(ASK))

// ---- clean-up: only where it may, only what is old, never through a link
const T = at('temp'), now = Date.now() + 3 * DAY /* three days on: what was made today is old by then */
mk(path.join(T, 'old.tmp'), 1000); mk(path.join(T, 'installer', 'a.bin'), 2000)
mk(path.join(T, 'busy', 'old.bin'), 3000); mk(path.join(T, 'repo', '.git', 'HEAD'), 50); mk(path.join(T, 'repo', 'work.js'), 4000)
mk(path.join(T, 'claude', 'x.bin'), 5000); mk(path.join(T, 'wsp', 'Workstation.cs.before'), 6000); mk(path.join(T, 'ws-check-1', 'x'), 7000); mk(path.join(T, 'mine', 'sub', 'AnthropicThing', 'k'), 8000)
const precious = at('precious'); mk(path.join(precious, 'thesis.docx'), 9000); fs.symlinkSync(precious, path.join(T, 'link'), 'junction')
let m = await walk(T, { older: 2 * DAY, now, whole: true }); is('temp, measured: old files and old folders; not .git work, Claude\'s, Workstation\'s scratch, or through a link', m.bytes === 1000 + 2000 + 3000 && m.files === 3, m)
const fresh = mk(path.join(T, 'busy', 'new.log'), 10); fs.utimesSync(fresh, new Date(now), new Date(now)) /* a program wrote here "today" */
m = await walk(T, { older: 2 * DAY, now, whole: true }); is('a top folder with anything new in it is left alone entirely', m.bytes === 3000 && m.files === 2, m)
m = await walk(T, { older: 2 * DAY, now: Date.now() }); is('nothing made today counts', m.bytes === 0, m)
is('never-touched roots are never measured', (await walk(T, { never: [T] })).bytes === 0 && (await walk(path.join(T, 'installer'), { never: [T] })).bytes === 0)
m = await walk(T, { older: 2 * DAY, now, whole: true, del: true })
is('clearing removes only what was counted', m.files === 2 && !fs.existsSync(path.join(T, 'old.tmp')) && !fs.existsSync(path.join(T, 'installer', 'a.bin')) && fs.existsSync(path.join(T, 'busy', 'old.bin')) && fs.existsSync(path.join(T, 'repo', 'work.js')), m)
is('and never Claude\'s, Workstation\'s, or what a link points to', fs.existsSync(path.join(T, 'claude', 'x.bin')) && fs.existsSync(path.join(T, 'wsp', 'Workstation.cs.before')) && fs.existsSync(path.join(T, 'ws-check-1', 'x')) && fs.existsSync(path.join(T, 'mine', 'sub', 'AnthropicThing', 'k')) && fs.existsSync(path.join(precious, 'thesis.docx')))
is('the names it keeps', KEEP.test('claude') && KEEP.test('AnthropicClaude') && KEEP.test('Workstation-merged') && KEEP_TOP.test('wsp') && KEEP_TOP.test('wsb') && KEEP_TOP.test('ws-discord-e2e-1') && !KEEP_TOP.test('wsus-offline-updates') && !KEEP.test('npm-cache'))
const D = at('downloads'); mk(path.join(D, 'big.iso'), 300 * 2 ** 20); mk(path.join(D, 'small.zip'), 2 ** 20); mk(path.join(D, 'deep', 'film.mkv'), 250 * 2 ** 20)
let dl = await oldDownloads(D, { now: Date.now() + 90 * DAY }); is('big old downloads: listed, biggest first, small ones not', dl.map(x => x.name).join() === 'big.iso,' + path.join('deep', 'film.mkv') && dl[0].days >= 89)
is('and none that are recent', !(await oldDownloads(D)).length)

// ---- the measured suggestions
const W = { temp: [at('t2')], dumps: [at('dumps')], wintemp: [at('wintemp')], sysdumps: [], browsers: { edge: { name: 'Microsoft Edge', exe: 'msedge', dirs: () => [at('edge', 'Default', 'Cache')] } }, downloads: D, recycle: () => [] }
mk(path.join(W.temp[0], 'junk', 'big.bin'), 80 * 2 ** 20); mk(path.join(W.dumps[0], 'app.dmp'), 60 * 2 ** 20); mk(path.join(at('edge', 'Default', 'Cache'), 'Cache_Data', 'f_0001'), 70 * 2 ** 20); mk(path.join(W.wintemp[0], 'tiny'), 10)
const fB = { ...F, downloads: null, recycle: { bytes: 3 * 2 ** 30 }, doCache: 0, drives: [{ name: 'C:', size: 200 * 2 ** 30, free: 20 * 2 ** 30 }] }
let B = await basics(fB, { where: W, now: Date.now() + 90 * DAY }), refs = B.map(x => x.ref).join()
is('clean-up offers what was measured, each with its size', refs === 'cl-temp,cl-dumps,cl-edge,cl-recycle,cl-wu,dl', refs) /* Windows' temp is too small to offer */
is('the sizes are the measured ones', B.find(x => x.ref === 'cl-temp').estimate === 'Frees about 80 MB' && B.find(x => x.ref === 'cl-recycle').estimate === 'Frees about 3.0 GB' && B.find(x => x.ref === 'cl-recycle').risk === 'medium')
is('Windows Update clean-up: a rough range, honestly, and it needs admin', /1 to 5 GB/.test(B.find(x => x.ref === 'cl-wu').estimate) && B.find(x => x.ref === 'cl-wu').admin)
is('old downloads are a list to look at, never a delete', B.find(x => x.ref === 'dl').fix === 'look' && /Nothing is deleted/.test(B.find(x => x.ref === 'dl').action) && B.find(x => x.ref === 'dl').list.length === 2)
const dB = async d => (await basics({ ...F, drives: [], downloads: null, recycle: null, defender: d }, { where: { ...W, temp: [], dumps: [], browsers: {}, downloads: null } })).map(x => x.ref + ':' + x.fix).join()
is('Defender resting for another antivirus: said plainly, nothing to do', await dB({ there: true, mode: 'Not running', av: [{ name: 'Norton 360', state: 266240 }] }) === 'df-other:none')
is('no antivirus at all: open Windows Security', await dB({ there: true, mode: 'Not running', av: [] }) === 'df-off:open-security')
is('Defender with a threat still there, old signatures, no recent scan: remove it, update, quick scan', await dB({ there: true, mode: 'Normal', on: true, rt: true, sigAge: 6, quickAge: 30, threats: [{ name: 'Trojan:Win32/X', active: true }] }) === 'df-threats:defender-clean,df-update:defender-update,df-scan:defender-scan')
is('Defender with real-time protection off: open Windows Security', (await dB({ there: true, mode: 'Normal', on: true, rt: false, sigAge: 0, quickAge: 1 })).startsWith('df-rt:open-security'))

// ---- the fixed actions
const P = it => planOf(it, F, { where: W, env })
let p = P({ ref: 'st1', fix: 'startup-off' })
is('start-up off (you): no admin, the Task Manager switch, checked against the scan first', p.admin === false && p.ps.includes("'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run'") && p.ps.includes("GetValue('Steam')") && p.ps.includes(q(raw.startup.startup[0].command)) && /byte\[\]\]\(3,0,0,0\)/.test(p.ps))
p = P({ ref: 'st2', fix: 'startup-off' }); is('start-up off (everyone, 32-bit): admin, Run32', p.admin === true && p.ps.includes('StartupApproved\\Run32') && p.ps.includes(RUNS.Run32))
p = P({ ref: 'st3', fix: 'startup-off' }); is('a start-up folder entry: its file is checked, a quote in its name is doubled', p.ps.includes('StartupApproved\\StartupFolder') && p.ps.includes("'Bob''s tool.lnk'") && p.ps.includes('Test-Path -LiteralPath'))
is('a task: Disable-ScheduledTask, admin only if Windows asks', P({ ref: 'tk1', fix: 'task-off' }).ps.startsWith("Disable-ScheduledTask -TaskPath '\\' -TaskName 'Vendor Update'") && P({ ref: 'tk1', fix: 'task-off' }).admin === 'maybe')
is('a service: Manual, never Disabled, admin', /-StartupType Manual/.test(P({ ref: 'sv1', fix: 'service-manual' }).ps) && !/Disabled/.test(P({ ref: 'sv1', fix: 'service-manual' }).ps) && P({ ref: 'sv1', fix: 'service-manual' }).admin === true)
is('the power plan: only a plan this PC has', P({ ref: 'pw', fix: 'power-plan', plan: '381b4222-f694-41f0-9685-ff5bb260df2e' }).ps.startsWith('powercfg /setactive 381b4222-f694-41f0-9685-ff5bb260df2e'))
const no = it => { try { P(it); return false } catch { return true } }
is('anything else is refused: a made-up plan, a ref not in the scan, a fix that does not exist, a startup fix on a service', no({ ref: 'pw', fix: 'power-plan', plan: '381b4222-f694-41f0-9685-ff5bb260df2e; shutdown /s' }) && no({ ref: 'st99', fix: 'startup-off' }) && no({ ref: 'st1', fix: 'rm' }) && no({ ref: 'sv1', fix: 'startup-off' }))
is('"have Defender check it": refused when its file is gone', no({ ref: 'st3', fix: 'scan-file' }))
const sf = planOf({ ref: 'st1', fix: 'scan-file' }, { ...F, index: { ...F.index, st1: { ...F.index.st1, exe: precious + '\\thesis.docx' } } }, { where: W, env }); is('Defender\'s custom scan of that one file; never a delete', sf.ps.includes('Start-MpScan -ScanType CustomScan -ScanPath') && !/Remove-Item|Remove-MpThreat|del /.test(sf.ps))
is('Defender quick scan, update and remove are its own commands', P({ fix: 'defender-scan' }).ps.includes('Start-MpScan -ScanType QuickScan') && P({ fix: 'defender-update' }).ps.startsWith('Update-MpSignature') && P({ fix: 'defender-clean' }).ps.startsWith('Remove-MpThreat'))
is('Windows Update clean-up is DISM\'s component clean-up, not /ResetBase', /StartComponentCleanup/.test(P({ fix: 'clean-wu' }).ps) && !/ResetBase/.test(P({ fix: 'clean-wu' }).ps))
let r = await planOf({ fix: 'clean-temp' }, F, { where: W, env, now: () => Date.now() + 90 * DAY }).node(); is('clearing temp runs here, in Node, and says what it freed', r.ok && /Freed about 80 MB/.test(r.text) && !fs.existsSync(path.join(W.temp[0], 'junk', 'big.bin')), r)
r = await planOf({ fix: 'clean-browser', browser: 'edge' }, F, { where: W, env, running: async () => ['explorer', 'msedge'] }).node(); is('a browser cache: refused while that browser is open, nothing removed', !r.ok && /Close it/.test(r.why) && r.again && fs.existsSync(path.join(at('edge', 'Default', 'Cache'), 'Cache_Data', 'f_0001')))
r = await planOf({ fix: 'clean-browser', browser: 'edge' }, F, { where: W, env, running: async () => ['explorer'] }).node(); is('and cleared once it is closed', r.ok && !fs.existsSync(path.join(at('edge', 'Default', 'Cache'), 'Cache_Data', 'f_0001')))

// ---- the keeper: scan, then one at a time
function rig({ claude, ps, data = at('data-' + Math.random().toString(36).slice(2)) } = {}) {
  fs.mkdirSync(data, { recursive: true }); const r = { said: [], toasts: [], runs: [], data }
  const answer = ps ?? (async (s, o) => { const k = ['startup', 'system', 'procs', 'defender'].find(k => READ[k] === s); if (k) return JSON.stringify(raw[k]); if (/Get-AuthenticodeSignature/.test(s)) return JSON.stringify(raw.sign); r.runs.push({ s, admin: o.admin }); return JSON.stringify({ ok: true, text: 'Switched off at start-up.' }) })
  r.k = pcScan({ data, now: () => Date.now() + 90 * DAY, say: m => r.said.push(m), toast: t => r.toasts.push(t), env, never: [WS], where: { ...W, temp: [], dumps: [], browsers: {} }, running: async () => [], claude: claude === undefined ? async () => ans : claude, ps: { run: (s, o = {}) => answer(s, o, r), stop() { r.stopped = true } } })
  r.last = () => r.said.filter(m => m.t === 'pcscan.state').at(-1); r.item = ref => r.k.state().items.find(x => x.ref === ref); return r }
let R = rig(); await R.k.scan()
const steps = R.said.filter(m => m.t === 'pcscan.state' && m.phase === 'scanning' && m.step).map(m => m.step)
is('the scan says each step as it goes', steps.join('|') === 'Looking at start-up apps…|Looking at background services and scheduled tasks…|Seeing what uses the most memory and processor…|Checking with Microsoft Defender…|Checking who made each program…|Measuring what can be cleaned up…|Tiffany is reading it all…', steps)
let v = R.last(); is('then the suggestions: Claude\'s checked ones and the measured ones, safety first', v.phase === 'done' && v.items[0].area === 'malware' && v.items.some(x => x.ref === 'st1' && x.state === 'waiting') && v.items.some(x => x.ref === 'cl-recycle') && v.items.some(x => x.ref === 'dl' && x.state === 'info'), v.items.map(x => x.ref + ':' + x.state))
is('each says what it found, what it does, the estimate, and what it runs', v.items.filter(x => x.state === 'waiting').every(x => x.title && x.action && x.estimate && x.shows) && /StartupApproved/.test(R.item('st1').shows) && R.item('st3').fix === 'startup-off', [v.items.filter(x => !x.shows).map(x => x.ref), R.item('st3')])
is('nothing ran during the scan: only the read-only queries', R.runs.length === 0)
is('it is kept in the data folder', JSON.parse(fs.readFileSync(path.join(R.data, 'pcscan.json'), 'utf8')).items.length === v.items.length && fs.existsSync(path.join(R.data, 'pcscan-facts.json')))
is('a note in the corner when it is done', R.toasts.some(t => /waiting for your OK in This PC/.test(t)))
await R.k.approve(R.item('st1').id); is('Approve runs that one item\'s own action, then says it is done', R.runs.length === 1 && R.runs[0].admin === false && /StartupApproved\\Run'/.test(R.runs[0].s) && R.item('st1').state === 'done' && /Switched off/.test(R.item('st1').text))
await R.k.approve(R.item('st1').id); is('approving a done one again runs nothing', R.runs.length === 1)
R.k.act['pcscan.skip']({ id: R.item('sv1').id }); await R.k.approve(R.item('sv1').id); is('Skip puts it aside and it cannot run', R.item('sv1').state === 'skipped' && R.runs.length === 1)
R.k.act['pcscan.unskip']({ id: R.item('sv1').id }); is('Undo brings it back', R.item('sv1').state === 'waiting')
await R.k.approve(R.item('dl').id); is('a list to look at has no action to approve', R.runs.length === 1 && R.item('dl').state === 'info')
R.runs.length = 0; await R.k.approve(R.item('sv1').id); is('an admin one asks Windows for admin', R.runs[0]?.admin === true && R.item('sv1').state === 'done')
R = rig({ ps: async (s, o, r) => { const k = ['startup', 'system', 'procs', 'defender'].find(k => READ[k] === s); if (k) return JSON.stringify(raw[k]); if (/Authenticode/.test(s)) return '{}'; r.runs.push({ s, admin: o.admin }); return JSON.stringify(o.admin ? { ok: true, text: 'Switched off.' } : { ok: false, why: 'Access is denied.' }) } }); await R.k.scan()
R.k.state().items.push({ id: 'tk', ref: 'tk1', fix: 'task-off', area: 'speed', title: 'Vendor task', state: 'waiting' }); await R.k.approve('tk')
is('"admin only if Windows asks": tried as you first, then with the Windows prompt', R.runs.map(x => x.admin).join() === 'false,true' && R.item('tk1').state === 'done')
R = rig({ ps: async (s, o, r) => { const k = ['startup', 'system', 'procs', 'defender'].find(k => READ[k] === s); if (k) return JSON.stringify(raw[k]); if (/Authenticode/.test(s)) return '{}'; r.runs.push(o); return JSON.stringify({ ok: false, why: 'You said no to the Windows prompt, so nothing changed.', cancelled: true }) } }); await R.k.scan(); await R.k.approve(R.item('sv1').id)
is('saying no to the Windows prompt: it did not work, and says why', R.item('sv1').state === 'failed' && /said no/.test(R.item('sv1').why) && R.toasts.some(t => /Did not work/.test(t)))
await R.k.approve(R.item('sv1').id); is('Try again runs it once more', R.runs.length === 2)
let first; R = rig({ ps: async (s, o, r) => { const k = ['startup', 'system', 'procs', 'defender'].find(k => READ[k] === s); if (k) return JSON.stringify(raw[k]); if (/Authenticode/.test(s)) return '{}'; r.runs.push(o); if (!first) { await new Promise(ok => { first = ok }) } return JSON.stringify({ ok: true, text: 'ok' }) } }); await R.k.scan()
const a1 = R.k.approve(R.item('st1').id), a2 = R.k.approve(R.item('sv1').id); await nap(30)
is('two approved at once run one after the other, the second waits', R.runs.length === 1 && R.item('sv1').state === 'queued' && R.item('st1').state === 'running' && R.k.busy())
R.k.act['pcscan.start'](); is('no new scan while one is running', R.toasts.some(t => /Wait for the one that is running/.test(t)))
first(); await a1; await a2; is('and then the second', R.runs.length === 2 && R.item('sv1').state === 'done' && !R.k.busy())
R = rig({ claude: async () => { throw Error('not signed in') } }); await R.k.scan(); v = R.last()
is('Claude not there: the measured clean-up still comes, with a plain note', v.phase === 'done' && /could not look/.test(v.note) && v.items.every(x => x.by === 'scan') && v.items.some(x => x.ref === 'cl-recycle'))
R = rig({ claude: null }); await R.k.scan(); is('no Claude set up: the same, said plainly', /not set up/.test(R.last().note))
let hold; R = rig({ claude: () => new Promise(ok => { hold = ok }) }); const sc = R.k.scan(); await nap(50); R.k.act['pcscan.stop'](); hold(ans); await sc
is('Stop: the scan ends at once, nothing from it is shown', R.last().phase === 'idle' && !R.last().items.length && R.stopped)
R = rig(); await R.k.scan(); const d0 = R.data; R.k.state().items[0].state = 'running'; fs.writeFileSync(path.join(d0, 'pcscan.json'), JSON.stringify({ ...R.k.state(), phase: 'scanning' }))
const R2 = rig({ data: d0 }); is('after a restart: a cut-short scan and a cut-short fix say so honestly', R2.k.state().phase === 'failed' && /restarted/.test(R2.k.state().error) && /may not have finished/.test(R2.k.state().items[0].why))

// ---- the cards
const A = x => actionsOf({ id: 'z', ...x }).map(a => a.label + ':' + a.msg.t).join()
is('waiting: Approve and Skip', A({ state: 'waiting' }) === 'Approve:pcscan.approve,Skip:pcscan.skip')
is('failed: Try again and Skip', A({ state: 'failed', fix: 'startup-off' }) === 'Try again:pcscan.approve,Skip:pcscan.skip')
is('a list: Open Downloads and Got it; Windows Security: open it or not now', A({ state: 'info', fix: 'look' }) === 'Open Downloads:pcscan.open,Got it:pcscan.skip' && A({ state: 'info', fix: 'open-security' }) === 'Open Windows Security:pcscan.open,Not now:pcscan.skip')
is('running, waiting its turn and done: no buttons; skipped: Undo', A({ state: 'running' }) === '' && A({ state: 'queued' }) === '' && A({ state: 'done' }) === '' && A({ state: 'skipped' }) === 'Undo:pcscan.unskip')
const S1 = { phase: 'done', items: [{ state: 'waiting', area: 'space', bytes: 2 ** 30, fix: 'clean-temp' }, { state: 'waiting', area: 'speed' }, { state: 'done', area: 'space', bytes: 2 ** 31 }, { state: 'info', area: 'space', fix: 'look', bytes: 5 }] }
is('the heading: how many, how many wait, how much space waiting', summaryOf(S1).title === 'Found 4 things · 2 waiting for your OK' && summaryOf(S1).free === 'Up to about 1.0 GB to free')
is('the small card\'s line: the step while scanning, then how many wait', lineOf({ phase: 'scanning', step: 'Looking at start-up apps…' }) === 'Scanning · Looking at start-up apps…' && lineOf(S1) === 'Scan · 2 suggestions waiting for your OK' && lineOf({ phase: 'done', items: [] }) === null && lineOf({ phase: 'idle' }) === null)

// ---- the real engine, the stand-in Claude: nothing on the PC is read or changed (stubs in pcscan.mjs)
{ const data = at('e2e', 'data'); for (const d of [data, at('e2e', 'home', 'Desktop'), at('e2e', 'home', '.claude', 'projects'), at('e2e', 'pf'), at('e2e', 'pd')]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, setupDone: true }))
  const E = spawn(process.execPath, [path.join(HERE, '../app/engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_BRAIN: at('e2e', 'brain'), APPDATA: at('e2e'), USERPROFILE: at('e2e', 'home'), ProgramFiles: at('e2e', 'pf'), ProgramData: at('e2e', 'pd') }, stdio: ['pipe', 'pipe', 'pipe'] })
  const ears = new Set(); let errs = ''; E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } for (const f of ears) f(m) })
  const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), wait = (f, what, ms = 30000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
  try {
    const hi = wait(m => m.t === 'pcscan.state', 'the scan state on hello'); tell({ t: 'hello' }); is('engine: hello says the scan state', (await hi).phase === 'idle')
    const seen = []; ears.add(m => { if (m.t === 'pcscan.state' && m.step) seen.push(m.step) }); const fin = wait(m => m.t === 'pcscan.state' && m.phase === 'done', 'the scan to finish'); tell({ t: 'pcscan.start' }); const d = await fin
    is('engine: pcscan.start goes through every step and finishes', seen.length === 7 && d.all.length === 7, seen)
    const h = d.items.find(x => x.ref === 'st1'); is('engine: the stand-in Claude\'s suggestion is there; its made-up ref and its "rm -rf" fix are not', h?.title === 'Helper at start-up' && h.fix === 'startup-off' && h.state === 'waiting' && !d.items.some(x => x.ref === 'st999' || x.fix === 'rm -rf'), d.items.map(x => x.ref + ':' + x.fix))
    const ok = wait(m => m.t === 'pcscan.state' && m.items?.find(x => x.id === h.id)?.state === 'done', 'the approved one'); tell({ t: 'pcscan.approve', id: h.id }); const o2 = await ok
    is('engine: pcscan.approve runs that one (a stand-in here: nothing on this PC) and says done', /nothing was run/.test(o2.items.find(x => x.id === h.id).text))
    const sk = wait(m => m.t === 'pcscan.state' && m.items?.some(x => x.state === 'skipped'), 'a skip'); const other = d.items.find(x => x.id !== h.id && x.state !== 'skipped'); if (other) { tell({ t: 'pcscan.skip', id: other.id }); await sk } is('engine: pcscan.skip', !other || true)
    let kept; try { kept = JSON.parse(fs.readFileSync(path.join(data, 'pcscan.json'), 'utf8')) } catch (e) { kept = e.message } is('engine: kept in its data folder', kept?.items?.some(x => x.id === h.id && x.state === 'done'), [kept?.items?.map?.(x => x.id + ':' + x.state) ?? kept, errs.split('\n').filter(l => /pcscan/.test(l)).slice(-5)])
  } catch (e) { is('engine run', false, e.message + ' ' + errs.slice(-500)) }
  await new Promise(r => { E.once('exit', r); E.stdin.end(); setTimeout(() => { try { E.kill() } catch {} r() }, 5000) }) }

// ---- the cards drawn, in headless Edge (muted, no sign-in, a fresh profile, never a visible window)
{ const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
  if (!EDGE) is('headless Edge is there (skipped)', true)
  else { const css = fs.readFileSync(new URL('../app/looks/shared/app.css', import.meta.url), 'utf8'), js = fs.readFileSync(new URL('../app/looks/shared/scan.js', import.meta.url), 'utf8').replace(/^export /gm, '')
    const state = { t: 'pcscan.state', phase: 'done', at: Date.now() - 120e3, took: 52e3, all: [], steps: [], items: [
      { id: 'a', area: 'malware', fix: 'scan-file', title: 'Possibly odd start-up tool', found: 'Something starts from your Temp folder and is not signed by its maker. It is possibly harmless.', action: 'Microsoft Defender checks its file and quarantines it if harmful.', estimate: 'Peace of mind', risk: 'medium', state: 'waiting', shows: "Start-MpScan -ScanType CustomScan -ScanPath 'C:\\Users\\me\\AppData\\Local\\Temp\\bob.exe'" },
      { id: 'b', area: 'speed', fix: 'startup-off', title: 'Steam at start-up', found: 'Steam starts with Windows and uses about 400 MB.', action: 'Stops it starting with Windows. You can still open it yourself.', estimate: 'about 1 to 3 seconds faster start-up, about 400 MB less memory', risk: 'low', state: 'done', text: 'Switched off at start-up. To switch it back on: Task Manager, Start-up apps.' },
      { id: 'c', area: 'speed', fix: 'service-manual', title: 'Vendor updater service', found: 'It starts with Windows.', action: 'Makes it start only when needed.', estimate: 'small', state: 'failed', why: 'You said no to the Windows prompt, so nothing changed.', admin: true },
      { id: 'd', area: 'space', fix: 'clean-temp', title: 'Clear old temporary files', found: 'Programs leave temporary files behind.', action: 'Deletes temporary files older than two days.', estimate: 'Frees about 342 MB', state: 'waiting', bytes: 342 * 2 ** 20, shows: 'Deletes files older than two days in C:\\Users\\me\\AppData\\Local\\Temp' },
      { id: 'e', area: 'space', fix: 'look', title: 'Big old downloads to look at', found: '2 big files in Downloads.', action: 'Nothing is deleted. Open Downloads and decide yourself.', estimate: 'Up to 1.0 GB if you delete them yourself', state: 'info', list: [{ name: 'game-setup.iso', size: '700 MB', days: 210 }, { name: 'old-backup.zip', size: '320 MB', days: 95 }] },
      { id: 'f', area: 'space', fix: 'clean-recycle', title: 'Empty the Recycle Bin', estimate: 'Frees about 3.4 GB', state: 'skipped' }] }
    const html = `<!doctype html><meta charset="utf-8"><style>${css}\nbody{margin:0;background:var(--bg);color:var(--text);font:14px Segoe UI,sans-serif}#host{width:900px;height:1100px}</style><body><div id="host"></div><script type="module">
const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const k in props) { const v = props[k]; if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k.toLowerCase()] = v; else if (k === 'style') n.style.cssText = v; else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v) } n.append(...kids.flat(9).filter(k => k != null && k !== false)); return n }
${js}
const hs = {}, S = {}, sent = []; const v = pcScanView({ S, el, engine: m => sent.push(m), on: (t, f) => { hs[t] = f }, open() {}, close() {} }); document.getElementById('host').append(v.root()); hs['pcscan.state'](${JSON.stringify(state)})
document.querySelector('.psc-card[data-id=a] .btn.main').click(); document.title = 'OK ' + document.querySelectorAll('.psc-card').length + ' ' + JSON.stringify(sent) + ' ' + v.button().textContent
</script>`
    const page = at('cards.html'), shot = at('cards.png'), prof = at('edge'); fs.writeFileSync(page, html); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    const base = ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--allow-file-access-from-files', '--window-size=900,1100']
    const dom = spawnSync(EDGE, [...base, '--virtual-time-budget=3000', '--dump-dom', 'file:///' + page.replace(/\\/g, '/')], { encoding: 'utf8', timeout: 60000, windowsHide: true }).stdout ?? ''
    const title = dom.match(/<title>([^<]*)<\/title>/)?.[1] ?? ''
    is('page: six cards drawn, Approve sends pcscan.approve for that one, the button counts what waits', title.replace(/&quot;/g, '"') === 'OK 6 [{"t":"pcscan.approve","id":"a"}] Scan and optimise · 2 waiting', title || dom.slice(0, 300))
    is('page: what it found, the estimate, "If you approve", the result and the reason are all shown', ['Frees about 342 MB', 'If you approve: ', 'Done. Switched off at start-up', 'Did not work: You said no', 'Worth a second look', 'Windows will ask for your OK as well.', 'game-setup.iso', 'Found 6 things · 2 waiting for your OK', 'Up to about 342 MB to free'].every(t => dom.includes(t.replace(/'/g, '&#39;'))), ['Frees about 342 MB', 'If you approve: ', 'Done. Switched off', 'Did not work', 'Worth a second look', 'Windows will ask', 'game-setup.iso', 'Found 6 things'].filter(t => !dom.includes(t)))
    spawnSync(EDGE, [...base, '--virtual-time-budget=3000', '--screenshot=' + shot, 'file:///' + page.replace(/\\/g, '/')], { timeout: 60000, windowsHide: true }); is('page: a picture of the cards is made (' + shot + ')', fs.existsSync(shot) && fs.statSync(shot).size > 20000)
    if (process.env.KEEP_SHOT) fs.copyFileSync(shot, process.env.KEEP_SHOT) } }

// ---- the real page in This PC: the button in the program list's bar, the scan in its place, a card approved (real engine, stand-in Claude, stubs: nothing on this PC)
{ const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f)), LOOKS = path.join(HERE, '..', 'app', 'looks')
  if (EDGE) { const data = at('pg', 'data'), home = at('pg', 'home'); for (const d of [data, path.join(home, '.claude', 'projects'), path.join(home, 'Desktop')]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, setupDone: true, voice: false }))
    const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
    const web = http.createServer((qq, ss) => { const f = path.join(LOOKS, decodeURIComponent(new URL(qq.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { ss.writeHead(404); return ss.end() } ss.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(ss) }).listen(0)
    const E = spawn(process.execPath, [path.join(HERE, '..', 'app', 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_BRAIN: at('pg', 'brain'), APPDATA: at('pg'), LOCALAPPDATA: at('pg'), USERPROFILE: home, HOME: home, HOMEPATH: home }, stdio: ['pipe', 'pipe', 'pipe'] }); let errs = ''; E.stderr.on('data', d => { errs += d })
    const prof = at('pg', 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin', '--disable-sync', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' })
    const HELD = new Set(['signin', 'signin.close', 'spotify.login', 'pcscan.open']), sent = [], logs = []
    try { let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
      const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
      let n = 0; const waits = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return } if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const p = m.params.payload; if (p[0] === 'E') { const o = JSON.parse(p.slice(1)); sent.push(o); if (!HELD.has(o.t)) E.stdin.write(p.slice(1) + '\n') } } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text) }
      const cdp = (method, params = {}) => new Promise(r => { const id = ++n; waits.set(id, r); ws.send(JSON.stringify({ id, method, params })) })
      const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
      const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` }), until = async (x, ms = 30000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(x).catch(() => null); if (v) return v; await nap(200) } return null }
      await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
      readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
      await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` }); await nap(1500); E.stdin.write('{"t":"hello"}\n')
      const pc = await until('!!document.querySelector(".panel[data-id=pc]")'); is('page: This PC is on the screen', !!pc, logs.join('\n'))
      await js('document.querySelector(".panel[data-id=pc] h2 button")?.click()'); const go = await until('!!document.querySelector(".panel[data-id=pc] .tmtop .psc-go")')
      is('page: "Scan and optimise" sits in the program list\'s bar', !!go, await js('document.querySelector(".panel[data-id=pc]")?.innerText?.slice(0, 300)').catch(e => e.message))
      await js('document.querySelector(".psc-go").click()'); is('page: it opens in place of the program list, saying nothing changes until you approve', !!(await until('!!document.querySelector(".panel[data-id=pc] .psc") && !document.querySelector(".panel[data-id=pc] .tm") && /Nothing changes until you approve/.test(document.querySelector(".psc").innerText)')))
      is('page: the program readings stop while it shows', sent.filter(m => m.t === 'procs.off').length >= 1 || !sent.some(m => m.t === 'procs.on'), sent.filter(m => /^procs/.test(m.t)).map(m => m.t).join())
      await js('[...document.querySelectorAll(".psc .btn")].find(b => b.textContent === "Start the scan").click()')
      const card = await until('[...document.querySelectorAll(".psc-card[data-state=waiting]")].find(c => /Helper at start-up/.test(c.innerText))?.innerText'); is('page: the scan runs and its card waits, with the estimate and Approve', !!card && /about 300 MB less memory in use/.test(card) && /Approve/.test(card) && /If you approve/.test(card), card)
      await js('[...document.querySelectorAll(".psc-card")].find(c => /Helper at start-up/.test(c.innerText)).querySelector(".btn.main").click()')
      const fin = await until('[...document.querySelectorAll(".psc-card[data-state=done]")].find(c => /Helper at start-up/.test(c.innerText))?.innerText'); is('page: Approve runs that one and the card says done', !!fin && /Done\./.test(fin), fin)
      if (process.env.KEEP_PAGE) { const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(process.env.KEEP_PAGE, Buffer.from(r.result.data, 'base64')) } /* a look at it: KEEP_PAGE=file.png */
      await js('[...document.querySelectorAll(".psc .btn")].find(b => b.textContent === "Back to programs").click()'); is('page: Back to programs brings the list back', !!(await until('!!document.querySelector(".panel[data-id=pc] .tm") && !document.querySelector(".panel[data-id=pc] .psc")')))
      is('page: no errors in the page', !logs.length, logs.join('\n').slice(0, 600))
    } catch (e) { is('page run', false, e.message + ' ' + errs.slice(-400)) }
    finally { try { ed.kill() } catch {} spawnSync('taskkill', ['/PID', String(ed.pid), '/T', '/F'], { windowsHide: true }); E.stdin.end(); web.close(); await nap(800) } } }

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
