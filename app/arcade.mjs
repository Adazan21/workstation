// Game mode's engine side: the library, which account plays, and starting games.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { guess, same, scan, sorted, system } from './games.mjs'
import { oneSteam } from './steam.mjs'
import { downloads } from './downloads.mjs'
import { launchers, pictures, startMenu, still } from './launchers.mjs'
import { achievements } from './achievements.mjs'
// Streaming plays inside the desktop. keep: music goes on after you leave it. tv: has a version made for controllers.
export const WATCH = [['youtube', 'YouTube', 'https://www.youtube.com/', '#d3121f', { tv: 'https://www.youtube.com/tv' }], ['netflix', 'Netflix', 'https://www.netflix.com/browse', '#b4060f'], ['prime', 'Prime Video', 'https://www.primevideo.com/', '#0f6fc4'], ['disney', 'Disney+', 'https://www.disneyplus.com/', '#0b2f8f'], ['crave', 'Crave', 'https://www.crave.ca/', '#0a1f7a'], ['crunchyroll', 'Crunchyroll', 'https://www.crunchyroll.com/', '#c8550e'], ['twitch', 'Twitch', 'https://www.twitch.tv/', '#6b35d9'], ['spotify', 'Spotify', 'https://open.spotify.com/', '#127a3c', { keep: true }], ['applemusic', 'Apple Music', 'https://music.apple.com/', '#c2263a', { keep: true }], ['paramount', 'Paramount+', 'https://www.paramountplus.com/', '#0a4fd6'], ['gem', 'CBC Gem', 'https://gem.cbc.ca/', '#b3201c'], ['apple', 'Apple TV', 'https://tv.apple.com/', '#3a3d45'], ['tubi', 'Tubi', 'https://tubitv.com/', '#7a1fc2'], ['plex', 'Plex', 'https://app.plex.tv/', '#a87505']]
  .map(([id, name, url, color, o = {}]) => ({ id: 'watch:' + id, name, from: 'Watch', installed: true, url, color, ...o }))
// Roblox is a game by itself, and the Mods tab holds the places mods come from. door: the launcher that opens it (none on this PC: it is not shown), page: where in it.
const ROBLOX = { id: 'app:roblox', name: 'Roblox', from: 'Roblox', installed: true, door: 'roblox' }
export const MODS = [['curseforge', 'CurseForge', '#b8431a', 'curseforge', 'Mods and modpacks for Minecraft and more. Opens the CurseForge app.'], ['workshop', 'Steam Workshop', '#1f5f8b', 'steam', 'Mods, maps and more for your Steam games. Opens in Steam.', 'workshop']]
  .map(([id, name, color, door, about, page]) => ({ id: 'mods:' + id, name, from: 'Mods', installed: true, color, door, about, ...page ? { page } : {} }))
/// Your own pictures for a game: data/game-art/<its name, small letters and dashes>/cover, hero (the wide one behind it) and logo, as png, jpg or webp. They win over every other picture, so any game can be given art, or different art.
export function ownArt(data, name) {
  const s = same(name).replace(/ /g, '-'), out = {}; if (!data || !s) return null; const dir = path.join(data, 'game-art', s); let l; try { l = fs.readdirSync(dir) } catch { return null }
  for (const f of l) { const m = /^(cover|hero|logo)\.(png|jpe?g|webp)$/i.exec(f); if (m) out[m[1].toLowerCase()] ??= path.join(dir, f) } return Object.keys(out).length ? out : null
}
const withOwn = (art, own) => { if (!own) return art; const a = { ...art, ...own }; if (own.cover) { delete a.tile; delete a.bg } return a } /* a real cover is not a small logo on a colour any more */
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/// How game mode opens a launcher's address or an app (shell:AppsFolder\<app id>). With Explorer: through it, as a double-click would. In the
/// whole-desktop edition (whole) Explorer never runs, and starting explorer.exe would bring it up: an app goes to the screen (games.open), which asks
/// the shell core to start it by its app id (Windows' app activation, Apps.cs); an address opens with Windows' own rules for it (url.dll), no Explorer.
export const opener = ({ whole = false, say, env = () => ({}), toast = () => {}, spawnIt = spawn }) => (to, o = {}) => {
  if (whole && /^shell:AppsFolder\\/i.test(to)) return void say({ t: 'games.open', id: o.id, app: to.slice(17) })
  const c = spawnIt(...whole ? ['rundll32.exe', ['url.dll,FileProtocolHandler', to]] : ['explorer.exe', [to]], { env: env(), detached: true, stdio: 'ignore' }); c.on?.('error', e => toast(e.message)); c.unref?.()
}
// launch(address, { id }): opens a launcher's address or an app (shell:AppsFolder\<app id>); whole: the whole-desktop edition, where Windows' own Store can't show
// pic: a game's own picture file on this PC -> an address the screen can show it from (none: it is left out). probe: what only Windows knows (games.mjs system)
export function arcade({ data, say, toast, load, store, env, speak = () => {}, launch, whole = false, spawnIt = spawn, find = scan, make = oneSteam, pic = () => null, probe = system, menu = startMenu, draw = pictures, follow = {}, xbox = null, trophy = achievements({ xbox }) }) {
  let turn = 0, lib = null, looked = 0, sys = null, S = null, busy = null, pick = null, D = null, doors = null, faces = new Map(); const mem = { last: {}, folders: [], seen: {}, way: {}, played: {}, plays: {}, ...load('games.json', {}) }, keep = () => store('games.json', mem) /* last: the account each game was played as; way: the launcher it was played through; played: when it was started from here */
  mem.way ??= {}; mem.played ??= {}; mem.plays ??= {}
  /* what Windows said last time (games-pc.json, only on this PC). Asking it takes seconds, so the library shows from this at once and Windows is asked afterwards */
  const pc = { sys: null, menu: null, ...load('games-pc.json', {}) }, note = (k, v) => { const same = JSON.stringify(pc[k]) === JSON.stringify(v); if (!same) { pc[k] = v; store('games-pc.json', pc) } return !same }, real = s => !!(s?.steam || [s?.drives ?? []].flat().length) /* an empty answer means Windows did not answer in time */
  let asked = false
  const game = id => lib?.games.find(g => g.id === id) ?? [...WATCH, ROBLOX, ...MODS].find(g => g.id === id), acc = id => lib?.accounts.find(a => a.id === id), step = (text, who) => say({ t: 'games.step', text, who })
  const states = () => { const m = S?.now(); return Object.fromEntries((lib?.accounts ?? []).map(a => [a.id, a.id === m ? 'now' : a.remembered ? 'ready' : 'ask'])) }
  const tell = () => { if (lib) say({ t: 'games.state', states: states() }) }
  const pics = a => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'string' && /^[a-z]:[\\/]/i.test(v) ? pic(v) : v]).filter(([, v]) => v != null)) /* Steam's pictures are paths below its picture folder, others are addresses or files */
  const side = v => ({ id: v.id, from: v.from, installed: !!v.installed, ...v.who ? { who: v.who } : {}, ...v.last ? { last: v.last } : {}, ...v.pass ? { pass: true } : {}, ...v.away ? { away: true } : {}, ...v.repair ? { repair: true } : {} }) /* a launcher of a game, as the screen sees it: never its program, address or folder */
  const here = x => x.door === 'steam' ? !!lib?.steam : !!doors?.some(d => d.id === x.door), shelf = () => here(ROBLOX) && !lib.games.some(g => same(g.name) === 'roblox') ? [...lib.games, { ...ROBLOX, ...mem.played[ROBLOX.id] ? { last: mem.played[ROBLOX.id] } : {} }] : lib.games
  const dressed = ({ door: _, page: _p, ...x }) => { const a = ownArt(data, x.name); return { ...x, ...a ? { art: pics(a) } : {} } }
  const show = () => say({ t: 'games', steam: !!lib.steam, accounts: lib.accounts.map(({ id, sid, login, name, games }) => ({ id, sid, login, name, games })), states: states(), last: mem.last, way: mem.way, folders: mem.folders, smart: guess(shelf(), { plays: mem.plays, used: id => !!mem.way[id] || mem.last[id] != null }), games: [...shelf().map(g => g.door ? dressed(g) : (({ lib: _, dir, exe, run, args, via, aumid, page, ...g }) => ({ ...g, ...g.art ? { art: pics(g.art) } : {}, via: (via ?? []).map(side) }))(g)), ...MODS.filter(here).map(dressed), ...WATCH.map(w => { const a = ownArt(data, w.name); return { ...w, last: mem.seen[w.id], ...a ? { art: pics(a) } : {} } }).sort((a, b) => (b.last ?? 0) - (a.last ?? 0))] })
  async function read(fresh) {
    if (busy) return busy; busy = (async () => { if (!fresh && !sys && real(pc.sys)) { sys = pc.sys; doors ??= pc.menu && launchers(pc.menu) } else if (fresh || !sys) { asked = true; const s = await probe(); if (real(s) || !sys) sys = s; if (real(s)) note('sys', s) } const r = await find({ folders: mem.folders, sys }); for (const g of r.games) { const a = withOwn(g.art, ownArt(data, g.name)); if (a) g.art = a } if (r.steam && !S) { S = make({ steam: r.steam, env, spawnIt }); D = downloads({ steam: r.steam, libs: () => lib?.libs, playing: () => S.playing(), tell: jobs => say({ t: 'games.jobs', jobs }), send: j => as(payer(j), ['steam://validate/' + j.app]), done: finished, ...follow }) } for (const g of r.games) if (mem.played[g.id] > (g.last ?? 0)) g.last = mem.played[g.id] /* launchers that keep no play times: when it was started from here */; { const base = !mem.first; mem.first ??= {}; let fresh = false; for (const g of r.games) if (!(g.id in mem.first)) { mem.first[g.id] = base ? 0 : Date.now(); fresh = true } for (const g of r.games) if (mem.first[g.id]) g.added = mem.first[g.id]; if (fresh) keep() } /* when each game first showed up here: a new purchase is new for a few days; the very first look only sets the baseline */ sorted(r.games); lib = r; looked = Date.now(); return r })().finally(() => { busy = null }); return busy
  }
  /// Once after each start, behind the library already on screen: has Windows anything new to say? Only then is it read again.
  async function recheck() { if (asked) return; asked = true; const s = await probe(); if (!real(s) || !note('sys', s)) return; sys = s; await busy; await read(); show(); won() }
  /// How many achievements you have in each game, sent after the library so it never waits for them.
  let counting = null, told = false; const won = () => counting ??= (async () => { if (!lib) return; const all = await trophy.counts({ steam: lib.steam, games: lib.games, accounts: lib.accounts, now: S?.now() }); if (told ||= Object.keys(all).length > 0) say({ t: 'games.wins', all }) /* none anywhere: nothing to say */ })().catch(() => {}).finally(() => { counting = null })
  const games = () => lib?.games ?? []
  function go(p, args, cwd) { const c = spawnIt(p, args, { cwd, env: env(), detached: true, stdio: 'ignore' }); c.on('error', e => toast('It did not start: ' + e.message)); c.unref(); return c }
  const title = app => games().find(g => g.app === app)?.name ?? 'A game'
  /// Plays or opens something as one account, handing Steam over first when somebody else has it.
  async function as(id, args) {
    const a = id == null ? null : acc(id); try { const r = await S.as(a, args, { name: title, step: t => step(t, a?.id) }); tell(); if (r === 'ask') toast(`Steam is asking ${a.login} for its password. Tick “Remember me” and it will not ask again.`); return r === 'on' } catch (e) { toast(e.message); return false } finally { step('') }
  }
  // ---- updates and installs (downloads.mjs), and the launchers themselves (launchers.mjs)
  const onSteam = g => (g?.via ?? [g]).find(v => v?.from === 'Steam'), mine = g => { const o = onSteam(g)?.who ?? []; return !o.length || o.includes(S.now()) }
  /// The account a game updates as: whoever is signed in when they have it, so Steam does not change hands for nothing.
  const payer = j => { const g = game(j.id), o = onSteam(g)?.who ?? [], n = S.now(); return !o.length || o.includes(n) ? n : o.includes(mem.last[j.id]) ? mem.last[j.id] : o[0] }
  function finished(j, trouble) { toast(trouble ? `${j.name} did not ${j.kind}: ${trouble}.` : j.kind === 'install' ? `${j.name} is installed.` : `${j.name} is up to date.`); read().then(show) }
  const waits = g => { const v = onSteam(g); return !!(v?.installed && v.update) }
  /// One game, or everything that waits. All of them: only what the account signed in now has, the game played last first.
  async function update({ id, all }) {
    if (!lib) await read(); if (!D) return toast('Steam is not on this PC.'); if (!all) { const g = game(id), v = onSteam(g); if (!v?.installed) return toast('Steam does not have that game installed.'); return D.update([{ id, app: v.app, name: g.name }]) }
    const w = games().filter(waits).sort((a, b) => (b.last ?? 0) - (a.last ?? 0)), can = w.filter(mine), left = w.length - can.length; if (left) toast(`${left} ${left === 1 ? 'game belongs' : 'games belong'} to another Steam account. Update ${left === 1 ? 'it' : 'them'} one at a time, and Steam changes account for you.`); if (can.length) return D.update(can.map(g => ({ id: g.id, app: onSteam(g).app, name: g.name })))
  }
  async function door(fresh) { if (!lib) await read(); if (fresh || !doors) { const was = [ROBLOX, ...MODS].filter(here).length; const m = await menu(); if (m?.start) note('menu', m); if (m?.start || !doors) doors = launchers(m); if ([ROBLOX, ...MODS].filter(here).length !== was) show() /* Roblox and CurseForge are known only now */ } const l = [...lib?.steam ? [{ id: 'steam', name: 'Steam', from: 'Steam', icon: path.join(lib.steam, 'steam.exe') }] : [], ...doors], tellThem = () => say({ t: 'games.launchers', list: l.map(({ id, name, from, icon }) => ({ id, name, from, ...faces.has(icon) ? { pic: faces.get(icon) } : {} })) }); tellThem(); const need = l.map(d => d.icon).filter(p => !faces.has(p)); if (need.length) { for (const [p, x] of await draw(need)) faces.set(p, x); tellThem() } }
  /// Opens a launcher by its id here; the screen never names a program. page: Steam's downloads, its Workshop (game: that game's own), your achievements in one game, or the Microsoft Store's updates, where Xbox games get theirs.
  async function launcher({ id, page, game: of }) {
    if (id === 'steam' && page === 'workshop') { const app = of && onSteam(game(of))?.app; return S && as(null, ['steam://openurl/https://steamcommunity.com/' + (app ? `app/${app}/workshop/` : 'workshop/')]) }
    if (id === 'steam' && page === 'achievements') { const app = onSteam(game(of))?.app; return S && app && as(null, [`steam://openurl/https://steamcommunity.com/my/stats/${app}/achievements/`]) }
    if (id === 'steam') return S && as(null, [page === 'downloads' ? 'steam://open/downloads' : 'steam://open/main']); if (!doors) await door(); let d = doors.find(x => x.id === id); if (d && !still(d)) { doors = launchers(await menu()); d = doors.find(x => x.id === id) } if (!d) return toast('That launcher is no longer there.')
    if (id === 'xbox' && page === 'updates') return whole ? (d.run ? launch(d.run) : go(d.exe, [], path.dirname(d.exe))) /* Windows' Store only shows with Explorer: the Xbox app has the updates too */ : launch('ms-windows-store://downloadsandupdates'); return d.run ? launch(d.run) : go(d.exe, [], path.dirname(d.exe))
  }
  /// What to ask when a game has a choice: each Steam account that has it, and each other launcher it is installed in. What was used last time comes first.
  function choices(g) {
    const all = g.via ?? [g], st = all.find(v => v.from === 'Steam'), others = all.filter(v => v.installed && v.from !== 'Steam'), steam = st && (st.installed || !others.length), w = mem.way[g.id], viaSteam = !w || w === st?.id
    return [...steam ? st.who.map(a => ({ who: a, last: viaSteam && a === mem.last[g.id] })) : [], ...others.map(v => ({ way: v.id, from: v.from, last: v.id === w }))].sort((a, b) => b.last - a.last)
  }
  const said = (o, many) => o.way ? (o.from === 'Folder' ? 'its own program' : o.from) : acc(o.who)?.name + (many ? ' on Steam' : '')
  function ask(g, opts) { pick = g.id; say({ t: 'games.pick', id: g.id, last: mem.last[g.id], way: mem.way[g.id], opts }); const many = opts.some(o => o.way), n = opts.map(o => said(o, many)); speak(`${many ? `Where do you want to play ${g.name}?` : `Who is playing ${g.name}?`} ${n.slice(0, 4).join(', ')}${n.length > 4 ? `, or ${n.length - 4} more` : ''}.`) }
  /// Starts a game through a launcher other than Steam: its address, or its program (told which game, for a launcher that hands over).
  function other(v, id) { const name = game(id)?.name ?? 'It'
    /* an Xbox game that isn't installed here (PC Game Pass, or on a drive that isn't connected): the Xbox app's page for it, where it installs */
    if (v.from === 'Xbox' && !v.installed) { if (!v.page) return toast(`${name} isn't installed. Install it from the Xbox app.`); launch(v.page, { id }); return toast(v.away ? `${name} is on a drive that isn't connected. Connect it, or install it again in the Xbox app.` : v.pass ? `Opening ${name} in the Xbox app, to install it with PC Game Pass.` : `Opening ${name} in the Xbox app, to install it.`) }
    if (v.run) launch(v.run, { id }); else if (!v.exe || !fs.existsSync(v.exe)) return toast('Its program is no longer there.'); else if (v.args) go(v.exe, v.args, path.dirname(v.exe)) /* a launcher told which game to start: it hands over and may close at once */; else { say({ t: 'games.on', id }); const c = go(v.exe, [], path.dirname(v.exe)), t0 = Date.now(); c.on('exit', () => { if (Date.now() - t0 > 20000) say({ t: 'games.ended', id }) }); return say({ t: 'games.up', id, pid: c.pid }) } return say({ t: 'games.on', id }) }
  const played = id => { const t = Date.now(); mem.played[id] = t; mem.plays = { ...mem.plays, [id]: [...(mem.plays?.[id] ?? []), t].slice(-20) } } /* when each game was started from here: for launchers that keep no play times, and the usual time of day */
  /// way: which launcher (a launcher's own id for the game); who: which Steam account. Without them, a game in more than one place asks.
  async function play({ id, who, way }) {
    if (!lib) await read(); const g = game(id); if (!g) return toast('That game is no longer there.'); const mine = ++turn; pick = null; say({ t: 'games.pick', id: null })
    if (g.door) { if (g.from === 'Mods') return launcher({ id: g.door, page: g.page }); played(id); keep(); say({ t: 'games.on', id }); await launcher({ id: g.door }); setTimeout(() => { if (mine === turn) say({ t: 'games.on', id: null }) }, 8000).unref?.() /* it does not tell when it has opened */; return }
    if (g.from === 'Watch') { mem.seen[id] = Date.now(); keep(); return say({ t: 'games.watch', id }) }
    const all = g.via ?? [g], st = all.find(v => v.from === 'Steam'), v = way != null ? all.find(x => x.id === way) : who != null ? st : null; if (way != null && !v || who != null && !st) return toast('That launcher no longer has this game.')
    const opts = v ? null : choices(g); if (opts && opts.length > 1) return ask(g, opts)
    const use = v ?? (opts?.[0]?.way ? all.find(x => x.id === opts[0].way) : st ?? all[0]); if (use.from !== 'Steam') { mem.way[id] = use.id; played(id); keep(); return other(use, id) }
    const own = use.who; who ??= opts?.[0]?.who; if (who != null && !own.includes(who)) return toast('That account does not have this game.')
    who ??= own[0]; say({ t: 'games.on', id, who }); const quit = use.installed ? S.follow(use.app, { started: pid => say({ t: 'games.up', id, pid }), ended: () => { say({ t: 'games.ended', id }); read().then(show).then(won) }, late: () => { say({ t: 'games.on', id: null }); toast(`${g.name} has not opened yet. Steam may be updating it first.`) } }) : null; const ok = await as(who, use.installed ? ['-applaunch', String(use.app)] : ['steam://install/' + use.app]); if (ok) { if (!use.installed) D.install({ id, app: use.app, name: g.name }); mem.last[id] = who; mem.way[id] = use.id; played(id); keep(); say({ t: 'games.go', id, who }) } else { quit?.(); say({ t: 'games.on', id: null }) }
  }
  const jobs = () => D && say({ t: 'games.jobs', jobs: D.list() })
  const act = {
    get: async ({ fresh } = {}) => { if (lib && !fresh) { jobs(); show(); if (Date.now() - looked < 6e4) { won(); return } } await read(!!fresh); jobs(); show(); won(); recheck().catch(() => {}) }, play,
    update, launcher, doors: () => door(true), stop: ({ id } = {}) => D?.stop(id), cancel: () => { pick = null; say({ t: 'games.pick', id: null }) },
    /// every achievement of one game
    trophies: async ({ id }) => { if (!lib) await read(); const g = lib.games.find(g => g.id === id); if (g) say({ t: 'games.trophies', id, sources: await trophy.of(g, { steam: lib.steam, accounts: lib.accounts, now: S?.now() }) }) },
    /// open Steam itself as this account
    account: ({ id }) => acc(id) && as(id, S.now() === id ? ['steam://open/main'] : []),
    /// Steam's own full-screen controller mode, as whoever is playing
    big: () => S && as(null, ['steam://open/bigpicture']),
    folder: async ({ path: p, off }) => { p = path.resolve(String(p)); mem.folders = mem.folders.filter(f => f !== p); if (!off) mem.folders.push(p); keep(); await read(); show() },
  }
  return { act, pending: () => pick, list: () => [...(lib ? shelf() : []).filter(g => g.installed), ...MODS.filter(here), ...WATCH].map(g => ({ id: g.id, name: g.name })), play,
    /// the spoken answer to "which account" or "which launcher": a name, a login, a launcher, or first, second… in the order asked
    choose(text) { const g = game(pick), t = plain(text); if (!g) return; if (/^(no|cancel|never mind|stop)/.test(t)) return act.cancel(); const opts = choices(g), n = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].findIndex(w => t.split(' ').includes(w)), last = /\b(last|same|usual)\b/.test(t) && opts.find(o => o.last)
      const hits = opts.filter(o => o.who != null && [acc(o.who)?.name, acc(o.who)?.login].some(x => plain(x ?? '') && (t.includes(plain(x)) || plain(x).startsWith(t) && t.length > 2))), named = opts.filter(o => o.way && t.split(' ').length && plain(o.from) && t.includes(plain(o.from))), steam = /\bsteam\b/.test(t) && opts.filter(o => o.who != null), one = last || opts[n] || (hits.length === 1 ? hits[0] : !hits.length && named.length === 1 ? named[0] : steam?.length === 1 ? steam[0] : null)
      if (one) return play({ id: pick, ...one.way ? { way: one.way } : { who: one.who } }); speak(hits.length > 1 ? 'More than one is called that. Say first, second or third.' : opts.some(o => o.way) ? 'I did not catch that. Say the launcher, or the account for Steam.' : 'I did not catch the account.') } }
}
