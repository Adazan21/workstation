// Local first: the small jobs the desktop does with a model (the checklist in plain words, answers to tap, catch-up summaries, titles...) go to a model on this PC
// when it does them just as well, the PC has power to spare, and nothing big (a game, a render, a scheduled job) is about to need it. Everything else stays with Claude.
// "Just as well" is earned, per kind of job and per local model: answers that came back, in the right shape, in time, and spot checks against Claude's answer.
// What you say always wins: "only Claude", "no local", "use the local model", "use 4 agents", "no agents" are followed exactly in that chat. Auto is only the default.
const MIN = 60e3, SOON = 10 * MIN, LOOK = 30 * MIN, GB = 2 ** 30
const AGREE = 0.65, TRUST = 0.75, SPOT = 8, HOURLY = 30

/// the kinds of work. local: may run on this PC once proven. waits: someone is waiting on it, so it needs a longer record. kind: how two answers are compared.
export const CLASSES = {
  reword: { name: 'Checklist in plain words', local: true, shown: true, ms: 25e3, max: 600, kind: 'list' },
  replies: { name: 'Answers to tap', local: true, shown: true, ms: 20e3, max: 200, kind: 'list' },
  catchup: { name: 'Catch-up summaries', local: true, shown: true, waits: true, ms: 45e3, max: 600, kind: 'text' },
  summary: { name: 'Short summaries', local: true, ms: 40e3, max: 500, kind: 'text' },
  title: { name: 'Titles and names', local: true, ms: 15e3, max: 40, kind: 'text' },
  classify: { name: 'Sorting into kinds', local: true, ms: 15e3, max: 20, kind: 'label' },
  extract: { name: 'Pulling out details', local: true, ms: 30e3, max: 400, kind: 'json' },
  commit: { name: 'Commit messages', local: true, ms: 30e3, max: 200, kind: 'text' },
  'spare-audit': { name: 'Spare-time list check', local: true, ms: 60e3, max: 700, kind: 'json' },
  'spare-extract': { name: 'Spare-time tasks from reports', local: true, ms: 30e3, max: 300, kind: 'list' },
  note: { name: 'Simple brain notes', local: true, ms: 30e3, max: 400, kind: 'text' },
  tidy: { name: 'Brain tidy', local: false, why: 'it merges many notes with file tools, so it stays with Claude' },
  code: { name: 'Coding', local: false, why: 'coding stays with Claude' },
  reason: { name: 'Hard questions', local: false, why: 'hard reasoning stays with Claude' },
}
const need = C => C?.waits ? 8 : 4

// ---- answers in the right shape
/// a JSON list of strings, n long when n is given; words: [fewest, most] words in each
export const jsonList = (n, { words, most } = {}) => t => {
  const a = (v => Array.isArray(v) ? v.map(x => Array.isArray(x) && x.every(y => typeof y === 'string') ? x.join(' and ') : x) : v)(JSON.parse(String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[^\[]*/, '').replace(/[^\]]*$/, ''))) /* a step answered as ["a", "b"] counts as one */
  if (!Array.isArray(a) || !a.length || n != null && a.length !== n || !a.every(x => typeof x === 'string' && x.trim())) throw Error('not the list asked for')
  if (words && a.some(x => { const k = x.trim().split(/\s+/).length; return k < words[0] || k > words[1] })) throw Error('items of the wrong length')
  return most ? a.slice(0, most) : a
}
/// plain text between min and max characters
export const plainText = ({ min = 1, max = 4000 } = {}) => t => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (s.length < min || s.length > max) throw Error('an answer of the wrong length'); return s }

// ---- are two answers alike? Cheap: shape, length and shared words, never another model.
const WORDS = s => String(s ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []
const STOP = new Set('the a an and or of to in on for with is are be it its this that you your i we my at by from as was were will can do does did not no yes so if then'.split(' '))
const bag = s => new Set(WORDS(s).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')))
const jac = (x, y) => { const A = bag(x), B = bag(y); if (!A.size && !B.size) return 1; let n = 0; for (const w of A) if (B.has(w)) n++; return n / (A.size + B.size - n) }
const ratio = (x, y) => { const a = WORDS(x).length, b = WORDS(y).length; return Math.min(a, b) / Math.max(a, b, 1) }
/// 0 (nothing alike) to 1 (the same)
export function agree(kind, a, b) {
  if (kind === 'label') return String(a).trim().toLowerCase() === String(b).trim().toLowerCase() ? 1 : 0
  if (kind === 'json') { const A = a && typeof a === 'object' ? a : {}, B = b && typeof b === 'object' ? b : {}, keys = [...new Set([...Object.keys(A), ...Object.keys(B)])]; if (!keys.length) return 1; return keys.filter(k => String(A[k] ?? '').trim().toLowerCase() === String(B[k] ?? '').trim().toLowerCase()).length / keys.length }
  if (kind === 'list') {
    if (!Array.isArray(a) || !Array.isArray(b) || !a.length || !b.length) return 0
    const n = Math.min(a.length, b.length), shape = n / Math.max(a.length, b.length); let len = 0; for (let i = 0; i < n; i++) len += ratio(a[i], b[i])
    return 0.4 * shape + 0.3 * (len / n) + 0.3 * Math.min(1, jac(a.join(' '), b.join(' ')) * 2.5)
  }
  return 0.5 * Math.min(1, ratio(a, b) * 1.5) + 0.5 * Math.min(1, jac(a, b) * 3)
}

// ---- what the person said in a chat. A later message overrides an earlier one, one point at a time.
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, zero: 0 }
const NEG = "(?:no|not|don't|dont|do not|never|without|avoid|skip|stop using|don't use|do not use|never use|no more)"
/// what one message says about who should do the work. models: the team, to catch "use Qwen" or "only Opus".
export function heard(text, models = []) {
  const t = ' ' + String(text ?? '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ') + ' ', r = {}
  const LM = '(model|models|ai|ais|llm|llms|ones)'
  const onlyClaude = /\b(only|just|stick to|stick with)\s+(use\s+|using\s+)?claude\b/.test(t) || /\bclaude only\b/.test(t)
  const noLocal = new RegExp(`\\b${NEG}\\s+(use\\s+)?(any\\s+|the\\s+|a\\s+|my\\s+)?local\\s+${LM}\\b`).test(t)
  const noClaude = new RegExp(`\\b${NEG}\\s+(use\\s+)?claude\\b`).test(t)
  const onlyLocal = new RegExp(`\\b(only|just)\\s+(use\\s+|using\\s+)?(the\\s+|a\\s+|my\\s+)?local\\s+${LM}\\b`).test(t) || new RegExp(`\\blocal\\s+${LM}\\s+only\\b`).test(t)
  const useLocal = new RegExp(`\\b(use|using|with|ask|try)\\s+(the\\s+|a\\s+|my\\s+)?local\\s+${LM}\\b`).test(t)
  if (onlyClaude) { r.local = 'never'; r.claude = 'only' }
  else if (noLocal) r.local = 'never'
  else if (onlyLocal || noClaude) { r.local = 'only'; r.claude = 'any' }
  else if (useLocal) { r.local = 'use'; r.claude = 'any' }
  const none = new RegExp(`\\b${NEG}\\s+(use\\s+)?(any\\s+)?(sub-?)?(agents?|helpers?)\\b`).test(t) || /\b(do|handle|work on) (it|this|that|everything) (all )?(by )?yourself\b/.test(t) || /\b(zero|0) (sub-?)?(agents|helpers)\b/.test(t)
  const n = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(sub-?)?(agents?|helpers?)\b/.exec(t)
  if (none) r.agents = 0; else if (n) r.agents = NUM[n[1]] ?? +n[1]
  const pins = [], avoid = []
  for (const m of models) {
    const first = String(m.name ?? '').split(' ')[0], names = [m.name, m.model, first, /^[a-z]+/i.exec(first)?.[0]].filter(x => x && String(x).length >= 3 && !/^(local|model|claude|other)$/i.test(x)).map(x => String(x).toLowerCase().replace(/[^a-z0-9. ]+/g, ' ').trim())
    for (const w of new Set(names)) { const q = w.replace(/[.]/g, '\\.'); if (new RegExp(`\\b${NEG}\\s+(use\\s+|ask\\s+)?(the\\s+)?(claude\\s+)?${q}\\b`).test(t)) { avoid.push(m.id); break } if (new RegExp(`\\b(use|using|with|ask|only|just|have|let)\\s+(the\\s+)?(claude\\s+)?${q}\\b`).test(t)) { pins.push(m.id); break } }
  }
  if (pins.length) r.pins = pins; if (avoid.length) r.avoid = avoid
  return r
}
/// everything the person said in these chats, newest last; when chats disagree, Claude-only and fewer agents win
export function rules(chats = [], models = []) {
  const out = {}; for (const c of chats) { const one = {}; for (const i of c?.items ?? []) if (i.k === 'user' && i.text) Object.assign(one, heard(i.text, models))
    if (one.local === 'never' || out.local == null) { if (one.local) out.local = one.local } if (one.claude === 'only' || !out.claude) out.claude = one.claude
    if (one.agents != null) out.agents = out.agents == null ? one.agents : Math.min(out.agents, one.agents); if (one.pins) out.pins = [...new Set([...(out.pins ?? []), ...one.pins])]; if (one.avoid) out.avoid = [...new Set([...(out.avoid ?? []), ...one.avoid])] }
  return out
}

// ---- compute to spare, now and in the next half hour
const clock = t => { const d = new Date(t); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0') }
/// s: { gpu: { pct, vramUsed, vramTotal }, cpu: { pct }, heavy: [{ name, pct }] now, recent: { name, at } last heavy app, game: { name, state: 'picking'|'starting'|'running', at },
///      jobs: [{ at, title, local }], localBusy: a chat leading with the local model, ours: a local answer is being made right now, hours: [24] how often the PC was busy in each hour }
export function forecast(s = {}, now = Date.now()) {
  const g = s.gpu ?? {}, free = g.vramTotal ? g.vramTotal - (g.vramUsed ?? 0) : null, game = s.game, soon = []; let busy = null, soonBusy = null
  if (game?.state === 'running') busy = (game.name || 'a game') + ' is running'
  else if (game?.state === 'starting' && now - game.at < 5 * MIN) busy = (game.name || 'a game') + ' is starting'
  else if (game?.state === 'picking' && now - game.at < 3 * MIN) soonBusy = (game.name || 'a game') + ' is about to start'
  if (!busy && s.heavy?.length) busy = `${s.heavy[0].name} is using it (${s.heavy[0].pct}%)`
  if (!busy && s.recent && now - s.recent.at < 5 * MIN) busy = `${s.recent.name} was using it ${Math.max(1, Math.round((now - s.recent.at) / MIN))} min ago`
  if (!busy && s.localBusy) busy = 'a chat is using the local model'
  if (!busy && !s.ours && g.pct >= 60) busy = `it is ${g.pct}% busy`
  if (!busy && free != null && free < 1.5 * GB) busy = 'video memory is nearly full'
  if (!busy && s.cpu?.pct >= 85) busy = `the processor is ${s.cpu.pct}% busy`
  for (const j of (s.jobs ?? []).filter(j => j.at > now - MIN && j.at < now + LOOK).sort((a, b) => a.at - b.at)) soon.push({ at: j.at, what: `a scheduled job at ${clock(j.at)}` + (j.local ? ' on the local model' : '') })
  const h = s.hours, hNow = new Date(now).getHours()
  if (h && (h[hNow] ?? 0) < 0.5) for (const ahead of [10, 20, 30]) { const t = now + ahead * MIN, k = new Date(t).getHours(); if (k !== hNow && (h[k] ?? 0) >= 0.5) { const start = new Date(t); start.setMinutes(0, 0, 0); soon.push({ at: +start, what: `usually busy from ${k}:00`, p: h[k] }); break } }
  soon.sort((a, b) => a.at - b.at)
  const first = soon.find(x => x.at - now < SOON && (x.p == null || x.p >= 0.7)); if (!busy && !soonBusy && first) soonBusy = first.what
  const block = busy ?? soonBusy, idle = !block && (g.pct ?? 0) < 30 && (s.cpu?.pct ?? 0) < 50
  const next = soon.find(x => x.at > now)?.at, mins = block ? 0 : next ? Math.max(1, Math.min(30, Math.round((next - now) / MIN))) : 30
  const tail = soon.filter(x => x.what !== block).map(x => x.what), line = busy ? 'GPU busy: ' + busy + (tail.length ? '; then ' + tail[0] : '') : soonBusy ? 'GPU needed soon: ' + soonBusy : `GPU free for the next ${mins >= 30 && !next ? '30+' : mins} min` + (tail.length ? '; ' + tail.join('; ') : '')
  return { busy, soonBusy, block, idle, free: mins, soon, line }
}

// processes that are the desktop itself or the local model server: they never count as someone else needing the graphics card
const OURS = /^(workstation|msedgewebview2|dwm|explorer|system|idle|csrss|sensors|procs|beat|media|hands|share|textinputhost|searchhost|shellexperiencehost|startmenuexperiencehost|applicationframehost)$/i
const SERVER = /^(lm ?studio|lms|llama|ollama|koboldcpp|text-generation|jan|gpt4all|localai|lmstudio)/i
const isHome = u => { try { return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(u).hostname) } catch { return false } }
export const isLocal = m => !!m && m.kind === 'openai' && (m.maker === 'local' || m.added && isHome(m.url))
const sizeOf = m => +(/(\d+(?:\.\d+)?)b\b/i.exec(m.model ?? m.name ?? '')?.[1] ?? 99)

/// o: load, store, say, team (models.mjs registry), snap() the collector's snapshot, prefs(), jobs() -> [{ at, title, local }], chats() -> the conversations, game(id) -> its name,
///    look() asks the team to look again, fetch, now(), servers: where to ask which local models are loaded, every: ms between looks (0: none)
export function router(o) {
  const now = o.now ?? Date.now, get = o.fetch ?? globalThis.fetch, say = o.say ?? (() => {}), prefs = () => o.prefs?.() ?? {}
  const servers = o.servers ?? [{ base: 'http://127.0.0.1:1234', kind: 'lms' }, { base: 'http://127.0.0.1:11434', kind: 'ollama' }]
  const saved = { rec: {}, cost: {}, hours: Array(24).fill(0), today: {}, ...o.load?.('router.json', {}) }; let dirty = false
  const rec = saved.rec, cost = saved.cost, hours = saved.hours, keep = () => { dirty = true }
  let samples = 0, game = null, recent = null, heavy = [], loaded = null, probed = 0, inflight = 0, lastOurs = 0, trialGoing = false, hourly = { h: -1, n: 0 }, last = null, told = ''
  const pending = new Set(), later = p => { pending.add(p); p.finally(() => pending.delete(p)).catch(() => {}); return p }

  // ---- the record
  const blank = () => ({ runs: 0, ok: 0, fail: 0, bad: 0, ms: 0, spots: 0, pass: 0, last: '' })
  const recOf = (cls, id) => (rec[cls] ??= {})[id] ??= blank()
  function note(cls, id, how, ms) {
    const r = recOf(cls, id); if (how === 'ok' || how === 'fail' || how === 'bad') r.runs++
    if (how === 'ok') { r.ok++; if (ms) r.ms = Math.round(r.ms ? r.ms * 0.8 + ms * 0.2 : ms) } else if (how === 'fail') r.fail++; else if (how === 'bad') r.bad++; else { r.spots++; if (how === 'pass') r.pass++ }
    r.last = (r.last + { ok: 'o', fail: 'f', bad: 'b', pass: 'p', miss: 'm' }[how]).slice(-12); r.at = now(); keep()
  }
  /// proven: enough spot checks, most of them alike, few recent slips, and quick enough
  function good(cls, id) { const C = CLASSES[cls], r = rec[cls]?.[id]; if (!C?.local || !r) return false; const slips = (r.last.slice(-8).match(/[fbm]/g) ?? []).length
    return r.spots >= need(C) && r.pass / r.spots >= TRUST && slips <= 1 && (!r.ms || r.ms <= C.ms * 0.6) }

  // ---- today's counts, and what Claude was spared
  const dayOf = t => new Date(t).toLocaleDateString('sv')
  const today = () => { const d = dayOf(now()); if (saved.today.day !== d) saved.today = { day: d, local: 0, claude: 0, fell: 0, tok: 0, usd: 0 }; return saved.today }
  function counted(where, cls, r) { const t = today(); t[where]++; const c = cost[cls] ??= { n: 0, tok: 0, usd: 0 }
    if (where === 'claude' && r && typeof r === 'object' && (r.tokens || r.usd)) { c.n = Math.min(c.n + 1, 50); c.tok += ((r.tokens ?? 0) - c.tok) / c.n; c.usd += ((r.usd ?? 0) - c.usd) / c.n }
    if (where === 'local') { t.tok += c.tok || 0; t.usd += c.usd || 0 } keep() }
  const k = n => n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(Math.round(n))
  function todayLine() { const t = today(); if (!t.local && !t.claude) return 'Nothing routed yet today'
    return `Today: ${t.local} on this PC, ${t.claude} by Claude` + (t.fell ? ` (${t.fell} handed back)` : '') + (t.local ? ` · saved about ${t.local} Claude call${t.local === 1 ? '' : 's'}` + (t.tok ? ` (~${k(t.tok)} tokens)` : '') : '') }

  // ---- which local models are up and loaded right now. Never loads one: a model that is not loaded is not used.
  const keyOf = m => { try { return new URL(m.url).port + '|' + m.model } catch { return '' } }
  async function probe(force) {
    if (!force && loaded && now() - probed < 20e3) return loaded; probed = now(); const team = o.team?.all() ?? [], want = team.filter(isLocal), out = new Set()
    if (!want.length) return loaded = out
    const ask = async (url, ms = 900) => { try { const r = await get(url, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null } catch { return null } }
    let up = false; await Promise.all(servers.map(async s => { const port = new URL(s.base).port, j = await ask(s.base + (s.kind === 'lms' ? '/api/v0/models' : '/api/ps')); if (!j) return; up = true
      if (s.kind === 'lms') { for (const x of j.data ?? []) if (x.state === 'loaded') out.add(port + '|' + x.id) } else for (const x of j.models ?? []) out.add(port + '|' + x.name) }))
    for (const m of want) if (m.added && m.ready) out.add(keyOf(m))
    if (up && !want.some(m => m.ready)) o.look?.()
    return loaded = out
  }
  const usable = async cls => { const l = await probe(); return (o.team?.all() ?? []).filter(m => isLocal(m) && m.ready && m.url && l.has(keyOf(m))).sort((a, b) => good(cls, b.id) - good(cls, a.id) || (rec[cls]?.[a.id]?.ms || 9e9) - (rec[cls]?.[b.id]?.ms || 9e9) || sizeOf(a) - sizeOf(b)) }

  // ---- signals: the collector, game mode, chats on the local model, scheduled jobs
  function signals() {
    const S = o.snap?.() ?? {}, t = now(), team = o.team?.all() ?? []
    if (game && (game.state === 'starting' && t - game.at > 5 * MIN || game.state === 'picking' && t - game.at > 3 * MIN || t - game.at > 6 * 3600e3)) game = null
    const chats = [...(o.chats?.() ?? [])], lb = chats.find(c => c.busy && !c.see && isLocal(team.find(m => m.id === c.now)))
    return { gpu: S.gpu, cpu: S.cpu, heavy, recent, game, jobs: o.jobs?.() ?? [], localBusy: lb ? lb.title || 'a chat' : null, ours: inflight > 0 || t - lastOurs < 4000, hours }
  }
  function sample() {
    const S = o.snap?.() ?? {}, t = now(); heavy = (S.top ?? []).filter(x => x?.name && !OURS.test(x.name) && !SERVER.test(x.name) && (x.pct ?? 0) >= 30).map(x => ({ name: x.name, pct: Math.round(x.pct) }))
    if (heavy.length) recent = { name: heavy[0].name, at: t }
    const busy = heavy.length || game?.state === 'running' ? 1 : 0, h = new Date(t).getHours(); hours[h] = Math.round((hours[h] + (busy - hours[h]) / 400) * 1e4) / 1e4; if (++samples % 40 === 0) keep()
  }
  const fc = () => forecast(signals(), now())

  // ---- one decision. where: 'local', 'claude', or 'none' (you asked for something that cannot be done now). strict: you or Settings chose it, so no switching.
  async function decide(cls, list = []) {
    const C = CLASSES[cls] ?? { name: cls, local: false }, team = o.team?.all() ?? [], r = rules(list, team), set = prefs().localClasses?.[cls], ms = await usable(cls), f = fc()
    const L = (why, m, strict) => ({ where: 'local', m, why, strict, f }), K = (why, strict, trial) => ({ where: 'claude', why, strict, trial, f }), none = why => ({ where: 'none', why, strict: true, f })
    if (r.local === 'never') return K(r.claude === 'only' ? 'you asked for Claude only in this chat' : 'you asked for no local models in this chat', true)
    const pinL = ms.find(m => r.pins?.includes(m.id)), pinOff = team.filter(m => r.pins?.includes(m.id) && isLocal(m))
    if (pinL) return L('you asked for ' + pinL.name + ' in this chat', pinL, true)
    if (pinOff.length) return none(`you asked for ${pinOff[0].name} in this chat, and it is not loaded`)
    if (r.local === 'only' || r.local === 'use') { let m = ms.find(m => !r.avoid?.includes(m.id)); if (!m && o.team?.warm) { const size = x => +(/(\d+(?:\.\d+)?)\s*b\b/i.exec(String(x.model ?? x.name).replace(/[-_]/g, ' '))?.[1] ?? 0); for (const x of team.filter(x => isLocal(x) && x.lms && !r.avoid?.includes(x.id) && !/emb/i.test(String(x.model ?? x.name))).sort((a, b) => size(b) - size(a))) { try { await o.team.warm(x); m = x; break } catch {} } } /* none loaded: load the largest that fits now, instead of saying no */ return m ? L('you asked for the local model in this chat', m, true) : none('you asked for the local model in this chat, and none fits in memory right now') }
    if (r.pins?.some(id => team.find(m => m.id === id)?.kind === 'claude')) return K('you asked for Claude in this chat', true)
    if (set === 'claude') return K('set to Claude in Settings', true)
    if (set === 'local') { const m = ms[0]; return m ? L('set to this PC in Settings', m, true) : none('set to this PC in Settings, and no local model is loaded') }
    if (!on()) return K('local models are off in Settings')
    if (!C.local) return K(C.why ?? 'this kind of work stays with Claude')
    const pool = ms.filter(m => !r.avoid?.includes(m.id)); if (!pool.length) return K(can() ? 'no local model is loaded' : 'no local model is set up')
    if (f.block) return K(f.busy ? 'the graphics card is busy: ' + f.busy : 'the graphics card is needed soon: ' + f.soonBusy)
    if (inflight >= 2) return K('the local model is already busy')
    const m = pool[0], x = rec[cls]?.[m.id]
    if (!good(cls, m.id)) { const h = new Date(now()).getHours(); if (hourly.h !== h) hourly = { h, n: 0 }; return K(`${m.name} is still being checked on this (${x?.pass ?? 0} of ${need(C)} checks)`, false, f.idle && !trialGoing && hourly.n < HOURLY ? m : null) }
    return L(`${m.name} does this just as well and the PC is ${f.idle ? 'idle' : 'free'}`, m)
  }

  // ---- the local model's answer: one request, no tools, with a time limit
  async function viaLocal(m, C, system, prompt) {
    const t0 = now(); inflight++
    try { let key = ''; try { key = await o.team?.key?.(m) ?? '' } catch {}
      const send = extra => get(m.url + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(C.ms ?? 20e3), headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: JSON.stringify({ model: m.model, messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }], temperature: 0.2, max_tokens: (C.max ?? 400) * 3 + 512, stream: false, ...extra }) })
      let r = await send({ reasoning_effort: 'low' }); if (r.status === 400) r = await send({})
      if (!r.ok) throw Error(`${m.name} answered ${r.status}`); const j = await r.json(), text = String(j.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
      if (!text) throw Error(m.name + ' gave an empty answer'); return { text, ms: now() - t0 }
    } finally { inflight--; lastOurs = now() }
  }
  async function viaClaude(cls, claude, check) { if (!claude) throw Error('Claude is not available for this.'); const r = await claude(), v = check(typeof r === 'string' ? r : r?.text); counted('claude', cls, r); return v }
  /// beside Claude's answer, the local model answers too, out of sight; the two are compared and only the record changes
  function trial(cls, m, system, prompt, theirs, check) {
    const C = CLASSES[cls]; trialGoing = true; hourly.n++
    return later(viaLocal(m, C, system, prompt).then(r => { let mine; try { mine = check(r.text) } catch { return note(cls, m.id, 'bad') } note(cls, m.id, 'ok', r.ms); note(cls, m.id, agree(C.kind, mine, theirs) >= AGREE ? 'pass' : 'miss') }, () => note(cls, m.id, 'fail')).finally(() => { trialGoing = false; tell() }))
  }
  /// now and then, a proven local answer is checked against Claude's, so a model that slips goes back to being checked
  function spot(cls, m, mine, claude, check) {
    return later(Promise.resolve().then(claude).then(r => { const theirs = check(typeof r === 'string' ? r : r?.text); note(cls, m.id, agree(CLASSES[cls].kind, mine, theirs) >= AGREE ? 'pass' : 'miss') }).catch(() => {}).finally(() => tell()))
  }

  /// does one job. claude: () => Promise of its answer ({ text, tokens, usd } or text). check(text) gives the value back, or throws when the answer has the wrong shape.
  async function ask(cls, { system = '', prompt, chat, check = plainText(), claude } = {}) {
    const C = CLASSES[cls] ?? {}, d = await decide(cls, [chat].flat().filter(Boolean)); last = { cls, where: d.where, why: d.why, model: d.m?.name, at: now() }
    try {
      if (d.where === 'none') throw Error(d.why[0].toUpperCase() + d.why.slice(1) + '.')
      if (d.where === 'local') {
        let r; try { r = await viaLocal(d.m, C, system, prompt) } catch (e) { note(cls, d.m.id, 'fail'); if (d.strict || !claude) throw e; today().fell++; last.why = d.m.name + ' did not manage it, so Claude did'; return await viaClaude(cls, claude, check) }
        let v; try { v = check(r.text) } catch { note(cls, d.m.id, 'bad'); if (d.strict || !claude) throw Error(d.m.name + ' did not answer in the right shape.'); today().fell++; last.why = d.m.name + ' answered in the wrong shape, so Claude did'; return await viaClaude(cls, claude, check) }
        note(cls, d.m.id, 'ok', r.ms); counted('local', cls); if (!d.strict && claude && recOf(cls, d.m.id).ok % SPOT === 0) spot(cls, d.m, v, claude, check); return v
      }
      const v = await viaClaude(cls, claude, check); if (d.trial) trial(cls, d.trial, system, prompt, v, check); return v
    } finally { tell() }
  }

  // ---- helpers a lead hands work to: what you said comes first, then the graphics card
  const team = () => o.team?.all() ?? []
  /// why this helper may not take this work now, or null when it may
  function refuse(c, m) {
    const r = rules([c], team()); if (r.agents === 0) return 'The person said not to use helpers in this chat. Do it yourself.'
    if (r.avoid?.includes(m.id)) return `The person said not to use ${m.name} in this chat.`
    if (r.claude === 'only' && m.kind !== 'claude') return 'The person asked for Claude only in this chat. Use a Claude helper or do it yourself.'
    if (r.local === 'never' && isLocal(m)) return 'The person asked for no local models in this chat. Use a Claude helper or do it yourself.'
    if (r.local === 'only' && !isLocal(m)) return 'The person asked for local models only in this chat. Use a local helper or do it yourself.'
    if (isLocal(m) && !r.local && !r.pins?.includes(m.id)) { const f = fc(); if (f.block) return `${m.name} runs on this PC, and the graphics card is ${f.busy ? 'busy: ' + f.busy : 'needed soon: ' + f.soonBusy}. Ask a Claude helper or do it yourself.` }
    return null
  }
  /// how many helpers may work at once in this chat when the person named a number, else null
  const cap = c => { const n = rules([c], team()).agents; return n > 0 ? n : null }

  // ---- game mode, as arcade.mjs tells the screen
  function saw(m) {
    if (!m?.t?.startsWith?.('games.')) return; const t = now(), name = id => { try { return o.game?.(id) ?? '' } catch { return '' } }
    if (m.t === 'games.pick') game = m.id ? { state: 'picking', id: m.id, name: name(m.id), at: t } : game?.state === 'picking' ? null : game
    else if (m.t === 'games.on') game = m.id ? { state: 'starting', id: m.id, name: name(m.id), at: t } : game?.state === 'starting' ? null : game
    else if (m.t === 'games.up') game = { state: 'running', id: m.id, name: name(m.id), at: t }
    else if (m.t === 'games.ended') { if (!game || game.id === m.id) game = null }
    else return; tell()
  }

  // ---- what the screen shows
  const can = () => team().some(m => isLocal(m) && m.ready)
  const on = () => { const p = prefs().localFirst; return p == null ? can() : !!p }
  function view() {
    const f = fc(), t = team(), l = loaded ?? new Set(), up = t.filter(m => isLocal(m) && m.ready && l.has(keyOf(m))).sort((a, b) => sizeOf(a) - sizeOf(b)), m = up[0], set = prefs().localClasses ?? {}
    const proven = m ? Object.keys(CLASSES).filter(c => good(c, m.id)) : []
    const why = !t.some(isLocal) ? 'No local model is set up. Add one in the AI team (LM Studio or Ollama)' : !on() ? 'Off: everything goes to Claude' : !can() ? 'The local model is not running' : !m ? 'No local model is loaded, and none is loaded for you' : f.block ? 'Waiting, because the ' + (f.busy ? 'graphics card is busy: ' + f.busy : 'graphics card is needed soon: ' + f.soonBusy) : proven.length ? `${m.name} does ${proven.length} kind${proven.length === 1 ? '' : 's'} of work here` : `${m.name} is being checked against Claude on small jobs while the PC is idle`
    return { t: 'router', on: on(), can: can(), local: m && !f.block && on() ? m.name : null, why, forecast: f.line, today: todayLine(), last: last && { ...last },
      classes: Object.entries(CLASSES).filter(([, C]) => C.shown).map(([id, C]) => { const r = m && rec[id]?.[m.id]; return { id, name: C.name, mode: set[id] ?? 'auto', state: set[id] === 'claude' ? 'Always Claude' : set[id] === 'local' ? 'Always this PC' : !m ? 'Claude, until a local model is loaded' : good(id, m.id) ? `On this PC (${m.name})` : `Claude for now: ${r?.pass ?? 0} of ${need(C)} checks passed` } }) }
  }
  function tell(force) { const v = view(), key = JSON.stringify({ ...v, last: v.last && { ...v.last, at: 0 } }); if (force || key !== told) { told = key; say(v) } return v }
  async function tick() { try { sample(); await probe(); tell() } catch (e) { console.error('router', e.message) } }
  const flush = () => { if (!dirty) return; dirty = false; o.store?.('router.json', saved) }
  const timers = o.every === 0 ? [] : [setTimeout(tick, 3000), setInterval(tick, o.every ?? 15e3), setInterval(flush, 60e3)]; timers.forEach(t => t.unref?.())

  return { ask, decide, refuse, cap, saw, tell, view, tick, sample, probe, forecast: fc, good, record: () => rec, today, on, flush, settle: () => Promise.all([...pending]).then(() => {}), close: () => { timers.forEach(clearTimeout); flush() },
    act: { 'router.look': () => tick().then(() => tell(true)) } }
}
