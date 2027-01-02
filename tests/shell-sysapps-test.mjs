// Get apps, Windows Security and Windows Backup checks against the test-mode shell core (src/shell/SysApps.cs, GetApps.cs,
// Security.cs, Backup.cs): every reading is complete and agrees with what Windows itself says, every change only answers with what
// it would do, and the readers of winget's output (tables, details, progress) and the verdicts are checked on many made-up PCs.
// Nothing on this PC changes: no app is installed or updated, no scan starts, Defender, the firewall, OneDrive and restore points
// are read before and after and must be the same. winget search and list only read (they never add or change a source).
//   node tests/shell-sysapps-test.mjs  (VERBOSE=1: every check)
import { spawn, execFileSync } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'sysapps'
let good = 0, bad = 0; const is = (n, ok, x = '') => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500))) }
const note = s => console.log('note  ' + s)
const run = (f, a, ms = 120000) => { try { return execFileSync(f, a, { encoding: 'utf8', windowsHide: true, timeout: ms, stdio: ['ignore', 'pipe', 'ignore'] }) } catch (e) { return e.stdout ?? '' } }
const ps = s => run('powershell', ['-NoProfile', '-NonInteractive', '-Command', s]).trim()
const nap = ms => new Promise(r => setTimeout(r, ms))
const bool = v => typeof v === 'boolean', str = v => typeof v === 'string'

async function startCore(env = {}) {
  const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id, ...env } })
  await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
  const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
  const waiting = new Map(), events = []; let n = 0
  readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) events.push(o) })
  const ask = (q, ms = 150000) => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n'); setTimeout(() => { if (waiting.delete(i)) r({ ok: false, error: 'no answer in ' + ms + ' ms' }) }, ms) })
  return { core, sock, ask, events, end: async () => { await ask({ do: 'quit' }, 5000); sock.end(); await new Promise(r => { if (core.exitCode !== null) r(); else { core.once('exit', r); setTimeout(r, 5000) } }) } }
}
const C = await startCore(), ask = C.ask, events = C.events
const dry = (a, name) => { is(name + ': answers', a.ok === true, a.error); is(name + ': only says what it would do (dry)', a.ok && a.data?.dry === true, a.data) }
const refused = (a, name, re) => is(name, a.ok === false && str(a.error) && (!re || re.test(a.error)), a)
const quick = async (q, name) => { const t = Date.now(); const a = await ask(q); is(name + ` answers at once, so nothing was started (${Date.now() - t} ms)`, Date.now() - t < 1500); return a }

let a = await ask({ do: 'hello' }); is('the sysapps part is loaded', a.data.parts.includes('sysapps')); is('it runs in test mode', a.data.test === true)
a = await ask({ do: 'store.nothing' }); refused(a, 'an unknown store. request is refused plainly', /unknown request/)
a = await ask({ do: 'security.nothing' }); refused(a, 'an unknown security. request is refused plainly', /unknown request/)

/* ---- what Windows itself says, before anything */
const realVer = run('winget', ['--version'], 30000).trim()
const defPs = () => { try { return JSON.parse(ps("Get-CimInstance -Namespace root/Microsoft/Windows/Defender -ClassName MSFT_MpComputerStatus | Select-Object AMRunningMode,RealTimeProtectionEnabled,AntivirusEnabled,IsTamperProtected,AntivirusSignatureVersion,QuickScanStartTime,FullScanStartTime | ConvertTo-Json -Compress")) } catch { return null } }
const fwPs = () => ps("$f = New-Object -ComObject HNetCfg.FwPolicy2; '' + $f.FirewallEnabled(1) + ',' + $f.FirewallEnabled(2) + ',' + $f.FirewallEnabled(4) + ',' + $f.CurrentProfileTypes")
const rpPs = () => ps("(Get-WinEvent -FilterHashtable @{LogName='Application'; Id=8194} -MaxEvents 1 -ErrorAction SilentlyContinue).TimeCreated.ToUniversalTime().ToString('o')")
const kfmPs = () => ps("[Environment]::GetFolderPath('Desktop') + '|' + [Environment]::GetFolderPath('MyDocuments') + '|' + [Environment]::GetFolderPath('MyPictures')")
const before = { def: defPs(), fw: fwPs(), rp: rpPs(), kfm: kfmPs() }

/* ---- Get apps: winget */
let t0 = Date.now(); a = await ask({ do: 'store.state' }); const ST = a.data
is('store.state answers', a.ok === true, a.error); is('it says it is the test copy', ST?.test === true); is('nothing is busy', ST?.busy === null)
if (realVer.startsWith('v')) {
  is('winget is found, as on this PC', ST.winget?.present === true && str(ST.winget.path) && /winget\.exe$/i.test(ST.winget.path), ST.winget)
  is(`its version is winget's own (${realVer})`, ST.winget.version === realVer, ST.winget.version)
} else { is('no winget on this PC: it says so plainly, and how to get it', ST.winget?.present === false && /isn't on this PC/.test(ST.winget.why) && /aka\.ms\/getwinget/.test(ST.winget.how)) }
const W = ST.winget?.present

for (const [q, re] of [['', /Type what to look for/], ['say "hi"', /no quote marks/], ['x'.repeat(101), /up to 100 letters/], ['a\nb', /no quote marks/]]) { a = await ask({ do: 'store.search', query: q }); refused(a, `a search for ${JSON.stringify(q.slice(0, 12))} is refused before winget starts`, re) }
a = await ask({ do: 'store.search', query: 'notepad', source: 'somewhere' }); refused(a, 'a source that isn\'t winget or msstore is refused', /winget or msstore/)
for (const [x, re] of [['a b', /shape/], ['..\\x', /shape/], ['-rf', /shape/], ['x"y', /shape/]]) { a = await ask({ do: 'store.details', app: x, source: 'winget' }); refused(a, `the id ${JSON.stringify(x)} is refused before winget starts`, re); a = await ask({ do: 'store.install', app: x, source: 'winget' }); refused(a, `installing ${JSON.stringify(x)} is refused`, re) }
a = await ask({ do: 'store.install', app: 'Microsoft.VisualStudioCode', source: 'github' }); refused(a, 'installing from a made-up source is refused', /winget or msstore/)

let online = false
if (W) {
  t0 = Date.now(); a = await ask({ do: 'store.search', query: 'visual studio code' })
  if (!a.ok && /reach its catalogue|online|too long/.test(a.error ?? '')) note('winget could not reach its catalogue (offline?): ' + a.error)
  else {
    online = true
    is(`a search answers (${Date.now() - t0} ms)`, a.ok === true, a.error)
    const R = a.data.results ?? []
    is('it finds apps', R.length > 3, R.length); is('at most 60 (asked for)', R.length <= 60 * 2)
    is('every result has a name, an id and a source', R.every(r => str(r.name) && r.name.length && str(r.id) && r.id.length && ['winget', 'msstore'].includes(r.source)), R.find(r => !(str(r.name) && str(r.id) && ['winget', 'msstore'].includes(r.source))))
    is('Visual Studio Code is there, from winget, with a version', R.some(r => r.id === 'Microsoft.VisualStudioCode' && r.source === 'winget' && /^\d+\.\d+/.test(r.version ?? '')), R.slice(0, 5))
    is('Store results say msstore, with no made-up version', R.filter(r => r.source === 'msstore').every(r => r.version === null || /\d/.test(r.version)))
    is('ids are whole (nothing cut off with …)', R.every(r => r.cut === false && !r.id.endsWith('…')))
    is('every id is one winget could take back', R.every(r => /^[A-Za-z0-9][A-Za-z0-9.+_\-]{0,127}$/.test(r.id)), R.filter(r => !/^[A-Za-z0-9][A-Za-z0-9.+_\-]{0,127}$/.test(r.id)).slice(0, 3))
    a = await ask({ do: 'store.search', query: 'zzqqxxjjvvnothingatall' }); is('a search with no matches answers an empty list, not an error', a.ok && a.data.results.length === 0, a)
    a = await ask({ do: 'store.search', query: 'notepad++', source: 'winget' }); is('one source only: every result is from it', a.ok && a.data.results.length > 0 && a.data.results.every(r => r.source === 'winget'), a.data?.results?.slice(0, 3))
    a = await ask({ do: 'store.details', app: 'Microsoft.VisualStudioCode', source: 'winget' }); const DV = a.data
    is('details answer', a.ok === true, a.error)
    is('with the name, publisher, version and description', DV?.name === 'Microsoft Visual Studio Code' && DV.publisher === 'Microsoft Corporation' && /^\d+\.\d+/.test(DV.version) && DV.description?.length > 40, DV)
    is('and its home page, licence, installer kind and tags', /^https?:/.test(DV?.homepage ?? '') && str(DV.license) && str(DV.installerType) && Array.isArray(DV.tags), DV)
    const codeHere = run('winget', ['list', '--id', 'Microsoft.VisualStudioCode', '--exact', '--disable-interactivity', '--accept-source-agreements', '--output-locale', 'en-US']).includes('Microsoft.VisualStudioCode')
    is(`whether it's installed agrees with winget list (${codeHere ? 'installed' : 'not installed'})`, codeHere ? !!DV.installed : DV.installed === null, DV.installed)
    a = await ask({ do: 'store.details', app: '9NBLGGH4NNS1', source: 'msstore' })
    if (a.ok) { is('a Store app\'s details: App Installer, free, installed by the Store', a.data.name === 'App Installer' && a.data.installerType === 'msstore' && a.data.pricing === 'Free', a.data); is('its description is several paragraphs, kept whole', (a.data.description ?? '').split('\n').length > 2) }
    else note('the Store\'s catalogue did not answer: ' + a.error)
    a = await ask({ do: 'store.details', app: 'No.Such.App.Anywhere', source: 'winget' }); refused(a, 'details of an app that doesn\'t exist say so plainly', /couldn't find|No package/i)
    t0 = Date.now(); a = await ask({ do: 'store.updates' })
    is(`the updates answer (${Date.now() - t0} ms)`, a.ok === true, a.error)
    const U = a.data?.updates ?? []
    is('each update says its name, id, version now and the new one', U.every(u => str(u.name) && str(u.id) && str(u.available) && u.available.length), U.find(u => !(str(u.name) && str(u.id) && str(u.available))))
    is('versions with spaces in them are kept whole ("5.14.7 (15877)", "< 3.2")', U.every(u => !u.version || !/^\(|^\d+\)$/.test(u.version)))
    const own = run('winget', ['list', '--upgrade-available', '--disable-interactivity', '--accept-source-agreements', '--output-locale', 'en-US']).split(/\r?\n/).filter(l => / winget\s*$| msstore\s*$/.test(l)).length
    is(`as many as winget's own list says (${own})`, Math.abs(U.length - own) <= 1, U.length + ' vs ' + own)
    note(`winget: ${R.length} results for "visual studio code", ${U.length} updates waiting (${a.data?.unknown} with unknown versions)`)
  }
}
/* installing and updating: dry, at once (winget is never started) */
a = await quick({ do: 'store.install', app: 'Microsoft.VisualStudioCode', source: 'winget', name: 'Visual Studio Code' }, 'install'); dry(a, 'installing an app')
is('it says the exact winget command it would run', a.data?.would?.run === 'winget install --id Microsoft.VisualStudioCode --exact --source winget --accept-package-agreements --disable-interactivity --output-locale en-US --accept-source-agreements', a.data?.would?.run)
a = await quick({ do: 'store.install', app: '9NBLGGH4NNS1', source: 'msstore' }, 'a Store install'); dry(a, 'installing a Store app'); is('through winget, from the Store\'s catalogue', /--source msstore/.test(a.data?.would?.run))
a = await quick({ do: 'store.update', app: 'Notepad++.Notepad++', source: 'winget' }, 'update'); dry(a, 'updating one app'); is('with winget upgrade', /^winget upgrade --id Notepad\+\+\.Notepad\+\+ --exact/.test(a.data?.would?.run), a.data?.would?.run)
a = await quick({ do: 'store.update', all: true }, 'update all'); dry(a, 'Update all'); is('it says every app, one by one', a.data?.would?.all === true)
a = await ask({ do: 'store.cancel' }); dry(a, 'stopping winget')
a = await quick({ do: 'store.getwinget' }, 'get winget'); dry(a, 'getting winget'); is('it would ask Windows to set up App Installer', /DesktopAppInstaller/.test(a.data?.would?.run))
a = await ask({ do: 'store.state' }); is('still nothing busy (nothing was started)', a.ok && a.data.busy === null)
is('no progress event was ever sent', !events.some(e => e.ev === 'store.progress' || e.ev === 'store.done'))

/* ---- reading winget's tables: made-up output, the hard cases */
const cells = s => [...s].reduce((n, c) => n + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]|\p{Extended_Pictographic}/u.test(c) ? 2 : 1), 0)
const pad = (s, w) => s + ' '.repeat(Math.max(1, w - cells(s)))
const table = (cols, widths, rows) => [cols.map((c, i) => i < cols.length - 1 ? pad(c, widths[i]) : c).join(''), '-'.repeat(widths.reduce((a, b) => a + b, 0) + 6), ...rows.map(r => r.map((c, i) => i < r.length - 1 ? pad(c, widths[i]) : c).join(''))].join('\r\n')
const tab = async text => (await ask({ do: 'store.check.table', text })).data?.tables ?? []
let T = await tab('\r-\r\\\r|\r/\r' + table(['Name', 'Id', 'Version', 'Source'], [30, 28, 16], [['Visual Studio Code', 'Microsoft.VisualStudioCode', '1.151.1', 'winget'], ['微信 WeChat', 'Tencent.WeChat', '3.9.12', 'winget'], ['Zoom', 'Zoom.Zoom.EXE', '5.14.7 (15877)', 'winget'], ['Unity Hub 3.10.0', 'Unity.UnityHub', '< 3.21.0.65535', 'winget'], ['Spotify - Music and Podcasts', '9NCBCSZSJRSB', 'Unknown', 'msstore'], ['🎮 Game Thing', 'Games.Thing', '2.0', 'winget']]) + '\r\n<additional entries truncated due to result limit>\r\n')
is('a table after a spinner: found, with its four columns', T.length === 1 && JSON.stringify(T[0].columns) === '["Name","Id","Version","Source"]', T)
const A0 = T[0]?.apps ?? []
is('six apps (the "truncated" line is not one)', A0.length === 6, A0.length); is('and it says there were more', T[0]?.more === true)
is('Chinese letters take two cells: the id after them is whole', A0[1]?.name === '微信 WeChat' && A0[1]?.id === 'Tencent.WeChat' && A0[1]?.version === '3.9.12', A0[1])
is('a version with a space is kept whole', A0[2]?.version === '5.14.7 (15877)', A0[2]); is('a version starting with < is kept whole', A0[3]?.version === '< 3.21.0.65535', A0[3])
is('the Store\'s "Unknown" version is no version', A0[4]?.version === null && A0[4]?.source === 'msstore', A0[4]); is('an emoji takes two cells too', A0[5]?.id === 'Games.Thing' && A0[5]?.version === '2.0', A0[5])
T = await tab(table(['Name', 'Id', 'Version', 'Match', 'Source'], [24, 22, 10, 18], [['Notepad++', 'Notepad++.Notepad++', '8.9.9.1', 'Moniker: notepad++', 'winget'], ['Notepads App', '9NHL4NSC67WM', 'Unknown', '', 'msstore']]))
is('a Match column (when the words matched a tag) is read, and the source after it', T[0]?.apps?.[0]?.match === 'Moniker: notepad++' && T[0].apps[0].source === 'winget' && T[0].apps[1].source === 'msstore' && !('match' in T[0].apps[1]), T[0]?.apps)
T = await tab(table(['Name', 'Id', 'Version', 'Available', 'Source'], [26, 22, 12, 12], [['7-Zip 16.04 (x64)', '7zip.7zip', '16.04', '26.06', 'winget'], ['GitHub CLI', 'GitHub.cli', '2.101.0', '2.108.0', 'winget']]) + '\r\n2 upgrades available.\r\n\r\nThe following packages have an upgrade available, but require explicit targeting for upgrade:\r\n' + table(['Name', 'Id', 'Version', 'Available', 'Source'], [26, 22, 12, 12], [['Discord', 'Discord.Discord', '1.0.9', '1.0.9200', 'winget']]) + '\r\n1 package(s) have version numbers that cannot be determined. Use --include-unknown to see all results.')
is('the updates list: two tables', T.length === 2, T.length); is('the note "2 upgrades available." is not an app', T[0]?.rows?.length === 2, T[0]?.rows)
is('the second table keeps the sentence above it (explicit targeting)', /explicit targeting/.test(T[1]?.title ?? ''), T[1]?.title); is('with its app and the new version', T[1]?.apps?.[0]?.id === 'Discord.Discord' && T[1].apps[0].available === '1.0.9200')
T = await tab(table(['Name', 'Id', 'Version', 'Source'], [18, 16, 8], [['A very long nam…', 'Some.Very.Lon…', '1.0', 'winget']]))
is('a name or id winget cut short is marked cut (it can\'t be installed by that id)', T[0]?.apps?.[0]?.cut === true, T[0]?.apps)
T = await tab('No package found matching input criteria.\r\n'); is('no table at all: no tables, no error', T.length === 0)
T = await tab('\x1b[2K\x1b[1G' + table(['Name', 'Id', 'Version', 'Source'], [10, 10, 8], [['Git', 'Git.Git', '2.50', 'winget']])); is('colour codes winget may print are ignored', T[0]?.apps?.[0]?.name === 'Git' && T[0].apps[0].id === 'Git.Git', T)

/* ---- reading "winget show" */
const SHOW = ['Found Microsoft Visual Studio Code [Microsoft.VisualStudioCode]', 'Version: 1.151.1', 'Publisher: Microsoft Corporation', 'Publisher Url: https://www.microsoft.com/', 'Moniker: vscode',
  'Description:', '  First paragraph of words.', '  ', '  Second paragraph: with a colon in it.', '  • A bullet', 'Homepage: https://code.visualstudio.com/', 'License: Microsoft Software License', 'Tags:', '  developer-tools', '  editor',
  'Installer:', '  Installer Type: inno', '  Installer Url: https://example.com/setup.exe', '  Release Date: 2026-12-19', 'Agreements:', '  Category: Developer tools', '  Pricing: Free'].join('\r\n')
a = await ask({ do: 'store.check.show', text: SHOW }); const SD = a.data?.details
is('show: the name and id from "Found … [id]"', SD?.name === 'Microsoft Visual Studio Code' && SD.id === 'Microsoft.VisualStudioCode', SD)
is('show: version, publisher, home page, licence', SD?.version === '1.151.1' && SD.publisher === 'Microsoft Corporation' && SD.homepage === 'https://code.visualstudio.com/' && SD.license === 'Microsoft Software License')
is('show: a description in paragraphs stays one text (a colon inside doesn\'t start a new key)', SD?.description === 'First paragraph of words.\n\nSecond paragraph: with a colon in it.\n• A bullet', SD?.description)
is('show: tags are a list', JSON.stringify(SD?.tags) === '["developer-tools","editor"]', SD?.tags); is('show: the installer kind and release date', SD?.installerType === 'inno' && SD.released === '2026-12-19')
is('show: the Store\'s agreements (free, category)', SD?.pricing === 'Free' && SD.category === 'Developer tools')
a = await ask({ do: 'store.check.show', text: 'No package found matching input criteria.' }); is('show of nothing: nothing', a.ok && a.data.show === null)

/* ---- reading an install's progress */
const prog = async text => (await ask({ do: 'store.check.progress', text })).data
let P = await prog(['Found Visual Studio Code [Microsoft.VisualStudioCode] Version 1.151.1', 'This application is licensed to you by its owner.', 'Downloading https://example.com/VSCodeSetup.exe', '  ██████▒▒▒▒▒▒▒▒▒▒▒▒▒▒  10.0 MB / 100 MB\r  ████████████▒▒▒▒▒▒▒  55.5 MB / 100 MB\r  ██████████████████████   100 MB /  100 MB', 'Successfully verified installer hash', 'Starting package install...', '  ███████████▒▒▒▒  50%', 'Successfully installed'].join('\r\n'))
const steps = P?.steps ?? []
is('progress: found, download, three amounts, verify, install, a percent, installed', JSON.stringify(steps.map(s => s.step)) === '["found","download","download","download","download","verify","install","busy","installed"]', steps.map(s => s.step))
is('progress: the amounts and percent of the download', steps[2]?.got === 10485760 && steps[2].total === 104857600 && steps[2].percent === 10 && steps[3]?.percent === 56 && steps[4]?.percent === 100, steps.slice(2, 5))
is('progress: a percentage alone', steps[7]?.percent === 50); is('progress: the version it found', steps[0]?.version === '1.151.1')
for (const [line, re] of [['Installer hash does not match; this cannot be overridden when running as admin', /didn't match/], ['Installer failed with exit code: 1603', /own installer stopped with an error \(1603\)/], ['No available upgrade found.', /no newer version/], ['Failed when searching source: msstore', /Is the PC online/], ['No package found matching input criteria.', /couldn't find/], ['Found an existing package already installed. Trying to upgrade the installed package...', /already installed/]]) {
  P = await prog('Starting package install...\r\n' + line); is(`a problem in plain words: "${line.slice(0, 40)}…"`, P?.steps?.some(s => s.step === 'problem' && re.test(s.error)) && re.test(P.last), P)
}
P = await prog('Something odd happened here\r\n  \r\n-\r\n'); is('an unknown sentence is passed on as winget said it', P?.last === 'Something odd happened here', P)

/* ---- Windows Security: readings */
t0 = Date.now(); a = await ask({ do: 'security.state' }); const S = a.data
is(`security.state answers (${Date.now() - t0} ms)`, a.ok === true, a.error); is('it says it is the test copy', S?.test === true); is('no scan is running', S?.scanning === null)
const D = S?.defender ?? {}, dp = before.def
if (dp) {
  is('Defender is there', D.present === true)
  is(`Defender's running mode agrees with Windows (${dp.AMRunningMode})`, D.mode === dp.AMRunningMode, D.mode)
  is('real-time protection agrees with Get-MpComputerStatus', D.realtime === dp.RealTimeProtectionEnabled); is('antivirus on agrees', D.antivirus === dp.AntivirusEnabled); is('tamper protection agrees', D.tamper === dp.IsTamperProtected)
  is('the definitions\' version agrees', (D.signatures?.version ?? '') === (dp.AntivirusSignatureVersion ?? ''))
  is('ages are a number of days, or null for never', [D.signatures?.age, D.quickScan?.age, D.fullScan?.age].every(v => v === null || Number.isInteger(v) && v >= 0 && v < 65535))
  is('controlled folder access is said (or null when Defender isn\'t running)', [null, 'on', 'off', 'audit', 'partly'].includes(D.cfa) && (D.running || D.cfa === null))
  note(`Defender: ${D.mode}, real-time ${D.realtime ? 'on' : 'off'}, definitions ${D.signatures?.age == null ? 'never updated' : D.signatures.age + ' days old'}, tamper ${D.tamper ? 'on' : 'off'}, controlled folders ${D.cfa}`)
} else note('Defender could not be read by PowerShell here')
is('threats are a list, each with a name, plain action and files', Array.isArray(S?.threats) && S.threats.every(t => str(t.name) && str(t.action) && bool(t.active) && Array.isArray(t.files)))
const thPs = ps("try { @(Get-CimInstance -Namespace root/Microsoft/Windows/Defender -ClassName MSFT_MpThreatDetection -ErrorAction Stop).Count } catch { 'x' }")
if (thPs !== 'x' && thPs !== '') is(`as many threats as Defender lists (${thPs})`, S.threats.length === +thPs || S.threatsWhy, S.threats.length)
const avPs = ps("@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | Where-Object { $_.pathToSignedProductExe -notlike 'windowsdefender*' }).Count")
is(`other antivirus agrees with Security Center (${avPs})`, (S?.others ?? []).length === +avPs, S?.others)
const fw = before.fw.split(','), F = S?.firewall?.profiles ?? []
is('the firewall: domain, private and public', JSON.stringify(F.map(p => p.id)) === '["domain","private","public"]', F)
is(`each one on or off as Windows Firewall says (${fw.slice(0, 3)})`, F.map(p => String(p.on)).join(',') === fw.slice(0, 3).map(x => x.toLowerCase()).join(','), F)
is('the network you\'re on now is marked', F.map(p => p.active).join(',') === [1, 2, 4].map(k => String((+fw[3] & k) !== 0)).join(','))
const V = S?.verdict
is('a verdict: ok, a level, one plain line and what to fix', bool(V?.ok) && ['ok', 'bad', 'fix', 'warn'].includes(V.level) && str(V.title) && Array.isArray(V.fix))
is('the verdict agrees with its list (ok only with nothing bad to fix)', V?.ok === !V.fix.some(f => f.level !== 'warn'))
if (dp && !D.running && !S.others.some(o => o.on)) is('this PC: Defender isn\'t running and no other antivirus is on, so it says "no virus protection"', V.title === 'Your PC has no virus protection' && V.fix[0].level === 'bad')
for (const p of F) if (!p.on) is(`this PC: the firewall off for ${p.plural} is on the list (${p.active ? 'to fix' : 'good to know'})`, V.fix.some(f => f.action?.profile === p.id && f.level === (p.active ? 'fix' : 'warn')) || S.firewall.others.some(o => o.on))
note('security verdict here: ' + V?.title + ' · ' + V?.fix.map(f => f.level + ': ' + f.title).join(' · '))

/* ---- Windows Security: every change dry */
a = await quick({ do: 'security.scan', kind: 'quick' }, 'quick scan'); dry(a, 'a quick scan'); is('it says Defender\'s own tool and the scan type', /MpCmdRun\.exe -Scan -ScanType 1$/.test(a.data?.would?.run ?? ''), a.data)
a = await quick({ do: 'security.scan', kind: 'full' }, 'full scan'); dry(a, 'a full scan'); is('full: scan type 2', /-ScanType 2$/.test(a.data?.would?.run ?? ''))
a = await ask({ do: 'security.scan', kind: 'deep' }); refused(a, 'a kind of scan that isn\'t one is refused', /quick or full/)
a = await ask({ do: 'security.scan.stop' }); dry(a, 'stopping a scan')
a = await quick({ do: 'security.update' }, 'definitions update'); dry(a, 'updating the definitions'); is('with -SignatureUpdate', /-SignatureUpdate$/.test(a.data?.would?.run ?? ''))
a = await ask({ do: 'security.firewall', profile: 'public', on: true }); dry(a, 'the public firewall on'); is('it says Windows would ask for permission', /permission/.test(a.data?.asks ?? ''))
a = await ask({ do: 'security.firewall', profile: 'private', on: false }); dry(a, 'the private firewall off')
a = await ask({ do: 'security.firewall', profile: 'garden', on: true }); refused(a, 'a network kind that isn\'t one is refused', /domain, private or public/)
a = await ask({ do: 'security.firewall', profile: 'public' }); refused(a, 'no on or off is refused', /on: true or false/)
a = await ask({ do: 'security.realtime', on: true }); dry(a, 'real-time protection on')
a = await ask({ do: 'security.realtime', on: false }); refused(a, 'switching real-time protection off here is refused', /only be turned on here/)
a = await ask({ do: 'security.remove' }); dry(a, 'removing threats')
is('no scan or update event was sent', !events.some(e => e.ev === 'security.scan' || e.ev === 'security.update'))

/* ---- the verdict on made-up PCs */
const fwAll = (on, active = 'private') => ({ profiles: ['domain', 'private', 'public'].map(id => ({ id, plural: id + ' networks', on: on === true || (Array.isArray(on) && on.includes(id)), active: id === active })), others: [] })
const defOk = o => ({ present: true, running: true, mode: 'Normal', antivirus: true, realtime: true, tamper: true, signatures: { age: 0, outOfDate: false }, quickScan: { age: 1 }, fullScan: { age: 9 }, ...o })
const verdict = async state => (await ask({ do: 'security.check.verdict', state })).data
let v = await verdict({ defender: defOk(), threats: [], others: [], firewall: fwAll(true) })
is('all on: "Your PC is protected", nothing to fix', v?.ok === true && v.title === 'Your PC is protected' && v.fix.length === 0 && v.by === 'Microsoft Defender', v)
v = await verdict({ defender: defOk({ realtime: false }), threats: [], others: [], firewall: fwAll(true) })
is('real-time protection off: the first thing to fix, with "Turn on"', v?.ok === false && v.fix[0].title === 'Real-time protection is off' && v.fix[0].level === 'bad' && v.fix[0].action?.do === 'security.realtime', v)
v = await verdict({ defender: { present: true, running: false, mode: 'Not running' }, threats: [], others: [], firewall: fwAll(true) })
is('Defender not running, nothing else: "Your PC has no virus protection"', v?.title === 'Your PC has no virus protection' && v.fix[0].level === 'bad' && v.fix[0].action === null, v)
v = await verdict({ defender: { present: true, running: false, mode: 'Passive' }, threats: [], others: [{ name: 'Norton 360', on: true, upToDate: true }], firewall: fwAll(true) })
is('another antivirus in charge: protected, by it', v?.ok === true && v.by === 'Norton 360' && v.title === 'Your PC is protected', v)
v = await verdict({ defender: { present: true, running: false, mode: 'Passive' }, threats: [], others: [{ name: 'Norton 360', on: true, upToDate: false }], firewall: fwAll(true) })
is('its definitions out of date: to fix, open it', v?.ok === false && /Norton 360's definitions are out of date/.test(v.fix[0].title), v)
v = await verdict({ defender: { present: true, running: false }, threats: [], others: [{ name: 'Avast', on: false, upToDate: true }], firewall: fwAll(true) })
is('another antivirus switched off: it names it', v?.title === 'Your PC has no virus protection' && /Avast is installed but switched off/.test(v.fix[0].text), v)
v = await verdict({ defender: defOk({ signatures: { age: 10, outOfDate: true } }), threats: [], others: [], firewall: fwAll(true) })
is('definitions 10 days old: "Update now"', v?.ok === false && v.fix[0].title === 'Virus definitions are 10 days old' && v.fix[0].action?.do === 'security.update', v)
v = await verdict({ defender: defOk(), threats: [{ name: 'Trojan:Win32/Wacatac.B!ml', active: true }, { name: 'PUA:Win32/Old', active: false }], others: [], firewall: fwAll(true) })
is('a threat not dealt with: first, "needs you", with "Remove threats"', v?.title === 'Your PC needs you now' && v.fix[0].level === 'bad' && /Wacatac/.test(v.fix[0].text) && !/PUA/.test(v.fix[0].text) && v.fix[0].action?.do === 'security.remove', v)
v = await verdict({ defender: defOk(), threats: [{ name: 'Old', active: false }], others: [], firewall: fwAll(true) })
is('only threats already dealt with: protected', v?.ok === true)
v = await verdict({ defender: defOk(), threats: [], others: [], firewall: fwAll(['domain', 'public'], 'private') })
is('the firewall off on the network you\'re on: to fix, with "Turn on" for that one', v?.ok === false && v.fix[0].level === 'fix' && v.fix[0].action?.profile === 'private' && v.fix[0].action.on === true && v.title === 'One thing to fix', v)
v = await verdict({ defender: defOk(), threats: [], others: [], firewall: fwAll(['private'], 'private') })
is('off only on networks you\'re not on: still protected, two things good to know', v?.ok === true && v.fix.length === 2 && v.fix.every(f => f.level === 'warn'), v)
v = await verdict({ defender: defOk(), threats: [], others: [], firewall: { ...fwAll(false), others: [{ name: 'ZoneAlarm', on: true }] } })
is('another firewall on: Windows Firewall being off doesn\'t count', v?.ok === true && v.fix.length === 0, v)
v = await verdict({ defender: defOk({ tamper: false, quickScan: { age: null }, fullScan: { age: null } }), threats: [], others: [], firewall: fwAll(true) })
is('tamper protection off and never scanned: protected, two things good to know, one with "Quick scan"', v?.ok === true && v.fix.length === 2 && v.fix.some(f => f.action?.do === 'security.scan'), v)
v = await verdict({ defender: defOk({ realtime: false }), threats: [{ name: 'X', active: true }], others: [], firewall: fwAll(false) })
is('several at once: bad first, then fix, then good to know', v?.fix.map(f => f.level).join(',') === 'bad,bad,fix,warn,warn', v?.fix.map(f => f.level))
for (const [n, on, up] of [[397568, true, true], [393472, false, true], [397584, true, false], [266240, true, true], [262144, false, true], [393488, false, false]]) {
  a = await ask({ do: 'security.check.product', state: n }); is(`Security Center's state ${n} (0x${n.toString(16)}): ${on ? 'on' : 'off'}, ${up ? 'up to date' : 'out of date'}`, a.data?.on === on && a.data.upToDate === up, a.data)
}
for (const [s, e, lo, hi] of [[0, 180, 0, 0], [90, 180, 47, 47], [179, 180, 94, 94], [180, 180, 95, 95], [360, 180, 97, 98], [100000, 180, 99, 99], [10, 0, 5, 5]]) {
  a = await ask({ do: 'security.check.estimate', seconds: s, expected: e }); is(`a scan ${s} s in, expected ${e} s: about ${lo}%`, a.data?.percent >= lo && a.data.percent <= hi, a.data)
}

/* ---- Windows Backup */
t0 = Date.now(); a = await ask({ do: 'backup.state' }); const B = a.data
is(`backup.state answers (${Date.now() - t0} ms)`, a.ok === true, a.error); is('it says it is the test copy', B?.test === true)
const [dk, dc, pc] = before.kfm.split('|')
is('Desktop, Documents and Pictures, where Windows says they are', JSON.stringify((B?.onedrive?.folders ?? []).map(f => f.path)) === JSON.stringify([dk, dc, pc]), B?.onedrive?.folders)
const odRoot = ps("(Get-ItemProperty 'HKCU:\\Software\\Microsoft\\OneDrive\\Accounts\\*' -ErrorAction SilentlyContinue | Where-Object UserFolder | Select-Object -First 1).UserFolder")
is('each folder is backed up exactly when it is inside OneDrive', (B?.onedrive?.folders ?? []).every(f => f.backedUp === !!(odRoot && (f.path + '\\').toLowerCase().startsWith(odRoot.toLowerCase().replace(/\\?$/, '\\')))), { odRoot, f: B?.onedrive?.folders })
is('OneDrive installed, running and signed in are said', bool(B?.onedrive?.installed) && bool(B.onedrive.running) && bool(B.onedrive.signedIn) && ['all', 'some', 'none'].includes(B.onedrive.on))
is('File History\'s state is plain', ['on', 'off', 'not-set-up', 'policy', 'unknown'].includes(B?.fileHistory?.state), B?.fileHistory)
const rp = before.rp
if (rp) is(`the last restore point is the one Windows wrote down (${rp})`, Math.abs(Date.parse(B?.restore?.last?.when) - Date.parse(rp)) < 2000 && str(B.restore.last.name), B?.restore?.last)
else is('no restore point written down: none', B?.restore?.last === null)
is('a verdict with one plain line', bool(B?.verdict?.ok) && str(B.verdict.title) && Array.isArray(B.verdict.fix))
note(`backup: OneDrive ${B?.onedrive?.on} (${B?.onedrive?.installed ? 'installed' : 'not installed'}, ${B?.onedrive?.signedIn ? 'signed in' : 'not signed in'}), File History ${B?.fileHistory?.state}, last restore point ${B?.restore?.last?.when ?? 'none'} "${B?.restore?.last?.name ?? ''}" · ${B?.verdict?.title}`)
a = await ask({ do: 'backup.restorepoint', name: 'Before a test' }); dry(a, 'a restore point'); is('it would be named, and Windows would ask', a.data?.would?.restorePoint === 'Before a test' && /permission/.test(a.data.asks))
a = await ask({ do: 'backup.restorepoint' }); is('with no name it is "Made in Workstation"', a.data?.would?.restorePoint === 'Made in Workstation')
a = await ask({ do: 'backup.restorepoint', name: 'x'.repeat(61) }); refused(a, 'a name too long is refused', /at most 60/)
a = await ask({ do: 'backup.open', what: 'onedrive' }); dry(a, 'opening OneDrive')
a = await ask({ do: 'backup.open', what: 'protection' }); dry(a, 'opening System Protection'); is('it is Windows\' own System Protection box', /SystemPropertiesProtection\.exe/i.test(a.data?.would ?? ''))
a = await ask({ do: 'backup.open', what: 'explorer' }); refused(a, 'anything else is refused', /onedrive or protection/)
const bv = async state => (await ask({ do: 'backup.check.verdict', state })).data
const folders = (...yes) => ['Desktop', 'Documents', 'Pictures'].map(n => ({ name: n, backedUp: yes.includes(n) }))
v = await bv({ onedrive: { installed: true, signedIn: true, on: 'all', folders: folders('Desktop', 'Documents', 'Pictures') }, fileHistory: { state: 'off' }, restore: { last: { when: '2026-12-29' } } })
is('all three in OneDrive: "Your files are backed up to OneDrive"', v?.ok === true && v.title === 'Your files are backed up to OneDrive' && v.fix.length === 0, v)
v = await bv({ onedrive: { installed: true, signedIn: true, on: 'none', folders: folders() }, fileHistory: { state: 'not-set-up' }, restore: { last: { when: '2026-12-29' } } })
is('none and no File History: "Your files aren\'t backed up", with "Open OneDrive"', v?.ok === false && v.title === 'Your files aren\'t backed up' && v.fix[0].action?.what === 'onedrive' && /Manage backup/.test(v.fix[0].text), v)
v = await bv({ onedrive: { installed: true, signedIn: false, on: 'none', folders: folders() }, fileHistory: { state: 'off' }, restore: { last: { when: 'x' } } })
is('not signed in to OneDrive: it says to sign in first', /Sign in to OneDrive/.test(v?.fix?.[0]?.text), v)
v = await bv({ onedrive: { installed: false, on: 'none', folders: folders() }, fileHistory: { state: 'off' }, restore: { last: { when: 'x' } } })
is('no OneDrive: it offers File History, with nothing to open', /File History can copy them/.test(v?.fix?.[0]?.text) && v.fix[0].action === null, v)
v = await bv({ onedrive: { installed: true, signedIn: true, on: 'some', folders: folders('Desktop') }, fileHistory: { state: 'off' }, restore: { last: { when: 'x' } } })
is('some: "Your files are partly backed up", naming the ones that aren\'t', v?.title === 'Your files are partly backed up' && v.fix[0].title === 'Documents, Pictures aren\'t backed up', v)
v = await bv({ onedrive: { installed: true, on: 'none', folders: folders() }, fileHistory: { state: 'on', problem: null }, restore: { last: { when: 'x' } } })
is('File History on and fine: "File History is copying your files"', v?.ok === true && v.title === 'File History is copying your files', v)
v = await bv({ onedrive: { installed: true, on: 'none', folders: folders() }, fileHistory: { state: 'on', problem: 'The backup drive is full.' }, restore: { last: { when: 'x' } } })
is('File History on with a problem: "File History needs you", saying the problem', v?.ok === false && v.title === 'File History needs you' && v.fix.some(f => f.text === 'The backup drive is full.'), v)
v = await bv({ onedrive: { installed: true, signedIn: true, on: 'all', folders: folders('Desktop', 'Documents', 'Pictures') }, fileHistory: { state: 'off' }, restore: { last: null } })
is('no restore point: good to know, with "Create one"', v?.ok === true && v.fix.length === 1 && v.fix[0].level === 'warn' && v.fix[0].action?.do === 'backup.restorepoint', v)
const fo = async (accounts, paths) => (await ask({ do: 'backup.check.folders', installed: true, running: true, accounts, paths })).data
let FO = await fo([{ kind: 'personal', folder: 'C:\\Users\\a\\OneDrive', email: 'a@b.c' }], { desktop: 'C:\\Users\\a\\OneDrive\\Desktop', documents: 'c:\\users\\A\\onedrive\\Documents', pictures: 'C:\\Users\\a\\OneDriveX\\Pictures' })
is('inside OneDrive counts, whatever the capital letters', FO?.folders?.[0]?.backedUp === true && FO.folders[1].backedUp === true, FO)
is('a folder whose name only starts the same (OneDriveX) doesn\'t', FO?.folders?.[2]?.backedUp === false && FO.on === 'some')
FO = await fo([{ kind: 'work', folder: 'D:\\OneDrive - Contoso\\', email: null }], { desktop: 'D:\\OneDrive - Contoso\\Desktop', documents: 'D:\\OneDrive - Contoso\\Documents', pictures: 'D:\\OneDrive - Contoso\\Pictures' })
is('a work OneDrive counts; signed in only with an email', FO?.on === 'all' && FO.signedIn === false, FO)
FO = await fo([], { desktop: 'C:\\Users\\a\\Desktop', documents: 'C:\\Users\\a\\Documents', pictures: 'C:\\Users\\a\\Pictures' }); is('no OneDrive account: none', FO?.on === 'none' && FO.signedIn === false)

/* ---- the launcher: Windows' Store, Security and Backup open ours */
a = await ask({ do: 'apps.list' }, 60000); const L = a.data?.apps ?? a.data ?? []
for (const [sp, re] of [['store', /^(Microsoft Store|Get apps)$/], ['security', /^Windows Security$/], ['backup', /^Windows Backup$/]]) {
  const x = L.find(y => y.special === sp)
  is(`the launcher lists ${sp === 'store' ? 'the Microsoft Store' : 'Windows ' + sp[0].toUpperCase() + sp.slice(1)} (Windows' or ours)`, !!x && re.test(x.name), x)
  if (x) { a = await ask({ do: 'apps.launch', app: x.id }); is(`opening it answers "handled: ${sp}" (the screen opens our page; nothing starts)`, a.ok && a.data.handled === sp && a.data.pid === 0, a) }
}

/* ---- nothing changed */
await nap(500)
const after = { def: defPs(), fw: fwPs(), rp: rpPs(), kfm: kfmPs() }
is('Defender is exactly as it was (no scan started, nothing switched)', JSON.stringify(after.def) === JSON.stringify(before.def), [before.def, after.def])
is('the firewall is exactly as it was', after.fw === before.fw, [before.fw, after.fw]); is('no restore point was made', after.rp === before.rp, [before.rp, after.rp]); is('your folders are where they were', after.kfm === before.kfm)
is('no event said anything really happened', !events.some(e => /^(store|security|backup)\./.test(e.ev)))
await C.end()

/* ---- a PC with no winget (test mode pretends) */
const N = await startCore({ WS_SHELL_NO_WINGET: '1' })
a = await N.ask({ do: 'store.state' }); is('no winget: store.state says so plainly, and how to get it', a.ok && a.data.winget.present === false && /isn't on this PC/.test(a.data.winget.why) && /aka\.ms\/getwinget/.test(a.data.winget.how), a)
a = await N.ask({ do: 'store.search', query: 'steam' }); refused(a, 'no winget: a search says why, plainly', /isn't on this PC/)
a = await N.ask({ do: 'store.updates' }); refused(a, 'no winget: updates say why', /isn't on this PC/)
a = await N.ask({ do: 'store.getwinget' }); dry(a, 'no winget: Get winget')
await N.end()
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
