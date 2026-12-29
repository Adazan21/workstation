// Make space, in Scan and optimise: you say which drive needs room and how much; it finds what can move to another drive, ranks it and ticks the best set; you tick or untick, then Move.
// Everything on the list is found and measured here on the disk, never made up. Games, big program folders and caches move with a link (a directory junction) left behind, so they keep working.
// Your Documents, Videos, Pictures, Music and Downloads move the way Windows' Location tab moves them (User Shell Folders), with a link at the old place as well.
// Each move: enough room is checked first, robocopy copies, the copy is checked (file count and bytes always, fingerprints of the programs and a sample of the rest), and only then the original is switched over and removed. Stop puts everything back.
// After each move (and on Check it) a still-works check: the link, the files through it, the programs open and signed as before, the game's manifest, Windows' folder. Programs are never started.
// Never offered: Windows, the pagefile and hiberfil, the Program Files root, user profile roots, Workstation's and Claude's folders, folders holding a driver or a service, OneDrive's folders, anything with .git inside.
// What could not be removed after a move (a driver still loaded) is only ever that move's own .moving-<id> folder: tried again quietly, and cleared at the next restart only when you ask.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { pipeline } from 'node:stream/promises'

const DAY = 864e5, GB = 2 ** 30, MIN = 500 * 2 ** 20, short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
export const size = b => !(b > 0) ? '0 GB' : b >= GB ? (b / GB).toFixed(b >= 100 * GB ? 0 : 1) + ' GB' : Math.max(1, Math.round(b / 2 ** 20)) + ' MB'
const low = p => path.resolve(String(p)).toLowerCase().replace(/[\\/]+$/, ''), inside = (p, roots) => { const x = low(p); return roots.filter(Boolean).some(r => { const y = low(r); return x === y || x.startsWith(y + path.sep) }) }
const drive = p => (String(p).match(/^([a-z]):/i)?.[1] ?? '').toUpperCase(), ago = (t, now) => { if (!t) return null; const d = Math.round((now - t) / DAY); return d < 1 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? d + ' days ago' : Math.round(d / 30) + ' months ago' }
const secs = ms => ms < 1000 ? 'under a second' : Math.round(ms / 1000) + ' s', n0 = n => Number(n || 0).toLocaleString('en-GB')
const ql = x => "'" + String(x).replace(/['\u2018\u2019\u201a\u201b]/g, m => m + m) + "'"

// ---- what Windows says: the drives, Steam's folder, where the known folders are, OneDrive's folders, and every service's and driver's program. Only reads.
export const FACTS = `$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8
$v=@(Get-Volume | Where-Object { $_.DriveType -eq 'Fixed' -and $_.DriveLetter } | ForEach-Object { @{ letter=[string]$_.DriveLetter; label=[string]$_.FileSystemLabel; free=[double]$_.SizeRemaining; size=[double]$_.Size; fs=[string]$_.FileSystem } })
$sp=[string](Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam').SteamPath
$k=Get-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'; $kf=@{}; foreach($n in @('Personal','My Video','My Pictures','My Music','{374DE290-123F-4565-9164-39C4925E467B}')){ $r=[string]$k.GetValue($n,$null,'DoNotExpandEnvironmentNames'); $kf[$n]=@{ raw=$r; path=[Environment]::ExpandEnvironmentVariables($r) } }
$sv=@(@(Get-CimInstance Win32_Service) + @(Get-CimInstance Win32_SystemDriver) | ForEach-Object { [string]$_.PathName } | Where-Object { $_ } | Select-Object -Unique)
@{ volumes=$v; steam=$sp; known=$kf; onedrive=@(@($env:OneDrive,$env:OneDriveConsumer,$env:OneDriveCommercial) | Where-Object { $_ } | Select-Object -Unique); services=$sv } | ConvertTo-Json -Depth 4 -Compress`
export const PROCS = `$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; @(Get-Process | Where-Object { $_.Path } | ForEach-Object { @{ name=[string]$_.ProcessName; path=[string]$_.Path } }) | ConvertTo-Json -Compress`
export const KNOWN = { Personal: 'Documents', 'My Video': 'Videos', 'My Pictures': 'Pictures', 'My Music': 'Music', '{374DE290-123F-4565-9164-39C4925E467B}': 'Downloads' }
const SPECIAL = { Personal: "[Environment]::GetFolderPath('MyDocuments')", 'My Video': "[Environment]::GetFolderPath('MyVideos')", 'My Pictures': "[Environment]::GetFolderPath('MyPictures')", 'My Music': "[Environment]::GetFolderPath('MyMusic')", '{374DE290-123F-4565-9164-39C4925E467B}': "(New-Object -ComObject Shell.Application).Namespace('shell:Downloads').Self.Path" }
/// the programs services and drivers run, from their PathName ("C:\x\svc.exe" -k, \??\C:\x\d.sys, System32\drivers\d.sys, \SystemRoot\...)
export function binsOf(names, env = process.env) { const win = env.SystemRoot || 'C:\\Windows'; return (names ?? []).map(n => { let s = String(n).trim().replace(/^\\\?\?\\/, '').replace(/^\\SystemRoot\\/i, win + '\\').replace(/%([^%]+)%/g, (m, k) => env[Object.keys(env).find(x => x.toLowerCase() === k.toLowerCase())] ?? m)
  const m = s.match(/^"([^"]+)"/) ?? s.match(/^(.+?\.(?:exe|sys|dll))(?=[\s"]|$)/i) ?? s.match(/^(\S+)/); s = m?.[1] ?? ''; if (s && !/^[a-z]:\\/i.test(s)) s = path.join(win, s); return s }).filter(Boolean) }

// ---- measuring
/// a folder's size and file count, its newest change, and whether it holds links, .git or a driver (.sys): then it is not offered
export async function measure(dir, { cap = 1.5e6 } = {}) {
  const r = { bytes: 0, files: 0, dirs: 0, newest: 0, links: 0, git: false, sys: false }, stack = [dir]; let seen = 0
  while (stack.length) { const d = stack.pop(); let l; try { l = await fs.promises.readdir(d, { withFileTypes: true }) } catch { r.locked = true; continue }
    for (const e of l) { if (++seen > cap) return { ...r, partial: true }; const p = path.join(d, e.name); if (e.name === '.git') r.git = true; let st; try { st = await fs.promises.lstat(p) } catch { continue }
      if (st.isSymbolicLink()) { r.links++; continue } if (st.isDirectory()) { r.dirs++; stack.push(p) } else if (st.isFile()) { r.files++; r.bytes += st.size; r.newest = Math.max(r.newest, st.mtimeMs); if (/\.sys$/i.test(e.name)) r.sys = true } } }
  return r
}
const isLink = p => { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }
const dirs = p => { try { return fs.readdirSync(p, { withFileTypes: true }).filter(d => d.isDirectory() || (d.isSymbolicLink() && (() => { try { return fs.statSync(path.join(p, d.name)).isDirectory() } catch { return false } })())).map(d => path.join(p, d.name)) } catch { return [] } } /* folders, and links to folders (a moved game stays in its library) */
/// Steam's libraries from libraryfolders.vdf, and each game's last-played time from its appmanifest
export function steamGames(steam) {
  if (!steam) return []; const root = path.normalize(steam), libs = new Set([root]); try { for (const m of fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8').matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.normalize(m[1].replace(/\\\\/g, '\\'))) } catch {}
  const out = []; for (const lib of libs) { const sa = path.join(lib, 'steamapps'); let man = []; try { man = fs.readdirSync(sa).filter(f => /^appmanifest_\d+\.acf$/.test(f)) } catch {}
    const byDir = new Map(); for (const f of man) { try { const t = fs.readFileSync(path.join(sa, f), 'utf8'), g = k => t.match(new RegExp('"' + k + '"\\s+"([^"]*)"'))?.[1]; byDir.set((g('installdir') ?? '').toLowerCase(), { name: g('name'), played: +g('LastPlayed') * 1000 || 0 }) } catch {} }
    for (const d of dirs(path.join(sa, 'common'))) { const m = byDir.get(path.basename(d).toLowerCase()); out.push({ path: d, name: m?.name || path.basename(d), played: m?.played || 0, kind: 'steam', manifest: !!m }) } }
  return out
}
/// Epic's games from its manifests
export function epicGames(pd) { const out = []; try { for (const f of fs.readdirSync(path.join(pd, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')).filter(f => f.endsWith('.item'))) { try { const j = JSON.parse(fs.readFileSync(path.join(pd, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', f), 'utf8')); if (j.InstallLocation) out.push({ path: path.normalize(j.InstallLocation), name: j.DisplayName || path.basename(j.InstallLocation), kind: 'epic' }) } catch {} } } catch {} return out }
const PF_SKIP = /^(windows[\w ]*|microsoft[\w .]*|common files|windowsapps|modifiablewindowsapps|internet explorer|uninstall information|reference assemblies|msbuild|dotnet|powershell|amd|nvidia[\w ]*|intel|realtek|razer|msi|asus|rog|armoury crate|logitech[\w ]*|corsair|steelseries|nzxt|gigabyte|asrock|elgato|creative|dell|hp|lenovo|acer|steam|epic games|.*(defender|security|antivirus|norton|mcafee|kaspersky|avast|avg|bitdefender|eset|malwarebytes).*)$/i
const CACHES = home => [['.ollama\\models', 'Ollama\'s AI models', ['ollama']], ['.lmstudio\\models', 'LM Studio\'s AI models', ['lm studio', 'lms']], ['.cache\\lm-studio', 'LM Studio\'s AI models', ['lm studio', 'lms']], ['.cache\\huggingface', 'Hugging Face\'s downloaded models', []], ['.nuget\\packages', 'Downloaded .NET packages', []], ['.gradle\\caches', 'Gradle\'s build cache', ['java']], ['AppData\\Local\\pip\\cache', 'Python\'s download cache', ['python']], ['AppData\\Local\\npm-cache', 'npm\'s download cache', ['node']]].map(([p, what, exe]) => ({ path: path.join(home, p), what, exe }))
export const DRIVER = 'Has a driver or service, so it stays.'

/// what could move off drive `from`, measured. o: facts (FACTS' answer), env, never (folders never offered), now, step(text)
export async function candidates(from, o = {}) {
  const env = o.env ?? process.env, f = o.facts ?? {}, now = o.now ?? Date.now(), home = env.USERPROFILE || os.homedir(), step = o.step ?? (() => {}), D = String(from).toUpperCase().replace(/:$/, '')
  const win = env.SystemRoot || 'C:\\Windows', pfs = o.pfs ?? [...new Set([env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(Boolean))], od = (f.onedrive ?? []).filter(Boolean), bins = binsOf(f.services, env)
  const never = [...(o.never ?? []), path.join(home, '.claude'), win], banned = p => inside(p, never) || /claude|anthropic|workstation/i.test(p) || [home, ...pfs, path.dirname(home), env.ProgramData].filter(Boolean).some(r => low(r) === low(p)) || /\\(pagefile|hiberfil|swapfile)\.sys$/i.test(p)
  const list = [], warn = [], seen = new Set(), add = async c => { const k = low(c.path); if (seen.has(k) || drive(c.path) !== D || banned(c.path) || isLink(c.path) || !fs.existsSync(c.path)) return; seen.add(k)
    if (od.some(x => inside(c.path, [x]))) return warn.push({ name: c.name, path: c.path, why: 'OneDrive keeps it in sync. Move it from OneDrive\'s own settings instead.' })
    if (bins.some(b => inside(b, [c.path]))) return warn.push({ name: c.name, path: c.path, why: DRIVER, driver: true }) /* a service or a driver runs from it: moving it could stop Windows starting it */
    const m = await measure(c.path); if (m.bytes < (o.min ?? MIN)) return; if (m.sys) return warn.push({ name: c.name, path: c.path, why: DRIVER, driver: true }); if (m.git) return warn.push({ name: c.name, path: c.path, why: 'It holds a project\'s history (.git). Ask Tiffany in the chat if you really want it moved.' }); if (m.links) return warn.push({ name: c.name, path: c.path, why: 'It has links inside, which a move could break.' })
    const last = c.played || m.newest || null; /* a game: when it was last played; anything else: its newest change */ list.push({ id: crypto.createHash('sha1').update(k).digest('hex').slice(0, 10), ...c, bytes: m.bytes, files: m.files, last, lastText: c.played ? 'last played ' + (ago(c.played, now) ?? 'never') : last ? 'last changed ' + ago(last, now) : null, ...(m.partial ? { partial: true } : {}) }) }
  step('Looking at your games…'); for (const g of [...steamGames(f.steam), ...epicGames(o.programData ?? (env.ProgramData || 'C:\\ProgramData'))]) await add({ ...g, what: g.kind === 'steam' ? 'A Steam game' : 'An Epic Games game', risk: 'low', how: 'junction', exe: g.kind === 'steam' ? ['steam'] : ['epicgameslauncher'], safety: 'Safe: a link is left in its place, so the game and its launcher still find it. Close ' + (g.kind === 'steam' ? 'Steam' : 'the Epic launcher') + ' first.' })
  step('Looking at your folders…'); for (const [k, name] of Object.entries(KNOWN)) { const p = f.known?.[k]?.path; if (p && path.isAbsolute(p)) await add({ path: p, name, kind: 'known', key: k, raw: f.known[k].raw, what: 'Your ' + name + ' folder, all of it', risk: 'low', how: 'relocate', exe: [], safety: 'Safe: Windows is told its new place, as its Location tab does, and a link is left at the old place too.' }) }
  step('Looking at AI models and caches…'); for (const c of CACHES(home)) await add({ path: c.path, name: c.what, kind: 'cache', what: c.what + ', which can be downloaded or rebuilt', risk: 'low', how: 'junction', exe: c.exe, safety: 'Safe: a link is left in its place. Close the program that uses it first.' })
  step('Looking at big programs…'); for (const pfr of pfs) for (const d of dirs(pfr)) if (!PF_SKIP.test(path.basename(d))) await add({ path: d, name: path.basename(d), kind: 'program', what: 'A program in ' + path.basename(pfr), risk: 'medium', how: 'junction', admin: true, exe: [], safety: 'Usually fine: a link is left in its place. A few programs (some updaters and anti-cheat) do not like being moved; Move back puts it right.' })
  return { list, warn }
}
/// best first: big, low-risk, not used lately
export const scoreOf = (c, now = Date.now()) => { const days = c.last ? (now - c.last) / DAY : 365; return (c.bytes / GB) / (c.risk === 'medium' ? 2.5 : 1) * (days > 90 ? 1.5 : days > 30 ? 1.2 : days < 7 ? 0.6 : 1) }
/// ranked, with the best set that reaches `need` ticked (the fewest, then the one that overshoots least)
export function rank(list, need, now = Date.now()) {
  const l = [...list].sort((a, b) => scoreOf(b, now) - scoreOf(a, now)), pick = new Set(); let sum = 0
  for (const c of l) { if (sum >= need) break; pick.add(c.id); sum += c.bytes }
  for (const c of [...l].reverse()) if (pick.has(c.id) && sum - c.bytes >= need) { pick.delete(c.id); sum -= c.bytes } /* drop what is not needed to reach it */
  return l.map(c => ({ ...c, picked: pick.has(c.id) }))
}

// ---- copying and checking
const sha = async f => { const h = crypto.createHash('sha1'); await pipeline(fs.createReadStream(f), h); return h.digest('hex') }
export async function filesOf(dir) { const out = [], stack = ['']; while (stack.length) { const rel = stack.pop(); for (const e of await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isSymbolicLink()) throw Error('it has a link inside'); if (e.isDirectory()) { out.push({ rel: r, dir: true }); stack.push(r) } else if (e.isFile()) { const st = await fs.promises.stat(path.join(dir, r)); out.push({ rel: r, size: st.size, mtime: st.mtime, atime: st.atime }) } } } return out }
/// the fallback copy (no robocopy): src to dst with progress(bytes); stop: an AbortSignal. Never writes over something already at dst.
export async function copyTree(src, dst, { signal, progress = () => {}, list } = {}) {
  list ??= await filesOf(src); let done = 0; await fs.promises.mkdir(dst, { recursive: true })
  for (const x of list) { if (signal?.aborted) throw Error('stopped'); const to = path.join(dst, x.rel); if (x.dir) { await fs.promises.mkdir(to, { recursive: true }); continue }
    await fs.promises.mkdir(path.dirname(to), { recursive: true }); const r = fs.createReadStream(path.join(src, x.rel)); r.on('data', d => { done += d.length; progress(done) }); await pipeline(r, fs.createWriteStream(to, { flags: 'wx' }), { signal }); await fs.promises.utimes(to, x.atime, x.mtime) }
  return list
}
export const ROBO = env => path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'Robocopy.exe')
export const ROBO_ARGS = ['/E', '/COPY:DAT', '/DCOPY:DAT', '/MT:16', '/R:1', '/W:1', '/XJ', '/NFL', '/NDL', '/NP', '/BYTES']
const killTree = p => { if (p?.pid && p.exitCode === null) execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {}) }
/// robocopy, hidden and many-threaded; progress from the bytes already on the destination, looked at about every half second (less often for big folders); Stop ends it. Exit 0 to 7 is success, 8 and up a failure.
export function robocopy(src, dst, { signal, progress = () => {}, exe = ROBO(process.env), kill = killTree } = {}) {
  return new Promise((ok, no) => { if (fs.existsSync(dst)) return no(Error('something is already at ' + dst)); const p = spawn(exe, [src, dst, ...ROBO_ARGS], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', timer = null, gone = false, wait = 500
    p.stdout.on('data', d => { out = (out + d).slice(-2000) }); p.stderr.on('data', d => { out = (out + d).slice(-2000) })
    const look = async () => { if (gone) return; const t = Date.now(); const m = await measure(dst).catch(() => null); if (m && !gone) progress(m.bytes); wait = Math.max(500, (Date.now() - t) * 3); timer = setTimeout(look, wait) }; timer = setTimeout(look, wait)
    const stop = () => { kill(p) }; signal?.addEventListener('abort', stop, { once: true })
    p.on('error', e => { gone = true; clearTimeout(timer); no(e) }); p.on('close', code => { gone = true; clearTimeout(timer); signal?.removeEventListener('abort', stop); if (signal?.aborted) return no(Error('stopped')); if (code != null && code < 8) return ok(code); no(Error('robocopy stopped with code ' + code + (out ? ': ' + short(out.split(/\r?\n/).filter(l => /error|denied|cannot/i.test(l)).slice(-2).join(' '), 200) : ''))) }) })
}
/// which files get fingerprinted: the program, library and driver files (up to 300 MB), the smallest files (up to 2,000 or 100 MB), and 200 others at random
export function sampleOf(list, { rnd = Math.random, small = 2 ** 20, others = 200, keyBytes = 300 * 2 ** 20, smallBytes = 100 * 2 ** 20, smallMax = 2000 } = {}) {
  const f = list.filter(x => !x.dir), isKey = x => /\.(exe|dll|sys)$/i.test(x.rel), take = (l, cap, max = Infinity) => { const out = []; let b = 0; for (const x of l) { if (out.length >= max || b + x.size > cap) break; out.push(x); b += x.size } return out }
  const key = take(f.filter(isKey).sort((x, y) => x.size - y.size), keyBytes), lil = take(f.filter(x => !isKey(x) && x.size < small).sort((x, y) => x.size - y.size), smallBytes, smallMax), got = new Set([...key, ...lil]), rest = f.filter(x => !got.has(x))
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]] } return [...key, ...lil, ...rest.slice(0, others)] }
/// the copy matches: the same files and sizes, always; fingerprints of the sample, four at a time
export async function verify(src, dst, list, o = {}) { const got = new Map((await filesOf(dst)).filter(x => !x.dir).map(x => [x.rel.toLowerCase(), x.size])), want = list.filter(x => !x.dir)
  if (got.size !== want.length) return 'the copy has ' + got.size + ' files, the original ' + want.length; for (const x of want) if (got.get(x.rel.toLowerCase()) !== x.size) return x.rel + ' is not the same size'
  const q = sampleOf(want, o); let bad = null; await Promise.all([0, 1, 2, 3].map(async () => { while (q.length && !bad) { const x = q.shift(); if (await sha(path.join(src, x.rel)) !== await sha(path.join(dst, x.rel))) bad = x.rel + ' is not the same' } })); return bad }
/// the main programs of a folder: .exe at the top and one level down, up to 10
export function mainExes(list) { return list.filter(x => !x.dir && /\.exe$/i.test(x.rel) && x.rel.split(/[\\/]/).length <= 2).sort((a, b) => a.rel.split(/[\\/]/).length - b.rel.split(/[\\/]/).length || b.size - a.size).slice(0, 10).map(x => x.rel) }
export const SIGS = files => `$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; $r=@{}; foreach($f in @(${files.map(ql).join(',') || "''"})){ if($f -and (Test-Path -LiteralPath $f)){ $s=Get-AuthenticodeSignature -LiteralPath $f; $r[$f]=@{ status=[string]$s.Status; by=$(if($s.SignerCertificate){ [string]$s.SignerCertificate.GetNameInfo('SimpleName',$false) } else { '' }) } } }; @{ sigs=$r } | ConvertTo-Json -Depth 3 -Compress`
const PFS = env => [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(Boolean)
const busy = e => /EBUSY|EPERM|EACCES/.test(e?.code ?? '') || /being used|denied/i.test(e?.message ?? '')
/// removes a folder in one pass: files and links once each (a link as a link, never what it points at), then the folders, deepest first. No retries, and it stops at the first file Windows refuses
/// (Program Files needs admin): Node's own recursive rm retries at every level, which once spun three cores for 78 minutes on 5,700 files it could never remove. true when it is gone.
export async function removeOnce(dir) { const dirs = [], stack = [dir]; try { if (fs.lstatSync(dir).isSymbolicLink()) return false } catch { return true }
  while (stack.length) { const d = stack.pop(); dirs.push(d); let l; try { l = await fs.promises.readdir(d, { withFileTypes: true }) } catch { return false }
    for (const e of l) { const p = path.join(d, e.name); let st; try { st = await fs.promises.lstat(p) } catch { continue } if (st.isDirectory() && !st.isSymbolicLink()) { stack.push(p); continue }
      try { if (st.isSymbolicLink() && st.isDirectory()) await fs.promises.rmdir(p); else await fs.promises.unlink(p) } catch (x) { if (x.code === 'EPERM' && !st.isSymbolicLink()) { try { await fs.promises.chmod(p, 0o666); await fs.promises.unlink(p); continue } catch {} } return false } } }
  for (const d of dirs.reverse()) try { await fs.promises.rmdir(d) } catch { return false } return !fs.existsSync(dir) }
/// the same in PowerShell, for the elevated step: by hand, links removed as links, what will not go is left
const REMOVE_PS = side => `$root=${ql(side)}; $files=New-Object Collections.ArrayList; $dirs=New-Object Collections.ArrayList; $st=New-Object Collections.Stack; $st.Push($root); while($st.Count){ $d=$st.Pop(); [void]$dirs.Add($d); foreach($i in @(Get-ChildItem -LiteralPath $d -Force -ErrorAction SilentlyContinue)){ if($i.Attributes -band [IO.FileAttributes]::ReparsePoint){ try { if($i.PSIsContainer){ [IO.Directory]::Delete($i.FullName) } else { [IO.File]::Delete($i.FullName) } } catch {}; continue }; if($i.PSIsContainer){ $st.Push($i.FullName) } else { [void]$files.Add($i.FullName) } } }; foreach($f in $files){ try { [IO.File]::SetAttributes($f, 'Normal'); [IO.File]::Delete($f) } catch {} }; foreach($d in @($dirs | Sort-Object Length -Descending)){ try { [IO.Directory]::Delete($d) } catch {} }`
/// clears what is left of a renamed original: what can go goes now, the rest at the next restart (Windows' own MoveFileEx, DELAY_UNTIL_REBOOT). Only ever that one folder: it walks by hand and never goes through a link (Windows PowerShell's -Recurse would), removing only the link itself.
export const CLEAR_AT_RESTART = side => `$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -Namespace WsSpace -Name K -MemberDefinition '[DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool MoveFileEx(string a, string b, int f);'
$root=${ql(side)}; if(-not (Test-Path -LiteralPath $root)){ 'GONE'; return }; if((Get-Item -LiteralPath $root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){ 'NOTAFOLDER'; return }
$n=0; $files=New-Object Collections.ArrayList; $dirs=New-Object Collections.ArrayList; $links=New-Object Collections.ArrayList; $st=New-Object Collections.Stack; $st.Push($root)
while($st.Count){ $d=$st.Pop(); [void]$dirs.Add($d); foreach($i in @(Get-ChildItem -LiteralPath $d -Force -ErrorAction SilentlyContinue)){ if($i.Attributes -band [IO.FileAttributes]::ReparsePoint){ [void]$links.Add($i); continue }; if($i.PSIsContainer){ $st.Push($i.FullName) } else { [void]$files.Add($i.FullName) } } }
foreach($l in $links){ try { if($l.PSIsContainer){ [IO.Directory]::Delete($l.FullName) } else { [IO.File]::Delete($l.FullName) } } catch { [void][WsSpace.K]::MoveFileEx($l.FullName, $null, 4) } }
foreach($f in $files){ try { [IO.File]::SetAttributes($f, 'Normal'); [IO.File]::Delete($f) } catch { if([WsSpace.K]::MoveFileEx($f, $null, 4)){ $n++ } } }
foreach($d in @($dirs | Sort-Object Length -Descending)){ try { [IO.Directory]::Delete($d) } catch { [void][WsSpace.K]::MoveFileEx($d, $null, 4) } }
if(-not (Test-Path -LiteralPath $root)){ 'GONE'; return }; 'SCHEDULED ' + $n`

/// o: data, say, toast, ps ({ run(script, { admin, ms }) }), never, env, now, base(to, from) -> the folder moves go in (default X:\Moved from C), rename (tests), copy(src, dst, { signal, progress }) (default robocopy, else Node), procs(), facts(), sweep (false: leftovers are left alone, for read-only looks)
export function spaceKeeper(o) {
  const say = o.say ?? (() => {}), toast = o.toast ?? (() => {}), env = o.env ?? process.env, now = o.now ?? Date.now, ps = o.ps, file = path.join(o.data, 'pcscan-moves.json')
  const json = async (script, d) => { try { const out = String(await ps.run(script, { ms: 120e3 })); return JSON.parse(out.slice(out.search(/[[{]/))) } catch { return d } }
  const factsOf = o.facts ?? (() => json(FACTS, {})), procsOf = o.procs ?? (async () => { const r = await json(PROCS, []); return Array.isArray(r) ? r : [r] })
  const copier = o.copy ?? (fs.existsSync(ROBO(env)) ? (a, b, x) => robocopy(a, b, { ...x, exe: ROBO(env) }) : (a, b, x) => copyTree(a, b, x)), sigsOf = async files => files.length ? (await json(SIGS(files), {}))?.sigs ?? {} : {}
  let s = { phase: 'idle', drives: [], list: [], warn: [], moves: [] }; try { s.moves = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {} let facts = null, stopper = null
  for (const m of s.moves) if (m.state === 'moving' || m.state === 'moving back') Object.assign(m, { state: m.state === 'moving' ? 'failed' : 'moved', why: 'Workstation restarted part-way. Check both places before trying again.' })
  const keep = () => { try { fs.writeFileSync(file + '.tmp', JSON.stringify(s.moves)); fs.renameSync(file + '.tmp', file) } catch (e) { console.error('space', e.message) } }
  const view = () => ({ t: 'space.state', phase: s.phase, step: s.step ?? null, from: s.from ?? null, to: s.to ?? null, need: s.need ?? null, drives: s.drives, list: s.list.map(({ id, name, kind, path: p, bytes, files, what, safety, risk, how, lastText, picked, admin, partial }) => ({ id, name, kind, path: p, bytes, files, what, safety, risk, how, lastText, picked, admin: !!admin, partial })), warn: s.warn, moving: s.moving ?? null, moves: s.moves.slice(-30).map(({ before, ...m }) => m), error: s.error ?? null })
  const tell = () => { keep(); say(view()) }
  const drivesOf = f => (f.volumes ?? []).map(v => ({ letter: v.letter, label: v.label, free: v.free, size: v.size })).sort((a, b) => a.letter.localeCompare(b.letter))
  async function drives() { facts = await factsOf(); s.drives = drivesOf(facts); tell(); sweep().catch(e => console.error('space', e)); return s.drives }
  async function find({ from, need, to } = {}) {
    if (s.phase === 'finding' || s.phase === 'moving') return toast('Wait for the one going on to finish.'); if (!facts) await drives()
    from = String(from ?? '').toUpperCase().replace(/[:\\]/g, '').slice(0, 1); if (!s.drives.some(d => d.letter === from)) return Object.assign(s, { error: 'There is no drive ' + from + ':' }) && tell()
    const others = s.drives.filter(d => d.letter !== from).sort((a, b) => b.free - a.free); to = String(to ?? '').toUpperCase().replace(/[:\\]/g, '').slice(0, 1); if (!others.some(d => d.letter === to)) to = others[0]?.letter
    if (!to) return Object.assign(s, { error: 'There is no other drive to move things to.' }) && tell()
    need = Math.max(0, Math.min(+need || 0, 1e5)) * GB; Object.assign(s, { phase: 'finding', from, to, need, list: [], warn: [], error: null, step: 'Looking…' }); tell()
    try { const r = await candidates(from, { facts, env, never: o.never, now: now(), pfs: o.pfs, programData: o.programData, min: o.min, step: t => { s.step = t; tell() } }); Object.assign(s, { phase: 'ready', step: null, list: rank(r.list, need, now()), warn: r.warn }); if (!r.list.length) s.error = 'Nothing big enough to move was found on ' + from + ':.' }
    catch (e) { Object.assign(s, { phase: 'idle', step: null, error: short(e.message, 200) }) } tell()
  }
  const ran = async (script, admin) => { const out = String(await ps.run(`$ErrorActionPreference='Stop'; try { ${script}; 'OK' } catch { 'ERR ' + $_.Exception.Message }`, { admin, ms: 10 * 60e3 })); if (!/OK\s*$/.test(out)) throw Error(out.replace(/^[\s\S]*?ERR /, '').trim() || 'it did not work') }
  /// the switch: the original is renamed (which fails if anything in it is open), a link takes its place, then the renamed original is removed. Windows' prompt only if Windows says no.
  async function switchOver(src, dst, side, mayAdmin) {
    try { await (o.rename ?? fs.promises.rename)(src, side) } catch (e) { if (!busy(e)) throw e; if (!mayAdmin) throw Error('something in it is open (or Windows will not let it go). Close what uses it and try again')
      await ran(`Rename-Item -LiteralPath ${ql(src)} -NewName ${ql(path.basename(side))}; New-Item -ItemType Junction -Path ${ql(src)} -Target ${ql(dst)} | Out-Null; ` + REMOVE_PS(side), true); return 'admin' } /* one prompt: the original goes in the same elevated step, as far as Windows lets it */
    try { await fs.promises.symlink(dst, src, 'junction') } catch (e) { await fs.promises.rename(side, src).catch(() => {}); throw Error('the link could not be made (' + e.code + '), so it was put back') } return 'here'
  }
  async function removeSide(side, how) { if (!fs.existsSync(side)) return true; if (await removeOnce(side).catch(() => false)) return true; return !fs.existsSync(side) } /* an admin move already removed what it could; what is left waits for Finish clearing at next restart */
  async function inUse(c) { const p = await procsOf().catch(() => []), hit = p.find(x => (x.path && inside(x.path, [c.path])) || (c.exe ?? []).includes(String(x.name).toLowerCase())); return hit ? hit.name : null }
  /* ---- leftovers: only ever <from>.moving-<id>, a real folder (not a link), beside a move that is done */
  const sideOf = m => m.from + '.moving-' + m.id, own = m => !!m.left && low(m.left) === low(sideOf(m)) && /\.moving-[0-9a-f]{8}$/i.test(m.left)
  async function sweep() { if (o.sweep === false) return; let changed = false
    for (const m of s.moves.filter(x => x.left)) { if (!own(m)) continue; let st = null; try { st = fs.lstatSync(m.left) } catch {} if (st && st.isSymbolicLink()) continue
      if (st) await removeOnce(m.left).catch(() => {}) /* one bounded pass; inside Program Files it stops at the first refusal */
      if (!fs.existsSync(m.left)) { delete m.left; delete m.note; delete m.stuck; delete m.scheduled; m.cleared = now(); changed = true } else { const x = await measure(m.left); if (m.stuck?.bytes !== x.bytes) { m.stuck = { bytes: x.bytes, files: x.files }; changed = true } } }
    if (changed) tell() }
  async function clearAtRestart(id) { const m = s.moves.find(x => x.id === id); if (!m || !own(m) || isLink(m.left)) return; if (!fs.existsSync(m.left)) return sweep()
    try { const out = String(await ps.run(CLEAR_AT_RESTART(m.left), { admin: true, ms: 5 * 60e3 })); if (/GONE/.test(out)) await sweep(); else if (/SCHEDULED/.test(out)) { m.scheduled = now(); m.why = null; toast('What is left of ' + m.name + ' goes at the next restart.') } else throw Error(short(out, 160) || 'it gave no answer') }
    catch (e) { m.why = 'It could not be set to clear at the next restart (' + short(e.message, 120) + ').' } tell() }
  /* ---- still works: the link, the files through it, the programs open and signed as before, the manifest, Windows' folder. Nothing is started. */
  async function check(id, { quiet } = {}) {
    const m = s.moves.find(x => x.id === id); if (!m || m.state !== 'moved') return null; const bad = [], good = []
    try { const t = fs.readlinkSync(m.from); if (!isLink(m.from) || low(path.resolve(path.dirname(m.from), t)) !== low(m.to)) bad.push('the link does not point at ' + m.to); else good.push('link') } catch { bad.push('the link at ' + m.from + ' is not there') }
    if (!bad.length) { const x = await measure(m.from); const want = m.before ?? { files: null, bytes: m.bytes }; if ((want.files != null && x.files !== want.files) || x.bytes !== want.bytes) bad.push(`through the link it has ${n0(x.files)} files and ${size(x.bytes)}, not ${want.files != null ? n0(want.files) + ' files and ' : ''}${size(want.bytes)}`); else good.push(n0(x.files) + (x.files === 1 ? ' file' : ' files'))
      const exes = m.before?.exes ?? (await filesOf(m.from).then(mainExes).catch(() => [])).map(rel => ({ rel })); let opened = 0; for (const e of exes) { try { const h = await fs.promises.open(path.join(m.from, e.rel), 'r'); await h.close(); opened++ } catch { bad.push(e.rel + ' does not open') } }
      if (exes.length) { const sg = await sigsOf(exes.map(e => path.join(m.from, e.rel))), got = k => sg[path.join(m.from, k)] ?? Object.entries(sg).find(([p]) => low(p) === low(path.join(m.from, k)))?.[1], known = exes.filter(e => got(e.rel)), changed = known.filter(e => e.status != null && (got(e.rel).status !== e.status || got(e.rel).by !== e.by))
        for (const e of changed) bad.push(`${e.rel} is signed differently now (${got(e.rel).status}${got(e.rel).by ? ', ' + got(e.rel).by : ''})`)
        if (!changed.length && opened === exes.length) good.push(known.length === exes.length ? `${exes.length} program${exes.length === 1 ? '' : 's'} ${m.before ? 'signed as before' : 'open, ' + known.filter(e => got(e.rel).status === 'Valid').length + ' signed'}` : `${opened} program${opened === 1 ? '' : 's'} open`) }
      if (m.kind === 'steam' || m.kind === 'epic') { const f = facts ?? (facts = await factsOf().catch(() => ({}))), l = m.kind === 'steam' ? steamGames(f.steam) : epicGames(o.programData ?? (env.ProgramData || 'C:\\ProgramData')), g = l.find(x => low(x.path) === low(m.from))
        if (!g || (m.kind === 'steam' && !g.manifest)) bad.push('the game\'s manifest no longer points at ' + m.from); else good.push('manifest') }
      if (m.kind === 'known' && m.reg) { const r = await json(`$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; @{ reg=[Environment]::ExpandEnvironmentVariables([string](Get-Item 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders').GetValue(${ql(m.reg.key)},$null,'DoNotExpandEnvironmentNames')); shell=[string](${SPECIAL[m.reg.key]}) } | ConvertTo-Json -Compress`, {})
        if (!r.reg || low(r.reg) !== low(m.to)) bad.push('Windows\' folder setting is ' + (r.reg || 'missing') + ', not ' + m.to); else if (r.shell && ![low(m.to), low(m.from)].includes(low(r.shell))) bad.push('Explorer finds it at ' + r.shell); else good.push('Windows knows its new place') } }
    m.check = { at: now(), ok: !bad.length, text: bad.length ? 'Check found a problem: ' + bad.join('; ') + '. Move back puts it right.' : 'Checked: still works (' + good.join(', ') + ')' }; if (!quiet) tell(); return m.check
  }
  async function moveOne(c, to, signal) {
    const t0 = now(), base = o.base ? o.base(to, drive(c.path)) : to + ':\\Moved from ' + drive(c.path), dst = path.join(base, c.kind === 'steam' ? 'Steam' : c.kind === 'epic' ? 'Epic Games' : c.kind === 'program' ? 'Programs' : c.kind === 'known' ? 'Your folders' : 'Caches', path.basename(c.path))
    const m = { id: crypto.randomBytes(4).toString('hex'), name: c.name, kind: c.kind, from: c.path, to: dst, bytes: c.bytes, at: t0, state: 'moving' }
    if (fs.existsSync(dst)) throw Error('something is already at ' + dst); const busyBy = await inUse(c); if (busyBy) throw Error(busyBy + ' is running. Close it, then try again')
    const free = (await factsOf().then(drivesOf).catch(() => s.drives)).find(d => d.letter === to)?.free ?? 0; if (free < c.bytes + 2 * GB) throw Error('drive ' + to + ': has ' + size(free) + ' free, and this needs ' + size(c.bytes + 2 * GB))
    s.moves.push(m); const list = await filesOf(c.path), total = list.reduce((a, x) => a + (x.size || 0), 0), exes = mainExes(list), sg = await sigsOf(exes.map(r => path.join(c.path, r))); let last = 0
    m.before = { files: list.filter(x => !x.dir).length, bytes: total, exes: exes.map(rel => { const x = sg[path.join(c.path, rel)]; return { rel, status: x?.status ?? null, by: x?.by ?? null } }) } /* what the still-works check compares with */
    try { const c0 = now(); await fs.promises.mkdir(path.dirname(dst), { recursive: true }); await copier(c.path, dst, { signal, list, progress: b => { const t = now(); if (t - last < 400 && b < total) return; last = t; const rate = b / Math.max(1, t - c0); s.moving = { id: c.id, name: c.name, done: Math.min(b, total), total, left: rate > 0 ? Math.round(Math.max(0, total - b) / rate / 1000) : null }; say(view()) } })
      m.copyMs = now() - c0; s.moving = { ...s.moving, id: c.id, name: c.name, done: total, total, left: 0, checking: true }; say(view()); const v0 = now(), bad = await verify(c.path, dst, list); m.checkMs = now() - v0; if (bad) throw Error('the copy did not check out: ' + bad); if (signal.aborted) throw Error('stopped')
      const side = c.path + '.moving-' + m.id, how = await switchOver(c.path, dst, side, inside(c.path, PFS(env)))
      if (c.kind === 'known') { try { await ran(`Set-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders' -Name ${ql(c.key)} -Value ${ql(dst)} -Type ExpandString`, false); m.reg = { key: c.key, raw: c.raw } } catch (e) { m.note = 'Windows was not told the new place (' + short(e.message, 80) + '), but the link keeps it working.' } }
      const gone = await removeSide(side, how); Object.assign(m, { state: 'moved', how, took: now() - t0, ...(gone ? {} : { left: side }) }); if (!gone) { const x = await measure(side); m.stuck = { bytes: x.bytes, files: x.files } }
      await check(m.id, { quiet: true }).catch(e => { m.check = { at: now(), ok: false, text: 'The check could not run: ' + short(e.message, 120) } }); return m }
    catch (e) { const stopped = signal.aborted || e.name === 'AbortError' || e.message === 'stopped', side = c.path + '.moving-' + m.id, real = q => { try { const st = fs.lstatSync(q); return st.isDirectory() && !st.isSymbolicLink() } catch { return false } }
      /* a switch that half happened (renamed, but no link): put the original back first, and only then remove the copy. The copy is never removed while the original is not whole in its place. */
      if (!real(c.path) && fs.existsSync(side)) { try { if (fs.lstatSync(c.path).isSymbolicLink()) await fs.promises.unlink(c.path).catch(() => fs.promises.rmdir(c.path)) } catch {} await fs.promises.rename(side, c.path).catch(() => {}) }
      if (!real(c.path)) { Object.assign(m, { state: 'failed', left: fs.existsSync(side) ? side : undefined, why: short(e.message, 160) + '. Your files are safe: a full copy is at ' + dst + (fs.existsSync(side) ? ' and the original at ' + side : '') + '. Nothing was deleted.' }); return m }
      await fs.promises.rm(dst, { recursive: true, force: true }).catch(() => {}); Object.assign(m, { state: stopped ? 'stopped' : 'failed', why: stopped ? 'Stopped. Everything is back where it was.' : short(e.message, 200) + '. Nothing was changed.' }); return m }
  }
  async function move({ ids, to } = {}) {
    if (s.phase === 'moving') return; const want = new Set(Array.isArray(ids) ? ids.map(String) : []), pick = s.list.filter(c => want.has(c.id)); if (!pick.length) return toast('Tick what to move first.')
    to = String(to ?? s.to ?? '').toUpperCase().slice(0, 1); if (!s.drives.some(d => d.letter === to) || pick.some(c => drive(c.path) === to)) return toast('Choose another drive to move to.')
    const ac = new AbortController(); stopper = ac; s.phase = 'moving'; s.error = null; tell(); const done = []
    for (const c of pick) { if (ac.signal.aborted) break; let m; try { m = await moveOne(c, to, ac.signal) } catch (e) { m = { id: crypto.randomBytes(4).toString('hex'), name: c.name, from: c.path, state: 'failed', why: short(e.message, 200) + '. Nothing was changed.', at: now() }; s.moves.push(m) } done.push(m); s.moving = null; if (m.state === 'moved') s.list = s.list.filter(x => x.id !== c.id); tell() }
    stopper = null; s.phase = 'ready'; s.moving = null; try { s.drives = drivesOf(facts = await factsOf()) } catch {} tell()
    const ok = done.filter(m => m.state === 'moved'); toast(ok.length ? `Moved ${ok.length}: ${size(ok.reduce((a, m) => a + m.bytes, 0))} freed on ${s.from}:.` : done.some(m => m.state === 'stopped') ? 'Stopped. Everything is back where it was.' : 'Nothing was moved: ' + (done[0]?.why ?? ''))
    return done
  }
  /// Move back: the copy comes home to a new folder, is checked, the link is swapped for it, then the moved copy goes; Windows is told the old place again for your folders
  async function back(id) {
    const m = s.moves.find(x => x.id === id); if (!m || m.state !== 'moved' || s.phase === 'moving') return; if (!isLink(m.from)) return Object.assign(m, { why: 'The link at ' + m.from + ' is not there any more, so it was left alone.' }) && tell()
    const busyBy = await inUse({ path: m.to, exe: [] }); if (busyBy) { m.why = busyBy + ' is running. Close it, then try again.'; return tell() }
    const ac = new AbortController(); stopper = ac; s.phase = 'moving'; m.state = 'moving back'; m.why = null; tell(); const home = m.from + '.back-' + m.id, t0 = now()
    try { const list = await filesOf(m.to), total = list.reduce((a, x) => a + (x.size || 0), 0); await copier(m.to, home, { signal: ac.signal, list, progress: b => { const rate = b / Math.max(1, now() - t0); s.moving = { id: m.id, name: m.name, done: Math.min(b, total), total, left: rate > 0 ? Math.round(Math.max(0, total - b) / rate / 1000) : null, back: true }; say(view()) } })
      const bad = await verify(m.to, home, list); if (bad) throw Error('the copy did not check out: ' + bad)
      try { await fs.promises.unlink(m.from).catch(() => fs.promises.rmdir(m.from)); await fs.promises.rename(home, m.from) } catch (e) { if (!busy(e)) throw e; await ran(`(Get-Item -LiteralPath ${ql(m.from)}).Delete(); Rename-Item -LiteralPath ${ql(home)} -NewName ${ql(path.basename(m.from))}`, true) }
      if (m.reg) await ran(`Set-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders' -Name ${ql(m.reg.key)} -Value ${ql(m.reg.raw)} -Type ExpandString`, false).catch(() => {})
      await fs.promises.rm(m.to, { recursive: true, force: true }).catch(() => {}); Object.assign(m, { state: 'moved back', backAt: now(), check: null }); toast('Moved back: ' + m.name) }
    catch (e) { await fs.promises.rm(home, { recursive: true, force: true }).catch(() => {}); Object.assign(m, { state: 'moved', why: (ac.signal.aborted || e.name === 'AbortError' ? 'Stopped' : short(e.message, 160)) + '. It is still on ' + drive(m.to) + ': and works as before.' }) }
    stopper = null; s.phase = s.list.length ? 'ready' : 'idle'; s.moving = null; try { s.drives = drivesOf(facts = await factsOf()) } catch {} tell()
  }
  /* on start: leftovers tried again quietly, and moves never checked get the read-only check once */
  const first = o.startIn === false ? null : setTimeout(async () => { try { await sweep(); for (const m of s.moves.filter(x => x.state === 'moved' && !x.check)) await check(m.id, { quiet: true }); if (s.moves.some(x => x.check)) tell() } catch (e) { console.error('space', e) } }, o.startIn ?? 4000); first?.unref?.()
  const act = { 'space.drives': () => drives().catch(e => console.error('space', e)), 'space.find': m => find(m).catch(e => console.error('space', e)), 'space.move': m => move(m).catch(e => console.error('space', e)), 'space.stop': () => stopper?.abort(), 'space.back': ({ id }) => back(String(id ?? '')).catch(e => console.error('space', e)), 'space.check': ({ id }) => check(String(id ?? '')).catch(e => console.error('space', e)), 'space.clear': ({ id }) => clearAtRestart(String(id ?? '')).catch(e => console.error('space', e)), 'space.state': () => say(view()) }
  return { act, view, drives, find, move, back, check, sweep, clearAtRestart, state: () => s, busy: () => s.phase === 'moving' || s.phase === 'finding' }
}
