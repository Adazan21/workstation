// Game mode's engine side: the library, which account plays, and starting games.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { scan, system } from './games.mjs'
import { oneSteam } from './steam.mjs'
// Streaming plays inside the desktop. keep: music goes on after you leave it. tv: has a version made for controllers.
export const WATCH = [['youtube', 'YouTube', 'https://www.youtube.com/', '#d3121f', { tv: 'https://www.youtube.com/tv' }], ['netflix', 'Netflix', 'https://www.netflix.com/browse', '#b4060f'], ['prime', 'Prime Video', 'https://www.primevideo.com/', '#0f6fc4'], ['disney', 'Disney+', 'https://www.disneyplus.com/', '#0b2f8f'], ['crave', 'Crave', 'https://www.crave.ca/', '#0a7fa6'], ['crunchyroll', 'Crunchyroll', 'https://www.crunchyroll.com/', '#c8550e'], ['twitch', 'Twitch', 'https://www.twitch.tv/', '#6b35d9'], ['spotify', 'Spotify', 'https://open.spotify.com/', '#127a3c', { keep: true }], ['paramount', 'Paramount+', 'https://www.paramountplus.com/', '#0a4fd6'], ['gem', 'CBC Gem', 'https://gem.cbc.ca/', '#b3201c'], ['apple', 'Apple TV', 'https://tv.apple.com/', '#3a3d45'], ['tubi', 'Tubi', 'https://tubitv.com/', '#7a1fc2'], ['plex', 'Plex', 'https://app.plex.tv/', '#a87505']]
  .map(([id, name, url, color, o = {}]) => ({ id: 'watch:' + id, name, from: 'Watch', installed: true, url, color, ...o }))
const plain = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export function arcade({ data, say, toast, load, store, env, speak = () => {}, launch, spawnIt = spawn, find = scan, make = oneSteam }) {
  let lib = null, looked = 0, sys = null, S = null, busy = null, pick = null; const mem = { last: {}, folders: [], seen: {}, ...load('games.json', {}) }, keep = () => store('games.json', mem)
  const game = id => lib?.games.find(g => g.id === id) ?? WATCH.find(g => g.id === id), acc = id => lib?.accounts.find(a => a.id === id), step = (text, who) => say({ t: 'games.step', text, who })
  const states = () => { const m = S?.now(); return Object.fromEntries((lib?.accounts ?? []).map(a => [a.id, a.id === m ? 'now' : a.remembered ? 'ready' : 'ask'])) }
  const tell = () => { if (lib) say({ t: 'games.state', states: states() }) }
  const show = () => say({ t: 'games', steam: !!lib.steam, accounts: lib.accounts.map(({ id, sid, login, name, games }) => ({ id, sid, login, name, games })), states: states(), last: mem.last, folders: mem.folders, games: [...lib.games.map(({ lib: _, dir, exe, run, ...g }) => g), ...WATCH.map(w => ({ ...w, last: mem.seen[w.id] })).sort((a, b) => (b.last ?? 0) - (a.last ?? 0))] })
  async function read(fresh) {
    if (busy) return busy; busy = (async () => { if (fresh || !sys) sys = await system(); const r = await find({ folders: mem.folders, sys }); if (r.steam && !S) S = make({ steam: r.steam, env, spawnIt }); lib = r; looked = Date.now(); return r })().finally(() => { busy = null }); return busy
  }
  const games = () => lib?.games ?? []
  function go(p, args, cwd) { const c = spawnIt(p, args, { cwd, env: env(), detached: true, stdio: 'ignore' }); c.on('error', e => toast('It did not start: ' + e.message)); c.unref(); return c }
  const title = app => games().find(g => g.app === app)?.name ?? 'A game'
  /// Plays or opens something as one account, handing Steam over first when somebody else has it.
  async function as(id, args) {
    const a = id == null ? null : acc(id); try { const r = await S.as(a, args, { name: title, step: t => step(t, a?.id) }); tell(); if (r === 'ask') toast(`Steam is asking ${a.login} for its password. Tick “Remember me” and it will not ask again.`); return r === 'on' } catch (e) { toast(e.message); return false } finally { step('') }
  }
  async function play({ id, who }) {
    if (!lib) await read(); const g = game(id); if (!g) return toast('That game is no longer there.'); pick = null; say({ t: 'games.pick', id: null })
    if (g.from === 'Watch') { mem.seen[id] = Date.now(); keep(); return say({ t: 'games.watch', id }) }
    if (g.from !== 'Steam') { if (g.run) launch(g.run); else if (g.exe && fs.existsSync(g.exe)) { say({ t: 'games.on', id }); const c = go(g.exe, [], path.dirname(g.exe)), t0 = Date.now(); c.on('exit', () => { if (Date.now() - t0 > 20000) say({ t: 'games.ended', id }) }); return say({ t: 'games.up', id, pid: c.pid }) } else return toast('Its program is no longer there.'); return say({ t: 'games.on', id }) }
    const own = g.who; if (who != null && !own.includes(who)) return toast('That account does not have this game.')
    if (who == null && own.length > 1) { pick = id; say({ t: 'games.pick', id, last: mem.last[id] }); const n = own.map(i => acc(i)); return speak(`Who is playing ${g.name}? ${n.slice(0, 4).map(a => a.name).join(', ')}${n.length > 4 ? `, or ${n.length - 4} more` : ''}.`) }
    who ??= own[0]; say({ t: 'games.on', id, who }); const quit = g.installed ? S.follow(g.app, { started: pid => say({ t: 'games.up', id, pid }), ended: () => { say({ t: 'games.ended', id }); read().then(show) }, late: () => { say({ t: 'games.on', id: null }); toast(`${g.name} has not opened yet. Steam may be updating it first.`) } }) : null; const ok = await as(who, g.installed ? ['-applaunch', String(g.app)] : ['steam://install/' + g.app]); if (ok) { mem.last[id] = who; keep(); say({ t: 'games.go', id, who }) } else { quit?.(); say({ t: 'games.on', id: null }) }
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
    /// the spoken answer to "which account": a name, a login or a number
    choose(text) { const g = game(pick), t = plain(text), own = g?.who.map(acc) ?? [], n = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].findIndex(w => t.split(' ').includes(w)), last = /\b(last|same|usual)\b/.test(t) && mem.last[pick], hits = own.filter(a => [a.name, a.login].some(x => plain(x) && (t.includes(plain(x)) || plain(x).startsWith(t) && t.length > 2))); if (!g) return; if (/^(no|cancel|never mind|stop)/.test(t)) return act.cancel(); const who = last || own[n]?.id || (hits.length === 1 ? hits[0].id : null); if (who) return play({ id: pick, who }); speak(hits.length > 1 ? 'More than one is called that. Say first, second or third.' : 'I did not catch the account.') } }
}
