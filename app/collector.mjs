// Prints one JSON snapshot per line: hardware, projects, sessions, agents, workflows, jobs, tokens.
// Read-only. Never opens the session .key files. `--once` prints a single full snapshot.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tokens, fresh, dayKey } from './tokens.mjs'
import { gpuFrom } from './gpus.mjs' /* the card to show, whoever made it (AMD, NVIDIA, Intel) */

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ONCE = process.argv.includes('--once')
const ROOT = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')
const PROJECTS = path.join(ROOT, 'projects')
const GROK = process.env.GROK_HOME || path.join(os.homedir(), '.grok')
const GROK_SESSIONS = path.join(GROK, 'agent-host', 'sessions')
const CODEX = process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
const CODEX_SESSIONS = path.join(CODEX, 'sessions')
const DATA = process.env.CLAUDE_PLUGIN_DATA || path.join(os.tmpdir(), 'mission-control')
const LOCAL_USAGE = path.join(DATA, 'local-usage.jsonl')
const HOME = path.resolve(DATA, '..').toLowerCase() // the desktop's own short questions run here; they are not conversations of yours
const CACHE = path.join(DATA, 'scan-v1.json')
const DAY = 86400e3
const tidy = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s }
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
const ls = d => { try { return fs.readdirSync(d) } catch { return [] } }
const stat = f => { try { return fs.statSync(f) } catch { return null } }
const pause = () => new Promise(r => setImmediate(r))
const run = (cmd, args, opts = {}) => new Promise(r => execFile(cmd, args, { timeout: 15000, windowsHide: true, maxBuffer: 4e6, ...opts }, (e, out) => r(e ? null : String(out))))

// ---------- hardware ----------
let pace = () => {}, awake = true
let gpuRaw = null, coreTemp = null, prev = os.cpus()
/* an update leaves a new Sensors.new.exe beside the running one (update.mjs); it goes in here, once no Sensors.exe is running (the old one may take a moment to close). Workstation.exe does the same at its own start */
async function swapSensors(quick, tries = 6) { const next = quick.replace(/\.exe$/i, '.new.exe'); for (let i = 0; i < tries && fs.existsSync(next); i++) { try { fs.renameSync(next, quick); return true } catch { await new Promise(r => setTimeout(r, 500)) } } return false }
async function startSensors() {
  const rec = process.env.WORKSTATION_SENSORS_LINES; if (rec) { for (const l of fs.readFileSync(rec, 'utf8').split(/\r?\n/)) try { gpuRaw = JSON.parse(l) } catch {} return } /* tests: a recorded line (the last one) instead of the program */
  if (process.platform !== 'win32') return
  const quick = path.join(HERE, 'Sensors.exe'); await swapSensors(quick); const has = fs.existsSync(quick) /* the script is only a stand-in for when the program is missing */
  const p = has ? spawn(quick, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }) : spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'sensors.ps1'), '-ParentPid', String(process.pid)],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
  if (has) { p.stdin.on('error', () => {}); pace = on => { try { p.stdin.write(on ? 'fast\n' : 'slow\n') } catch {} } }
  let buf = ''
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { try { gpuRaw = JSON.parse(buf.slice(0, i)) } catch {} buf = buf.slice(i + 1) } })
  p.on('error', () => {})
  p.on('exit', () => { gpuRaw = null })
  process.on('exit', () => p.kill())
}
// Real core temperature needs a kernel driver; use LibreHardwareMonitor's local web server when it runs.
async function pollCoreTemp() {
  try {
    const r = await fetch('http://127.0.0.1:8085/data.json', { signal: AbortSignal.timeout(800) })
    const found = []
    const walk = n => { const m = /^(-?[\d.,]+)\s*°C/.exec(n.Value || ''); if (m && /Tctl|Tdie|CPU Package|Core \(T/i.test(n.Text || '')) found.push(parseFloat(m[1].replace(',', '.'))); (n.Children || []).forEach(walk) }
    walk(await r.json()); coreTemp = found.length ? Math.round(Math.max(...found)) : null
  } catch { coreTemp = null }
}
function hardware() {
  const now = os.cpus()
  const cores = now.map((c, i) => { const a = prev[i]?.times ?? c.times, b = c.times; const sum = t => t.user + t.nice + t.sys + t.idle + t.irq; const total = sum(b) - sum(a); return total > 0 ? Math.round(100 * (1 - (b.idle - a.idle) / total)) : 0 })
  prev = now
  const { gpu, chip } = gpuFrom(gpuRaw, tidy) /* AMD from its driver's sensors, NVIDIA from NVML, Intel and the rest from Windows' counters */
  return {
    cpu: { name: tidy(now[0]?.model.replace(/\d+-Core Processor/, ''), 40), pct: Math.round(cores.reduce((a, b) => a + b, 0) / (cores.length || 1)), cores, coreTemp, watts: gpuRaw?.cpuWatts ?? null, socTemp: chip?.s[29] ?? null },
    mem: { used: os.totalmem() - os.freemem(), total: os.totalmem() },
    gpu,
    top: (gpuRaw?.top ?? []).filter(x => x?.name),
  }
}

// ---------- transcripts (incremental; only new bytes are read) ----------
let scan = readJson(CACHE); if (scan?.v !== 5) scan = { v: 5, files: {}, tok: fresh() }
const tok = tokens(scan.tok); let counted = true, savedAt = 0, unsaved = false
const T_ASSIST = Buffer.from('"type":"assistant"'), T_CRON = Buffer.from('"nextFireAt"'), T_DEL = Buffer.from('"CronDelete"')
const T_SKIP = Buffer.from('{"type":"api-request'), T_TITLE = Buffer.from('{"type":"custom-title"'), T_CWD = Buffer.from('"cwd":"'), T_USER = Buffer.from('"type":"user"')
let scanning = true

function takeLine(line, rec, folder) {
  if (line.length < 20 || line.subarray(0, T_SKIP.length).equals(T_SKIP)) return
  if (line.subarray(0, T_TITLE.length).equals(T_TITLE)) { try { rec.title = JSON.parse(line).customTitle } catch {} return }
  const assist = line.indexOf(T_ASSIST) >= 0, cron = line.indexOf(T_CRON) >= 0
  const asked = rec.first == null && line.indexOf(T_USER) >= 0
  if (!assist && !cron && !asked && rec.cwd) return
  if (!assist && !cron && !asked && line.indexOf(T_CWD) < 0) return
  let j; try { j = JSON.parse(line) } catch { return }
  if (j.cwd && !rec.cwd) rec.cwd = j.cwd
  if (asked && j.type === 'user' && !j.isMeta && !j.isSidechain && !j.isCompactSummary) { const c = j.message?.content, w = tidy((typeof c === 'string' ? c : (c ?? []).filter(x => x.type === 'text').map(x => x.text).join(' ')).replace(/<(system-reminder|command-[a-z]+|local-command-[a-z]+)>[\s\S]*?<\/\1>|<[^>]*>|https?:\/\/\S+/g, ' '), 56); if (w) rec.first = w[0].toUpperCase() + w.slice(1) }
  const r = j.toolUseResult
  if (j.type === 'user' && r?.id && r.nextFireAt) {
    rec.crons ??= {}
    rec.crons[r.id] = { at: Math.round(r.nextFireAt), rule: r.humanSchedule, recurring: !!r.recurring, name: rec.pend?.[j.message?.content?.[0]?.tool_use_id] ?? 'Scheduled prompt' }
  }
  if (j.type !== 'assistant' || !j.message) return
  for (const c of Array.isArray(j.message.content) ? j.message.content : []) {
    if (c.type !== 'tool_use') continue
    if (c.name === 'CronCreate') (rec.pend ??= {})[c.id] = tidy(c.input?.prompt, 90)
    if (c.name === 'CronDelete' && rec.crons) delete rec.crons[c.input?.id]
  }
  if (/^claude/.test(j.message.model ?? '')) rec.model = j.message.model
  if (tok.take(j, folder)) counted = true
}
async function readFile(file, folder) {
  const st = stat(file); if (!st) return false
  let rec = scan.files[file]
  if (!rec || st.size < rec.at) rec = scan.files[file] = { at: 0 }
  if (rec.at === st.size) return false
  const fd = fs.openSync(file, 'r'); let carry = Buffer.alloc(0), pos = rec.at
  try {
    while (pos < st.size) {
      const chunk = Buffer.allocUnsafe(Math.min(8 << 20, st.size - pos)); const n = fs.readSync(fd, chunk, 0, chunk.length, pos); if (!n) break
      pos += n
      const b = carry.length ? Buffer.concat([carry, chunk.subarray(0, n)]) : chunk.subarray(0, n)
      let a = 0, i; while ((i = b.indexOf(10, a)) >= 0) { takeLine(b.subarray(a, i), rec, folder); a = i + 1 }
      carry = b.subarray(a); await pause()
    }
    rec.at = pos - carry.length
  } finally { fs.closeSync(fd) }
  return true
}
let grokKeys = [], codexKeys = [], localKeys = []
const grokUse = (row, model) => { const inn = row.inputTokens ?? 0, cached = row.cachedReadTokens ?? 0; return { model: row.primaryModelId || model || 'grok-4.7', usage: { input_tokens: Math.max(0, inn - cached), cache_read_input_tokens: cached, cache_creation_input_tokens: row.cacheCreationTokens ?? 0, output_tokens: row.outputTokens ?? 0 } } }
function takeGrok(file, session) {
  delete scan.tok.ctx[session] /* an earlier count put a whole turn here as the memory size */
  const st = stat(file); if (!st) return false
  let rec = scan.files[file]
  if (rec && rec.at === st.size && rec.mtime === st.mtimeMs) { grokKeys.push(session); return false }
  const j = readJson(file); if (!j) return false
  scan.files[file] = { at: st.size, mtime: st.mtimeMs }
  grokKeys.push(session)
  let changed = false, inn = 0, cached = 0, kept = 0, out = 0
  for (const turn of j.turns ?? []) {
    inn += turn.inputTokens ?? 0; cached += turn.cachedReadTokens ?? 0; kept += turn.cacheCreationTokens ?? 0; out += turn.outputTokens ?? 0
    if (tok.take({ timestamp: turn.endedAt, noCtx: true, message: { id: turn.turnId ?? session + ':turn' + turn.turnNumber, ...grokUse(turn, j.session?.primaryModelId) } }, session)) changed = true /* noCtx: a turn adds up every model call in it, so it says nothing about how full the memory is */
  }
  const s = j.session ?? {}, live = 'live:' + session, dIn = (s.inputTokens ?? 0) - inn, dCache = (s.cachedReadTokens ?? 0) - cached, dKept = (s.cacheCreationTokens ?? 0) - kept, dOut = (s.outputTokens ?? 0) - out
  if (dIn > 0 || dCache > 0 || dKept > 0 || dOut > 0) { if (tok.take({ timestamp: j.updatedAt || new Date().toISOString(), noCtx: true, message: { id: live, ...grokUse({ inputTokens: Math.max(0, dIn), cachedReadTokens: Math.max(0, dCache), cacheCreationTokens: Math.max(0, dKept), outputTokens: Math.max(0, dOut), primaryModelId: s.primaryModelId }, s.primaryModelId) } }, session)) changed = true }
  else if (tok.drop(live)) changed = true
  return changed
}
function scanGrok() {
  grokKeys = []
  let changed = false
  for (const id of ls(GROK_SESSIONS)) if (takeGrok(path.join(GROK_SESSIONS, id, 'usage.json'), id)) changed = true
  return changed
}
function takeCodex(file) {
  const st = stat(file); if (!st) return false
  let rec = scan.files[file]
  if (!rec || st.size < rec.at || !rec.dd) rec = scan.files[file] = { at: 0, dd: 1 } /* dd: read with repeats left out. A record read before that is read once more from the start, and the repeats it counted are taken out */
  if (!rec.session) rec.at = 0
  if (rec.at === st.size) { if (rec.session) codexKeys.push(rec.session); return false }
  const fd = fs.openSync(file, 'r'); let carry = Buffer.alloc(0), pos = rec.at, changed = false
  try {
    while (pos < st.size) {
      const chunk = Buffer.allocUnsafe(Math.min(8 << 20, st.size - pos)); const n = fs.readSync(fd, chunk, 0, chunk.length, pos); if (!n) break
      pos += n
      const b = carry.length ? Buffer.concat([carry, chunk.subarray(0, n)]) : chunk.subarray(0, n)
      let a = 0, i; while ((i = b.indexOf(10, a)) >= 0) {
        const line = b.subarray(a, i); a = i + 1
        if (line.length < 20) continue
        let j; try { j = JSON.parse(line) } catch { continue }
        if (j.type === 'session_meta' && j.payload?.session_id) rec.session = j.payload.session_id
        if (j.payload?.model) rec.model = j.payload.model
        const info = j.payload?.type === 'token_count' ? j.payload.info : null, u = info?.last_token_usage, session = rec.session
        if (!u || !session) continue
        const id = session + ':' + (j.ordinal ?? j.timestamp), T = info.total_token_usage, sum = T ? [T.input_tokens, T.cached_input_tokens, T.output_tokens, T.total_tokens].join() : null
        if (sum && sum === rec.sum) { if (tok.drop(id)) changed = true; continue } /* Codex now and then writes the same count twice: the running total has not moved, so nothing new was used */
        if (sum) rec.sum = sum
        const cached = u.cached_input_tokens ?? 0, model = rec.model || 'codex'
        if (tok.take({ timestamp: j.timestamp, message: { id, model: /^(gpt|codex)/i.test(model) ? model : 'codex-' + model, usage: { input_tokens: Math.max(0, (u.input_tokens ?? 0) - cached), cache_read_input_tokens: cached, cache_creation_input_tokens: u.cache_write_input_tokens ?? 0, output_tokens: u.output_tokens ?? 0 } } }, session)) changed = true
      }
      carry = b.subarray(a)
    }
    rec.at = pos - carry.length
  } finally { fs.closeSync(fd) }
  if (rec.session) codexKeys.push(rec.session)
  return changed
}
function scanCodex() {
  codexKeys = []
  let changed = false
  const walk = dir => { for (const name of ls(dir)) { const p = path.join(dir, name), st = stat(p); if (!st) continue; if (st.isDirectory()) walk(p); else if (/^rollout-.*\.jsonl$/.test(name) && takeCodex(p)) changed = true } }
  if (fs.existsSync(CODEX_SESSIONS)) walk(CODEX_SESSIONS)
  return changed
}
function scanLocal() {
  localKeys = []
  const st = stat(LOCAL_USAGE); if (!st) return false
  let rec = scan.files[LOCAL_USAGE]
  if (!rec || st.size < rec.at) rec = scan.files[LOCAL_USAGE] = { at: 0, ids: [] }
  rec.ids ??= []
  if (rec.at === st.size && rec.ids.length) { localKeys = [...new Set(rec.ids)]; return false }
  if (rec.at === st.size) rec.at = 0
  localKeys = [...new Set(rec.ids)]
  if (rec.at === st.size) return false
  let b; try { b = fs.readFileSync(LOCAL_USAGE).subarray(rec.at) } catch { return false } /* bytes, as the size is */
  const end = b.lastIndexOf(10) + 1; if (!end) return false; rec.at += end /* a line still being written waits for its end */
  let changed = false
  for (const line of b.subarray(0, end).toString('utf8').split('\n')) { if (!line) continue; let j; try { j = JSON.parse(line) } catch { continue } if (!j.id || !j.at) continue
    if (!rec.ids.includes(j.id)) rec.ids.push(j.id)
    if (tok.take({ timestamp: new Date(j.at).toISOString(), message: { id: j.id + ':' + j.at + (j.k ? ':' + j.k : ''), model: 'local-' + (j.model || 'model'), usage: { input_tokens: j.in ?? 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: j.out ?? 0 } } }, j.id)) changed = true }
  localKeys = [...new Set(rec.ids)]
  return changed
}
async function scanAll() {
  let changed = false
  for (const folder of ls(PROJECTS)) {
    const dir = path.join(PROJECTS, folder)
    for (const f of ls(dir)) {
      if (f.endsWith('.jsonl')) changed = (await readFile(path.join(dir, f), f.slice(0, -6))) || changed
      else for (const s of ls(path.join(dir, f, 'subagents'))) if (s.endsWith('.jsonl')) changed = (await readFile(path.join(dir, f, 'subagents', s), f)) || changed
    }
  }
  const others = [scanGrok(), scanCodex(), scanLocal()].some(Boolean); if (others) counted = true; changed ||= others
  if (changed) unsaved = true; tok.fold(); keep(scanning); scanning = false; tellTokens()
}
// The place reached is written down once a minute; after a crash the last minute is simply read again.
function keep(now) { if (!unsaved || !now && Date.now() - savedAt < 60e3) return; unsaved = false; savedAt = Date.now(); try { fs.mkdirSync(DATA, { recursive: true }); const tmp = `${CACHE}.${process.pid}`; fs.writeFileSync(tmp, JSON.stringify(scan)); fs.renameSync(tmp, CACHE) } catch {} }
// Only the record that changed is read, right after it changes, so counts move while Claude works.
const due = new Set(); let dueAt = null, reading = false
async function readDue() { dueAt = null; if (reading || scanning) return void (dueAt = setTimeout(readDue, 400)); reading = true; const l = [...due]; due.clear()
  try { for (const f of l) { const p = f.split(/[\\/]/), id = p[1]?.replace(/\.jsonl$/, ''); if (id && (p.length === 2 || p[2] === 'subagents')) { if (await readFile(path.join(PROJECTS, f), id)) unsaved = true } } } catch {} reading = false; tellTokens() }
const noticed = f => { if (!f || !f.endsWith('.jsonl') || due.size > 200) return; due.add(f); dueAt ??= setTimeout(readDue, awake ? 350 : 3000) }
let toldAt = 0
let mine = {} // the desktop's own chats that are answering now: session -> when this answer began (engine.mjs, tellMine)
function tellTokens(force) { if (ONCE || scanning || !force && !counted) return; counted = false; toldAt = Date.now(); const rows = sessions().rows, n = new Set([...rows.map(r => r.key), ...slow.projects.slice(0, 16).map(p => p.key), ...grokKeys, ...codexKeys, ...localKeys, ...Object.keys(mine)]); process.stdout.write(JSON.stringify(tok.tell([...n], Date.now(), { ...Object.fromEntries(rows.filter(r => r.status === 'busy').map(r => [r.key, r.since - 6e4])), ...mine })) + '\n') }

// ---------- Claude Code state ----------
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
const exe = (() => { const p = path.join(process.env.APPDATA || '', 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe'), q = path.join(os.homedir(), '.local', 'bin', 'claude.exe'); return fs.existsSync(p) ? p : fs.existsSync(q) ? q : 'claude' })() /* npm's copy, then the native installer's, then PATH */
let background = [], signedIn = null
// `claude auth status` exits non-zero when signed out, so its output is read either way.
const pollAuth = () => new Promise(r => execFile(exe, ['auth', 'status'], { timeout: 15000, windowsHide: true }, (e, out) => { try { signedIn = JSON.parse(out).loggedIn === true } catch { signedIn = null } r() }))
async function pollBackground() {
  const out = await run(exe, ['agents', '--json', '--all'])
  try { background = JSON.parse(out).filter(a => a.kind !== 'interactive') } catch {}
}
const nameOf = cwd => { const base = path.win32.basename(cwd || '') || cwd || 'Unknown'; const m = /^scratch-(\d{4}-\d\d-\d\d)/.exec(base); return m ? `Scratch ${m[1].slice(5)}` : base }
// A project is one Claude Code session, by its title, or the first thing asked when it has none. Test pings and temporary folders are left out; the folder it happens to run in is only a detail.
const titled = t => /[a-z0-9]{3}/i.test(t ?? ''), scrap = cwd => !cwd || /[\\/]\.?te?mp[\\/]/i.test(cwd)
function sessions() {
  const live = ls(path.join(ROOT, 'sessions')).filter(f => /^\d+\.json$/.test(f)).map(f => readJson(path.join(ROOT, 'sessions', f))).filter(s => s?.pid && alive(s.pid))
  const rows = live.filter(s => s.kind === 'interactive' && !/[\\/]data[\\/]messenger$/i.test(s.cwd || '') && path.resolve(s.cwd || '.').toLowerCase() !== HOME).map(s => ({ key: s.sessionId, name: tidy(s.name || 'Untitled session', 60), to: s.name || null, pid: s.pid, folder: nameOf(s.cwd), cwd: s.cwd, status: s.status || 'idle', since: s.statusUpdatedAt || s.updatedAt || s.startedAt, kind: 'session', host: /^local_[\w-]+$/.test(s.hostSessionId || '') ? s.hostSessionId : null }))
  for (const a of background) rows.push({ key: a.id || a.sessionId, name: tidy(a.name || 'Background agent', 60), folder: nameOf(a.cwd), cwd: a.cwd, status: a.status || a.state || 'idle', since: a.updatedAt || a.startedAt, kind: 'background', bg: a.id || String(a.sessionId || '').slice(0, 8), alive: !!a.pid && alive(a.pid) })
  const rank = s => (s === 'busy' ? 0 : s === 'waiting' ? 1 : 2)
  return { rows: rows.sort((a, b) => rank(a.status) - rank(b.status) || b.since - a.since), ids: new Map(live.map(s => [s.sessionId, s])) }
}
let slow = { projects: [], subagents: [], workflows: [] }
const gitInfo = new Map()
async function git(cwd, last = 0) { // every minute where work is going on, every ten where nobody has been for a while
  const old = gitInfo.get(cwd); if (old && Date.now() - old.t < (Date.now() - last < 30 * 60e3 ? 60e3 : 600e3)) return old.v
  let v = null
  if (fs.existsSync(path.join(cwd, '.git'))) {
    const g = a => run('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', cwd, ...a])
    const [branch, dirty] = await Promise.all([g(['branch', '--show-current']), g(['status', '--porcelain'])])
    v = { branch: tidy(branch, 30) || 'detached', dirty: dirty == null ? null : dirty.split('\n').filter(Boolean).length }
  }
  gitInfo.set(cwd, { t: Date.now(), v }); return v
}
async function pollSlow() {
  const projects = [], subagents = [], workflows = [], now = Date.now()
  for (const folder of ls(PROJECTS)) {
    const dir = path.join(PROJECTS, folder)
    for (const f of ls(dir)) {
      if (f.endsWith('.jsonl')) {
        const p = path.join(dir, f), st = stat(p), rec = scan.files[p]; if (!st) continue
        projects.push({ key: f.slice(0, -6), name: titled(rec?.title) ? tidy(rec.title, 60) : rec?.first ?? '', cwd: rec?.cwd, last: st.mtimeMs })
        continue
      }
      const sub = path.join(dir, f, 'subagents')
      for (const m of ls(sub)) if (m.endsWith('.meta.json')) {
        const st = stat(path.join(sub, m.replace('.meta.json', '.jsonl'))); if (!st || now - st.mtimeMs > DAY) continue
        const j = readJson(path.join(sub, m)); if (!j) continue
        subagents.push({ key: m.slice(6, -10), name: tidy(j.description || j.agentType, 60), type: j.agentType, model: tidy(String(j.model || '').replace(/^claude-/, ''), 20), running: !j.finished && now - st.mtimeMs < 5 * 60e3, at: st.mtimeMs, session: f })
      }
      const wd = path.join(dir, f, 'workflows'), done = new Set()
      for (const w of ls(wd)) if (/^wf_.*\.json$/.test(w)) {
        const st = stat(path.join(wd, w)); done.add(w.slice(0, -5)); const j = readJson(path.join(wd, w)); if (!j || !st) continue
        workflows.push({ key: j.runId || w, name: tidy(j.workflowName || 'Workflow', 50), about: tidy(j.summary, 110), status: j.status || 'unknown', agents: j.agentCount ?? 0, tokens: j.totalTokens ?? 0, ms: j.durationMs ?? null, at: j.startTime || st.mtimeMs, project: f })
      }
      for (const w of ls(path.join(wd, 'scripts'))) {
        const m = /^(.*)-(wf_[\w-]+)\.js$/.exec(w), st = m && stat(path.join(wd, 'scripts', w))
        if (st && !done.has(m[2]) && now - st.mtimeMs < 6 * 3600e3) workflows.push({ key: m[2], name: tidy(m[1], 50), about: '', status: 'running', agents: 0, tokens: 0, ms: null, at: st.mtimeMs, project: f })
      }
    }
  }
  const open = new Map(sessions().rows.map(r => [r.key, r])), seen = new Set(), list = []
  for (const p of projects.sort((a, b) => open.has(b.key) - open.has(a.key) || b.last - a.last)) { // a copy of a conversation has the same title; the open or newest one stands for both
    const o = open.get(p.key); if (o && o.kind === 'session' && titled(o.name)) p.name = o.name; const same = p.name.toLowerCase() + '|' + (p.cwd ?? '').toLowerCase()
    if (!titled(p.name) || /^(untitled|reply with (just|exactly|only|the single))/i.test(p.name) || scrap(p.cwd) || seen.has(same)) continue; seen.add(same); p.host = o?.host ?? null; p.here = fs.existsSync(p.cwd); list.push(p)
  }
  list.sort((a, b) => b.last - a.last); await Promise.all(list.slice(0, 16).map(async p => { p.git = p.here ? await git(p.cwd, p.last) : null }))
  for (const w of workflows) w.project = list.find(p => p.key === w.project)?.name
  slow = { projects: list, subagents: subagents.sort((a, b) => b.running - a.running || b.at - a.at), workflows: workflows.sort((a, b) => b.at - a.at) }
}
let disks = []
async function pollDisks() {
  const out = []
  for (const l of 'CDEFGHAB') try { const s = await fs.promises.statfs(`${l}:\\`); if (s.blocks) out.push({ name: `${l}:`, used: (s.blocks - s.bfree) * s.bsize, total: s.blocks * s.bsize }) } catch {}
  disks = out.sort((a, b) => a.name.localeCompare(b.name))
}

const dayOf = new Map(), keyOf = min => { const h = Math.floor(min / 60); let k = dayOf.get(h); if (!k) { if (dayOf.size > 600) dayOf.clear(); dayOf.set(h, k = dayKey(h * 36e5)) } return k }
function snapshot() {
  const { rows, ids } = sessions(), now = Date.now(), byId = {}; for (const f in scan.files) if (scan.files[f].model) byId[path.basename(f, '.jsonl')] = scan.files[f].model; for (const r of rows) r.model = byId[r.key]
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - 6 + i); return { day: dayKey(d), out: 0, all: 0 } })
  const byDay = Object.fromEntries(days.map(d => [d.day, d])), todayBy = {}, slotsBy = {}, slot0 = Math.floor(now / 6e5) - 96, mid = new Date(now).setHours(0, 0, 0, 0)
  for (const id in scan.tok.msgs) { const [min, f, , a, b, c, out] = scan.tok.msgs[id], t = min * 6e4, at = Math.floor(min / 10), n = a + b + c + out; if (at > slot0) { const s = slotsBy[f] ??= {}; s[at] = (s[at] || 0) + n } const d = byDay[keyOf(min)]; if (d) { d.out += out; d.all += n } if (t >= mid) todayBy[f] = (todayBy[f] || 0) + n }
  const jobs = []
  for (const f in scan.files) {
    const s = ids.get(path.basename(f, '.jsonl')); if (!s || !scan.files[f].crons) continue
    for (const [id, c] of Object.entries(scan.files[f].crons)) if (c.recurring || c.at > now) for (const r of rows) if (r.key === s.sessionId) r.jobs = (r.jobs ?? 0) + 1
    for (const [id, c] of Object.entries(scan.files[f].crons)) if (c.recurring || c.at > now) jobs.push({ key: id, name: c.name, at: c.at > now ? c.at : null, rule: c.rule, recurring: c.recurring, project: titled(s.name) ? tidy(s.name, 60) : nameOf(s.cwd) })
  }
  return {
    t: now, scanning, exe, signedIn, ...hardware(), disks,
    sessions: rows,
    projects: slow.projects.slice(0, 16).map(p => { const r = rows.find(r => r.key === p.key); return { ...p, slots: slotsBy[p.key] ?? {}, today: todayBy[p.key] || 0, live: r ? 1 : 0, busy: r?.status === 'busy' ? 1 : 0, waiting: r?.status === 'waiting' } }),
    projectCount: slow.projects.length,
    subagents: slow.subagents.slice(0, 6), subagentsRunning: slow.subagents.filter(a => a.running).length, subagentsDay: slow.subagents.length,
    workflows: slow.workflows.slice(0, 6), jobs: jobs.sort((a, b) => (a.at ?? 1e15) - (b.at ?? 1e15)).slice(0, 6),
    tokens: days,
  }
}

// Each job has a pace while you can see the desktop and a slower one while a window covers it; uncovering wakes them all.
const said = new Map(), oops = (fn, e) => { const k = (fn.name || 'loop') + ':' + String(e?.message ?? e).slice(0, 80); if (Date.now() - (said.get(k) ?? 0) < 60e3) return; said.set(k, Date.now()); try { fs.mkdirSync(DATA, { recursive: true }); fs.appendFileSync(path.join(DATA, 'collector.log'), new Date().toISOString() + ' ' + (fn.name || 'loop') + ': ' + (e?.stack ?? e) + '\n') } catch {} }
const naps = new Set(), loop = async (fn, ms, slow = ms * 10) => { for (;;) { try { await fn() } catch (e) { oops(fn, e) } await new Promise(r => { const n = { r, t: setTimeout(() => { naps.delete(n); r() }, awake ? ms : slow), long: !awake }; naps.add(n) }) } }
const wake = () => { for (const n of [...naps]) if (n.long) { clearTimeout(n.t); naps.delete(n); n.r() } }
// Windows says when anything under the projects folder changes, so nothing is re-read while nothing happens. A full look every two minutes covers a missed notice.
let touched = true, watched = false, fullAt = 0, slowAt = 0
try { const w = fs.watch(PROJECTS, { recursive: true }, (_, f) => { touched = slowTouched = true; noticed(f) }); watched = true; w.on('error', () => { watched = false }) } catch {}
const soon = fn => { let t = null; return () => { t ??= setTimeout(() => { t = null; if (fn()) { unsaved = true; counted = true; tellTokens() } }, awake ? 350 : 3000) } }
const grokSoon = soon(() => scanGrok()), codexSoon = soon(() => scanCodex()), localSoon = soon(() => scanLocal())
try { fs.watch(GROK_SESSIONS, { recursive: true }, (_, f) => { if (!f || /usage\.json$/i.test(f)) { touched = true; grokSoon() } }) } catch {}
try { fs.watch(CODEX_SESSIONS, { recursive: true }, (_, f) => { if (!f || /\.jsonl$/i.test(f)) { touched = true; codexSoon() } }) } catch {}
try { fs.watch(DATA, (_, f) => { if (!f || /local-usage\.jsonl$/i.test(f)) localSoon() }) } catch {}
var slowTouched = true
const scanIf = async () => { if (watched && !touched && Date.now() - fullAt < 120e3) return; touched = false; fullAt = Date.now(); const first = scanning; await scanAll(); if (first) slowTouched = true }
const slowIf = async () => { if (watched && !slowTouched && Date.now() - slowAt < 30e3) return; slowTouched = false; slowAt = Date.now(); await pollSlow() }
process.stdout.on('error', () => process.exit(0))
const sensing = startSensors().catch(() => {})
if (ONCE) {
  await Promise.all([sensing, scanAll(), pollBackground(), pollAuth(), pollDisks(), pollCoreTemp(), new Promise(r => setTimeout(r, 4000))]); await pollSlow()
  console.log(JSON.stringify(snapshot())); if (process.argv.includes('--tokens')) console.log(JSON.stringify(tok.tell([...sessions().rows.map(r => r.key), ...grokKeys, ...codexKeys, ...localKeys]))); process.exit(0)
}
loop(scanIf, 45e3, 90e3); loop(() => { keep(); if (Date.now() - toldAt > 60e3) tellTokens(true) }, 15e3, 60e3); loop(slowIf, 6e3, 30e3)
// These two start the whole Claude program each time, so they run rarely; the engine asks again right after a sign-in or a new agent.
loop(pollBackground, 45e3, 300e3); loop(pollAuth, 60e3, 600e3); loop(pollDisks, 60e3); loop(pollCoreTemp, 10e3)
loop(() => { process.stdout.write(JSON.stringify(snapshot()) + '\n') }, 2000, 6000)
let heard = ''; process.stdin.on('data', d => { heard += d; let i; while ((i = heard.indexOf('\n')) >= 0) { const m = heard.slice(0, i).trim(); heard = heard.slice(i + 1); if (m === 'fast' || m === 'slow') { awake = m === 'fast'; pace(awake); if (awake) wake() } if (m === 'auth') pollAuth(); if (m.startsWith('mine ')) { try { mine = JSON.parse(m.slice(5)) } catch {} tellTokens(true) } } }); process.stdin.on('error', () => {}); process.stdin.on('end', () => { keep(true); process.exit(0) })
