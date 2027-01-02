// The task manager in This PC. Procs.exe reads every program only while that view is open: the screen asks for it ('procs.on', again every
// few seconds as a heartbeat) and it stops on 'procs.off' or when the heartbeats stop. Programs are grouped by app, ranked by what you are
// most likely looking for, and can be ended, except the desktop itself, what it started, and the parts of Windows that must keep running.
import { spawn as spawnReal } from 'node:child_process'
import readline from 'node:readline'
import path from 'node:path'

// Windows itself: ending any of these crashes or breaks the PC
const CORE = new Set(['system', 'registry', 'smss.exe', 'csrss.exe', 'wininit.exe', 'winlogon.exe', 'services.exe', 'lsass.exe', 'lsaiso.exe', 'svchost.exe', 'dwm.exe', 'fontdrvhost.exe', 'msmpeng.exe', 'nissrv.exe', 'mpdefendercoreservice.exe', 'securityhealthservice.exe', 'secure system', 'memory compression', 'sihost.exe', 'ctfmon.exe', 'wudfhost.exe', 'logonui.exe', 'userinit.exe', 'system idle process', 'interrupts'])
const SPIKE_HOLD = 9000, HEAVY = { cpu: 8, gpu: 20, mem: 2 * 2 ** 30 }

export function tasks({ here, say, toast = () => {}, track = p => p, killTree = () => {}, spawn = spawnReal, exe, args, self = process.pid, parent = process.ppid, lease = 15000, warm = false, kill = pid => process.kill(pid) }) {
  let p = null, timer = null, last = null, ticks = 0, showing = false, out = null /* warm: the helper keeps reading in the background, so the list is there the moment This PC opens */
  const exes = new Map(), icons = new Map(), sent = new Set(), hist = new Map(), placed = new Map(), order = new Map()
  const stop = () => { clearTimeout(timer); timer = null; if (!p) return; const q = p; p = null; try { q.stdin.end() } catch {} setTimeout(() => { if (q.exitCode === null) killTree(q) }, 2000).unref?.() }
  const isWarm = () => typeof warm === 'function' ? !!warm() : !!warm
  const hide = () => { clearTimeout(timer); timer = null; showing = false; if (!isWarm()) stop() }
  if (isWarm()) setTimeout(() => { if (isWarm()) start() }, 2500).unref?.()
  setInterval(() => { if (!showing && p && !isWarm()) stop(); else if (!p && isWarm()) start() }, 5000).unref?.() /* warm no longer wanted (Lean, nobody at the PC): the helper goes; wanted again: it comes back */
  function start() {
    if (p) return; exes.clear(); sent.clear()
    const cmd = exe ?? path.join(here, 'Procs.exe'), a = args ?? ['--every', '1500', '--skip', `${self},${parent}`]
    const q = p = track(spawn(cmd, a, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })); q.stdin.on('error', () => {})
    readline.createInterface({ input: q.stdout }).on('line', l => { if (p === q) feed(l) })
    q.on('exit', () => { if (p === q) p = null }); q.on('error', () => { if (p === q) p = null })
  }
  // what may not be ended, and why
  function guards(t) {
    const by = new Map(t.p.map(x => [x[0], x])), kids = new Map()
    for (const x of t.p) { const up = by.get(x[1]); if (up && up[7] <= x[7]) (kids.get(x[1]) ?? kids.set(x[1], []).get(x[1])).push(x[0]) }
    const why = new Map(), mark = (pid, r) => { if (why.has(pid)) return; why.set(pid, r); for (const k of kids.get(pid) ?? []) mark(k, by.get(k)?.[2].toLowerCase() === 'claude.exe' ? 'A chat this desktop is running' : r) }
    for (const x of t.p) if (x[2].toLowerCase() === 'workstation.exe') mark(x[0], 'Part of this desktop')
    mark(self, 'Part of this desktop'); if (by.has(parent)) mark(parent, 'Part of this desktop')
    for (const x of t.p) { const n = x[2].toLowerCase(); if (x[0] === 4 || CORE.has(n) || x[9] & 4) why.set(x[0], why.get(x[0]) ?? 'Windows needs this to run'); if (x[0] === t.shell && n === 'explorer.exe') why.set(x[0], 'Your taskbar and desktop') }
    return { why, kids, by }
  }
  // smart order: hanging, then spiking against its own recent past, then the one you were just in or just opened, then heavy, then apps with windows
  function judge(g, t, h) {
    const now = t.at, s = h.s, recent = s.slice(-2), cur = k => recent.reduce((a, x) => a + x[k], 0) / (recent.length || 1)
    const past = s.filter(x => now - x.at > 10e3 && now - x.at < 60e3), med = k => { if (past.length < 6) return null; const v = past.map(x => x[k]).sort((a, b) => a - b); return v[v.length >> 1] }
    const c = cur('cpu'), gp = cur('gpu'), m = cur('mem'); let bc = med('cpu'); if (bc == null) bc = g.life; const bg = med('gpu'), bm = med('mem')
    const on = h.spike && now < h.spikeTo, keep = on && (h.spike === 'Spiking CPU' ? c >= Math.max(6, bc * 1.6 + 3) : h.spike === 'Spiking GPU' ? gp >= Math.max(8, (bg ?? 0) * 1.6 + 3) : m - (bm ?? m) >= 200 * 2 ** 20)
    let spike = keep || on ? h.spike : null
    if (!spike) { if (bc != null && c >= 10 && c >= bc * 2.5 + 5) spike = 'Spiking CPU'; else if (bg != null && gp >= 15 && gp >= bg * 2.5 + 5) spike = 'Spiking GPU'; else if (bm != null && m - bm >= Math.max(400 * 2 ** 20, bm * .3)) spike = 'Memory climbing'; if (spike) h.spikeTo = now + SPIKE_HOLD }
    else if (keep) h.spikeTo = Math.max(h.spikeTo, now + 1500)
    h.spike = spike
    let tier = g.win ? 1 : g.guard ? -1 : 0, why = null
    if (c >= HEAVY.cpu || gp >= HEAVY.gpu || m >= HEAVY.mem) { tier = 2; why = c >= HEAVY.cpu && c * 2 >= gp ? 'Heavy on CPU' : gp >= HEAVY.gpu ? 'Heavy on GPU' : 'Using lots of memory' }
    if (g.win && now - g.start < 10 * 60e3) { tier = 3; why = 'Just opened' }
    if (g.ps.some(x => x[0] === t.fg || x[0] === t.prev)) { tier = 3; why = 'You were just in it' }
    if (spike) { tier = 4; why = spike }
    if (g.hung) { tier = 5; why = 'Not responding' }
    return { tier, why, score: tier * 1000 + Math.min(999, c * 8 + gp * 3 + m / 2 ** 30 * 20) }
  }
  function feed(line) {
    let m; try { m = JSON.parse(line) } catch { return }
    if (m.t === 'exe') { exes.set(m.id, m); if (m.icon && !icons.has(m.path)) icons.set(m.path, m.icon); return }
    if (m.t !== 'tick' || !Array.isArray(m.p)) return
    last = m; ticks++; const { why } = guards(m), groups = new Map()
    for (const x of m.p) { const e = exes.get(x[10]), key = (e?.path ?? x[2]).toLowerCase(); let g = groups.get(key)
      if (!g) groups.set(key, g = { k: key, name: e?.name && !/Operating System/i.test(e.name) ? e.name : x[2].replace(/\.exe$/i, ''), exe: e?.path ?? null, file: x[2], cpu: 0, mem: 0, gpu: 0, io: 0, n: 0, win: false, hung: false, start: Infinity, life: 0, ps: [], part: 0 })
      const age = m.at - x[7], g2 = why.get(x[0]) ?? null; g.cpu += x[3]; g.mem += x[4]; g.gpu = Math.max(g.gpu, x[5]); g.io += x[6]; g.n++; g.win ||= !!(x[9] & 1); g.hung ||= !!(x[9] & 2); g.start = Math.min(g.start, x[7] || Infinity)
      g.life += age > 60e3 ? x[8] / age * 100 / m.n : x[3]; if (g2) g.part++; g.ps.push([x[0], x[1], x[3], x[4], x[5], x[6], g2, m.w?.[x[0]] ?? null]) }
    /* a program Windows would not tell the path of joins the one app of that name that has one */
    for (const [k, g] of groups) if (!g.exe) { const twin = [...groups.values()].filter(o => o.exe && o.file.toLowerCase() === g.file.toLowerCase()); if (twin.length === 1) { const o = twin[0]; o.cpu += g.cpu; o.mem += g.mem; o.gpu = Math.max(o.gpu, g.gpu); o.io += g.io; o.n += g.n; o.win ||= g.win; o.hung ||= g.hung; o.part += g.part; o.life += g.life; o.ps.push(...g.ps); groups.delete(k) } }
    const list = [...groups.values()], again = ticks % 3 === 1
    for (const g of list) { g.cpu = +g.cpu.toFixed(1); g.guard = g.part === g.n ? g.ps[0][6] : null
      const h = hist.get(g.k) ?? hist.set(g.k, { s: [] }).get(g.k); h.s.push({ at: m.at, cpu: g.cpu, gpu: g.gpu, mem: g.mem }); while (h.s.length && m.at - h.s[0].at > 60e3) h.s.shift(); h.seen = m.at
      const j = judge(g, m, h), was = placed.get(g.k)
      /* calm: a row moves only every few seconds, and only when its score changes for real */
      if (!was || again && (j.tier !== was.tier || Math.abs(j.score - was.score) > Math.max(25, was.score % 1000 * .25))) placed.set(g.k, j)
      const pl = placed.get(g.k); g.why = pl.tier >= 2 ? pl.why : null; g.score = pl.score }
    for (const [k, h] of hist) if (m.at - h.seen > 60e3) { hist.delete(k); placed.delete(k); order.delete(k) }
    list.sort((a, b) => b.score - a.score || (order.get(a.k) ?? 1e9) - (order.get(b.k) ?? 1e9) || a.name.localeCompare(b.name))
    list.forEach((g, i) => { g.rank = i; order.set(g.k, i); delete g.score; delete g.life; delete g.file; g.start = Number.isFinite(g.start) ? g.start : 0 })
    const fresh = {}; for (const g of list) if (g.exe && icons.has(g.exe) && !sent.has(g.exe)) { sent.add(g.exe); fresh[g.exe] = icons.get(g.exe) }
    out = { t: 'procs', at: m.at, cores: m.n, groups: list }; if (warm && !showing) return
    if (Object.keys(fresh).length) say({ t: 'procs.icons', icons: fresh })
    say(out)
  }
  // ends a process (or every process of an app) and what it started, never anything protected
  function end({ pid, name, key }) {
    if (!last) return say({ t: 'procs.ended', ok: false, text: 'The list is not ready yet.' })
    const { why, kids, by } = guards(last), exe = new Map([...exes.values()].map(e => [e.id, e.path]))
    const roots = key != null ? last.p.filter(x => ((exe.get(x[10]) ?? x[2]).toLowerCase() === String(key).toLowerCase() || x[2].toLowerCase() === String(key).toLowerCase())) : last.p.filter(x => x[0] === +pid && (!name || x[2].toLowerCase() === String(name).toLowerCase()))
    if (!roots.length) return say({ t: 'procs.ended', ok: false, text: key != null ? 'That app has already closed.' : 'That program has already closed.' })
    const blocked = roots.map(x => why.get(x[0])).filter(Boolean); if (blocked.length === roots.length) return say({ t: 'procs.ended', ok: false, text: blocked[0] + ', so it cannot be ended.' })
    const todo = [], walk = id => { if (why.has(id) || todo.includes(id)) return; todo.push(id); for (const k of kids.get(id) ?? []) walk(k) }; for (const x of roots) walk(x[0])
    let done = 0, denied = 0; for (const id of todo) { try { kill(id); done++ } catch (e) { if (e.code === 'EPERM') denied++ } }
    const label = name || by.get(roots[0][0])?.[2].replace(/\.exe$/i, '') || 'It'
    say({ t: 'procs.ended', ok: done > 0, pids: todo, text: done ? `Ended ${label}.` : denied ? `Windows would not let the desktop end ${label}. It may be running as administrator.` : `${label} had already closed.` })
  }
  const act = {
    'procs.on': () => { const was = showing; showing = true; start(); if (!was && out) { sent.clear(); const all = {}; for (const g of out.groups) if (g.exe && icons.has(g.exe)) { sent.add(g.exe); all[g.exe] = icons.get(g.exe) } if (Object.keys(all).length) say({ t: 'procs.icons', icons: all }); say(out) } clearTimeout(timer); timer = setTimeout(hide, lease); timer.unref?.() },
    'procs.off': () => hide(),
    'procs.end': m => end(m ?? {}),
  }
  return { act, close: stop, feed, running: () => !!p, pid: () => p?.pid, /** whether a program (its file, as Spotify.exe) was running when the list was last read: null if it never was read */ has: file => last ? last.p.some(x => String(x[2]).toLowerCase() === String(file).toLowerCase()) : null }
}
