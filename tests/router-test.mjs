// The router: which small jobs go to a local model, the forecast, the quality record, and what you say winning. A fake model server; nothing real is started.   node tests/router-test.mjs
import http from 'node:http'
import { router, forecast, heard, rules, agree, jsonList, CLASSES } from '../app/router.mjs'
let good = 0, bad = 0; const is = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 300))) }
const MIN = 60e3, GB = 2 ** 30

// ---- a fake LM Studio: says which model is loaded and answers chat requests
const srv = { loaded: true, mode: 'good', calls: 0 }
const server = http.createServer((q, r) => { let b = ''; q.on('data', d => { b += d }); q.on('end', () => {
  if (q.url === '/api/v0/models') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ data: [{ id: 'qwen3.5-4b', type: 'llm', state: srv.loaded ? 'loaded' : 'not-loaded' }] })) }
  if (q.url === '/v1/chat/completions') { srv.calls++; const j = JSON.parse(b), n = (j.messages.at(-1).content.match(/^\d+\./gm) ?? []).length || 3
    if (srv.mode === 'down') { r.statusCode = 500; return r.end('{"error":"boom"}') }
    if (srv.mode === 'slow') return setTimeout(() => r.end('{}'), 3000)
    const text = srv.mode === 'junk' ? 'Sure! Here you go.' : JSON.stringify(Array.from({ length: n }, (_, i) => ['Checking the tests', 'Reading the settings', 'Fixing the chat screen'][i % 3]))
    r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ choices: [{ message: { content: text } }] })) }
  r.statusCode = 404; r.end() }) })
await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const base = 'http://127.0.0.1:' + server.address().port

const local = { id: 'lm-qwen3.5-4b', name: 'Qwen3.5 4B', kind: 'openai', maker: 'local', url: base + '/v1', model: 'qwen3.5-4b', ready: true, lms: true, loaded: true }
const claudeM = { id: 'claude-haiku', name: 'Claude Haiku', kind: 'claude', maker: 'claude', model: 'haiku', ready: true }
let models = [claudeM, local], snap = { gpu: { pct: 5, vramUsed: 2 * GB, vramTotal: 16 * GB }, cpu: { pct: 8 }, top: [] }, prefs = {}, jobs = [], clockAt = Date.parse('2026-12-26T09:00:00'), stored = {}
const said = []
const make = (extra = {}) => router({ every: 0, load: (f, d) => stored[f] ?? d, store: (f, v) => { stored[f] = JSON.parse(JSON.stringify(v)) }, say: m => said.push(m), team: { all: () => models, key: async () => '' }, snap: () => snap, prefs: () => prefs, jobs: () => jobs, chats: () => [], now: () => clockAt, servers: [{ base, kind: 'lms' }], game: id => ({ g1: 'Cyberpunk 2077' })[id], ...extra })
const steps = n => Array.from({ length: n }, (_, i) => `${i + 1}. Bash: npm test`).join('\n')
let claudeCalls = 0
const claude = n => async () => { claudeCalls++; return { text: JSON.stringify(Array.from({ length: n }, (_, i) => ['Running the tests', 'Reading the settings', 'Fixing the chat screen'][i % 3])), tokens: 900, usd: 0.001 } }
const job = (r, n = 3, chat) => r.ask('reword', { system: 'x', prompt: steps(n), chat, check: jsonList(n), claude: claude(n) })

// ---- forecast from fake signals
{ const now = clockAt, base0 = { gpu: { pct: 5, vramUsed: 2 * GB, vramTotal: 16 * GB }, cpu: { pct: 5 } }
  let f = forecast(base0, now); is('idle PC: free for 30+ min', !f.block && f.idle && f.line === 'GPU free for the next 30+ min', f.line)
  f = forecast({ ...base0, jobs: [{ at: now + 20 * MIN, title: 'Daily report' }] }, now); is('job in 20 min: free for 20, and says when', !f.block && f.free === 20 && f.line === 'GPU free for the next 20 min; a scheduled job at 9:20', f.line)
  f = forecast({ ...base0, jobs: [{ at: now + 5 * MIN }] }, now); is('job in 5 min: needed soon', f.block && /needed soon: a scheduled job at 9:05/.test(f.line), f.line)
  f = forecast({ ...base0, game: { state: 'running', name: 'Cyberpunk 2077', at: now - MIN } }, now); is('game running: busy', f.busy === 'Cyberpunk 2077 is running' && /^GPU busy/.test(f.line), f.line)
  f = forecast({ ...base0, game: { state: 'starting', name: 'Hades', at: now - MIN } }, now); is('game starting: busy', /Hades is starting/.test(f.busy ?? ''), f.line)
  f = forecast({ ...base0, game: { state: 'picking', at: now } }, now); is('game picker open: needed soon', !f.busy && /about to start/.test(f.soonBusy ?? ''), f.line)
  f = forecast({ ...base0, heavy: [{ name: 'obs64', pct: 72 }] }, now); is('heavy app now: busy', /obs64 is using it \(72%\)/.test(f.line), f.line)
  f = forecast({ ...base0, recent: { name: 'Resolve', at: now - 2 * MIN } }, now); is('heavy app 2 min ago: still busy', /Resolve was using it 2 min ago/.test(f.line), f.line)
  f = forecast({ ...base0, recent: { name: 'Resolve', at: now - 9 * MIN } }, now); is('heavy app 9 min ago: free again', !f.block, f.line)
  f = forecast({ ...base0, gpu: { pct: 80, vramUsed: 2 * GB, vramTotal: 16 * GB } }, now); is('GPU 80% from someone else: busy', /80% busy/.test(f.line), f.line)
  f = forecast({ ...base0, gpu: { pct: 80, vramUsed: 2 * GB, vramTotal: 16 * GB }, ours: true }, now); is('GPU 80% from our own local answer: not counted', !f.block, f.line)
  f = forecast({ ...base0, gpu: { pct: 5, vramUsed: 15.5 * GB, vramTotal: 16 * GB } }, now); is('video memory nearly full: busy', /video memory/.test(f.line), f.line)
  const h = Array(24).fill(0); h[9] = 0.2; h[10] = 0.9
  f = forecast({ ...base0, hours: h }, Date.parse('2026-12-26T09:45:00')); is('usual gaming hour ahead: in the forecast', /usually busy from 10:00/.test(f.line) && f.free === 15, f.line)
  f = forecast({ ...base0, hours: h }, Date.parse('2026-12-26T09:55:00')); is('usual gaming hour 5 min away: needed soon', /needed soon: usually busy from 10:00/.test(f.line), f.line)
  f = forecast({ ...base0, localBusy: 'Fix the site' }, now); is('a chat leading on the local model: busy', /a chat is using the local model/.test(f.line), f.line) }

// ---- what you say
{ const t = s => heard(s, models)
  is('"only use Claude" -> never local', t('please only use claude for this').local === 'never' && t('only use claude').claude === 'only')
  is('"don\'t use local models" -> never local', t("Don't use local models here").local === 'never')
  is('"no local changes" is not about models', t('there are no local changes yet').local == null)
  is('"use the local model" -> use', t('use the local model for this one').local === 'use')
  is('"only local models" -> only', t('only local models please').local === 'only')
  is('"use 4 agents" -> 4', t('Use 4 agents for this refactor').agents === 4 && t('bring in two helpers').agents === 2)
  is('"no agents" -> 0', t('no agents, do it yourself').agents === 0 && t("don't use helpers").agents === 0)
  is('"use qwen" pins the local model', t('use qwen for the summaries').pins?.includes('lm-qwen3.5-4b'))
  const c = { items: [{ k: 'user', text: 'only use claude' }, { k: 'text', text: 'ok' }, { k: 'user', text: 'actually use the local model now' }] }
  is('a later message overrides an earlier one', rules([c], models).local === 'use' && rules([c], models).claude === 'any') }

// ---- routing decisions
let r = make(); prefs = {}
is('default ON when a local model is set up and working', r.on())
models = [claudeM]; is('default OFF without a working local model', !r.on()); models = [claudeM, local]
let d = await r.decide('reword'); is('idle PC, no record yet: Claude, with a trial beside it', d.where === 'claude' && d.trial?.id === local.id && /still being checked/.test(d.why), d.why)
// earn the record with trials (Claude answers, the local model answers out of sight)
for (let i = 0; i < 4; i++) { await job(r); await r.settle() }
const rec = r.record().reword[local.id]; is('trials fill the record', rec.spots === 4 && rec.pass === 4 && rec.ok === 4, JSON.stringify(rec))
is('proven after 4 good checks', r.good('reword', local.id))
claudeCalls = 0; srv.calls = 0; let out = await job(r); is('idle GPU and a good record: local', srv.calls === 1 && claudeCalls === 0 && out[0] === 'Checking the tests', `local ${srv.calls} claude ${claudeCalls}`)
d = await r.decide('catchup'); is('a job someone waits on needs its own longer record', d.where === 'claude', d.why)
d = await r.decide('code'); is('coding stays with Claude', d.where === 'claude' && !d.trial, d.why)

// a game running, or a job due in 5 minutes: Claude
r.saw({ t: 'games.up', id: 'g1', pid: 42 }); d = await r.decide('reword'); is('game running: Claude', d.where === 'claude' && /Cyberpunk 2077 is running/.test(d.why), d.why)
r.saw({ t: 'games.ended', id: 'g1' }); d = await r.decide('reword'); is('game ended: local again', d.where === 'local', d.why)
r.saw({ t: 'games.on', id: 'g1' }); d = await r.decide('reword'); is('game starting: Claude', d.where === 'claude' && /starting/.test(d.why), d.why); r.saw({ t: 'games.ended', id: 'g1' })
jobs = [{ at: clockAt + 5 * MIN, title: 'Daily report' }]; d = await r.decide('reword'); is('job due in 5 min: Claude', d.where === 'claude' && /scheduled job at 9:05/.test(d.why), d.why)
jobs = [{ at: clockAt + 25 * MIN, title: 'Daily report' }]; d = await r.decide('reword'); is('job in 25 min: local', d.where === 'local', d.why); jobs = []
snap = { ...snap, top: [{ name: 'obs64', pct: 70 }] }; r.sample(); d = await r.decide('reword'); is('encoder using the GPU: Claude', d.where === 'claude' && /obs64/.test(d.why), d.why)
snap = { ...snap, top: [{ name: 'LM Studio', pct: 95 }, { name: 'msedgewebview2', pct: 40 }] }; clockAt += 6 * MIN; r.sample(); d = await r.decide('reword'); is('the model server itself and the desktop do not count', d.where === 'local', d.why); snap = { ...snap, top: [] }
srv.loaded = false; await r.probe(true); d = await r.decide('reword'); is('model not loaded: Claude, and nothing is loaded for it', d.where === 'claude' && /no local model is loaded/.test(d.why), d.why); srv.loaded = true; await r.probe(true)

// local failure falls back to Claude
srv.mode = 'down'; claudeCalls = 0; out = await job(r); is('local error: Claude answers instead', claudeCalls === 1 && out[0] === 'Running the tests' && r.today().fell === 1, `claude ${claudeCalls} fell ${r.today().fell}`)
srv.mode = 'junk'; claudeCalls = 0; out = await job(r); is('local answer in the wrong shape: Claude answers instead', claudeCalls === 1 && Array.isArray(out))
is('slips are recorded and demote the model', !r.good('reword', local.id) && /fb$/.test(r.record().reword[local.id].last), r.record().reword[local.id].last)
srv.mode = 'good'
{ const r2 = make({ servers: [{ base, kind: 'lms' }] }); srv.mode = 'slow'; CLASSES.title.ms = 400; claudeCalls = 0; prefs = { localClasses: {} }
  for (let i = 0; i < 4; i++) r2.record(); const t = await r2.ask('title', { prompt: 'name it', check: s => String(s), claude: async () => { claudeCalls++; return 'A title' } })
  is('title class without a record goes to Claude', t === 'A title' && claudeCalls === 1); await r2.settle(); is('a trial that times out is a slip', /f$/.test(r2.record().title?.[local.id]?.last ?? ''), JSON.stringify(r2.record().title)); srv.mode = 'good'; CLASSES.title.ms = 15e3 }

// explicit instructions override everything
const r3 = make(); for (let i = 0; i < 4; i++) { await job(r3); await r3.settle() } is('fresh router proven too', r3.good('reword', local.id))
const chat = text => ({ items: [{ k: 'user', text }] })
srv.calls = 0; claudeCalls = 0; await job(r3, 3, chat('only use claude in here')); await r3.settle(); is('"only Claude": Claude, and no local trial even in the background', claudeCalls === 1 && srv.calls === 0)
d = await r3.decide('reword', [chat("don't use local models")]); is('"no local models": Claude, strict', d.where === 'claude' && d.strict && !d.trial)
r3.saw({ t: 'games.up', id: 'g1' }); d = await r3.decide('reword', [chat('use the local model')]); is('"use the local model" wins even while a game runs', d.where === 'local' && d.strict, d.why)
srv.mode = 'down'; claudeCalls = 0; let threw = ''; try { await job(r3, 3, chat('only local models')) } catch (e) { threw = e.message } is('"only local" and the local model fails: no quiet switch to Claude', claudeCalls === 0 && threw, threw); srv.mode = 'good'; r3.saw({ t: 'games.ended', id: 'g1' })
is('refuse: "no agents" stops every helper', /not to use helpers/.test(r3.refuse(chat('no agents please'), claudeM) ?? ''))
is('refuse: "only Claude" stops a local helper', /Claude only/.test(r3.refuse(chat('only use claude'), local) ?? ''))
is('refuse: "only local models" stops a Claude helper', /local models only/.test(r3.refuse(chat('only local models'), claudeM) ?? ''))
r3.saw({ t: 'games.up', id: 'g1' }); is('refuse: a local helper rests while a game runs', /graphics card is busy/.test(r3.refuse(chat('fix it'), local) ?? ''))
is('refuse: unless you asked for it', r3.refuse(chat('use the local model to help'), local) === null); r3.saw({ t: 'games.ended', id: 'g1' })
is('cap: "use 6 agents" lets 6 work at once', r3.cap(chat('use 6 agents')) === 6 && r3.cap(chat('fix it')) === null)

// Settings: the switch and the per-kind overrides
prefs = { localFirst: false }; srv.calls = 0; claudeCalls = 0; await job(r3); await r3.settle(); is('switch off: never local, no trials', srv.calls === 0 && claudeCalls === 1)
prefs = { localFirst: true, localClasses: { reword: 'claude' } }; srv.calls = 0; await job(r3); await r3.settle(); is('per-kind "Claude": never local', srv.calls === 0)
prefs = { localFirst: false, localClasses: { replies: 'local' } }; d = await r3.decide('replies'); is('per-kind "This PC": local even with no record', d.where === 'local' && d.strict)
prefs = {}; srv.calls = 0; await job(r3); is('back to auto: local again', srv.calls >= 1)

// what the screen gets
const v = r3.tell(true); is('router message for the screen', v.t === 'router' && v.on === true && v.local === 'Qwen3.5 4B' && /^GPU free/.test(v.forecast) && /^Today: \d+ on this PC, \d+ by Claude/.test(v.today) && v.classes.length === 3, JSON.stringify(v))
is('saved tokens counted from Claude\'s own usage', /saved about \d+ Claude calls? \(~/.test(v.today), v.today)
r3.flush(); is('the record is kept in router.json', stored['router.json']?.rec?.reword?.[local.id]?.spots >= 4)
const r4 = make(); is('and read back on start', r4.good('reword', local.id))
is('agree: similar lists pass, unrelated ones do not', agree('list', ['Checking the tests', 'Reading the settings'], ['Running the tests', 'Reading settings']) >= 0.65 && agree('list', ['Checking the tests'], ['Buying a car', 'x']) < 0.65)
is('agree: summaries', agree('text', 'The tests pass now and the chat screen was fixed.', 'Fixed the chat screen; tests now pass.') >= 0.65 && agree('text', 'The tests pass now and the chat screen was fixed.', 'Bananas are yellow fruit grown in warm places around the world.') < 0.65)

/* issue #1: a step answered as two strings is joined, not the whole batch lost; a list of the wrong length is still refused */
{ const c = jsonList(2), got = c('["Checking the tests", ["Building the helper", "testing it"]]'); is('a step split in two counts as one', JSON.stringify(got) === JSON.stringify(['Checking the tests', 'Building the helper and testing it']), JSON.stringify(got)); let r = 'kept'; try { c('["a", "b", "c"]') } catch (e) { r = e.message } is('three for two is still refused', r === 'not the list asked for', r) }
server.close(); console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
