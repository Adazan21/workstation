// Steam's updates and installs, started from game mode and followed from Steam's own notes, so its window never has to open.
// Steam does all the work: it is only asked to check a game (which also fetches the update that is waiting), one game at a time.
import fs from 'node:fs'
import path from 'node:path'
import { vdf } from './games.mjs'

const size = f => { try { return fs.statSync(f).size } catch { return 0 } }
/// What Steam's note about one game says, or null when it has none: it is neither installed nor being installed.
export function note(libs, app) {
  for (const l of libs ?? []) { let t; try { t = fs.readFileSync(path.join(l, 'steamapps', `appmanifest_${app}.acf`), 'utf8') } catch { continue } const m = vdf(t).appstate; if (!m?.appid) continue; const f = +m.stateflags || 0; return { ready: (f & 4) > 0, waiting: (f & 2) > 0, got: +m.bytesdownloaded || 0, total: +m.bytestodownload || 0 } }
  return null
}
const STAGE = [[/Committing|Staging|Verifying Staged/, 'installing'], [/Preallocating/, 'preparing'], [/Verifying Installed|Reconfiguring/, 'checking']]
/// One line of Steam's content log -> { app, stage } | { app, got, total } | { app, end: true or why it failed } | { mbps } | null
export function readLine(x) {
  const r = /Current download rate: ([\d.]+) Mbps/.exec(x); if (r) return { mbps: +r[1] }
  const m = /AppID (\d+) (.*)/.exec(x); if (!m) return null; const app = +m[1], t = m[2]; let q
  if ((q = /^App update changed : (.*)/.exec(t))) { if (/Stopping/.test(q[1])) return null; const s = /Downloading/.test(q[1]) ? 'downloading' : STAGE.find(([p]) => p.test(q[1]))?.[1]; return { app, ...s ? { stage: s } : {} } }
  if ((q = /^update started : download (\d+)\/(\d+)/.exec(t))) return { app, got: +q[1], total: +q[2] }
  if ((q = /^update canceled : (.*)/.exec(t))) return /\(Suspended\)/.test(q[1]) ? { app, stage: 'paused' } : { app, end: q[1].trim() }
  if ((q = /^scheduler finished : removed from schedule \(result ([^,)]+)/.exec(t))) return { app, end: q[1] === 'No Error' ? true : q[1].trim() }
  return /^(scheduler update|state changed|finished update)/.test(t) ? { app } : null
}
const WHY = [[/disk space|not enough/i, 'the drive is full'], [/corrupt/i, 'some of its files are damaged. Steam can repair them from the game’s Properties'], [/access denied|no licen|not subscribed/i, 'this account does not own it'], [/no connection|timeout|failed downloading/i, 'Steam could not download it'], [/locked|in use|running/i, 'the game is open'], [/disk (write|read)/i, 'the drive could not be written']]
const why = t => WHY.find(([p]) => p.test(t))?.[1] ?? `Steam says “${t.slice(0, 90)}”`

/// steam: its folder. libs(): its game folders. send(job): asks Steam to check that game, true when it was handed over. playing(): is a game open in Steam? tell(jobs): for the screen. done(job, trouble): when one ends.
export function downloads({ steam, libs, send, playing = async () => 0, tell, done, every = 1000, patience = 120000, clock = Date.now }) {
  const log = path.join(steam, 'logs/content_log.txt'), jobs = new Map(); let from = 0, rest = '', timer = null, busy = false, mbps = 0, look = 0, said = ''
  const list = () => [...jobs.values()].map(j => ({ id: j.id, kind: j.kind, stage: j.stage, ...j.total ? { total: j.total, pct: j.pct } : {}, ...j.stage === 'downloading' && mbps ? { mbps } : {} }))
  const say = () => { const l = list(), s = JSON.stringify(l); if (s !== said) { said = s; tell(l) } }
  const wake = () => { if (!timer) { from = size(log); rest = ''; mbps = look = 0; timer = setInterval(tick, every); timer.unref?.() } }, rest0 = () => { if (!jobs.size) { clearInterval(timer); timer = null } }
  const end = (j, trouble) => { jobs.delete(j.id); if (j.live) look = 0; done(j, trouble); rest0() }
  function lines() {
    const n = size(log); if (n < from) { from = 0; rest = '' } /* Steam began a new log */ if (n <= from) return []; const b = Buffer.alloc(Math.min(n - from, 4e6)); let h; try { h = fs.openSync(log, 'r') } catch { return [] } try { fs.readSync(h, b, 0, b.length, from) } finally { fs.closeSync(h) }
    from += b.length; const l = (rest + b.toString('latin1')).split('\n'); rest = l.pop(); return l
  }
  /// How far along, from Steam's note; between its rare writes, from the speed Steam reports.
  function far(j, now) {
    const m = note(libs(), j.app); if (m?.total && m.waiting) { j.total = m.total; if (m.got > (j.got ?? 0)) j.got = m.got } if (!j.total) return; if (j.stage === 'downloading' && mbps) j.got = Math.min(j.total * .99, (j.got ?? 0) + mbps * 125000 * (now - (j.at ?? now)) / 1000); j.at = now; j.pct = Math.min(100, Math.floor((j.got ?? 0) / j.total * 100))
  }
  async function tick() {
    if (busy) return; busy = true; try {
      const now = clock(); for (const x of lines()) { const r = readLine(x); if (!r) continue; if (r.mbps != null) { mbps = r.mbps; continue } const j = [...jobs.values()].find(j => j.app === r.app && j.live); if (!j) continue; j.seen = now; if (r.stage) { if (r.stage !== j.stage) j.at = now; j.stage = r.stage } if (r.total) { j.total = r.total; j.got = r.got } if (r.end) { if (r.end === true) j.over = now; else end(j, why(r.end)) } else if (r.stage) j.over = 0 }
      for (const j of [...jobs.values()]) { if (!j.live) continue; if (j.over) { const m = note(libs(), j.app); if (m?.ready && !m.waiting) end(j); else if (now - j.over > 20000) end(j, 'Steam stopped before it was finished'); continue } far(j, now); if (j.kind === 'install' ? !j.seen && now - j.t0 > patience * 5 : !j.seen && now - j.t0 > patience) { j.kind === 'install' ? (jobs.delete(j.id), rest0()) /* its window was closed without installing */ : end(j, 'Steam did not start it. It may be asking something') } else { const m = j.seen && now - j.seen > 20000 && j.stage !== 'paused' ? note(libs(), j.app) : null; if (m?.ready && !m.waiting && now - j.seen > patience) end(j) /* finished, and the line that says so was missed */ } }
      // the next update waits for the one before it, and for you to stop playing
      const next = [...jobs.values()].find(j => !j.live); if (next && ![...jobs.values()].some(j => j.live && j.kind === 'update') && now >= look) { if (await playing()) { look = clock() + 15000; next.stage = 'later' } else if (jobs.get(next.id) === next) { next.live = true; next.stage = 'asked'; next.t0 = clock(); say(); if (!await send(next)) { jobs.delete(next.id); for (const j of [...jobs.values()]) if (!j.live) jobs.delete(j.id) /* Steam could not be asked, and send said why: the rest would fail the same way */; rest0() } else next.t0 = clock() } }
      say()
    } finally { busy = false }
  }
  return {
    list, has: id => jobs.has(id),
    update: gs => { for (const g of gs) if (!jobs.has(g.id)) jobs.set(g.id, { ...g, kind: 'update', stage: 'queued' }); wake(); say(); return tick() },
    /// Steam was asked to install it and shows its small window (which drive?): followed from here on.
    install: g => { if (jobs.has(g.id)) return; wake(); jobs.set(g.id, { ...g, kind: 'install', stage: 'asked', live: true, t0: clock() }); say() },
    /// Takes updates that have not begun off the list: one, or all of them. What Steam is working on goes on.
    stop: id => { for (const j of [...jobs.values()]) if (!j.live && (id == null || j.id === id)) jobs.delete(j.id); rest0(); say() },
  }
}
