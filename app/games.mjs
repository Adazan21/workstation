// Finds every game on this PC: Steam (with who owns what, for every account), Epic, Xbox, GOG and plain game folders.
// Reads only the launchers' own files on this PC. It never reads passwords or saved logins.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }, list = d => { try { return fs.readdirSync(d, { withFileTypes: true }) } catch { return [] } }, has = f => { try { return fs.existsSync(f) } catch { return false } }
export const ID64 = n => (76561197960265728n + BigInt(n)).toString(), ID32 = s => Number(BigInt(s) - 76561197960265728n)

/// Valve's text format, as plain objects with lower-case keys.
export function vdf(text) {
  const root = {}, up = [root]; let key = null, m; const re = /"((?:[^"\\]|\\.)*)"|([{}])/g
  while ((m = re.exec(text))) { if (m[2] === '{') { const o = {}; if (key != null) up.at(-1)[key.toLowerCase()] = o; up.push(o); key = null } else if (m[2] === '}') { if (up.length > 1) up.pop(); key = null } else { const s = m[1].replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c === 't' ? '\t' : c); if (key == null) key = s; else { up.at(-1)[key.toLowerCase()] = s; key = null } } }
  return root
}
// Valve's binary format. names: the file's own table of keys, when it has one
function bin(b, at, end, names) {
  const root = {}, up = [root], str = () => { const e = b.indexOf(0, at), s = b.toString('utf8', at, e); at = e + 1; return s }
  while (at < end) { const t = b[at++]; if (t === 8) { if (up.length === 1) break; up.pop(); continue } let k; if (names) { k = names[b.readUInt32LE(at)]; at += 4 } else k = str(); k = String(k).toLowerCase(); const o = up.at(-1)
    if (t === 0) { const n = {}; o[k] = n; up.push(n) } else if (t === 1) o[k] = str(); else if (t === 2 || t === 3 || t === 4 || t === 6) { o[k] = b.readInt32LE(at); at += 4 } else if (t === 7 || t === 10) { o[k] = b.readBigUInt64LE(at); at += 8 } else throw Error('unknown type ' + t) }
  return root
}

/// Names and types of games, from Steam's own store cache: 256 small files, each with a list of games, a list of keys and the values.
export function names(steam, want) {
  const out = new Map(), D = path.join(steam, 'appcache/appinfo'); const need = new Set([...want].map(Number)); if (!need.size) return out
  for (const e of list(D)) { if (!/^appinfo_[0-9a-f]+\.vdf$/i.test(e.name)) continue; try {
    const b = fs.readFileSync(path.join(D, e.name)); if (b.length < 45 || b.readUInt32LE(0) !== 0x0756442a) continue; const n = b.readUInt32LE(16), heads = b.readUInt32LE(20), strs = b.readUInt32LE(28), base = 44 + heads + strs, table = []; for (let i = 44 + heads; i < base;) { const z = b.indexOf(0, i); if (z < 0) break; table.push(b.toString('utf8', i, z)); i = z + 1 }
    for (let i = 0; i < n; i++) { const h = 44 + i * 80, id = b.readUInt32LE(h); if (!need.has(id)) continue; const from = base + b.readUInt32LE(h + 4), c = bin(b, from + 20 /* a checksum comes first */, from + b.readUInt32LE(h + 8), table).appinfo?.common; if (c?.name) out.set(id, { name: c.name, type: String(c.type ?? '').toLowerCase() }) }
  } catch { /* a newer format: those games show without a name until they are installed */ } }
  return out
}
/// Which packages an account owns, from Steam's own list for that account. Valve scrambles the file with the account's number.
export function licences(file, account) {
  let b; try { b = fs.readFileSync(file) } catch { return null } const M = 2147483647, iv = []; let s = account ? -(account | 0) : 0, y = 0; if (s > 0) s = -s
  const roll = () => { const k = Math.floor(s / 127773); s = 16807 * (s - k * 127773) - 2836 * k; if (s < 0) s += M }, next = () => { if (s <= 0 || !y) { s = -s < 1 ? 1 : -s; for (let j = 39; j >= 0; j--) { roll(); if (j < 32) iv[j] = s } y = iv[0] } roll(); const j = Math.floor(y / 67108864); y = iv[j]; iv[j] = s; return y }
  const o = Buffer.alloc(b.length); for (let i = 0; i < b.length; i++) { let n; do n = next(); while (n > 2147483647 - 2147483648 % 95); o[i] = b[i] ^ 32 + n % 95 }
  const ids = []; let i = 0; const num = () => { let r = 0, m = 1, c; do { c = o[i++]; r += (c & 127) * m; m *= 128 } while (c & 128 && i < o.length); return r }
  while (i < o.length - 4) { const t = num(); if (t === 8 || t === 16) { num(); continue } if (t !== 18) return ids.length ? ids : null; const n = num(), e = i + n; if (n > 2000 || num() !== 8) return ids.length ? ids : null; ids.push(num()); i = e }
  return ids
}
/// package number -> its games
export function packages(steam) {
  const out = new Map(); let b; try { b = fs.readFileSync(path.join(steam, 'appcache/packageinfo.vdf')) } catch { return out } const token = (b[0] ?? 0) >= 0x28; let at = 8
  try { while (at + 4 <= b.length) { const id = b.readUInt32LE(at); if (id === 0xffffffff) break; at += 28 + (token ? 8 : 0); let e = at, deep = 0; for (;;) { const t = b[e++]; if (t === 8) { if (--deep < 0) break; if (!deep) { /* the outer list ends with one more 8 */ } continue } e = b.indexOf(0, e) + 1; if (t === 0) deep++; else if (t === 1) e = b.indexOf(0, e) + 1; else e += t === 7 || t === 10 ? 8 : 4 } const p = Object.values(bin(b, at, e))[0]; out.set(id, Object.values(p?.appids ?? {}).map(Number)); at = e } } catch {} return out
}
// pictures Steam keeps for a game, as paths below its picture folder
function art(steam, id) {
  const base = path.join(steam, 'appcache/librarycache', String(id)), at = {}; for (const e of list(base)) { const put = (n, rel) => { const k = /^library_(600x900|capsule)\./.test(n) ? 'cover' : /^library_hero\./.test(n) ? 'hero' : /^logo\./.test(n) ? 'logo' : /^(library_)?header\./.test(n) ? 'wide' : null; if (k) at[k] ??= id + '/' + rel }; if (e.isDirectory()) for (const f of list(path.join(base, e.name))) put(f.name, e.name + '/' + f.name); else put(e.name, e.name) } return at
}

export function steamAccounts(steam) {
  const u = vdf(read(path.join(steam, 'config/loginusers.vdf'))).users ?? {}
  return Object.entries(u).map(([sid, a]) => ({ id: ID32(sid), sid, login: a.accountname, name: a.personaname || a.accountname, remembered: a.rememberpassword === '1', main: a.autologin === '1' || a.mostrecent === '1', used: +(a.timestamp ?? 0) * 1000 })).sort((a, b) => b.used - a.used)
}
/// extra: folders that hold newer facts about one account, { account number: folder }
export function steamGames(steam, extra = {}) {
  const accounts = steamAccounts(steam), subs = packages(steam), own = new Map(), played = new Map(), known = new Set()
  for (const a of accounts) {
    const home = extra[a.id] ?? path.join(steam, 'userdata', String(a.id)), l = licences(path.join(home, 'config/licensecache'), a.id); if (l) known.add(a.id)
    for (const s of l ?? []) if (s) /* package 0 is what everybody has */ for (const g of subs.get(s) ?? []) (own.get(g) ?? own.set(g, new Set()).get(g)).add(a.id)
    const apps = vdf(read(path.join(home, 'config/localconfig.vdf'))).userlocalconfigstore?.software?.valve?.steam?.apps ?? {}; for (const [g, v] of Object.entries(apps)) if (+v.lastplayed || +v.playtime) (played.get(+g) ?? played.set(+g, new Map()).get(+g)).set(a.id, { last: +(v.lastplayed ?? 0) * 1000, min: +(v.playtime ?? 0) })
  }
  const libs = Object.values(vdf(read(path.join(steam, 'steamapps/libraryfolders.vdf'))).libraryfolders ?? {}).map(x => x.path).filter(p => p && has(path.join(p, 'steamapps'))), games = new Map()
  for (const lib of libs) for (const e of list(path.join(lib, 'steamapps'))) { if (!/^appmanifest_\d+\.acf$/.test(e.name)) continue; const m = vdf(read(path.join(lib, 'steamapps', e.name))).appstate; if (!m?.appid || m.appid === '228980') continue; const flags = +m.stateflags || 0, owner = m.lastowner && m.lastowner !== '0' ? ID32(m.lastowner) : null
    games.set(+m.appid, { app: +m.appid, name: m.name, lib, dir: path.join(lib, 'steamapps/common', m.installdir ?? ''), size: +m.sizeondisk || 0, ready: (flags & 4) > 0, update: (flags & 2) > 0, owner }) }
  const all = new Set([...games.keys(), ...own.keys()]), info = names(steam, all), out = []
  for (const id of all) { const g = games.get(id), i = info.get(id); if (!g && (!i || i.type !== 'game')) continue; if (g && i && !/^(game|application|beta|demo|)$/.test(i.type)) continue
    const who = new Set(own.get(id) ?? []), p = played.get(id); if (g?.owner != null && accounts.some(a => a.id === g.owner)) who.add(g.owner)
    // an account whose list Steam has not stored here counts as an owner when it has played the game
    for (const a of p?.keys() ?? []) if (!known.has(a)) who.add(a)
    const by = Object.fromEntries([...p ?? []]); out.push({ id: 'steam:' + id, from: 'Steam', app: id, name: i?.name ?? g.name, installed: !!g?.ready, update: !!g?.update, size: g?.size ?? 0, dir: g?.dir, lib: g?.lib, who: accounts.filter(a => who.has(a.id)).map(a => a.id), last: Math.max(0, ...[...p?.values() ?? []].map(x => x.last)), min: [...p?.values() ?? []].reduce((s, x) => s + x.min, 0), by, art: art(steam, id) }) }
  return { accounts: accounts.map(a => ({ ...a, known: known.has(a.id), games: out.filter(g => g.who.includes(a.id)).length })), games: out, libs }
}

const ps = script => new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ErrorActionPreference="SilentlyContinue";' + script], { windowsHide: true, maxBuffer: 8e6, timeout: 25000 }, (e, o) => { try { ok(JSON.parse(o)) } catch { ok({}) } }))
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x]
/// Things only Windows knows: where Steam is, which drives exist, GOG's list and Xbox / Microsoft Store games.
export const system = () => ps(`$s=(gp HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam).InstallPath;if($s -like '*\\data\\steam\\*'){$s=Split-Path ((gp HKLM:\\SOFTWARE\\Classes\\steam\\Shell\\Open\\Command).'(default)' -split '"')[1]};@{steam=$s;drives=@([IO.DriveInfo]::GetDrives()|?{$_.IsReady -and $_.DriveType -eq 'Fixed'}|%{$_.Name});gog=@(gci HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games|%{$g=gp $_.PSPath;@{id="$($g.gameID)";name=$g.gameName;dir=$g.path;exe=$g.exe}});xbox=@(Get-AppxPackage|?{$_.InstallLocation -and (Test-Path -LiteralPath (Join-Path $_.InstallLocation 'MicrosoftGame.config'))}|%{$m=[xml](gc -LiteralPath (Join-Path $_.InstallLocation 'AppxManifest.xml') -Encoding UTF8);$a=@($m.Package.Applications.Application)[0];@{family=$_.PackageFamilyName;app=$a.Id;name=$m.Package.Properties.DisplayName;visual=$a.VisualElements.DisplayName;dir=$_.InstallLocation;logo=$a.VisualElements.Square150x150Logo}})}|ConvertTo-Json -Depth 5 -Compress`)

export function epicGames(root = 'C:/ProgramData/Epic/EpicGamesLauncher/Data/Manifests') {
  return list(root).filter(e => e.name.endsWith('.item')).flatMap(e => { try { const m = JSON.parse(read(path.join(root, e.name))); if (!m.AppName || m.bIsIncompleteInstall || !has(m.InstallLocation) || m.MainGameAppName && m.MainGameAppName !== m.AppName || !(m.AppCategories ?? ['games']).includes('games')) return []; const id = [m.CatalogNamespace, m.CatalogItemId, m.AppName]; if (!id.every(x => /^[\w.-]+$/.test(x ?? ''))) return []; return [{ id: 'epic:' + m.AppName, from: 'Epic', name: m.DisplayName, dir: m.InstallLocation, icon: path.join(m.InstallLocation, m.LaunchExecutable ?? ''), size: m.InstallSize ?? 0, installed: true, run: `com.epicgames.launcher://apps/${id.join('%3A')}?action=launch&silent=true` }] } catch { return [] } })
}
const NOT = /unins|setup|install|redist|crash|report|helper|launcher_?helper|dxweb|vc_?red|dotnet|update|patch|config|settings|server|editor|benchmark|anticheat|easyanti|battleye|cef|webhelper|quicksfv|touchup|cleanup|7z|activation/i
/// The program that starts a game in a plain folder: the one named like the folder, else the biggest that is not a helper.
export function starter(dir, name = path.basename(dir)) {
  const found = [], words = name.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2), look = (d, deep) => { for (const e of list(d)) { const f = path.join(d, e.name); if (e.isDirectory()) { if (deep < 3 && !/redist|directx|support|_commonredist|engine|mono|dotnet|\.git/i.test(e.name)) look(f, deep + 1) } else if (/\.exe$/i.test(e.name) && !NOT.test(e.name)) try { const b = e.name.toLowerCase(); found.push({ f, s: fs.statSync(f).size / 2 ** 20 / (1 + deep * .6) + (words.some(w => b.includes(w)) ? 400 : 0) + (b.replace(/[^a-z0-9]/g, '') === words.join('') + 'exe' ? 800 : 0) }) } catch {} } }
  look(dir, 0); return found.sort((a, b) => b.s - a.s)[0]?.f ?? null
}
const FOLDERS = ['Games', 'My Games', 'PC Games', 'GOG Games', 'Epic Games', 'XboxGames', 'EA Games', 'Origin Games', 'Ubisoft Games', 'Itch', 'Program Files/EA Games', 'Program Files/Epic Games', 'Program Files (x86)/GOG Galaxy/Games', 'Program Files (x86)/Ubisoft/Ubisoft Game Launcher/games', 'Program Files (x86)/Origin Games']
/// more: folders you added yourself
export function folderGames(drives, more = [], taken = []) {
  const used = new Set(taken.filter(Boolean).map(d => path.resolve(d).toLowerCase())), out = [], seen = new Set(), roots = [...drives.flatMap(d => FOLDERS.map(f => path.join(d, f))), ...more]
  for (const r of roots) { const key = path.resolve(r).toLowerCase(); if (seen.has(key) || !has(r)) continue; seen.add(key)
    for (const e of list(r)) { if (!e.isDirectory() || /^(steam(library)?|launcher|directxredist|gamesave|\$.*|common)$/i.test(e.name)) continue; const dir = path.join(r, e.name); if (used.has(path.resolve(dir).toLowerCase()) || has(path.join(dir, 'steamapps'))) continue; const exe = starter(dir); if (!exe) continue; const from = /XboxGames$/i.test(r) ? 'Xbox' : /GOG/i.test(r) ? 'GOG' : /EA Games|Origin/i.test(r) ? 'EA' : /Ubisoft/i.test(r) ? 'Ubisoft' : 'Folder'
      out.push({ id: 'dir:' + crypto.createHash('sha1').update(dir.toLowerCase()).digest('hex').slice(0, 12), from, name: e.name, dir, icon: exe, installed: true, exe }) } }
  return out
}
export async function scan({ folders = [], extra = {}, sys } = {}) {
  sys ??= await system(); const steam = sys.steam && has(sys.steam) ? path.resolve(sys.steam) : null, s = steam ? steamGames(steam, extra) : { accounts: [], games: [], libs: [] }, epic = epicGames()
  const gog = arr(sys.gog).filter(g => g.exe && has(g.exe)).map(g => ({ id: 'gog:' + g.id, from: 'GOG', name: g.name, dir: g.dir, icon: g.exe, installed: true, exe: g.exe }))
  const xbox = arr(sys.xbox).filter(x => x.app).map(x => ({ id: 'xbox:' + x.family, from: 'Xbox', name: [x.name, x.visual].find(n => n && !/^ms-resource/.test(n)) ?? x.family.split('_')[0].split('.').pop(), dir: x.dir, icon: `shell:AppsFolder\\${x.family}!${x.app}`, installed: true, run: `shell:AppsFolder\\${x.family}!${x.app}` }))
  const rest = folderGames(arr(sys.drives), folders, [...epic, ...gog, ...xbox].map(g => g.dir)); return { steam, accounts: s.accounts, libs: s.libs, games: [...s.games, ...epic, ...xbox, ...gog, ...rest].sort((a, b) => (b.last ?? 0) - (a.last ?? 0) || a.name.localeCompare(b.name)) }
}
