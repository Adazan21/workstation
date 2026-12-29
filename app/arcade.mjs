// Game mode's engine side: the library, which account plays, and starting games.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { guess, scan, sorted, system } from './games.mjs'
import { oneSteam } from './steam.mjs'
// Streaming plays inside the desktop. keep: music goes on after you leave it. tv: has a version made for controllers.
export const WATCH = [['youtube', 'YouTube', 'https://www.youtube.com/', '#d3121f', { tv: 'https://www.youtube.com/tv' }], ['netflix', 'Netflix', 'https://www.netflix.com/browse', '#b4060f'], ['prime', 'Prime Video', 'https://www.primevideo.com/', '#0f6fc4'], ['disney', 'Disney+', 'https://www.disneyplus.com/', '#0b2f8f'], ['crave', 'Crave', 'https://www.crave.ca/', '#0a7fa6'], ['crunchyroll', 'Crunchyroll', 'https://www.crunchyroll.com/', '#c8550e'], ['twitch', 'Twitch', 'https://www.twitch.tv/', '#6b35d9'], ['spotify', 'Spotify', 'https://open.spotify.com/', '#127a3c', { keep: true }], ['applemusic', 'Apple Music', 'https://music.apple.com/', '#c2263a', { keep: true }], ['paramount', 'Paramount+', 'https://www.paramountplus.com/', '#0a4fd6'], ['gem', 'CBC Gem', 'https://gem.cbc.ca/', '#b3201c'], ['apple', 'Apple TV', 'https://tv.apple.com/', '#3a3d45'], ['tubi', 'Tubi', 'https://tubitv.com/', '#7a1fc2'], ['plex', 'Plex', 'https://app.plex.tv/', '#a87505']]
  .map(([id, name, url, color, o = {}]) => ({ id: 'watch:' + id, name, from: 'Watch', installed: true, url, color, ...o }))
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
// pic: a game's own picture file on this PC -> an address the screen can show it from (none: it is left out). probe: what only Windows knows (games.mjs system)
export function arcade({ data, say, toast, load, store, env, speak = () => {}, launch, spawnIt = spawn, find = scan, make = oneSteam, pic = () => null, probe = system }) {
  let lib = null, looked = 0, sys = null, S = null, busy = null, pick = null; const mem = { last: {}, folders: [], seen: {}, way: {}, played: {}, plays: {}, ...load('games.json', {}) }, keep = () => store('games.json', mem) /* last: the account each game was played as; way: the launcher it was played through; played: when it was started from here */
  mem.way ??= {}; mem.played ??= {}; mem.plays ??= {}
  const game = id => lib?.games.find(g => g.id === id) ?? WATCH.find(g => g.id === id), acc = id => lib?.accounts.find(a => a.id === id), step = (text, who) => say({ t: 'games.step', text, who })
  const states = () => { const m = S?.now(); return Object.fromEntries((lib?.accounts ?? []).map(a => [a.id, a.id === m ? 'now' : a.remembered ? 'ready' : 'ask'])) }
  const tell = () => { if (lib) say({ t: 'games.state', states: states() }) }
  const pics = a => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'string' && /^[a-z]:[\\/]/i.test(v) ? pic(v) : v]).filter(([, v]) => v != null)) /* Steam's pictures are paths below its picture folder, others are addresses or files */
  const side = v => ({ id: v.id, from: v.from, installed: !!v.installed, ...v.who ? { who: v.who } : {}, ...v.last ? { last: v.last } : {} }) /* a launcher of a game, as the screen sees it: never its program, address or folder */
  const show = () => say({ t: 'games', steam: !!lib.steam, accounts: lib.accounts.map(({ id, sid, login, name, games }) => ({ id, sid, login, name, games })), states: states(), last: mem.last, way: mem.way, folders: mem.folders, smart: guess(lib.games, { plays: mem.plays, used: id => !!mem.way[id] || mem.last[id] != null }), games: [...lib.games.map(({ lib: _, dir, exe, run, args, via, ...g }) => ({ ...g, ...g.art ? { art: pics(g.art) } : {}, via: (via ?? []).map(side) })), ...WATCH.map(w => ({ ...w, last: mem.seen[w.id] })).sort((a, b) => (b.last ?? 0) - (a.last ?? 0))] })
  async function read(fresh) {
    if (busy) return busy; busy = (async () => { if (fresh || !sys) sys = await probe(); const r = await find({ folders: mem.folders, sys }); if (r.steam && !S) S = make({ steam: r.steam, env, spawnIt }); for (const g of r.games) if (mem.played[g.id] > (g.last ?? 0)) g.last = mem.played[g.id] /* launchers that keep no play times: when it was started from here */; { const base = !mem.first; mem.first ??= {}; let fresh = false; for (const g of r.games) if (!(g.id in mem.first)) { mem.first[g.id] = base ? 0 : Date.now(); fresh = true } for (const g of r.games) if (mem.first[g.id]) g.added = mem.first[g.id]; if (fresh) keep() } /* when each game first showed up here: a new purchase is new for a few days; the very first look only sets the baseline */ sorted(r.games); lib = r; looked = Date.now(); return r })().finally(() => { busy = null }); return busy
  }
  const games = () => lib?.games ?? []
  function go(p, args, cwd) { const c = spawnIt(p, args, { cwd, env: env(), detached: true, stdio: 'ignore' }); c.on('error', e => toast('It did not start: ' + e.message)); c.unref(); return c }
  const title = app => games().find(g => g.app === app)?.name ?? 'A game'
  /// Plays or opens something as one account, handing Steam over first when somebody else has it.
  async function as(id, args) {
    const a = id == null ? null : acc(id); try { const r = await S.as(a, args, { name: title, step: t => step(t, a?.id) }); tell(); if (r === 'ask') toast(`Steam is asking ${a.login} for its password. Tick “Remember me” and it will not ask again.`); return r === 'on' } catch (e) { toast(e.message); return false } finally { step('') }
  }
  /// What to ask when a game has a choice: each Steam account that has it, and each other launcher it is installed in. What was used last time comes first.
  function choices(g) {
    const all = g.via ?? [g], st = all.find(v => v.from === 'Steam'), others = all.filter(v => v.installed && v.from !== 'Steam'), steam = st && (st.installed || !others.length), w = mem.way[g.id], viaSteam = !w || w === st?.id
    return [...steam ? st.who.map(a => ({ who: a, last: viaSteam && a === mem.last[g.id] })) : [], ...others.map(v => ({ way: v.id, from: v.from, last: v.id === w }))].sort((a, b) => b.last - a.last)
  }
  const said = (o, many) => o.way ? (o.from === 'Folder' ? 'its own program' : o.from) : acc(o.who)?.name + (many ? ' on Steam' : '')
  function ask(g, opts) { pick = g.id; say({ t: 'games.pick', id: g.id, last: mem.last[g.id], way: mem.way[g.id], opts }); const many = opts.some(o => o.way), n = opts.map(o => said(o, many)); speak(`${many ? `Where do you want to play ${g.name}?` : `Who is playing ${g.name}?`} ${n.slice(0, 4).join(', ')}${n.length > 4 ? `, or ${n.length - 4} more` : ''}.`) }
  /// Starts a game through a launcher other than Steam: its address, or its program (told which game, for a launcher that hands over).
  function other(v, id) { if (v.run) launch(v.run); else if (!v.exe || !fs.existsSync(v.exe)) return toast('Its program is no longer there.'); else if (v.args) go(v.exe, v.args, path.dirname(v.exe)) /* a launcher told which game to start: it hands over and may close at once */; else { say({ t: 'games.on', id }); const c = go(v.exe, [], path.dirname(v.exe)), t0 = Date.now(); c.on('exit', () => { if (Date.now() - t0 > 20000) say({ t: 'games.ended', id }) }); return say({ t: 'games.up', id, pid: c.pid }) } return say({ t: 'games.on', id }) }
  const played = id => { const t = Date.now(); mem.played[id] = t; mem.plays = { ...mem.plays, [id]: [...(mem.plays?.[id] ?? []), t].slice(-20) } } /* when each game was started from here: for launchers that keep no play times, and the usual time of day */
  /// way: which launcher (a launcher's own id for the game); who: which Steam account. Without them, a game in more than one place asks.
  async function play({ id, who, way }) {
    if (!lib) await read(); const g = game(id); if (!g) return toast('That game is no longer there.'); pick = null; say({ t: 'games.pick', id: null })
    if (g.from === 'Watch') { mem.seen[id] = Date.now(); keep(); return say({ t: 'games.watch', id }) }
    const all = g.via ?? [g], st = all.find(v => v.from === 'Steam'), v = way != null ? all.find(x => x.id === way) : who != null ? st : null; if (way != null && !v || who != null && !st) return toast('That launcher no longer has this game.')
    const opts = v ? null : choices(g); if (opts && opts.length > 1) return ask(g, opts)
    const use = v ?? (opts?.[0]?.way ? all.find(x => x.id === opts[0].way) : st ?? all[0]); if (use.from !== 'Steam') { mem.way[id] = use.id; played(id); keep(); return other(use, id) }
    const own = use.who; who ??= opts?.[0]?.who; if (who != null && !own.includes(who)) return toast('That account does not have this game.')
    who ??= own[0]; say({ t: 'games.on', id, who }); const quit = use.installed ? S.follow(use.app, { started: pid => say({ t: 'games.up', id, pid }), ended: () => { say({ t: 'games.ended', id }); read().then(show) }, late: () => { say({ t: 'games.on', id: null }); toast(`${g.name} has not opened yet. Steam may be updating it first.`) } }) : null; const ok = await as(who, use.installed ? ['-applaunch', String(use.app)] : ['steam://install/' + use.app]); if (ok) { mem.last[id] = who; mem.way[id] = use.id; played(id); keep(); say({ t: 'games.go', id, who }) } else { quit?.(); say({ t: 'games.on', id: null }) }
  }
  const act = {
    get: async ({ fresh } = {}) => { if (lib && !fresh) { show(); if (Date.now() - looked < 6e4) return } await read(!!fresh); show() }, play, cancel: () => { pick = null; say({ t: 'games.pick', id: null }) },
    /// open Steam itself as this account
    account: ({ id }) => acc(id) && as(id, S.now() === id ? ['steam://open/main'] : []),
    /// Steam's own full-screen controller mode, as whoever is playing
    big: () => S && as(null, ['steam://open/bigpicture']),
    folder: async ({ path: p, off }) => { p = path.resolve(String(p)); mem.folders = mem.folders.filter(f => f !== p); if (!off) mem.folders.push(p); keep(); await read(); show() },
  }
  return { act, pending: () => pick, list: () => [...games().filter(g => g.installed), ...WATCH].map(g => ({ id: g.id, name: g.name })), play,
    /// the spoken answer to "which account" or "which launcher": a name, a login, a launcher, or first, second… in the order asked
    choose(text) { const g = game(pick), t = plain(text); if (!g) return; if (/^(no|cancel|never mind|stop)/.test(t)) return act.cancel(); const opts = choices(g), n = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].findIndex(w => t.split(' ').includes(w)), last = /\b(last|same|usual)\b/.test(t) && opts.find(o => o.last)
      const hits = opts.filter(o => o.who != null && [acc(o.who)?.name, acc(o.who)?.login].some(x => plain(x ?? '') && (t.includes(plain(x)) || plain(x).startsWith(t) && t.length > 2))), named = opts.filter(o => o.way && t.split(' ').length && plain(o.from) && t.includes(plain(o.from))), steam = /\bsteam\b/.test(t) && opts.filter(o => o.who != null), one = last || opts[n] || (hits.length === 1 ? hits[0] : !hits.length && named.length === 1 ? named[0] : steam?.length === 1 ? steam[0] : null)
      if (one) return play({ id: pick, ...one.way ? { way: one.way } : { who: one.who } }); speak(hits.length > 1 ? 'More than one is called that. Say first, second or third.' : opts.some(o => o.way) ? 'I did not catch that. Say the launcher, or the account for Steam.' : 'I did not catch the account.') } }
}
