// Grok token counts and plan limits, from made-up records and a stand-in usage command. Uses no tokens and touches nothing of yours.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { grokPlan, grokLimits } from '../app/grok-limits.mjs'
import { codexLimits } from '../app/codex-limits.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '../app')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 400))) }
const eq = (n, a, b) => check(n, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' != ' + JSON.stringify(b))

const now = Date.parse('2026-12-31T23:00:00Z'), week = { status: 'ok', plan: 'Premium', period: 'weekly', usedPercent: 2.4052004333694477, resetsAt: '2027-01-07T22:00:55Z' }
const plan = grokPlan(week, now)
eq('a weekly Grok plan becomes one limit row, named as Claude\'s are', plan.list.map(x => [x.key, x.name, Math.round(x.pct * 1000) / 1000, x.span]), [['grok_week', 'Grok this week', 2.405, 7 * 864e5]])
eq('a daily plan counts in days', grokPlan({ ...week, period: 'daily', resetsAt: '2027-01-01T05:00:00Z' }, now).list.map(x => [x.key, x.name, x.span]), [['grok_day', 'Grok today', 864e5]])
eq('a monthly plan counts in the month that ends at the reset', grokPlan({ ...week, period: 'monthly', resetsAt: '2027-01-15T00:00:00Z' }, now).list.map(x => [x.key, x.name, x.span]), [['grok_month', 'Grok this month', 31 * 864e5]])
check('the reset time is kept', plan.list[0].resets === Date.parse(week.resetsAt))
eq('a signed-out or broken report is empty', grokPlan({ status: 'error' }, now).list, [])
eq('a window that has already reset is empty', grokPlan({ ...week, resetsAt: '2026-12-01T00:00:00Z' }, now).list, [])

const asked = []
const got = await grokLimits({ grok: { exe: 'grok', pre: [] }, now, run: async (exe, args) => { asked.push([exe, args]); return JSON.stringify(week) } })
eq('usage --json is what is asked', asked, [['grok', ['usage', '--json']]])
eq('the live report is the same weekly row', got.list.map(x => x.key), ['grok_week'])
eq('no Grok install means no limits', (await grokLimits({ grok: null, now })).list, [])
{ let n = 0; const G = { exe: 'grok', pre: [] }, slow = async () => { n++; await new Promise(r => setTimeout(r, 150)); return JSON.stringify(week) }, bad = async () => { n++; return '{"status":"error"}' }
  await grokLimits({ grok: G, now: now + 30e3, run: slow }); check('within a minute the last answer is used, and Grok is not asked', n === 0, n)
  const [a, b] = await Promise.all([grokLimits({ grok: G, now: now + 61e3, run: slow }), grokLimits({ grok: G, now: now + 61e3, run: slow })]); check('two looks at once ask Grok once', n === 1 && a === b, n)
  const kept = await grokLimits({ grok: G, now: now + 125e3, run: bad }); check('a failed look keeps the last good figure', n === 2 && kept.list[0]?.key === 'grok_week', JSON.stringify(kept))
  await grokLimits({ grok: G, now: now + 135e3, run: bad }); check('and tries again after a short wait, not at once', n === 2, n)
  await grokLimits({ grok: G, now: now + 150e3, run: bad }); check('then it does try again', n === 3, n) }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-tok-')), cfg = path.join(tmp, 'claude'), grokHome = path.join(tmp, 'grok'), codexHome = path.join(tmp, 'codex'), session = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', codex = '01a2ce34-4c9e-72e2-ada7-201f2d3eb0ed', local = 'local-chat-1'
fs.mkdirSync(path.join(cfg, 'projects'), { recursive: true })
fs.mkdirSync(path.join(grokHome, 'agent-host', 'sessions', session), { recursive: true })
fs.mkdirSync(path.join(codexHome, 'sessions', '2026', '12', '31'), { recursive: true })
fs.mkdirSync(path.join(tmp, 'data'), { recursive: true })
fs.writeFileSync(path.join(grokHome, 'agent-host', 'sessions', session, 'usage.json'), JSON.stringify({
  sessionId: session, updatedAt: '2026-12-31T23:00:51.649Z',
  session: { inputTokens: 20685, outputTokens: 102, cachedReadTokens: 2688, cacheCreationTokens: 0, primaryModelId: 'grok-4.7' },
  turns: [{ turnNumber: 1, endedAt: new Date().toISOString(), turnId: 'f2a01892-9ea9-4869-803e-06b0782df861', inputTokens: 20685, outputTokens: 102, cachedReadTokens: 2688, cacheCreationTokens: 0, primaryModelId: 'grok-4.7' }],
}))
fs.writeFileSync(path.join(codexHome, 'sessions', '2026', '12', '31', 'rollout-2026-12-31T16-24-23-01a2ce34-4c9e-72e2-ada7-201f2d3eb0ed.jsonl'), [
  JSON.stringify({ timestamp: new Date().toISOString(), ordinal: 0, type: 'session_meta', payload: { session_id: codex } }),
  JSON.stringify({ timestamp: new Date().toISOString(), ordinal: 1, type: 'turn_context', payload: { model: 'gpt-6.3-astra' } }),
  JSON.stringify({ timestamp: new Date().toISOString(), ordinal: 2, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 11711, cached_input_tokens: 9984, output_tokens: 156, total_tokens: 11867 }, last_token_usage: { input_tokens: 11711, cached_input_tokens: 9984, cache_write_input_tokens: 0, output_tokens: 156 } } } }),
  JSON.stringify({ timestamp: new Date().toISOString(), ordinal: 3, type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 11711, cached_input_tokens: 9984, output_tokens: 156, total_tokens: 11867 }, last_token_usage: { input_tokens: 11711, cached_input_tokens: 9984, cache_write_input_tokens: 0, output_tokens: 156 } } } }), /* Codex wrote the same count twice */
].join('\n') + '\n')
{ const at = Date.now(); fs.writeFileSync(path.join(tmp, 'data', 'local-usage.jsonl'), [{ at, k: 'a1', id: local, model: 'qwen', in: 80, out: 20 }, { at, k: 'b2', id: local, model: 'qwen', in: 40, out: 5 }].map(x => JSON.stringify(x) + '\n').join('') + '{"at":') } /* two answers in the same millisecond, and a line still being written */

const collect = () => new Promise(ok => {
  const p = spawn(process.execPath, [path.join(APP, 'collector.mjs'), '--once', '--tokens'], { env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, CLAUDE_PLUGIN_DATA: path.join(tmp, 'data'), GROK_HOME: grokHome, CODEX_HOME: codexHome, WORKSTATION_SENSORS_LINES: path.join(tmp, 'none') }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let out = '', err = ''
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d)
  p.on('close', () => ok({ lines: out.trim().split('\n').filter(Boolean), err }))
})
{ const home = path.join(tmp, 'codex-lim'), day = new Date(now), dir = path.join(home, 'sessions', String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')); fs.mkdirSync(dir, { recursive: true })
  const ev = (t, rl) => JSON.stringify({ timestamp: new Date(t).toISOString(), type: 'event_msg', payload: { type: 'token_count', info: null, rate_limits: rl } })
  fs.writeFileSync(path.join(dir, 'rollout-a.jsonl'), [JSON.stringify({ timestamp: new Date(now - 6e4).toISOString(), type: 'response_item', payload: { text: 'a secret said in the chat' } }), ev(now - 5e4, { limit_id: 'codex', primary: { used_percent: 9, window_minutes: 300, resets_at: (now + 2 * 36e5) / 1000 }, secondary: { used_percent: 40, window_minutes: 10080, resets_in_seconds: 3 * 864e2 } })].join('\n') + '\n')
  const [x, y] = await Promise.all([codexLimits(home, now), codexLimits(home, now)])
  eq('Codex limits are named plainly, and the older reset form is read', x.list.map(l => [l.key, l.name, l.pct, l.span / 36e5]), [['codex_primary', 'Codex five hours', 9, 5], ['codex_secondary', 'Codex this week', 40, 168]])
  check('two looks at once read once, and nothing that was said comes back', x === y && !JSON.stringify(x).includes('secret'), JSON.stringify(x)) }
const r = await collect()
let tok = null
try { tok = JSON.parse(r.lines.at(-1)) } catch {}
check('the collector counts a Grok session from usage.json', tok?.life?.[session]?.out === 102 && tok.life[session].in === 17997 && tok.life[session].again === 2688, JSON.stringify(tok?.life ?? r.err ?? r.lines))
check('that turn is in today and by model', tok?.today?.out >= 102 && tok?.by?.['grok-4.7']?.out === 102, JSON.stringify({ today: tok?.today, by: tok?.by }))
check('Grok tokens have no guessed dollar figure', (tok?.life?.[session]?.usd ?? 0) === 0, JSON.stringify(tok?.life?.[session]))
check('the collector counts a Codex session from its rollout', tok?.life?.[codex]?.out === 156 && tok.life[codex].in === 1727 && tok.life[codex].again === 9984, JSON.stringify(tok?.life?.[codex] ?? r.err))
check('Codex is named as its own model today', tok?.by?.['gpt-6.3-astra']?.out === 156, JSON.stringify(tok?.by))
check('the collector counts a local chat, each answer once', tok?.life?.[local]?.out === 25 && tok.life[local].in === 120, JSON.stringify(tok?.life?.[local] ?? r.err))
check('a count Codex wrote twice is counted once', tok?.life?.[codex]?.n === 1, JSON.stringify(tok?.life?.[codex]))
check('a Grok turn is not taken for the memory size (it adds up every model call in it)', tok && tok.ctx?.[session] === undefined && tok.ctx?.[codex] === 11867, JSON.stringify(tok?.ctx))
check('today holds written and read together', (tok?.today?.in ?? 0) + (tok?.today?.kept ?? 0) + (tok?.today?.again ?? 0) + (tok?.today?.out ?? 0) >= 102 + 156 + 100, JSON.stringify(tok?.today))

fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
