// Apple Music works from here too (Tunes.exe sees both apps; prefs.musicApp: auto, spotify or apple). It has no sign-in: Apple gives its library, queue
// and Like only to paid developer accounts, so for it the player has the controls, volume, shuffle, repeat and a search of Apple's public catalogue.
// Spotify on the desktop. What is playing, the cover, play/pause/skip and Spotify's volume come from Windows' own media controls
// (Media.exe), so they work with no sign-in. Like and Spotify's AI DJ need Spotify's Web API: you sign in once, on Spotify's own page
// (PKCE: no password or secret ever reaches the desktop). The key Spotify hands back stays in data/spotify.json on this PC and goes
// only to Spotify. The sign-in listens on 127.0.0.1 only, and only until Spotify answers.
// The full player (queue, library, search, recently played, devices, shuffle and repeat) uses the same sign-in, with a few more scopes:
// a sign-in from before them still does Like and DJ, and the player asks once to sign in again for the rest.
// With no Explorer (the whole-desktop edition) Windows' media controls never answer, so the same comes from the Web API instead.
// Pressing play with Spotify closed starts the Spotify app hidden in the background and plays there; its window never shows unless you open it.
import { spawn, execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import http from 'node:http'
import readline from 'node:readline'

const PORT = 47930, BACK = `http://127.0.0.1:${PORT}/spotify`, DJ = 'spotify:playlist:37i9dQZF1EYkqdzj48dyYq' /* Spotify's own DJ */
const OLD = 'user-library-read user-library-modify user-read-playback-state user-modify-playback-state user-read-currently-playing'
const SCOPES = OLD + ' user-read-recently-played playlist-read-private playlist-read-collaborative'
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const DOS = new Set(['toggle', 'play', 'pause', 'next', 'prev', 'seek', 'vol', 'mute', 'shuffle', 'repeat', 'hide', 'show'])
/* covers come from Spotify's own picture servers only; the screen gets them as data: addresses, so it never reaches out itself */
const ART_HOST = /^https:\/\/([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com|mzstatic\.com)\//i
const sleep = ms => new Promise(r => setTimeout(r, ms))

/// where the Spotify app is on this PC: the classic install, or the Microsoft Store one (its "Spotify.exe" alias, else its AppsFolder id)
export function findSpotify(env = process.env, exists = f => { try { fs.lstatSync(f); return true } catch { return false } } /* lstat: the Store app's alias is a link existsSync cannot follow */, list = d => { try { return fs.readdirSync(d) } catch { return [] } }) {
  const classic = env.APPDATA && path.join(env.APPDATA, 'Spotify', 'Spotify.exe'); if (classic && exists(classic)) return { exe: classic, args: ['--minimized'] }
  const alias = env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'Spotify.exe'); if (alias && exists(alias)) return { exe: alias, args: ['--minimized'] }
  const pfn = env.LOCALAPPDATA && list(path.join(env.LOCALAPPDATA, 'Packages')).find(n => /^SpotifyAB\.SpotifyMusic_/i.test(n)); if (pfn) return { exe: 'explorer.exe', args: ['shell:AppsFolder\\' + pfn + '!Spotify'] }
  return null
}
/// the Apple Music app (Microsoft Store only)
export function findApple(env = process.env, list = d => { try { return fs.readdirSync(d) } catch { return [] } }) {
  const pfn = env.LOCALAPPDATA && list(path.join(env.LOCALAPPDATA, 'Packages')).find(n => /^AppleInc\.AppleMusicWin_/i.test(n)); return pfn ? { exe: 'explorer.exe', args: ['shell:AppsFolder\\' + pfn + '!App'], pfn } : null
}
/* what the installed app says it is: its real app id, and the kinds of link it opens itself */
const ABOUT = `$p = Get-AppxPackage AppleInc.AppleMusicWin | Select-Object -First 1; if ($p) { $m = Get-AppxPackageManifest $p; $a = @($m.Package.Applications.Application)[0]; @{ id = $p.PackageFamilyName + '!' + $a.Id; links = @($a.Extensions.Extension | ForEach-Object { $_.Protocol.Name } | Where-Object { $_ }) } | ConvertTo-Json -Compress }`
const aboutApple = () => new Promise(r => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ABOUT], { windowsHide: true, timeout: 15e3 }, (e, out) => { try { r(JSON.parse(out)) } catch { r(null) } }))
let tapped = null /* the song being started in Apple Music */
const APPLE_URL = /^https:\/\/music\.apple\.com\/[^\s"'<>|^`\\]+$/
/* minimises any Spotify window that shows up in the next 20 seconds, without bringing it forward (SW_SHOWMINNOACTIVE), each window once */
const HIDE = `Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int c); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
$done=@{}; $end=(Get-Date).AddSeconds(20); while((Get-Date) -lt $end){ Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { $h=$_.MainWindowHandle; if(-not $done[[string]$h] -and [U.W]::IsWindowVisible($h) -and -not [U.W]::IsIconic($h)){ [void][U.W]::ShowWindowAsync($h,7); $done[[string]$h]=1 } }; Start-Sleep -Milliseconds 120 }`

/** A video or film starts in another app: the music pauses, and resumes when it stops, unless you changed the music meanwhile. */
const hideFor = app => app === 'apple' ? HIDE.replace('Get-Process Spotify', 'Get-Process AppleMusic') : HIDE
export function videoHold({ act, pauseFor = () => true, current, wait = 1500, mine = 2500, clock = Date.now, later = setTimeout, stop = clearTimeout }) {
  const hold = { on: false, at: 0, t: 0 }
  return m => {
    if (!m.on) { hold.on = false; stop(hold.t); return }
    if (m.other && m.playing && !hold.on && pauseFor()) { hold.on = true; hold.at = clock(); stop(hold.t); act('pause'); return }
    if (!hold.on) return
    if (m.playing && (!m.other || clock() - hold.at > mine)) { hold.on = false; stop(hold.t); return } /* you started it again yourself */
    if (!m.other && !m.playing) { stop(hold.t); hold.t = later(() => { const c = current(); if (hold.on && !c.other && !c.playing) { hold.on = false; act('play') } }, wait) }
    else stop(hold.t)
  }
}
export function spotify({ here, data, say, toast, track, killTree, want, open, pauseFor = () => false, fetch: get = globalThis.fetch, nap = sleep, host = os.hostname(),
  tap = (exe, args) => new Promise(r => { tapped?.kill(); const c = tapped = execFile(exe, args, { windowsHide: true, timeout: 45e3 }, e => r(c !== tapped ? null : e ? (typeof e.code === 'number' ? e.code : 1) : 0)) }) /* a newer tap takes over: null */,
  find = findSpotify, findA = findApple, about = aboutApple, which = () => 'auto', region = () => { try { return /-([A-Z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1] ?? 'US' } catch { return 'US' } },
  running = () => new Promise(r => execFile('tasklist.exe', ['/FI', 'IMAGENAME eq Spotify.exe', '/NH', '/FO', 'CSV'], { windowsHide: true, timeout: 5000 }, (e, out) => r(!e && /"Spotify\.exe"/i.test(out ?? '')))),
  launch = app => { const c = spawn(app.exe, app.args, { detached: true, stdio: 'ignore', windowsHide: true }); c.on('error', () => { }); c.unref() } /* not tracked: Spotify keeps playing if the desktop closes */,
  hide = app => { const c = track(spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', hideFor(app)], { windowsHide: true, stdio: 'ignore' })); c.on('error', () => { }) } }) {
  const file = path.join(data, 'spotify.json')
  let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { }
  const keep = o => { cfg = { ...cfg, ...o }; for (const k in cfg) if (cfg[k] == null) delete cfg[k]; try { fs.writeFileSync(file + '.tmp', JSON.stringify(cfg)); fs.renameSync(file + '.tmp', file) } catch (e) { console.error('spotify keep', e.message) } }
  let beatOf = null, p = null, wait = 0, now = { on: false }, art = null, liked = null, songId = null, song = '', srv = null, pkce = null, looked = 0
  // ---- which app: the one you chose; on auto the one that is playing or played last, else the one that is installed (Spotify if both are)
  let has = null, hasAt = 0, last = null, pinned = null, told = null, info = null, hold = 0
  const pref = () => { const w = which(); return w === 'spotify' || w === 'apple' ? w : 'auto' }
  const installed = () => { if (!has || Date.now() - hasAt > 15e3) { hasAt = Date.now(); has = { spotify: !!find(), apple: !!findA() } } return has }
  const app = () => { const w = pref(); if (w !== 'auto') { const h = installed(), o = w === 'apple' ? 'spotify' : 'apple'; return !h[w] && h[o] ? o : w } /* chosen but not on this PC, and the other is: the other */ if (now.on) return now.app === 'apple' ? 'apple' : 'spotify'; const h = installed(); if (last && h[last]) return last; return h.apple && !h.spotify ? 'apple' : 'spotify' }
  const linked = () => !!(cfg.client && cfg.refresh)
  /// signed in with every scope the full player needs (a sign-in from before the player has only the old ones: Like and DJ still work)
  const full = () => linked() && SCOPES.split(' ').every(s => (cfg.scope ?? OLD).split(' ').includes(s))
  const tell = (extra = {}) => { told = app(); say({ t: 'media', ...now, app: told, has: installed(), linked: linked(), full: full(), liked, ...extra }) }

  // ---- Media.exe: Windows' media controls for Spotify
  function run() {
    const both = path.join(here, 'Tunes.exe'), two = fs.existsSync(both), exe = two ? both : path.join(here, 'Media.exe') /* Media.exe knows Spotify only */, on = want() && fs.existsSync(exe), pin = two ? pref() : null
    if (Date.now() < hold) return /* switching apps: the old one pauses first */
    if (p && pinned !== pin && p.kill) { killTree(p); p = null; wait = 0; art = null; now = { on: false }; tell() } /* another app was chosen */
    if (on && !p && Date.now() > wait) {
      const c = p = track(spawn(exe, pin ? [pin, ...(pinned && pinned !== pin ? ['back'] : [])] : [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })); started = Date.now(); spoke = 0
      pinned = pin
      readline.createInterface({ input: c.stdout }).on('line', l => { if (p !== c) return; let m; try { m = JSON.parse(l) } catch { return } spoke = Date.now(); if (m.why === 'no media controls') return useWeb('Windows says it has no media controls'); if (!web) heard(m) })
      c.on('exit', () => { if (p === c) { p = null; wait = Date.now() + 5000 } }); c.on('error', () => { if (p === c) { p = null; wait = Date.now() + 60e3 } })
      c.stdin.on('error', () => { })
    }
    if (!on && p) { killTree(p); p = null; if (now.on) { now = { on: false }; tell() } }
    else if (told && told !== app()) tell()
    if (on && p && !web && !spoke && Date.now() - started > 8000) useWeb('Windows\' media controls never answered') /* no Explorer: they live in it */
    if (on && web) poll()
  }

  // ---- with no Explorer (the whole-desktop edition), Windows' media controls never answer: they are part of Explorer. Then what is
  // playing and the buttons come from Spotify's Web API instead (the same sign-in as Like and DJ), checked every 2 seconds.
  let web = false, started = 0, spoke = 0, polling = false, coverUrl = '', mutedFrom = null, signHint = false
  function useWeb(why) {
    if (web) return; web = true; console.error('spotify: ' + why + '; reading Spotify through its Web API instead')
    tell() /* the pill hears at once, even with nothing playing (it shows "Play something") */
    if (!linked() && !signHint) { signHint = true; toast('Without Explorer, the Spotify pill reads Spotify through your Spotify sign-in. Sign in once from the pill.') }
    poll()
  }
  async function poll() {
    if (polling || !linked()) return; polling = true
    try {
      const r = await api('GET', '/me/player'); if (!r.ok && r.status !== 204) return
      const st = r.j, it = st?.item
      if (!it || !it.name) { if (now.on) heard({ on: false }); return }
      const imgs = it.album?.images ?? it.images ?? [], url = (imgs.find(i => i.width && i.width <= 320) ?? imgs[0])?.url ?? ''
      let art = null
      if (url && url !== coverUrl) { try { const g = await get(url, { signal: AbortSignal.timeout?.(8e3) }); if (g.ok) { art = 'data:' + (g.headers.get('content-type') || 'image/jpeg') + ';base64,' + Buffer.from(await g.arrayBuffer()).toString('base64'); coverUrl = url } } catch { } }
      const vol = st.device?.volume_percent, rep = st.repeat_state
      heard({ on: true, title: it.name, artist: (it.artists ?? (it.show ? [it.show] : [])).map(a => a.name).join(', '), album: it.album?.name ?? it.show?.name ?? '',
        playing: !!st.is_playing, pos: (st.progress_ms ?? 0) / 1000, dur: (it.duration_ms ?? 0) / 1000, vol: vol == null ? null : vol / 100, mute: vol === 0 && mutedFrom != null,
        shuffle: !!st.shuffle_state, repeat: rep === 'context' ? 'list' : rep === 'track' ? 'track' : 'off', other: null, next: true, prev: true, ...(art ? { art } : {}) })
    } catch (e) { console.error('spotify poll', e.message) } finally { polling = false }
  }
  async function webAct(what, v) {
    const n = +v, q = encodeURIComponent
    if (what === 'toggle') await api('PUT', now.playing ? '/me/player/pause' : '/me/player/play')
    else if (what === 'play' || what === 'pause') await api('PUT', '/me/player/' + what)
    else if (what === 'next' || what === 'prev') await api('POST', what === 'next' ? '/me/player/next' : '/me/player/previous')
    else if (what === 'seek' && isFinite(n)) await api('PUT', '/me/player/seek?position_ms=' + Math.max(0, Math.round(n * 1000)))
    else if (what === 'vol' && isFinite(n)) { mutedFrom = null; await api('PUT', '/me/player/volume?volume_percent=' + Math.round(Math.max(0, Math.min(1, n)) * 100)) }
    else if (what === 'mute') { if (mutedFrom != null) { const back = mutedFrom; mutedFrom = null; await api('PUT', '/me/player/volume?volume_percent=' + q(Math.round(back * 100))) } else { mutedFrom = now.vol ?? 0.5; await api('PUT', '/me/player/volume?volume_percent=0') } }
    else if (what === 'shuffle') await api('PUT', '/me/player/shuffle?state=' + !now.shuffle)
    else if (what === 'repeat') await api('PUT', '/me/player/repeat?state=' + ({ off: 'context', list: 'track', track: 'off' }[now.repeat] ?? 'context'))
    setTimeout(poll, 350)
  }
  const forVideo = videoHold({ act: w => act(w), pauseFor, current: () => now })
  function heard(m) {
    if (m.on && m.app && pref() !== 'auto' && m.app !== pref()) return /* a last word from the app you switched away from */
    if (m.app === 'apple' && m.proc) beatOf = m.proc
    if (m.art) { art = m.art }
    const { art: a, ...rest } = m; now = rest.on ? { ...rest } : { on: false, ...(rest.window ? { window: true } : {}) /* Apple Music's window is open, with nothing loaded */ }
    if (now.on) { last = now.app = now.app === 'apple' ? 'apple' : 'spotify'; if (last === 'apple') { const i = String(now.artist ?? '').indexOf(' \u2014 '); if (i > 0) { now.album ||= now.artist.slice(i + 3); now.artist = now.artist.slice(0, i) } } } /* Apple Music can put "artist \u2014 album" in the artist */ try { forVideo(now) } catch (e) { console.error('spotify hold', e) }
    const key = rest.on ? now.app + '\u0001' + rest.title + '\u0001' + rest.artist : ''
    if (key !== song) { song = key; liked = null; songId = null; if (key && now.app === 'spotify' && linked()) look() }
    tell(a ? { art: a } : {})
  }
  const act = (what, v) => { if (!DOS.has(what)) return; if (web && app() === 'spotify' && what !== 'hide' && what !== 'show') return void webAct(what, v).catch(e => console.error('spotify web', e.message)); if (!p) return; const n = +v; p.stdin.write(what + (v != null && isFinite(n) ? ' ' + n : '') + '\n') } /* the web route is Spotify's: Apple Music and its window always go to Tunes.exe */

  // ---- Apple Music: a search of Apple's public catalogue (no account, no key); what you tap opens in the app, or on its website without the app
  const APPLE = 'Apple Music', isApple = () => app() === 'apple'
  async function searchApple({ what, q }) {
    const out = { t: 'spotify.list', what, q, items: [], app: 'apple' }; if (what !== 'search') return say(out)
    const w = String(q ?? '').trim().slice(0, 200); if (!w) return say(out)
    const ask = async (entity, limit) => { try { const r = await get('https://itunes.apple.com/search?' + new URLSearchParams({ term: w, media: 'music', entity, limit, country: region() }), { signal: AbortSignal.timeout?.(12e3) }); return r.ok ? (await r.json()).results ?? [] : r.status } catch { return 0 } }
    const [s, a] = await Promise.all([ask('song', 12), ask('album', 6)])
    if (!Array.isArray(s) && !Array.isArray(a)) { toast(s === 403 || s === 429 ? 'Apple asked the desktop to slow down its searches. Try again in a minute.' : 'Apple Music did not answer. Check the connection and try again.'); return say({ ...out, fail: s || 1 }) }
    const songs = Array.isArray(s) ? s : [], ok = x => APPLE_URL.test(x.uri ?? ''), seen = new Set()
    out.items = songs.map(x => ({ uri: x.trackViewUrl, name: x.trackName ?? '', sub: x.artistName ?? '', img: x.artworkUrl100 ?? null, dur: Math.round((x.trackTimeMillis ?? 0) / 1000) })).filter(ok)
    out.artists = songs.filter(x => x.artistViewUrl && !seen.has(x.artistId) && seen.add(x.artistId)).map(x => ({ uri: x.artistViewUrl, name: x.artistName ?? '', sub: 'Artist', img: null, ctx: true, round: true })).filter(ok).slice(0, 3)
    out.albums = (Array.isArray(a) ? a : []).map(x => ({ uri: x.collectionViewUrl, name: x.collectionName ?? '', sub: 'Album · ' + (x.artistName ?? ''), img: x.artworkUrl100 ?? null, ctx: true })).filter(ok)
    for (const x of out.items) { found.delete(x.uri); found.set(x.uri, x) } while (found.size > 200) found.delete(found.keys().next().value)
    say(out); covers([out.items, out.albums].flat())
  }
  const found = new Map() /* the songs found, by link: their title and length find them on the app's page */
  async function openApple({ uri } = {}) {
    const a = findA(), show = () => act('show') /* if its window was hidden from the player */
    if (uri == null) { show(); if (a) { info ??= await about(); launch(info?.id ? { exe: 'explorer.exe', args: ['shell:AppsFolder\\' + info.id] } : a) } else open?.('ms-windows-store://search/?query=Apple%20Music'); return }
    if (!APPLE_URL.test(String(uri))) return
    if (a) info ??= await about(); const kind = a && ['musics', 'music', 'itmss', 'itms'].find(k => [info?.links ?? []].flat().some(l => String(l).toLowerCase() === k))
    const link = kind ? kind + '://' + uri.slice(8) : uri, it = found.get(uri), exe = path.join(here, 'Tunes.exe')
    if (kind && it?.name && fs.existsSync(exe)) { /* a song: it starts with Apple Music out of sight (Tunes.cs Song) */
      const r = await tap(exe, ['song', link, it.name, String(it.dur || 0)]); if (r === 2) toast('Opened in Apple Music, but it did not start by itself. Press play there.'); if (r !== 1) return }
    if (kind && fs.existsSync(exe)) { const c = tapped; tapped = null; c?.kill(); launch({ exe, args: ['page', link] }); toast('Opened in Apple Music.'); return } /* an album or artist (Tunes.cs Page) */
    show(); open?.(link); toast(kind ? 'Opened in Apple Music. Press play there to start it.' : 'Opened on the Apple Music website.')
  }
  /// its window goes out of sight and it plays on; a small guard brings the window back if Workstation closes
  function hideApple() { const exe = path.join(here, 'Tunes.exe'); if (!p || !fs.existsSync(exe)) return; launch({ exe, args: ['guard'] }); act('hide') }
  /// the switch in the player: what plays in the old app pauses, then the player follows the other one (the screen saves the choice itself)
  function swap(to) {
    if (to !== 'spotify' && to !== 'apple') return; const busy = now.on && now.playing && now.app !== to
    if (busy) act('pause'); hold = busy ? Date.now() + 400 : 0; setTimeout(run, busy ? 450 : 60)
    if (!installed()[to]) toast((to === 'apple' ? APPLE : 'Spotify') + ' is not installed on this PC yet.')
  }
  async function wakeApple() {
    if (waking) return; waking = true
    try {
      const a = findA(); if (!a) { toast('Apple Music is not installed on this PC. Get it from the Microsoft Store.'); return }
      say({ t: 'spotify.waking', on: true }); info ??= await about(); const id = info?.id || a.args[0].replace(/^shell:AppsFolder\\/, ''), quiet = path.join(here, 'Tunes.exe')
      if (fs.existsSync(quiet)) launch({ exe: quiet, args: ['launch', id] }) /* started out of sight: its window never shows or takes the focus (Tunes.cs Quiet) */
      else { try { hide('apple') } catch { } launch({ exe: 'explorer.exe', args: ['shell:AppsFolder\\' + id] }) }
      for (let i = 0; i < 40; i++) { if (now.on && now.app === 'apple') { if (!now.playing) act('play'); return } await nap(500) }
      toast('Apple Music is open but has nothing to play yet. Pick something in it first.')
    } finally { waking = false; say({ t: 'spotify.waking', on: false }) }
  }

  // ---- Spotify's Web API (only once you have signed in)
  async function token() {
    if (cfg.access && cfg.exp > Date.now() + 30e3) return cfg.access
    if (!linked()) return null
    const r = await get('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: cfg.refresh, client_id: cfg.client }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { if (j.error === 'invalid_grant') { keep({ refresh: null, access: null, exp: null }); tell(); toast('Spotify signed the desktop out. Sign in again from the Spotify player.') } return null }
    keep({ access: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000, refresh: j.refresh_token ?? cfg.refresh, scope: j.scope ?? cfg.scope }); return cfg.access
  }
  async function api(method, url, body) {
    for (let i = 0; i < 2; i++) {
      const t = await token(); if (!t) return { ok: false, status: 0 }
      const r = await get('https://api.spotify.com/v1' + url, { method, headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout?.(12e3) }).catch(() => null)
      if (!r) return { ok: false, status: 0 }
      if (r.status === 401 && i === 0) { cfg.exp = 0; continue }
      const text = await r.text().catch(() => ''); let j = null; try { j = text ? JSON.parse(text) : null } catch { }
      return { ok: r.ok, status: r.status, j }
    }
    return { ok: false, status: 401 }
  }
  /// which song this is on Spotify, and whether it is in your Liked Songs
  async function look() {
    const ask = song, at = ++looked
    try {
      const r = await api('GET', '/me/player/currently-playing'); if (at !== looked || ask !== song) return
      const it = r.j?.item; if (!it?.id) return
      songId = it.id; const c = await api('GET', '/me/library/contains?uris=' + encodeURIComponent('spotify:track:' + it.id)); if (at !== looked || ask !== song) return /* since Feb 2026 Liked Songs live under /me/library, by URI */
      if (Array.isArray(c.j)) { liked = !!c.j[0]; tell() }
    } catch (e) { console.error('spotify look', e.message) }
  }
  async function like() {
    if (!linked()) return say({ t: 'spotify.need', why: 'like' })
    if (!songId) await look(); if (!songId) return toast('Spotify did not say which song this is yet. Try again in a moment.')
    const to = !liked, r = await api(to ? 'PUT' : 'DELETE', '/me/library?uris=' + encodeURIComponent('spotify:track:' + songId))
    if (r.ok) { liked = to; tell() } else toast('Spotify did not take that' + (r.status ? ' (' + r.status + ')' : '') + '.')
  }
  async function dj() {
    if (!linked()) return say({ t: 'spotify.need', why: 'dj' })
    let r = await api('PUT', '/me/player/play', { context_uri: DJ })
    if (r.status === 404) { const d = await api('GET', '/me/player/devices'), dev = d.j?.devices?.find(x => x.type === 'Computer') ?? d.j?.devices?.[0]; if (dev) r = await api('PUT', '/me/player/play?device_id=' + encodeURIComponent(dev.id), { context_uri: DJ }) }
    if (r.ok) { toast('DJ is on'); return }
    open?.(DJ); toast('Opened DJ in Spotify') /* the Web API does not start DJ everywhere; Spotify's own page for it does */
  }

  // ---- the full player: lists, playing a song or playlist, shuffle and repeat, Spotify Connect devices
  const img = a => { const l = (a ?? []).filter(x => x?.url); if (!l.length) return null; l.sort((x, y) => (x.width ?? 640) - (y.width ?? 640)); return (l.find(x => (x.width ?? 640) >= 60) ?? l[l.length - 1]).url }
  const names = l => (l ?? []).map(a => a?.name).filter(Boolean).join(', ')
  const songOf = t => t?.uri ? { uri: t.uri, name: t.name ?? '', sub: names(t.artists) || t.show?.name || '', img: img(t.album?.images ?? t.images), dur: Math.round((t.duration_ms ?? 0) / 1000) } : null
  /* playlists: since Feb 2026 the count is items.total (tracks.total is the old name) */
  const listOf = p => p?.uri ? { uri: p.uri, name: p.name ?? '', sub: [p.owner?.display_name, (p.items ?? p.tracks)?.total != null ? (p.items ?? p.tracks).total + ' songs' : ''].filter(Boolean).join(' · ') || 'Playlist', img: img(p.images), ctx: true } : null
  const albumOf = a => a?.uri ? { uri: a.uri, name: a.name ?? '', sub: 'Album · ' + names(a.artists), img: img(a.images), ctx: true } : null
  const artistOf = a => a?.uri ? { uri: a.uri, name: a.name ?? '', sub: 'Artist', img: img(a.images), ctx: true, round: true } : null
  const devOf = d => d?.id ? { id: d.id, name: d.name ?? 'Device', type: d.type ?? '', on: !!d.is_active, vol: d.volume_percent ?? null, here: isHere(d), locked: !!d.is_restricted } : null
  const isHere = d => d?.type === 'Computer' && String(d.name ?? '').toLowerCase() === String(host).toLowerCase()
  const pickHere = l => (l ?? []).filter(d => d?.id && !d.is_restricted).sort((a, b) => isHere(b) - isHere(a) || (b.type === 'Computer') - (a.type === 'Computer'))[0]
  const thisPC = l => { const d = pickHere(l); return d && d.type === 'Computer' ? d : null } /* never a phone or speaker without asking */
  /// why Spotify said no, in words; a missing scope (a sign-in from before the player) asks for one more sign-in
  function problem(r, what = 'that') {
    const m = String(r.j?.error?.message ?? r.j?.error?.reason ?? '')
    if (r.status === 0) return toast('Spotify did not answer. Check the connection and try again.')
    if (r.status === 401 || /scope/i.test(m)) { say({ t: 'spotify.need', why: 'scope' }); return }
    if (r.status === 403 && /premium/i.test(m + (r.j?.error?.reason ?? ''))) return toast('Spotify only lets Premium accounts control playback from other apps.')
    if (r.status === 429) return toast('Spotify asked the desktop to slow down. Try again in a minute.')
    toast('Spotify did not do ' + what + ' (' + r.status + (m ? ': ' + m.slice(0, 80) : '') + ').')
  }
  const gate = why => { if (!linked()) { say({ t: 'spotify.need', why }); return false } if (!full()) { say({ t: 'spotify.need', why: 'scope' }); return false } return true }
  /// one list for the player's tabs: queue, library (Liked Songs and playlists), liked (all Liked Songs), recent, search, devices, playlist (its songs)
  async function list({ what, q, id, more }) {
    if (what !== 'devices' && !gate(what)) return say({ t: 'spotify.list', what, q, items: [], need: true })
    const enc = encodeURIComponent, out = { t: 'spotify.list', what, q, id, items: [] }
    if (what === 'queue') { const r = await api('GET', '/me/player/queue'); if (!r.ok && r.status !== 204) return problem(r, 'the queue'), say({ ...out, fail: r.status }); out.now = songOf(r.j?.currently_playing); out.items = (r.j?.queue ?? []).map(songOf).filter(Boolean).slice(0, 40) }
    else if (what === 'library') {
      const [t, p] = await Promise.all([api('GET', '/me/tracks?limit=50'), api('GET', '/me/playlists?limit=50')])
      if (!t.ok && !p.ok) return problem(t.ok ? p : t, 'your library'), say({ ...out, fail: t.status || p.status })
      out.liked = { total: t.j?.total ?? 0, items: (t.j?.items ?? []).map(x => songOf(x.track ?? x.item)).filter(Boolean) }; out.items = (p.j?.items ?? []).map(listOf).filter(Boolean)
    }
    else if (what === 'liked') { const r = await api('GET', '/me/tracks?limit=50&offset=' + (+more || 0)); if (!r.ok) return problem(r, 'your Liked Songs'), say({ ...out, fail: r.status }); out.total = r.j?.total ?? 0; out.more = +more || 0; out.items = (r.j?.items ?? []).map(x => songOf(x.track ?? x.item)).filter(Boolean) }
    else if (what === 'playlist') { /* only playlists you own or help make (Spotify's Feb 2026 rule for personal apps); others just play */
      const r = await api('GET', '/playlists/' + enc(String(id ?? '').replace(/^spotify:playlist:/, '')) + '/items?limit=100&additional_types=track'); if (!r.ok) return say({ ...out, fail: r.status })
      out.items = (r.j?.items ?? []).map(x => songOf(x.item ?? x.track)).filter(Boolean) }
    else if (what === 'recent') { const r = await api('GET', '/me/player/recently-played?limit=50'); if (!r.ok) return problem(r, 'recently played'), say({ ...out, fail: r.status }); const seen = new Set()
      for (const x of r.j?.items ?? []) { const s = songOf(x.track); if (!s || seen.has(s.uri)) continue; seen.add(s.uri); out.items.push({ ...s, from: x.context?.uri ?? null, at: x.played_at }) } }
    else if (what === 'search') { const w = String(q ?? '').trim().slice(0, 200); if (!w) return say(out)
      /* since Feb 2026 a search gives at most 10 of each kind */
      const r = await api('GET', '/search?type=track,artist,album,playlist&limit=10&q=' + enc(w)); if (!r.ok) return problem(r, 'the search'), say({ ...out, fail: r.status })
      out.items = (r.j?.tracks?.items ?? []).map(songOf).filter(Boolean); out.artists = (r.j?.artists?.items ?? []).map(artistOf).filter(Boolean).slice(0, 4); out.albums = (r.j?.albums?.items ?? []).map(albumOf).filter(Boolean).slice(0, 6); out.lists = (r.j?.playlists?.items ?? []).map(listOf).filter(Boolean).slice(0, 6) }
    else if (what === 'devices') { if (!linked()) return say({ ...out, need: true }); const r = await api('GET', '/me/player/devices'); if (!r.ok) return problem(r, 'the device list'), say({ ...out, fail: r.status }); out.items = (r.j?.devices ?? []).map(devOf).filter(Boolean) }
    else return
    say(out); covers([out.now, out.items, out.liked?.items, out.artists, out.albums, out.lists].flat(2))
  }
  /* the covers in a list, fetched here and handed to the screen as data: addresses, a few at a time */
  const pics = new Map()
  async function covers(items) {
    const want = [...new Set(items.map(x => x?.img).filter(u => u && ART_HOST.test(u)))], have = {}; for (const u of want) if (pics.has(u)) have[u] = pics.get(u)
    if (Object.keys(have).length) say({ t: 'spotify.art', art: have })
    const todo = want.filter(u => !pics.has(u)); let i = 0
    await Promise.all(Array.from({ length: Math.min(4, todo.length) }, async () => { const got = {}; while (i < todo.length) { const u = todo[i++]
      try { const r = await get(u, { signal: AbortSignal.timeout?.(8000) }), type = r.headers?.get?.('content-type') ?? 'image/jpeg'; if (!r.ok || !/^image\//.test(type)) continue; const b = Buffer.from(await r.arrayBuffer()); if (b.length > 600e3) continue
        const d = 'data:' + type + ';base64,' + b.toString('base64'); pics.set(u, d); got[u] = d; if (pics.size > 400) pics.delete(pics.keys().next().value) } catch { }
      if (Object.keys(got).length >= 6) { say({ t: 'spotify.art', art: { ...got } }); for (const k in got) delete got[k] } }
      if (Object.keys(got).length) say({ t: 'spotify.art', art: got }) }))
  }
  /// play a song (with the songs after it), a playlist, album or artist; or skip ahead in the queue. With no player awake, this PC's is woken.
  async function play({ uri, uris, ctx, from, skip }) {
    if (!gate('play')) return
    if (skip > 0) { for (let i = 0; i < Math.min(20, skip); i++) { const r = await api('POST', '/me/player/next'); if (!r.ok) return problem(r, 'the skip') } return }
    const ok = u => typeof u === 'string' && /^spotify:[a-z]+:[A-Za-z0-9]+$/.test(u)
    let body = null
    if (ctx && ok(uri)) body = { context_uri: uri }
    else if (ok(from) && ok(uri)) body = { context_uri: from, offset: { uri } }
    else if (Array.isArray(uris) && uris.filter(ok).length) { const l = uris.filter(ok).slice(0, 100); body = { uris: l, offset: { position: Math.max(0, l.indexOf(uri)) } } }
    else if (ok(uri)) body = { uris: [uri] }
    if (!body) return
    const r = await api('PUT', '/me/player/play', body)
    if (r.ok) return setTimeout(tellPlayer, 600)
    if (r.status === 404) return wake(body) /* no active player: start (or find) this PC's */
    problem(r, 'that')
  }
  /// add a song (or podcast episode) to the end of what is up next. Spotify only takes one while a player is awake.
  async function enqueue({ uri }) {
    if (!gate('queue')) return
    if (typeof uri !== 'string' || !/^spotify:(track|episode):[A-Za-z0-9]+$/.test(uri)) return
    const r = await api('POST', '/me/player/queue?uri=' + encodeURIComponent(uri))
    if (r.ok) return say({ t: 'spotify.queued', uri })
    say({ t: 'spotify.queued', uri, fail: true })
    if (r.status === 404) return toast('Play something on Spotify first, then add songs to the queue.')
    problem(r, 'the queue')
  }
  async function mode({ shuffle, repeat }) {
    if (!full()) { if (shuffle != null) act('shuffle'); if (repeat != null) act('repeat'); return } /* without the Web API, Windows' controls try */
    const r = shuffle != null ? await api('PUT', '/me/player/shuffle?state=' + !!shuffle) : await api('PUT', '/me/player/repeat?state=' + (['off', 'context', 'track'].includes(repeat) ? repeat : 'off'))
    if (r.ok) setTimeout(tellPlayer, 400); else problem(r, shuffle != null ? 'shuffle' : 'repeat')
  }
  async function transfer({ id }) {
    if (!gate('devices') || typeof id !== 'string' || !id) return
    const r = await api('PUT', '/me/player', { device_ids: [id], play: true }); if (r.ok) { setTimeout(tellPlayer, 900); return } problem(r, 'the switch')
  }
  /// which device plays, shuffle and repeat: what Windows' controls cannot see (a phone or speaker playing)
  async function tellPlayer() {
    if (!full()) return
    const r = await api('GET', '/me/player'); if (!r.ok && r.status !== 204) return
    const j = r.j; if (!j) return say({ t: 'spotify.player', none: true })
    say({ t: 'spotify.player', device: devOf(j.device), shuffle: !!j.shuffle_state, repeat: j.repeat_state ?? 'off', playing: !!j.is_playing, pos: (j.progress_ms ?? 0) / 1000, song: songOf(j.item), here: isHere(j.device) })
    if (j.item && !isHere(j.device)) covers([songOf(j.item)])
  }

  // ---- play with Spotify closed: the app starts hidden, then plays on this PC (by the Web API), or by Windows' controls once it is up
  let waking = false
  async function wake(body) {
    if (waking) return; waking = true
    try {
      const up = await running()
      if (!up) { const app = find(); if (!app) { toast('Spotify is not installed on this PC.'); return } say({ t: 'spotify.waking', on: true }); try { hide() } catch { } launch(app) }
      if (linked()) {
        for (let i = 0; i < 30; i++) {
          const d = await api('GET', '/me/player/devices'); if (d.status === 401 || d.status === 0 && i > 2) break
          const dev = thisPC(d.j?.devices)
          if (dev) { const r = body ? await api('PUT', '/me/player/play?device_id=' + encodeURIComponent(dev.id), body) : await api('PUT', '/me/player', { device_ids: [dev.id], play: true }); if (r.ok) { setTimeout(tellPlayer, 900); return } }
          await nap(up ? 300 : 700)
        }
      }
      for (let i = 0; i < 40; i++) { if (now.on) { if (!now.playing) act('play'); return } await nap(500) }
      toast(up ? 'Spotify has nothing to play yet. Pick something in the player.' : 'Spotify did not start in time. Open it once to sign in, then try again.')
    } finally { waking = false; say({ t: 'spotify.waking', on: false }) }
  }

  // ---- sign in: Spotify's page opens beside the desktop; it sends you back here with a one-time code
  function login() {
    if (!cfg.client) return say({ t: 'spotify.need', why: 'key' })
    const verifier = b64u(crypto.randomBytes(48)), state = b64u(crypto.randomBytes(12)); pkce = { verifier, state }
    const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: cfg.client, response_type: 'code', redirect_uri: BACK, code_challenge_method: 'S256', code_challenge: b64u(crypto.createHash('sha256').update(verifier).digest()), scope: SCOPES, state })
    if (!srv) {
      srv = http.createServer(async (q, s) => {
        const u = new URL(q.url, BACK); if (u.pathname !== '/spotify') { s.writeHead(404); return s.end() }
        const page = (msg, good) => { s.writeHead(good ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); s.end(`<!doctype html><meta charset=utf-8><title>Spotify</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#000;color:#e8eefc;font:500 20px Segoe UI,sans-serif"><div style="text-align:center"><div style="font-size:44px;color:${good ? '#1ed760' : '#ff6464'}">${good ? '&#10003;' : '&#10005;'}</div>${msg}</div>`) }
        if (!pkce || u.searchParams.get('state') !== pkce.state) return page('That sign-in link is old. Start again from the Spotify player.', false)
        if (u.searchParams.get('error')) { pkce = null; close(); say({ t: 'spotify.linked', ok: false }); return page('Spotify sign-in was cancelled.', false) }
        try {
          const r = await get('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: u.searchParams.get('code') ?? '', redirect_uri: BACK, client_id: cfg.client, code_verifier: pkce.verifier }) })
          const j = await r.json().catch(() => ({})); if (!r.ok || !j.refresh_token) throw new Error(j.error_description || j.error || 'no key')
          keep({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000, scope: j.scope ?? SCOPES }); pkce = null; close()
          page('Spotify is connected. Your library, search, queue, Like and DJ now work from the player beside the typing bar.', true); say({ t: 'spotify.linked', ok: true }); tell(); if (song) look()
        } catch (e) { page('Spotify did not finish the sign-in: ' + String(e.message).replace(/[<>&]/g, ''), false); say({ t: 'spotify.linked', ok: false }) }
      })
      srv.on('error', e => { srv = null; toast('The Spotify sign-in could not start: ' + e.message) })
      srv.listen(PORT, '127.0.0.1'); setTimeout(close, 10 * 60e3).unref?.()
    }
    say({ t: 'spotify.go', url })
  }
  function close() { try { srv?.close() } catch { } srv = null }

  return {
    run, look,
    /// the program whose sound the shape dances to: the one Tunes.exe heard Apple Music play from, else Spotify
    beat: () => app() === 'apple' ? now.proc || last === 'apple' && beatOf || 'AppleMusic' : 'Spotify',
    hello: () => tell(art ? { art } : {}),
    act: {
      'media.do': ({ what, v }) => act(what, v),
      'spotify.like': () => isApple() ? undefined : like(), 'spotify.dj': () => isApple() ? undefined : dj(), 'spotify.login': () => login(),
      'spotify.list': m => isApple() ? searchApple(m) : list(m), 'spotify.play': m => /^https:/.test(m?.uri ?? '') ? openApple(m) : isApple() ? undefined : play(m), 'spotify.queue': m => isApple() ? undefined : enqueue(m),
      'spotify.mode': m => isApple() ? act(m?.shuffle != null ? 'shuffle' : 'repeat') : mode(m), 'spotify.transfer': m => isApple() ? undefined : transfer(m), 'spotify.player': () => isApple() ? undefined : tellPlayer(),
      'music.app': ({ to }) => swap(to), 'apple.open': () => openApple(), 'apple.hide': () => hideApple(),
      /// play pressed with nothing playing: resumes, or starts Spotify hidden first
      'spotify.start': () => now.on ? act('play') : isApple() ? wakeApple() : wake(null),
      /// the Client ID of your own Spotify app (developer.spotify.com): public, not a secret, but it is what Spotify signs you in to
      'spotify.key': ({ client }) => { const c = String(client ?? '').trim(); if (!/^[0-9a-f]{32}$/i.test(c)) return toast('That does not look like a Spotify Client ID (32 letters and numbers).'); keep({ client: c, refresh: null, access: null, exp: null }); login() },
      'spotify.out': () => { keep({ refresh: null, access: null, exp: null, scope: null }); liked = null; songId = null; tell(); toast('Spotify is signed out of the desktop.') },
    },
    close: () => { close(); if (p) killTree(p); p = null },
    _t: { heard: m => heard(m), pipe: x => { p = x }, full, cfg: () => cfg, web: why => useWeb(why ?? 'test'), poll: () => poll(), isWeb: () => web }, /* for tests/spot2-test.mjs and spot3-test.mjs only */
  }
}
export const _test = { b64u, BACK, DJ, SCOPES, OLD, HIDE }
