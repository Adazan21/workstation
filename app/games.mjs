// Finds every game on this PC: Steam (with who owns what, for every account), Epic, Xbox, GOG, Battle.net, EA, Ubisoft, Riot, Rockstar, Amazon, itch and plain game folders.
// Reads only the launchers' own files on this PC and Windows' list of programs. It never reads passwords or saved logins, and asks nothing online.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { xboxCache, xboxGames, xboxPage } from './xbox.mjs'
const read = f => { try { return fs.readFileSync(f, 'utf8') } catch { return '' } }, list = d => { try { return fs.readdirSync(d, { withFileTypes: true }) } catch { return [] } }, has = f => { try { return fs.existsSync(f) } catch { return false } }
export const ID64 = n => (76561197960265728n + BigInt(n)).toString(), ID32 = s => Number(BigInt(s) - 76561197960265728n)

/// Valve's text format, as plain objects with lower-case keys.
export function vdf(text) {
  const root = {}, up = [root]; let key = null, m; const re = /"((?:[^"\\]|\\.)*)"|([{}])/g
  while ((m = re.exec(text))) { if (m[2] === '{') { const o = {}; if (key != null) up.at(-1)[key.toLowerCase()] = o; up.push(o); key = null } else if (m[2] === '}') { if (up.length > 1) up.pop(); key = null } else { const s = m[1].replace(/\\(.)/g, (_, c) => c === 'n' ? '\n' : c === 't' ? '\t' : c); if (key == null) key = s; else { up.at(-1)[key.toLowerCase()] = s; key = null } } }
  return root
}
// Valve's binary format. names: the file's own table of keys, when it has one
export function bin(b, at, end, names) {
  const root = {}, up = [root], str = () => { const e = b.indexOf(0, at), s = b.toString('utf8', at, e); at = e + 1; return s }
  while (at < end) { const t = b[at++]; if (t === 8) { if (up.length === 1) break; up.pop(); continue } let k; if (names) { k = names[b.readUInt32LE(at)]; at += 4 } else k = str(); k = String(k).toLowerCase(); const o = up.at(-1)
    if (t === 0) { const n = {}; o[k] = n; up.push(n) } else if (t === 1) o[k] = str(); else if (t === 2 || t === 3 || t === 4 || t === 6) { o[k] = b.readInt32LE(at); at += 4 } else if (t === 7 || t === 10) { o[k] = b.readBigUInt64LE(at); at += 8 } else throw Error('unknown type ' + t) }
  return root
}

/// Names and types of games, from Steam's own store cache: 256 small files, each with a list of games, a list of keys and the values. want: the app numbers, or true for every app the cache has.
export function names(steam, want) {
  const out = new Map(), D = path.join(steam, 'appcache/appinfo'); const need = want === true ? null : new Set([...want].map(Number)); if (need && !need.size) return out
  for (const e of list(D)) { if (!/^appinfo_[0-9a-f]+\.vdf$/i.test(e.name)) continue; try {
    const b = fs.readFileSync(path.join(D, e.name)); if (b.length < 45 || b.readUInt32LE(0) !== 0x0756442a) continue; const n = b.readUInt32LE(16), heads = b.readUInt32LE(20), strs = b.readUInt32LE(28), base = 44 + heads + strs, table = []; for (let i = 44 + heads; i < base;) { const z = b.indexOf(0, i); if (z < 0) break; table.push(b.toString('utf8', i, z)); i = z + 1 }
    for (let i = 0; i < n; i++) { const h = 44 + i * 80, id = b.readUInt32LE(h); if (need && !need.has(id)) continue; try { const from = base + b.readUInt32LE(h + 4), c = bin(b, from + 20 /* a checksum comes first */, from + b.readUInt32LE(h + 8), table).appinfo?.common; if (c?.name) out.set(id, { name: c.name, type: String(c.type ?? '').toLowerCase(), ...c.workshop_visible || c.category?.category_30 ? { workshop: true } : {} /* the store's category alone misses some, such as Isaac */ }) } catch { /* one app that does not read; the rest of the file still does */ } }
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
    const apps = vdf(read(path.join(home, 'config/localconfig.vdf'))).userlocalconfigstore?.software?.valve?.steam?.apps ?? {}; for (const [g, v] of Object.entries(apps)) if (+v.lastplayed || +v.playtime) (played.get(+g) ?? played.set(+g, new Map()).get(+g)).set(a.id, { last: +(v.lastplayed ?? 0) * 1000, min: +(v.playtime ?? 0), two: +(v.playtime2wks ?? 0) /* minutes in the last two weeks */ })
  }
  const libs = Object.values(vdf(read(path.join(steam, 'steamapps/libraryfolders.vdf'))).libraryfolders ?? {}).map(x => x.path).filter(p => p && has(path.join(p, 'steamapps'))), games = new Map()
  for (const lib of libs) for (const e of list(path.join(lib, 'steamapps'))) { if (!/^appmanifest_\d+\.acf$/.test(e.name)) continue; const m = vdf(read(path.join(lib, 'steamapps', e.name))).appstate; if (!m?.appid || m.appid === '228980') continue; const flags = +m.stateflags || 0, owner = m.lastowner && m.lastowner !== '0' ? ID32(m.lastowner) : null
    games.set(+m.appid, { app: +m.appid, name: m.name, lib, dir: path.join(lib, 'steamapps/common', m.installdir ?? ''), size: +m.sizeondisk || 0, ready: (flags & 4) > 0, update: (flags & 2) > 0, owner, updated: +m.lastupdated * 1000 || 0, seen: +m.lastplayed * 1000 || 0 }) }
  const all = new Set([...games.keys(), ...own.keys()]), info = names(steam, all), out = []
  for (const id of all) { const g = games.get(id), i = info.get(id); if (!g && (!i || i.type !== 'game')) continue; if (g && i && !/^(game|application|beta|demo|)$/.test(i.type)) continue
    const who = new Set(own.get(id) ?? []), p = played.get(id); if (g?.owner != null && accounts.some(a => a.id === g.owner)) who.add(g.owner)
    // an account whose list Steam has not stored here counts as an owner when it has played the game
    for (const a of p?.keys() ?? []) if (!known.has(a)) who.add(a)
    const by = Object.fromEntries([...p ?? []]); out.push({ id: 'steam:' + id, from: 'Steam', app: id, name: i?.name ?? g.name, installed: !!g?.ready, update: !!g?.update, size: g?.size ?? 0, dir: g?.dir, lib: g?.lib, who: accounts.filter(a => who.has(a.id)).map(a => a.id), last: Math.max(0, g?.seen ?? 0, ...[...p?.values() ?? []].map(x => x.last)), min: [...p?.values() ?? []].reduce((s, x) => s + x.min, 0), two: [...p?.values() ?? []].reduce((s, x) => s + (x.two ?? 0), 0), ...g?.updated ? { updated: g.updated } : {}, ...i?.workshop ? { workshop: true } : {} /* it has a Steam Workshop */, by, art: art(steam, id) }) }
  return { accounts: accounts.map(a => ({ ...a, known: known.has(a.id), games: out.filter(g => g.who.includes(a.id)).length })), games: out, libs }
}

export const ps = script => new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ErrorActionPreference="SilentlyContinue";' + script], { windowsHide: true, maxBuffer: 8e6, timeout: 25000 }, (e, o) => { try { ok(JSON.parse(o)) } catch { ok({}) } }))
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x]
/// Things only Windows knows: where Steam is, which drives exist, GOG's list, Xbox / Microsoft Store games (xbox: packages with their game's config
/// in their folder, and their pictures; xgames: Gaming Services' list of installed games, which also has the ones whose folder only the game itself can open), the programs list's entries for the other launchers' games (apps), Ubisoft's and Rockstar's own registry lists, where Epic keeps its files and which launcher addresses are set up (uris).
const windows = () => ps(`$s=(gp HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam).InstallPath;if($s -like '*\\data\\steam\\*'){$s=Split-Path ((gp HKLM:\\SOFTWARE\\Classes\\steam\\Shell\\Open\\Command).'(default)' -split '"')[1]};$all=@(Get-AppxPackage);$gs='HKLM:\\SOFTWARE\\Microsoft\\GamingServices';$cfg=@(gci "$gs\\GameConfig");$want=@{};foreach($c in $cfg){$want[$c.PSChildName]=1};$pk=@{};foreach($a in $all){$pk[$a.PackageFullName]=$a};$rt=@{};gci "$gs\\PackageRepository\\Root"|%{$n=$_.PSChildName;gci -LiteralPath $_.PSPath|%{$q=gp -LiteralPath $_.PSPath;if($q.Package){$rt[$q.Package]=@($q.Root,$n)}}};$xg=@(foreach($c in $cfg){$a=$pk[$c.PSChildName];if(-not $a -or $a.IsFramework -or $a.IsResourcePackage){continue};$g=gp -LiteralPath $c.PSPath;$v=gp -LiteralPath (Join-Path $c.PSPath 'ShellVisuals');$x=@(gci -LiteralPath (Join-Path $c.PSPath 'Executable')|%{(gp -LiteralPath $_.PSPath).Id}|?{$_});$r=$rt[$a.PackageFullName];$m=$null;if($r){$m=gp -LiteralPath ("$gs\\PackageRepository\\Metadata\\"+$r[1])};@{full=$a.PackageFullName;family=$a.PackageFamilyName;status="$($a.Status)";name=$v.DefaultDisplayName;store=$g.StoreId;title="$($g.TitleId)";apps=$x;root=$(if($r){$r[0]});last="$($m.LastActivationTime)"}});foreach($e in $xg){if(-not $e.apps.Count){$l=$pk[$e.full].InstallLocation;if($l -and [IO.File]::Exists((Join-Path $l 'AppxManifest.xml'))){try{$e.apps=@(([xml](gc -LiteralPath (Join-Path $l 'AppxManifest.xml') -Encoding UTF8)).Package.Applications.Application|%{$_.Id}|?{$_})}catch{}}}};if(@($xg|?{-not $_.apps.Count}).Count){$ids=@{};gci 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\AppModel\\StateRepository\\Cache\\Application\\Data'|%{$u=(gp -LiteralPath $_.PSPath).ApplicationUserModelId;if($u -and $u.Contains('!')){$f=$u.Split('!')[0];$ids[$f]=@($ids[$f])+$u.Split('!')[1]}};foreach($e in $xg){if(-not $e.apps.Count -and $ids[$e.family]){$e.apps=@($ids[$e.family]|?{$_})}}};@{steam=$s;drives=@([IO.DriveInfo]::GetDrives()|?{$_.IsReady -and $_.DriveType -eq 'Fixed'}|%{$_.Name});gog=@(gci HKLM:\\SOFTWARE\\WOW6432Node\\GOG.com\\Games|%{$g=gp $_.PSPath;@{id="$($g.gameID)";name=$g.gameName;dir=$g.path;exe=$g.exe}});xbox=@($all|?{-not $_.IsFramework -and -not $_.IsResourcePackage -and ($want[$_.PackageFullName] -or $_.IsDevelopmentMode) -and $_.InstallLocation -and [IO.File]::Exists((Join-Path $_.InstallLocation 'MicrosoftGame.config'))}|%{$l=$_.InstallLocation;$m=[xml](gc -LiteralPath (Join-Path $l 'AppxManifest.xml') -Encoding UTF8);$c=$null;try{$c=([xml](gc -LiteralPath (Join-Path $l 'MicrosoftGame.config') -Encoding UTF8)).Game.ShellVisuals}catch{};$a=@($m.Package.Applications.Application)[0];$v=$a.VisualElements;$t=$v.DefaultTile;@{family=$_.PackageFamilyName;app=$a.Id;name=$m.Package.Properties.DisplayName;visual=$v.DisplayName;title=$c.DefaultDisplayName;dir=$l;logo=$v.Square150x150Logo;logos=@(@($t.Square310x310Logo,$v.Square150x150Logo,$c.Square150x150Logo,$t.Square71x71Logo,$c.StoreLogo,$m.Package.Properties.Logo,$v.Square44x44Logo,$c.Square44x44Logo)|?{$_});wide=@(@($t.Wide310x150Logo,$c.SplashScreenImage,$v.SplashScreen.Image)|?{$_});bg=$v.BackgroundColor}});xgames=$xg;apps=@(gp HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*,HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*,HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*|?{$_.DisplayName -and ($_.UninstallString -match 'Blizzard Uninstaller|EAInstaller|RiotClientServices|Amazon Game Remover|uplay://uninstall' -or $_.Publisher -like 'Rockstar Games*')}|%{@{key=$_.PSChildName;name=$_.DisplayName;pub=$_.Publisher;dir=$_.InstallLocation;un=$_.UninstallString;icon=$_.DisplayIcon}});ubi=@(gci HKLM:\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs|%{@{id=$_.PSChildName;dir=(gp $_.PSPath).InstallDir}});rgl=@(gci 'HKLM:\\SOFTWARE\\WOW6432Node\\Rockstar Games'|%{@{name=$_.PSChildName;dir=(gp $_.PSPath).InstallFolder}});epic=(gp 'HKLM:\\SOFTWARE\\WOW6432Node\\Epic Games\\EpicGamesLauncher').AppDataPath;uris=@('com.epicgames.launcher','battlenet','uplay','amazon-games','itch','goggalaxy'|?{Test-Path -LiteralPath ('Registry::HKEY_CLASSES_ROOT\\'+$_+'\\shell\\open\\command')})}|ConvertTo-Json -Depth 5 -Compress`)

/// What Windows knows (above), and what the Xbox app keeps on this PC about those Xbox games and PC Game Pass (xstore: xbox.mjs xboxCache). xbox: the Xbox app's data folder.
export async function system({ xbox = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Packages/Microsoft.GamingApp_8wekyb3d8bbwe') : null } = {}) {
  const s = await windows(), db = xbox && path.join(xbox, 'LocalState/AsyncCache.db'); if (db && has(db)) try { const x = arr(s.xgames), bytes = await fs.promises.readFile(db) /* read off the engine's thread; only reading its rows holds it, briefly */; s.xstore = xboxCache(xbox, { stores: x.map(g => g.store), families: x.map(g => g.family), bytes }) } catch { /* the Xbox app is writing it, or keeps it another way now: the games still show, with fewer pictures */ }
  return s
}
const json = f => { try { return JSON.parse(read(f).replace(/^\uFEFF/, '')) } catch { return null } }, low = d => path.resolve(String(d)).toLowerCase(), hash = d => crypto.createHash('sha1').update(String(d).toLowerCase()).digest('hex').slice(0, 12), web = u => /^https:\/\/(([\w-]+\.)+(epicgames|unrealengine)\.com|img\.itch\.zone)\/[^\s"'<>()\\]*$/i.test(u ?? '') /* only where the games screen may load pictures from */
// a path from Windows' list of programs, without its quotes or ",0" icon number; pick: the first that is a program or icon on this PC
const unq = p => String(p ?? '').trim().replace(/,\s*-?\d+$/, '').replace(/^"(.*)"$/, '$1'), pick = (...c) => { const p = c.map(unq).find(p => p && path.isAbsolute(p) && /\.(exe|ico|png)$/i.test(p) && has(p)); return p ? path.resolve(p) : null }
const xml = s => String(s ?? '').replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]).trim()
// is a launcher's address set up? Without the list, trust that it is.
const can = (uris, s) => !uris || uris.has(s)
const EPIC = 'C:/ProgramData/Epic/EpicGamesLauncher/Data', COVER = ['DieselGameBoxTall', 'DieselGameBox', 'Thumbnail', 'OfferImageTall'], HERO = ['DieselGameBox', 'OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail']
/// Pictures for each game in Epic's library, from the launcher's own copy of its catalog on this PC (JSON in base64): catalog item -> { cover, hero, logo } addresses. Tall pictures go on the card, wide ones behind it.
export function epicArt(file = EPIC + '/Catalog/catcache.bin') {
  const out = new Map(); let items; try { items = JSON.parse(Buffer.from(read(file).trim(), 'base64').toString('utf8')) } catch { return out }
  for (const c of arr(items)) { const k = arr(c?.keyImages).filter(i => web(i?.url)), tall = i => !(i.width && i.height) || i.height > i.width, one = (t, f = () => true) => t.map(n => k.find(i => i.type === n && f(i))).find(Boolean)?.url
    const a = { cover: one(COVER, tall) ?? one(COVER), hero: one(HERO, i => !tall(i)) ?? one(HERO), logo: one(['DieselGameBoxLogo']) }; for (const x in a) if (!a[x]) delete a[x]; if (c?.id && Object.keys(a).length) out.set(c.id, a) }
  return out
}
/// Epic games from the launcher's install manifests. They start through the launcher's address, so games that sign in or check their licence work; the game's own program is the fallback.
export function epicGames(root = EPIC + '/Manifests', cat = EPIC + '/Catalog/catcache.bin', uris) {
  let pics; return list(root).filter(e => e.name.endsWith('.item')).flatMap(e => { try { const m = JSON.parse(read(path.join(root, e.name))); if (!m.AppName || m.bIsIncompleteInstall || !has(m.InstallLocation) || m.MainGameAppName && m.MainGameAppName !== m.AppName || !(m.AppCategories ?? ['games']).includes('games')) return []
    const id = [m.CatalogNamespace, m.CatalogItemId, m.AppName], uri = id.every(x => /^[\w.-]+$/.test(x ?? '')) && can(uris, 'com.epicgames.launcher'), exe = m.LaunchExecutable ? path.join(m.InstallLocation, m.LaunchExecutable) : null, own = exe && /\.exe$/i.test(exe) && has(exe), art = (pics ??= epicArt(cat)).get(m.CatalogItemId); if (!uri && !own) return []
    return [{ id: 'epic:' + m.AppName, from: 'Epic', name: m.DisplayName || m.AppName, dir: m.InstallLocation, icon: exe, size: m.InstallSize ?? 0, installed: true, ...uri ? { run: `com.epicgames.launcher://apps/${id.join('%3A')}?action=launch&silent=true` } : {}, ...own ? { exe } : {}, ...art ? { art } : {} }] } catch { return [] } })
}

// the size of a PNG from its header; other pictures count by their file size
const dims = f => { try { const b = Buffer.alloc(24), h = fs.openSync(f, 'r'); try { fs.readSync(h, b, 0, 24, 0) } finally { fs.closeSync(h) } return b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [1, fs.statSync(f).size] } catch { return null } }
/// The biggest copy of a picture an app's manifest names: Windows keeps several sizes beside it (Logo.scale-200.png, Logo.targetsize-256_altform-unplated.png) or in folders named like scale-200. High-contrast copies are left out.
export function bigPic(dir, rel) {
  if (!dir || !rel || /^[a-z][\w+.-]*:/i.test(rel)) return null; const f = path.join(dir, String(rel)), d = path.dirname(f), ext = path.extname(f).toLowerCase(), stem = path.basename(f, path.extname(f)).toLowerCase(), found = []; if (!low(f).startsWith(low(dir) + path.sep)) return null
  const add = (p, q) => { if (/contrast-/i.test(q)) return; const s = dims(p); if (s) found.push({ path: p, w: s[0], h: s[1] }) }
  for (const e of list(d)) { const n = e.name.toLowerCase(); if (e.isFile() && n.endsWith(ext) && (n === stem + ext || n.startsWith(stem + '.'))) add(path.join(d, e.name), n.slice(stem.length, n.length - ext.length)); else if (e.isDirectory() && /^(scale|targetsize|contrast)-/i.test(e.name) && has(path.join(d, e.name, path.basename(f)))) add(path.join(d, e.name, path.basename(f)), e.name) }
  return found.sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null
}
/// A Store game's own pictures from its install folder: the biggest square logo stands on the card (whole, as a tile), the biggest wide picture behind it.
export function xboxArt(x) {
  const best = l => arr(l).map(r => bigPic(x.dir, r)).filter(Boolean).sort((a, b) => b.w * b.h - a.w * a.h)[0]?.path, a = { cover: best(arr(x.logos).length ? x.logos : x.logo), hero: best(x.wide) }
  if (a.cover) { a.tile = true; if (/^#[0-9a-f]{6}$/i.test(x.bg ?? '')) a.bg = x.bg } for (const k in a) if (a[k] == null) delete a[k]; return Object.keys(a).length ? a : null
}
// Store packages with a game's config that are Windows' or Xbox's own parts, not games
const XBOX_NOT = /^Microsoft\.(GamingApp|XboxApp|GamingServices|XboxGamingOverlay|XboxGameOverlay|XboxIdentityProvider|XboxSpeechToTextOverlay|Xbox\.TCUI|XboxGameCallableUI|XboxDevices|WindowsStore|StorePurchaseApp|MicrosoftEdge|Windows\.|VCLibs|NET\.|UI\.Xaml|DirectX|Services\.Store)/i

/// The fields of one protobuf message: field number -> its values (numbers, or the bytes of text and inner messages).
export function proto(b, at = 0, end = b.length) {
  const out = {}, num = () => { let r = 0, m = 1, c; do { if (at >= end) throw Error('cut short'); c = b[at++]; r += (c & 127) * m; m *= 128 } while (c & 128); return r }
  while (at < end) { const k = num(), t = k % 8, f = (k - t) / 8; let v = null; if (t === 0) v = num(); else if (t === 2) { const n = num(); if (at + n > end) throw Error('cut short'); v = b.subarray(at, at + n); at += n } else if (t === 1) at += 8; else if (t === 5) at += 4; else throw Error('not protobuf'); (out[f] ??= []).push(v) }
  return out
}
// Battle.net's own names: its folder uid -> [the code Battle.net starts it by, its name]
const BNET = { prometheus: ['Pro', 'Overwatch 2'], wow: ['WoW', 'World of Warcraft'], diablo3: ['D3', 'Diablo III'], hs_beta: ['WTCG', 'Hearthstone'], heroes: ['Hero', 'Heroes of the Storm'], s2: ['S2', 'StarCraft II'], s1: ['S1', 'StarCraft'], w3: ['W3', 'Warcraft III'], osi: ['OSI', 'Diablo II: Resurrected'], fenris: ['Fen', 'Diablo IV'], anbs: ['ANBS', 'Diablo Immortal'], rtro: ['RTRO', 'Blizzard Arcade Collection'], wlby: ['WLBY', 'Crash Bandicoot 4'], gryphon: ['GRY', 'Warcraft Rumble'], viper: ['VIPR', 'Call of Duty: Black Ops 4'], odin: ['ODIN', 'Call of Duty: Modern Warfare'], zeus: ['ZEUS', 'Call of Duty: Black Ops Cold War'], lazarus: ['LAZR', 'Call of Duty: Modern Warfare 2 Campaign Remastered'], fore: ['FORE', 'Call of Duty: Vanguard'], auks: ['AUKS', 'Call of Duty'], destiny2: ['DST2', 'Destiny 2'] }
/// Battle.net games: its own list of what is installed (Agent\product.db: each game's code and folder), with names from Windows' list of programs. Battle.net starts each one by its code.
export function battleGames({ db = path.join(process.env.ProgramData || 'C:/ProgramData', 'Battle.net/Agent/product.db'), apps = [] } = {}) {
  const rows = [], un = arr(apps).filter(a => /Blizzard Uninstaller/i.test(a?.un ?? '')), uid = a => /--uid=("?)([\w.-]+)\1/.exec(a.un)?.[2]?.toLowerCase(), str = v => v ? Buffer.from(v).toString('utf8') : ''
  try { for (const p of proto(fs.readFileSync(db))[1] ?? []) try { const r = proto(p), s = r[3]?.[0] ? proto(r[3][0]) : {}; rows.push({ uid: str(r[1]?.[0]).toLowerCase(), code: str(r[2]?.[0]), dir: str(s[1]?.[0]) }) } catch {} } catch { /* no Battle.net, or a newer format: Windows' list still names its games */ }
  for (const a of un) { const u = uid(a); if (u && BNET[u] && !rows.some(r => r.uid === u)) rows.push({ uid: u, code: BNET[u][0], dir: a.dir }) }
  const me = rows.find(r => r.uid === 'battle.net'), bna = un.find(a => uid(a) === 'battle.net'), exe = [me?.dir && path.join(me.dir, 'Battle.net.exe'), bna?.dir && path.join(bna.dir, 'Battle.net.exe'), 'C:/Program Files (x86)/Battle.net/Battle.net.exe'].find(f => f && has(f))
  return rows.filter(r => r.uid && !/^(agent|battle\.net|bna)$/.test(r.uid) && /^[\w-]+$/.test(r.code) && r.dir && has(r.dir)).map(r => { const a = un.find(x => uid(x) === r.uid), icon = pick(a?.icon)
    return { id: 'bnet:' + r.uid, from: 'Battle.net', name: a?.name || BNET[r.uid]?.[1] || path.basename(path.resolve(r.dir)), dir: path.resolve(r.dir), icon: icon ?? exe, installed: true, ...exe ? { exe: path.resolve(exe), args: ['--exec=launch ' + r.code] } : icon && /\.exe$/i.test(icon) ? { exe: icon } : {} } }).filter(g => g.exe)
}
/// EA app games, from Windows' list of programs (EA's installer leaves its Cleanup.exe there) and the __Installer\installerdata.xml in each game's folder, which names the program that starts it. The game brings up the EA app itself.
export function eaGames({ apps = [] } = {}) {
  return arr(apps).filter(a => /EAInstaller[\\/]/i.test(a?.un ?? '') && a.dir && has(a.dir)).flatMap(a => { const x = read(path.join(a.dir, '__Installer/installerdata.xml')), t = /<gameTitle\b[^>]*locale="en_US"[^>]*>([^<]+)</i.exec(x)?.[1]
    const own = [...x.matchAll(/<launcher\b[^>]*>([\s\S]*?)<\/launcher>/gi)].map(m => m[1]).filter(l => !/<trial>\s*1\s*<\/trial>/i.test(l)).map(l => /<filePath>([^<]+)<\/filePath>/i.exec(l)?.[1]).filter(Boolean).map(f => path.join(a.dir, xml(f).replace(/^\[[^\]]*\]/, ''))).find(f => /\.exe$/i.test(f) && has(f)), icon = pick(a.icon), exe = own ?? (icon && /\.exe$/i.test(icon) ? icon : starter(a.dir, a.name || xml(t)))
    return exe ? [{ id: 'ea:' + (/^\{[\w-]+\}$/.test(a.key ?? '') ? a.key.slice(1, -1).toLowerCase() : hash(a.dir)), from: 'EA', name: a.name || xml(t) || path.basename(path.resolve(a.dir)), dir: path.resolve(a.dir), icon: icon ?? exe, installed: true, exe }] : [] })
}
/// Ubisoft Connect games: its own list of installs in the registry, with names from Windows' list of programs. Started through Ubisoft Connect by number.
export function ubiGames({ ubi = [], apps = [], uris } = {}) {
  return arr(ubi).filter(u => /^\d+$/.test(u?.id ?? '') && u.dir && has(u.dir)).map(u => { const a = arr(apps).find(x => x?.key === 'Uplay Install ' + u.id), icon = pick(a?.icon), name = a?.name || path.basename(path.resolve(u.dir)), via = can(uris, 'uplay'), exe = via ? null : starter(u.dir, name)
    return { id: 'ubi:' + u.id, from: 'Ubisoft', name, dir: path.resolve(u.dir), icon: icon ?? exe, installed: true, ...via ? { run: `uplay://launch/${u.id}/0` } : exe ? { exe } : {} } }).filter(g => g.run || g.exe)
}
const RIOT = { league_of_legends: 'League of Legends', valorant: 'VALORANT', bacon: 'Legends of Runeterra', lion: '2XKO' }
/// Riot games, from the Riot Client's own files (RiotClientInstalls.json and Metadata\<game>.<patchline>) and Windows' list of programs. The Riot Client starts each one by name.
export function riotGames({ root = path.join(process.env.ProgramData || 'C:/ProgramData', 'Riot Games'), apps = [] } = {}) {
  const inst = json(path.join(root, 'RiotClientInstalls.json')) ?? {}, found = new Map(), add = (product, line, o) => { if (!/^[\w-]+$/.test(product) || !/^[\w-]+$/.test(line) || product === 'riot_client') return; const k = product + '.' + line, g = found.get(k) ?? {}; for (const [x, v] of Object.entries(o)) g[x] ||= v; found.set(k, g) }
  for (const e of list(path.join(root, 'Metadata'))) { const m = /^([\w-]+)\.([\w-]+)$/.exec(e.name); if (!e.isDirectory() || !m) continue; const here = path.join(root, 'Metadata', e.name), y = read(path.join(here, e.name + '.product_settings.yaml')), v = k => new RegExp('^\\s*' + k + ':\\s*"?([^"\\r\\n]*)"?\\s*$', 'm').exec(y)?.[1]?.trim(); add(m[1], m[2], { dir: v('product_install_full_path'), name: v('shortcut_name')?.replace(/\.lnk$/i, ''), icon: path.join(here, e.name + '.ico') }) }
  for (const a of arr(apps)) { const m = /^Riot Game ([\w-]+)\.([\w-]+)$/.exec(a?.key ?? ''); if (m) add(m[1], m[2], { dir: a.dir, name: a.name, icon: unq(a.icon), client: unq(/^\s*("[^"]+"|\S+)/.exec(a.un ?? '')?.[1]) }) }
  return [...found].flatMap(([k, g]) => { const [product, line] = k.split('.'), client = [...Object.entries(inst.associated_client ?? {}).filter(([d]) => g.dir && low(d) === low(g.dir)).map(([, c]) => c), g.client, inst.rc_live, inst.rc_default].find(c => typeof c === 'string' && /RiotClientServices\.exe$/i.test(c) && has(c)); if (!g.dir || !has(g.dir) || !client) return []
    return [{ id: 'riot:' + k, from: 'Riot', name: g.name || RIOT[product] || product, dir: path.resolve(g.dir), icon: pick(g.icon) ?? path.resolve(client), installed: true, exe: path.resolve(client), args: ['--launch-product=' + product, '--launch-patchline=' + line] }] })
}
/// Rockstar games, from Rockstar's own registry keys and Windows' list of programs. Each one's Play*.exe brings up the Rockstar launcher first.
export function rockstarGames({ rgl = [], apps = [] } = {}) {
  const NO = /^(launcher|rockstar games (launcher|social club)|.*language switcher)$/i, seen = new Set(), out = []
  for (const r of [...arr(rgl), ...arr(apps).filter(a => /^Rockstar Games/i.test(a?.pub ?? ''))]) { if (!r?.name || NO.test(r.name) || !r.dir || !has(r.dir) || seen.has(low(r.dir))) continue; seen.add(low(r.dir))
    const play = list(r.dir).find(e => e.isFile() && /^play\w*\.exe$/i.test(e.name)), exe = play ? path.join(r.dir, play.name) : starter(r.dir, r.name); if (exe) out.push({ id: 'rockstar:' + hash(path.resolve(r.dir)), from: 'Rockstar', name: r.name, dir: path.resolve(r.dir), icon: pick(r.icon) ?? exe, installed: true, exe }) }
  return out
}
/// Amazon Games, from Windows' list of programs: its remover names each game's product. Started through the Amazon Games app, else by the program the game's fuel.json names.
export function amazonGames({ apps = [], uris } = {}) {
  return arr(apps).flatMap(a => { const id = /Amazon Game Remover\.exe"?\s.*?-p\s+"?([\w.-]+)/i.exec(a?.un ?? '')?.[1]; if (!id || !a.dir || !has(a.dir)) return []; const f = json(path.join(a.dir, 'fuel.json'))?.Main?.Command, own = typeof f === 'string' && /\.exe$/i.test(f) && has(path.join(a.dir, f)) ? path.join(a.dir, f) : null, via = can(uris, 'amazon-games'), exe = own ?? (via ? null : starter(a.dir, a.name))
    return via || exe ? [{ id: 'amazon:' + id, from: 'Amazon', name: a.name || path.basename(path.resolve(a.dir)), dir: path.resolve(a.dir), icon: pick(a.icon) ?? exe, installed: true, ...via ? { run: 'amazon-games://play/' + id } : {}, ...exe ? { exe } : {} }] : [] })
}
/// itch games: the itch app leaves a receipt in each game's folder (.itch\receipt.json.gz) with its name and cover picture.
export function itchGames(roots = process.env.APPDATA ? [path.join(process.env.APPDATA, 'itch/apps')] : []) {
  const out = []; for (const r of roots) for (const e of list(r)) { if (!e.isDirectory()) continue; const dir = path.join(r, e.name); let t; try { t = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, '.itch/receipt.json.gz'))).toString('utf8')) } catch { continue } const g = t?.game ?? {}; if (g.classification && g.classification !== 'game') continue
    const name = g.title || e.name, exe = starter(dir, name), cover = [g.stillCoverUrl, g.coverUrl].find(web); if (exe) out.push({ id: 'itch:' + (Number.isInteger(g.id) ? g.id : hash(dir)), from: 'itch', name, dir: path.resolve(dir), icon: exe, installed: true, exe, ...cover ? { art: { cover, tile: true } } : {} }) }
  return out
}
const NOT = /unins|setup|install|redist|crash|report|helper|launcher_?helper|dxweb|vc_?red|dotnet|update|patch|config|settings|server|editor|benchmark|anticheat|easyanti|battleye|cef|webhelper|quicksfv|touchup|cleanup|7z|activation/i
/// The program that starts a game in a plain folder: the one named like the folder, else the biggest that is not a helper.
export function starter(dir, name = path.basename(dir)) {
  const found = [], words = name.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2), look = (d, deep) => { for (const e of list(d)) { const f = path.join(d, e.name); if (e.isDirectory()) { if (deep < 3 && !/redist|directx|support|_commonredist|engine|mono|dotnet|\.git/i.test(e.name)) look(f, deep + 1) } else if (/\.exe$/i.test(e.name) && !NOT.test(e.name)) try { const b = e.name.toLowerCase(); found.push({ f, s: fs.statSync(f).size / 2 ** 20 / (1 + deep * .6) + (words.some(w => b.includes(w)) ? 400 : 0) + (b.replace(/[^a-z0-9]/g, '') === words.join('') + 'exe' ? 800 : 0) }) } catch {} } }
  look(dir, 0); return found.sort((a, b) => b.s - a.s)[0]?.f ?? null
}
/// A game's own MicrosoftGame.config (an Xbox PC game's, in <XboxGames>\<game>\Content): its name, program, Store id, Xbox title number and pictures.
export function gameConfig(dir) {
  const t = read(path.join(dir, 'MicrosoftGame.config')); if (!/<Game\b/.test(t)) return null; const tag = n => new RegExp(`<${n}\\b([^>]*)>`, 'i').exec(t)?.[1] ?? '', at = (s, a) => { const v = new RegExp(`\\b${a}\\s*=\\s*"([^"]*)"`, 'i').exec(s)?.[1]; return v ? xml(v) : undefined }, inner = n => { const v = new RegExp(`<${n}>\\s*([^<]*?)\\s*</${n}>`, 'i').exec(t)?.[1]; return v ? xml(v) : undefined }
  const v = tag('ShellVisuals'), exe = at(tag('Executable'), 'Name'), tid = inner('TitleId'), name = at(v, 'DefaultDisplayName')
  return { name: name && !/^ms-resource:/i.test(name) ? name : undefined, exe: exe && /\.exe$/i.test(exe) ? exe : undefined, store: inner('StoreId'), title: tid && /^[0-9a-f]+$/i.test(tid) ? String(parseInt(tid, 16)) : undefined, logos: ['Square480x480Logo', 'Square150x150Logo', 'StoreLogo', 'Square44x44Logo'].map(k => at(v, k)).filter(Boolean), wide: [at(v, 'SplashScreenImage')].filter(Boolean), bg: at(v, 'BackgroundColor') }
}
const FOLDERS = ['Games', 'My Games', 'PC Games', 'GOG Games', 'Epic Games', 'XboxGames', 'EA Games', 'Origin Games', 'Ubisoft Games', 'Itch', 'Program Files/EA Games', 'Program Files/Epic Games', 'Program Files (x86)/GOG Galaxy/Games', 'Program Files (x86)/Ubisoft/Ubisoft Game Launcher/games', 'Program Files (x86)/Origin Games']
/// more: folders you added yourself. taken: launchers' game folders, left out here, and so is a folder that holds one (an Xbox game lives in <folder>\Content).
export function folderGames(drives, more = [], taken = []) {
  const used = taken.filter(Boolean).map(low), out = [], seen = new Set(), roots = [...drives.flatMap(d => FOLDERS.map(f => path.join(d, f))), ...more]
  for (const r of roots) { const key = path.resolve(r).toLowerCase(); if (seen.has(key) || !has(r)) continue; seen.add(key)
    for (const e of list(r)) { if (!e.isDirectory() || /^(steam(library)?|launcher|directxredist|gamesave|\$.*|common)$/i.test(e.name)) continue; const dir = path.join(r, e.name), k = low(dir); if (used.some(u => u === k || u.startsWith(k + path.sep)) || has(path.join(dir, 'steamapps'))) continue
      /* an Xbox game Windows doesn't list for you (installed for another account, or before Windows was put on again): its own config says its name, program and pictures, and the Xbox app's page can add it back */
      const C = path.join(dir, 'Content'), c = /XboxGames$/i.test(r) ? gameConfig(C) : null; if (c) { const exe = c.exe && path.resolve(C, c.exe), ok = exe && low(exe).startsWith(low(C) + path.sep) && has(exe), art = xboxArt({ dir: C, logos: c.logos, wide: c.wide, bg: c.bg }), page = xboxPage(c.store); if (!ok && !page) continue; out.push({ id: 'dir:' + hash(dir), from: 'Xbox', name: c.name ?? e.name, dir, installed: !!ok, ...ok ? { icon: exe, exe } : {}, ...page ? { page, store: c.store } : {}, ...c.title ? { title: c.title } : {}, ...art ? { art } : {} }); continue }
      const exe = starter(dir); if (!exe) continue; const from = /XboxGames$/i.test(r) ? 'Xbox' : /GOG/i.test(r) ? 'GOG' : /EA Games|Origin/i.test(r) ? 'EA' : /Ubisoft/i.test(r) ? 'Ubisoft' : 'Folder'
      out.push({ id: 'dir:' + hash(dir), from, name: e.name, dir, icon: exe, installed: true, exe }) } }
  return out
}
export async function scan({ folders = [], extra = {}, sys } = {}) {
  sys ??= await system(); const steam = sys.steam && has(sys.steam) ? path.resolve(sys.steam) : null, s = steam ? steamGames(steam, extra) : { accounts: [], games: [], libs: [] }, safe = (f, no = []) => { try { return f() } catch { return no } }
  const uris = sys.uris ? new Set(arr(sys.uris)) : null, apps = arr(sys.apps), E = sys.epic || EPIC, epic = safe(() => epicGames(path.join(E, 'Manifests'), path.join(E, 'Catalog/catcache.bin'), uris))
  const gog = arr(sys.gog).filter(g => g.exe && has(g.exe)).map(g => ({ id: 'gog:' + g.id, from: 'GOG', name: g.name, dir: g.dir, icon: g.exe, installed: true, exe: g.exe }))
  /* Xbox games: Gaming Services' list (with the Xbox app's pictures and minutes, and PC Game Pass), and packages whose own folder has their pictures */
  const listed = safe(() => xboxGames(sys.xgames, sys.xstore)), onDisk = new Map(listed.map(g => [g.family, g]))
  const disk = arr(sys.xbox).filter(x => x?.app && x.family && !XBOX_NOT.test(x.family)).map(x => { const art = safe(() => xboxArt(x), null), r = onDisk.get(x.family), aumid = `${x.family}!${x.app}`; onDisk.delete(x.family); return { ...r, id: 'xbox:' + x.family, from: 'Xbox', name: [x.name, x.visual, x.title, r?.name].find(n => n && !/^ms-resource/.test(n)) ?? x.family.split('_')[0].split('.').pop(), family: x.family, aumid, dir: x.dir, icon: 'shell:AppsFolder\\' + aumid, installed: true, run: 'shell:AppsFolder\\' + aumid, ...r?.art ?? art ? { art: r?.art ?? art } : {} } })
  const xbox = [...disk, ...listed.filter(g => !g.family || onDisk.has(g.family))]
  const more = [() => battleGames({ apps }), () => eaGames({ apps }), () => ubiGames({ ubi: sys.ubi, apps, uris }), () => riotGames({ apps }), () => rockstarGames({ rgl: sys.rgl, apps }), () => amazonGames({ apps, uris }), () => itchGames([...process.env.APPDATA ? [path.join(process.env.APPDATA, 'itch/apps')] : [], ...arr(sys.drives).map(d => path.join(d, 'Itch'))])].flatMap(f => safe(f))
  const seen = new Set(), mine = [...epic, ...xbox, ...gog, ...more].filter(g => !g.dir || !seen.has(low(g.dir)) && seen.add(low(g.dir))) /* one game folder, one card: the first launcher that has it */
  const rest = folderGames(arr(sys.drives), folders, mine.map(g => g.dir)); for (const g of [...s.games, ...mine, ...rest]) if (g.installed && g.dir && !g.added) g.added = born(g.dir) /* when it was installed: its folder's birth */; let index; const lookup = k => (index ??= steam ? safe(() => steamIndex(steam), new Map()) : new Map()).get(k)
  return { steam, accounts: s.accounts, libs: s.libs, games: sorted(merge(s.games, [...mine, ...rest], { lookup, local: id => steam ? art(steam, id) : {} })) }
}
const born = d => { try { return fs.statSync(d).birthtimeMs || 0 } catch { return 0 } }
export const sorted = games => games.sort((a, b) => (b.last ?? 0) - (a.last ?? 0) || String(a.name ?? '').localeCompare(String(b.name ?? '')))

// ---- one library: the same game on several launchers is one card, and the launchers share what each knows
const ROMAN = { ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16 }
// editions that are the same game: only these words, only at the end, and only with "edition" (but for Game of the Year and the Windows 10 names of Store games)
const EDITION = /\s(?:(?:the\s)?game of the year(?:\sedition)?|goty(?:\sedition)?|(?:definitive|complete|deluxe|digital deluxe|ultimate|gold|standard|premium|enhanced|(?:\d+(?:st|nd|rd|th)\s)?anniversary|collectors|legendary|platinum|launch|pc|windows 10|windows|steam|microsoft store|xbox)\sedition|(?:for\s)?windows(?:\s10)?)$/
/// A game's name as every launcher would write it: no case, accents, ™ ® © or punctuation, "&" as "and", roman numerals as numbers, and no edition at the end. Names that are the same this way are the same game; nothing looser, so Doom and Doom Eternal stay apart.
export function same(name) {
  let s = String(name ?? '').replace(/[™®©℠]/g, ' ').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').map(w => ROMAN[w] ?? w).join(' ')
  for (let i = 0; i < 3; i++) { const t = s.replace(EDITION, '').trim(); if (t === s || !t) break; s = t }
  return s
}
const CDN = 'https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/'
/// Steam's public pictures for an app, for when this PC has none of its own.
export const steamCdn = id => ({ cover: `${CDN}${id}/library_600x900.jpg`, hero: `${CDN}${id}/library_hero.jpg`, logo: `${CDN}${id}/logo.png` })
/// Every game in Steam's store cache on this PC, by its same() name -> app number. Only used to borrow pictures.
export function steamIndex(steam) { const out = new Map(); for (const [id, v] of names(steam, true)) if (v.type === 'game') { const k = same(v.name); if (k.length > 1 && !out.has(k)) out.set(k, id) } return out }
/// One card per game. Other launchers' games join the Steam game with the same name, or one another; two Steam apps never join (each has its own accounts). via: every launcher that has it.
/// The card shares: pictures (Steam's own on this PC first, then the launchers', then Steam's public ones, then Store tiles), the last time played across them and the hours. lookup: same() name -> a Steam app number, to borrow pictures; local: app number -> Steam's pictures on this PC.
export function merge(steamList, others, { lookup = () => null, local = () => ({}) } = {}) {
  const cards = [], by = new Map(), add = (k, c) => { if (k.length > 1 && !by.has(k)) by.set(k, c) }
  for (const g of [...steamList].sort((a, b) => b.installed - a.installed || (b.min ?? 0) - (a.min ?? 0))) { const c = { g, via: [g] }; cards.push(c); add(same(g.name), c) } /* the installed, most played Steam app takes the name if two share one */
  for (const g of others) { const k = same(g.name), c = k.length > 1 && by.get(k); if (c) c.via.push(g); else { const n = { g, via: [g] }; cards.push(n); add(k, n) } }
  return cards.map(({ g, via }) => {
    const st = via.find(v => v.from === 'Steam'), app = st?.app ?? lookup(same(g.name)), own = via.filter(v => v !== st && v.art), pics = [st?.art, !st && app && local(app), ...own.filter(v => !v.art.tile).map(v => v.art), app && steamCdn(app), ...own.filter(v => v.art.tile).map(v => v.art)].filter(a => a && Object.keys(a).length), art = {}
    for (const k of ['cover', 'hero', 'logo']) { const p = pics.find(a => a[k] || k === 'hero' && a.wide); if (!p) continue; art[k] = p[k] ?? p.wide; if (k === 'cover' && p.tile) { art.tile = true; if (p.bg) art.bg = p.bg } }
    const top = k => Math.max(0, ...via.map(v => v[k] ?? 0)), sum = k => via.reduce((s, v) => s + (v[k] ?? 0), 0), last = top('last'), min = sum('min'), two = sum('two'), updated = top('updated'), added = Math.max(0, ...via.filter(v => v.installed).map(v => v.added ?? 0))
    return { ...g, name: String(g.name ?? ''), installed: via.some(v => v.installed), froms: [...new Set(via.map(v => v.from))], via, ...last ? { last } : {}, ...min ? { min } : {}, ...two ? { two } : {}, ...updated ? { updated } : {}, ...added ? { added } : {}, icon: g.icon ?? via.find(v => v.icon)?.icon, ...Object.keys(art).length ? { art } : {} }
  })
}

// ---- the best guess of what you want to play now
const DAY = 864e5, WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }
const band = t => { const h = new Date(t).getHours(); return h < 5 || h >= 22 ? 'late night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening' }, weekend = t => [0, 6].includes(new Date(t).getDay())
/// The installed games you most likely want to play now, best first, each with a few words why. Only this PC's own facts: when each was last played and its hours (also the last two weeks'), ready or waiting on an update, just installed or updated, the times of day and week you play it (Steam's last time per account, and each start from here), and whether you played it from here.
/// now counts by the hour, so the order holds still while you look. plays: game -> the times it was started from here. used: game -> played from here before (a launcher or account remembered).
export function guess(games, { now = Date.now(), plays = {}, used = () => false, top = 12 } = {}) {
  now -= now % 36e5; const today = midnight(now), here = band(now), out = []
  for (const g of games) { if (!g.installed || g.from === 'Watch') continue
    const last = g.last ?? 0, d = last ? Math.max(0, now - last) / DAY : Infinity, rec = last ? Math.exp(-d / 10) : 0, active = Math.min(1, (g.two ?? 0) / 300), depth = Math.min(1, Math.log10(1 + (g.min ?? 0) / 60) / 2), h = last ? new Date(last).getHours() : 0
    const added = g.added ?? 0, upd = g.updated ?? 0, fresh = added && now - added < 7 * DAY && last < added ? Math.exp(-Math.max(0, now - added) / (3 * DAY)) : 0, renewed = !fresh && upd && now - upd < 3 * DAY && last < upd ? Math.exp(-Math.max(0, now - upd) / (1.5 * DAY)) : 0
    const times = [...Object.values(g.by ?? {}).map(x => x?.last), ...plays[g.id] ?? []].filter(t => t > 0 && now - t < 180 * DAY), match = times.filter(t => band(t) === here).length, ends = times.filter(t => weekend(t)).length, habit = times.length ? match / times.length * Math.min(1, times.length / 3) : 0
    const score = 3 * rec + 2 * active + .8 * depth * Math.max(rec, .15) + 2.2 * fresh + .6 * renewed + 1.2 * habit + (weekend(now) && times.length ? .3 * ends / times.length : 0) + (used(g.id) ? .3 : 0) - (g.update ? .6 : 0)
    const why = fresh > .2 ? 'Just installed' : last >= today ? (h < 5 && new Date(now).getHours() >= 5 ? 'Played last night' : 'Played today') : last >= today - DAY && h >= 17 ? 'Played last night' : match >= 2 && match * 2 >= times.length ? `Your usual ${here} game` : weekend(now) && ends >= 2 && ends === times.length ? 'Your usual weekend game' : last >= today - DAY ? 'Played yesterday' : renewed > .2 ? 'Just updated' : g.update ? 'Update waiting' : last >= today - 6 * DAY ? 'Played on ' + WEEK[new Date(last).getDay()] : (g.two ?? 0) >= 60 ? 'Played lots lately' : last >= today - 13 * DAY ? 'Played last week' : depth > .4 && d < 120 ? 'Pick up where you left off' : 'Ready to play'
    out.push({ id: g.id, why, score, last, name: String(g.name ?? '') }) }
  return out.sort((a, b) => b.score - a.score || b.last - a.last || a.name.localeCompare(b.name)).slice(0, top).map(({ id, why }) => ({ id, why }))
}
