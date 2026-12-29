// Fresh chat (app/handoff.mjs): is it needed yet and in what words, the handoff note (its name, what it says, secrets taken out), the fallback from
// the chat's record, the new chat's settings and first message, the links both ways, waiting messages moved, "After this reply", the brain switched off,
// errors and Try again, the token totals rolled over (never the memory, never counted twice), and ask_previous_chat (offered only after a carry-on, on the side, never in the old chat's history, one a turn and three in all).
// First the parts on their own (many small checks, bulk ones summed up in one line each), then the real engine with a stand-in Claude
// (stand-ins/claude-handoff.mjs). Everything happens in a temporary folder with its own brain; nothing real is touched. ENGINE=<path> runs another copy.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { advice, carryOf, summedOf, pctOf, scrub, nextTitle, slug, projectOf, writeNote, dayOf, compose, fromRecord, firstMessage, tidyCheck, handoff, HEAD, MANY, PER_TURN, PER_CHAT, REFUSE, ASK, ASK_TOOL, SUMMED } from '../app/handoff.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs')
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'handoff-'))), at = (...p) => path.join(tmp, ...p)
let good = 0, bad = 0
const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 700))) }
/* many small checks under one name: each failure is printed, the passes are summed up in one line */
function bulk(name, fn) { let n = 0, f = 0; const is = (ok, more) => { n++; if (ok) good++; else { bad++; f++; if (f <= 12) console.log('FAIL  ' + name + ': ' + String(more).slice(0, 400)) } }; fn(is); console.log((f ? 'FAIL  ' : 'pass  ') + `${name} (${n.toLocaleString('en-GB')} checks${f ? ', ' + f + ' failed' : ''})`) }
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }, pickOf = s => s[Math.floor(rnd() * s.length)], chars = (n, set) => Array.from({ length: n }, () => pickOf(set)).join('')
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', az = 'abcdefghijklmnopqrstuvwxyz', D = '0123456789', AN = AZ + az + D, AN_ = AN + '_-'

// ======== 1. is it needed yet? ========
const ref = (pct, s, turns) => s >= 2 || s === 1 && pct != null && pct >= 50 || pct != null && pct >= 70 ? 'yes' : pct != null && pct >= 50 || turns >= 60 ? 'soon' : 'no' /* the rules as the brief says them, written again here */
bulk('the recommendation follows the rules for every fill, summary count and length', is => {
  for (let pct = -1; pct <= 100; pct++) for (let s = 0; s <= 4; s++) for (const turns of [0, 1, 30, 59, 60, 61, 120, 500]) {
    const p = pct < 0 ? null : pct, c = { use: p == null ? undefined : { n: p * 2000, of: 200000 }, summed: s, turns }, a = advice(c), want = ref(p, s, turns), tag = JSON.stringify({ p, s, turns, a })
    is(a.level === want, 'level ' + tag); is(a.head === HEAD[want], 'head ' + tag); is(a.why.startsWith(a.head), 'why starts with head ' + tag); is(a.pct === p, 'pct ' + tag); is(a.summed === s && a.turns === turns, 'counts ' + tag)
    is(!/\s{2}|undefined|null|NaN/.test(a.why) && !a.why.endsWith(' · ') && a.why.length < 90, 'plain words ' + tag)
    if (s >= 2) is(a.why === `Recommended · summarised ${s === 2 ? 'twice' : s + ' times'}, so replies are slower and cost more`, 'summed twice wording ' + tag)
    else if (want !== 'no' && p != null && !(want === 'soon' && p < 50)) is(a.why.includes(p + '% full'), 'says how full ' + tag)
    if (want === 'no' && p != null) is(a.why.includes(p + '% full'), 'no says how full ' + tag)
  } })
check('"Not needed yet · 31% full"', advice({ use: { n: 62000, of: 200000 } }).why === 'Not needed yet · 31% full', advice({ use: { n: 62000, of: 200000 } }).why)
check('"Worth it soon · 58% full"', advice({ use: { n: 116000, of: 200000 } }).why === 'Worth it soon · 58% full', advice({ use: { n: 116000, of: 200000 } }).why)
check('"Recommended · summarised twice, so replies are slower and cost more"', advice({ summed: 2 }).why === 'Recommended · summarised twice, so replies are slower and cost more')
check('summarised once and half full again is recommended, in those words', advice({ summed: 1, use: { n: 126000, of: 200000 } }).why === 'Recommended · summarised once and 63% full again', advice({ summed: 1, use: { n: 126000, of: 200000 } }).why)
check('70% full is recommended and says why', advice({ use: { n: 144000, of: 200000 } }).why === 'Recommended · 72% full, so it will soon summarise and lose detail', advice({ use: { n: 144000, of: 200000 } }).why)
check('very many turns is worth it soon', advice({ turns: MANY }).why === `Worth it soon · ${MANY} turns long` && advice({ turns: MANY - 1 }).level === 'no')
check('nothing known says only "Not needed yet"', advice({}).why === 'Not needed yet' && advice(null).why === 'Not needed yet')
check('summarised once, still roomy, says so', advice({ summed: 1, use: { n: 40000, of: 200000 } }).why === 'Not needed yet · 20% full, summarised once')
bulk('summaries are counted from the notes they left, too', is => { for (let k = 0; k <= 5; k++) for (let had = 0; had <= 3; had++) { const items = Array.from({ length: k }, () => ({ k: 'note', text: 'Claude summed up the earlier part of this conversation to make room.' })).concat({ k: 'note', text: 'Scheduled job: x' }, { k: 'text', text: 'I summed up the earlier part for you' }); is(summedOf({ items, summed: had }) === Math.max(k, had), JSON.stringify({ k, had })); is(SUMMED.test('Claude summed up the earlier part of this conversation to make room.') && !SUMMED.test('Scheduled job: x'), 'pattern') } })
bulk('how full is rounded and kept between 0 and 100', is => { for (let n = 0; n <= 260000; n += 997) { const p = pctOf({ use: { n, of: 200000 } }); is(p === Math.min(100, Math.round(n / 2000)), n) } is(pctOf({ use: { n: 5, of: 0 } }) === null, 'no window'); is(pctOf({}) === null, 'none'); is(pctOf({ use: { n: -1, of: 9 } }) === null, 'negative') })

// ======== 2. secrets never reach the note ========
const SECRETS = {
  anthropic: () => 'sk-ant-api03-' + chars(40, AN_), openai: () => 'sk-' + chars(48, AN), openaiProj: () => 'sk-proj-' + chars(40, AN_), stripe: () => pickOf(['sk', 'rk']) + '_' + pickOf(['live', 'test']) + '_' + chars(24, AN),
  github: () => 'gh' + pickOf('pousr') + '_' + chars(36, AN), githubPat: () => 'github_pat_' + chars(50, AN + '_'), gitlab: () => 'glpat-' + chars(20, AN_), aws: () => pickOf(['AKIA', 'ASIA']) + chars(16, AZ + D), google: () => 'AIza' + chars(35, AN_),
  slack: () => 'xox' + pickOf('bpaors') + '-' + chars(12, D) + '-' + chars(24, AN), hf: () => 'hf_' + chars(34, AN), npm: () => 'npm_' + chars(36, AN), jwt: () => 'eyJ' + chars(20, AN_) + '.' + chars(30, AN_) + '.' + chars(25, AN_),
}
const PLACES = [s => s, s => `My key is ${s} so use it.`, s => `\`${s}\``, s => `"${s}"`, s => `- token for later: ${s}\n- next line`, s => `(${s})`, s => `KEY=${s}`, s => `${s}.`]
bulk('keys and tokens of every kind are taken out, wherever they sit', is => { for (const [kind, make] of Object.entries(SECRETS)) for (let r = 0; r < 30; r++) { const s = make(); for (const put of PLACES) { const t = put(s), out = scrub(t); is(!out.includes(s) && !out.includes(s.slice(-12)), kind + ' ' + JSON.stringify(t) + ' -> ' + JSON.stringify(out)); is(out.includes('[removed]'), kind + ' marked ' + out) } } })
const PASSWORDS = [['password: hunter22', 'hunter22'], ['PASSWORD=abc123', 'abc123'], ['my password is opensesame', 'opensesame'], ['pwd="x9y8z7"', 'x9y8z7'], ['DB_PASSWORD=supersecret', 'supersecret'], ['client_secret: abcdef', 'abcdef'], ['"password": "p@ss w0rd"', 'p@ss'], ['secret = "tops3cret!"', 'tops3cret'], ['ANTHROPIC_API_KEY=k3y-1234567890', 'k3y-1234567890'], ['api_key: 9f8e7d6c5b4a', '9f8e7d6c5b4a'], ['auth_token=abcd1234efgh', 'abcd1234efgh'], ['passphrase: correct-horse', 'correct-horse'], ['the pin is 4821.', '4821'], ['Password was letmein, then', 'letmein'], ['access_token: "abcdefghijklmnopqrstu"', 'abcdefghijklmnopqrstu'], ['private_key=MIIEvQIBADAN', 'MIIEvQIBADAN']]
bulk('passwords and labelled secrets are taken out', is => { for (const [t, s] of PASSWORDS) for (const wrap of [x => x, x => '> ' + x, x => '  ' + x + '\n', x => 'Note: ' + x]) { const out = scrub(wrap(t)); is(!out.includes(s), JSON.stringify(t) + ' -> ' + out); is(out.includes('[removed]'), 'marked ' + out) } })
const luhnOk = d => { let s = 0; for (let i = 0; i < d.length; i++) { let x = +d[d.length - 1 - i]; if (i % 2) { x *= 2; if (x > 9) x -= 9 } s += x } return s % 10 === 0 }
const card = n => { let d = chars(n - 1, D).replace(/^0/, '4'); for (let c = 0; c < 10; c++) if (luhnOk(d + c)) return d + c }
bulk('card-like numbers are taken out, however they are written', is => { for (const n of ['4111111111111111', '5500000000000004', '340000000000009', '6011000000000004', '4012888888881881']) for (const f of [x => x, x => x.replace(/(\d{4})(?=\d)/g, '$1 '), x => x.replace(/(\d{4})(?=\d)/g, '$1-')]) { const t = 'card ' + f(n) + ' ok', out = scrub(t); is(!/\d{6,}/.test(out.replace(/\D+/g, ' ').replace(/ /g, '')) || !out.includes(n.slice(-8)), t + ' -> ' + out); is(out === 'card [removed] ok', t + ' -> ' + out) }
  for (let r = 0; r < 300; r++) { const len = 13 + Math.floor(rnd() * 7), n = card(len), out = scrub(`pay with ${n} today`); is(out === 'pay with [removed] today', n + ' -> ' + out) }
  for (let r = 0; r < 200; r++) { const g = Array.from({ length: 4 }, () => chars(4, D)).join(' '), out = scrub('number ' + g); is(out === 'number [removed]', g + ' -> ' + out) } })
bulk('numbers that are not card-like stay as they are', is => { for (let r = 0; r < 400; r++) { const len = 13 + Math.floor(rnd() * 7); let n = chars(len, D); if (luhnOk(n)) n = n.slice(0, -1) + ((+n.at(-1) + 1) % 10); if (luhnOk(n)) continue; const t = `id ${n} here`; is(scrub(t) === t, t + ' -> ' + scrub(t)) }
  for (const t of ['port 8774', 'phone 07700 900123', 'version 1.2.3', '2026-12-27', 'about 1234 5678 lines', '120,000 tokens', 'commit 3f9a1c2b7e4d', 'size 1048576 bytes', '#5b9bff', 'rgb(91,155,255)']) is(scrub(t) === t, t + ' -> ' + scrub(t)) })
const PLAIN = ['max_tokens: 1024', 'tokens: 5', 'The key point is that it works.', 'Open the password reset page.', 'Use sk-learn for that.', 'The secret: it was the cache.', 'token: abc', 'Keep the API key in Settings, never in the code.', 'Press the Tab key.', 'D:\\work\\proj0\\settings.js', 'https://example.com/a/b?x=1', 'git@github.com:me/repo.git', 'Bearer of bad news', 'pin it to the bar', 'see wiki/index.md', 'apikey: none', 'password: ab', 'The handoff note is short.', '# Handoff: Fix the layout', '- Written by Claude, from inside that chat', 'email me at someone@example.com', 'a skeleton key moment', 'ask-me-anything', 'sk-', 'secret santa list']
bulk('ordinary words stay exactly as they are', is => { for (const t of PLAIN) for (const wrap of [x => x, x => '- ' + x, x => x + '\n\nNext.']) is(scrub(wrap(t)) === wrap(t), JSON.stringify(wrap(t)) + ' -> ' + JSON.stringify(scrub(wrap(t)))) })
bulk('links with a name and password lose both, keep the place', is => { for (let r = 0; r < 60; r++) { const u = chars(6, az), p = chars(10, AN), t = `clone https://${u}:${p}@git.example.com/x.git now`, out = scrub(t); is(out === 'clone https://[removed]@git.example.com/x.git now', out); is(!out.includes(p) && !out.includes(u + ':'), out) } })
bulk('private keys and bearer tokens go whole', is => { for (let r = 0; r < 40; r++) { const body = Array.from({ length: 5 }, () => chars(64, AN + '+/')).join('\n'), t = `before\n-----BEGIN RSA PRIVATE KEY-----\n${body}\n-----END RSA PRIVATE KEY-----\nafter`, out = scrub(t); is(out === 'before\n[removed]\nafter', out.slice(0, 120)); const b = chars(40, AN + '._-'), o2 = scrub('Authorization: Bearer ' + b); is(o2 === 'Authorization: Bearer [removed]', o2) } })
bulk('taking secrets out twice changes nothing more', is => { for (const [k, make] of Object.entries(SECRETS)) for (let r = 0; r < 10; r++) { const t = `a ${make()} b password: p4ssword c 4111 1111 1111 1111`, o1 = scrub(t); is(scrub(o1) === o1, k + ' ' + o1) } })

// ======== 3. names ========
bulk('titles count up and never take one that is used', is => { let t = 'Fix the settings layout'; const taken = [t]; for (let n = 2; n <= 150; n++) { const x = nextTitle(t, taken); is(x === `Fix the settings layout · ${n}`, x); taken.push(x); t = x }
  is(nextTitle('A', ['A · 2', 'A · 3']) === 'A · 4', 'skips taken'); is(nextTitle('A · 2', []) === 'A · 3', 'from 2'); is(nextTitle('A · 9', ['A · 10']) === 'A · 11', 'skips 10'); is(nextTitle('', []) === 'Conversation · 2', 'empty'); is(nextTitle('  a   b  ') === 'a b · 2', 'spaces')
  is(nextTitle('x'.repeat(200)) === 'x'.repeat(70) + ' · 2', 'long cut'); is(nextTitle('Cost · 2026') === 'Cost · 2027', 'a number at the end counts'); is(nextTitle(null) === 'Conversation · 2', 'null') })
bulk('note names: the project as a short plain word', is => { for (const [a, b] of [['Website redesign', 'website-redesign'], ['proj0', 'proj0'], ['Café Menü', 'cafe-menu'], ['  --x--  ', 'x'], ['', 'chat'], ['!!!', 'chat'], ['a'.repeat(60), 'a'.repeat(40)], ['Tax 2026/27', 'tax-2026-27'], ['work', 'work']]) is(slug(a) === b, a + ' -> ' + slug(a))
  is(projectOf('D:\\work\\proj0') === 'proj0', 'folder'); is(projectOf('C:\\Users\\me', 'C:\\Users\\me') === 'general', 'home'); is(projectOf('D:\\') === 'general', 'drive'); is(projectOf('c:\\users\\ME\\', 'C:\\Users\\me') === 'general', 'home any case'); is(projectOf('D:\\work\\Website redesign\\') === 'Website redesign', 'trailing slash') })
bulk('notes are named by date and project, and never written over', is => { const dir = at('names', 'raw'), first = writeNote(dir, 'one', { date: '2026-12-27', project: 'Website redesign' }); is(path.basename(first) === '2026-12-27-website-redesign-handoff.md', first)
  for (let n = 2; n <= 40; n++) { const f = writeNote(dir, 'note ' + n, { date: '2026-12-27', project: 'Website redesign' }); is(path.basename(f) === `2026-12-27-website-redesign-handoff-${n}.md`, f); is(fs.readFileSync(f, 'utf8') === 'note ' + n, 'text') }
  is(fs.readFileSync(first, 'utf8') === 'one', 'the first is untouched'); is(path.basename(writeNote(dir, 'x', { date: '2026-12-28', project: 'Website redesign' })) === '2026-12-28-website-redesign-handoff.md', 'a new day starts again'); is(/^\d{4}-\d\d-\d\d$/.test(dayOf(Date.now())), 'date shape') })

// ======== 4. the note ========
const C0 = { id: 'c0', title: 'Fix the settings layout', cwd: 'D:\\work\\proj0', todo: [{ t: 'Move the buttons', s: 'done' }, { t: 'Fix the narrow layout', s: 'on' }, { t: 'Write the tests', s: 'todo' }], items: [{ k: 'user', text: 'Please tidy the settings page. Keep the old colours.' }, { k: 'tool', name: 'Edit', file: 'D:\\work\\proj0\\settings.js', state: 'ok', plus: 3, minus: 1 }, { k: 'tool', name: 'Edit', file: 'D:\\work\\proj0\\settings.js', state: 'ok', plus: 2, minus: 2 }, { k: 'tool', name: 'Write', file: 'D:\\work\\proj0\\bad.js', state: 'bad' }, { k: 'text', text: 'Moved the buttons. Next the narrow layout.' }, { k: 'user', text: 'Also make it calmer.' }, { k: 'text', text: 'Done: calmer spacing.' }] }
bulk('the note from the record has the goal, checklist, files, what you said and the last reply', is => { const r = fromRecord(C0)
  for (const s of ['## Goal', 'Please tidy the settings page. Keep the old colours.', '## Done', '- Move the buttons', '## In progress', '- Fix the narrow layout', '## Still to do', '- Write the tests', '## Files touched', '- D:\\work\\proj0\\settings.js (+5 −3)', '## What you said', '- Also make it calmer.', '## Last reply', 'Done: calmer spacing.']) is(r.includes(s), s + '\n' + r)
  is(!r.includes('bad.js'), 'a failed write is not a file touched'); const e = fromRecord({ title: 'Only a title', items: [{ k: 'user', text: 'one', hand: { path: 'x' } }] }); is(e === '## Goal\n\nOnly a title', e); is(!fromRecord({ title: 't', items: [{ k: 'user', text: 'just one' }] }).includes('What you said'), 'one message: no list')
  const many = fromRecord({ title: 't', items: Array.from({ length: 30 }, (_, i) => ({ k: 'user', text: 'message ' + i })) }); is(many.includes('- message 29') && !many.includes('- message 21\n') && many.includes('- message 22'), 'the last eight'); is(fromRecord({ title: 't', items: [{ k: 'user', text: 'x'.repeat(2000) }] }).length < 500, 'kept short') })
bulk('the whole note: where it is from, your note, the body, no secrets', is => { const at0 = Date.UTC(2026, 11, 27, 13, 5)
  for (const by of ['claude', 'tidy', 'record']) for (const note of ['', 'Keep it calm. My key sk-ant-api03-NOTESECRETabcdefghijkl']) { const t = compose({ c: C0, body: '# Handoff\n\n## Goal\n\nShip it. password: hunter22', by, note, newTitle: 'Fix the settings layout · 2', at: at0, home: 'C:\\Users\\me' })
    is(t.startsWith('# Handoff: Fix the settings layout\n\n- Project: proj0 (D:\\work\\proj0)\n- Carried on from the desktop chat “Fix the settings layout”, 27 December 2026, '), t.slice(0, 200)); is(t.includes('- Continues in the chat “Fix the settings layout · 2”'), 'continues'); is(t.includes({ claude: '- Written by Claude, from inside that chat', tidy: '- Written from the chat’s record, tidied by a small model', record: '- Written from the chat’s record' }[by]), by)
    is(note ? t.includes('## From you\n\nKeep it calm.') : !t.includes('## From you'), 'your note'); is(!t.includes('NOTESECRET') && !t.includes('hunter22'), 'scrubbed'); is(!/\n# Handoff\n/.test(t) && t.includes('## Goal\n\nShip it.'), 'body without its own heading'); is(t.endsWith('\n'), 'ends with a line') } })
bulk('the first message points at the note, or carries it when the brain is off', is => { const p = 'D:\\brain\\raw\\2026-12-27-proj0-handoff.md', head = `We're carrying on from an earlier chat. Read the handoff note at ${p} (and the brain's wiki/index.md if it helps), then tell me in two lines where we are and what's next.`
  is(firstMessage({ path: p, brain: true }) === head, 'the words from the brief'); is(firstMessage({ path: p, brain: true, note: 'Be quick' }) === head + '\n\nA note from me: Be quick', 'with your note')
  const ask = firstMessage({ path: p, brain: true, ask: true }); is(ask === head + ' (As a last resort, the earlier chat can be asked about a missing detail.)', ask); is((ask.match(/earlier chat can be asked/g) ?? []).length === 1 && !/ask_previous_chat/.test(ask), 'one quiet clause, no tool name')
  const off = firstMessage({ path: 'C:\\data\\handoffs\\x.md', brain: false, text: '# Handoff: X\n\nbody' }); is(off.startsWith("We're carrying on from an earlier chat. Here is the handoff note (a copy is saved at C:\\data\\handoffs\\x.md).") && off.endsWith('# Handoff: X\n\nbody') && !off.includes('wiki/index.md'), off) })
bulk('a tidied note must have the right shape', is => { is(tidyCheck('## Goal\n\nShip the page.\n\n## Next steps\n\n1. Check it on a narrow screen please') .startsWith('## Goal'), 'good'); for (const t of ['heard: x', '## Goal only'.padEnd(80, '.'), '', 'x'.repeat(9000), '## Done\n\n- a\n\n## Next\n\n'.padEnd(90, 'x'), '<notes>## Goal\n## Done</notes>'.padEnd(90, 'y')]) { let threw = false; try { tidyCheck(t) } catch { threw = true } is(threw, JSON.stringify(t.slice(0, 40))) } is(tidyCheck('<think>hm</think>## Goal\n\nShip the settings page.\n\n## Done\n\n- the first half of it all, and more').startsWith('## Goal'), 'thinking left out') })
check('the question asked on the side names every part of the note', ['## Goal', '## Done', '## In progress', '## Decisions and preferences', '## Files touched', '## Open questions', '## Next steps', 'secrets'].every(s => ASK.includes(s)))
check('ask_previous_chat says it is costly and a last resort, and when never to use it', ['last resort', 'Costly', 'handoff note', 'the files', 'the brain notes', 'this chat so far', 'blocks progress', 'Never use it to confirm or double-check', 'never for general context', 'never to save effort', 'ask the person'].every(s => ASK_TOOL.function.description.includes(s)) && ASK_TOOL.function.parameters.required[0] === 'question', ASK_TOOL.function.description)
check('the caps are one a turn and three in all', PER_TURN === 1 && PER_CHAT === 3)

bulk('tokens roll over: the old chat\'s own plus what it carried, kept apart', is => {
  is(carryOf({ id: 'a', title: 'A' }, null) === undefined, 'nothing spent: nothing carried'); is(carryOf({ id: 'a', title: 'A' }, { out: 0, read: 0, usd: 0 }) === undefined, 'zeros: nothing')
  const a = carryOf({ id: 'a', title: 'A' }, { out: 1200, read: 50000, usd: 1.23456 }); is(JSON.stringify(a) === JSON.stringify({ out: 1200, read: 50000, usd: 1.2346, from: 'a', title: 'A', chats: 1 }), JSON.stringify(a))
  const b = carryOf({ id: 'a2', title: 'A · 2', carried: a }, { out: 800, read: 9000, usd: .5 }); is(b.out === 2000 && b.read === 59000 && Math.abs(b.usd - 1.7346) < 1e-9 && b.from === 'a2' && b.chats === 2, JSON.stringify(b))
  const c = carryOf({ id: 'a3', title: 'A · 3', carried: b }, null); is(c.out === 2000 && c.from === 'a3' && c.chats === 3, 'a chat that spent nothing still passes on what it carried ' + JSON.stringify(c))
  for (let r = 0; r < 300; r++) { let k, sum = { out: 0, read: 0, usd: 0 }; const n = 1 + Math.floor(rnd() * 8); for (let i = 0; i < n; i++) { const own = { out: Math.floor(rnd() * 1e6), read: Math.floor(rnd() * 1e7), usd: Math.round(rnd() * 1e4) / 100 }; for (const x in sum) sum[x] += own[x]; k = carryOf({ id: 'c' + i, title: 'C' + i, carried: k }, own) }
    is(k.out === sum.out && k.read === sum.read && Math.abs(k.usd - sum.usd) < 1e-3 && k.chats === n && k.from === 'c' + (n - 1), JSON.stringify([k, sum])) } })

// ======== 5. the keeper on its own, with stand-ins for the engine ========
const nap = ms => new Promise(r => setTimeout(r, ms))
function rig(o = {}) {
  const said = [], toasts = [], chats = new Map(), sent = [], opened = [], gone = [], ctls = [], put = (c, i) => { i.at ??= Date.now(); c.items.push(i); return i }
  const base = { chats, put, fix: () => {}, meta: () => {}, save: () => {}, say: m => said.push(m), toast: t => toasts.push(t), data: o.data ?? at('rig-data-' + Math.random().toString(36).slice(2)), home: 'C:\\Users\\me', ms: 2000,
    ctl: async (c, s, x) => { ctls.push({ c, s, x }); if (o.ctl) return o.ctl(c, s, x); return { response: '## Goal\n\nFrom the side, for ' + c.id + '.\n\n## Next steps\n\n1. Go on.' } }, askable: o.askable ?? (c => !!c.session), brain: () => o.brain === undefined ? null : o.brain,
    tidy: o.tidy, send: m => { sent.push(m); if (o.refuse) return; const c = chats.get(m.id); c.lead = 'claude-opus'; put(c, { k: 'user', text: m.text, u: 'u1', ...(m.hand ? { hand: m.hand } : {}) }) }, open: c => opened.push(c.id), gone: c => gone.push(c.id), moveQueue: async c => { const l = (c.queue ?? []).map(q => ({ text: q.text, pics: [], had: 0 })); delete c.queue; return l }, by: () => undefined, spent: c => o.spent?.[c.id] ?? null, now: () => Date.UTC(2026, 11, 27, 12) }
  const h = handoff({ ...base, ...o.over }), add = c => { const x = { title: 'Chat ' + c.id, cwd: o.cwd ?? tmp, mode: 'default', items: [{ k: 'user', text: 'hello there' }, { k: 'text', text: 'hi' }], at: 1, ...c }; chats.set(x.id, x); return x }
  const steps = id => said.filter(m => m.t === 'chat.fresh' && m.id === id).map(m => m.step), last = id => said.filter(m => m.t === 'chat.fresh' && m.id === id).at(-1)
  const done = async (id, ms = 3000) => { for (let t = 0; t < ms; t += 20) { const l = last(id)?.step; if (l === 'done' || l === 'bad' || l === 'off') return last(id); await nap(20) } return last(id) }
  return { h, said, toasts, chats, sent, opened, gone, ctls, add, steps, last, done }
}
{ // from the side, in the brain
  const brain = at('rig-brain'); fs.mkdirSync(path.join(brain, 'raw'), { recursive: true }); const spent = { a: { out: 1200000, read: 2.2e7, usd: 9 } }, r = rig({ brain, spent }), c = r.add({ id: 'a', session: 's-a', effort: 'high', mode: 'acceptEdits', chosen: 'claude-sonnet', use: { n: 150000, of: 200000 } })
  r.h.start({ id: 'a', note: '  Keep it calm  ' }); const d = await r.done('a')
  check('rig: the steps go write, save, open, done', JSON.stringify(r.steps('a')) === '["write","save","open","done"]', JSON.stringify(r.steps('a')))
  check('rig: asked the old chat on the side, with no history', r.ctls[0]?.s === 'side_question' && r.ctls[0].c === c && r.ctls[0].x.question === ASK && Array.isArray(r.ctls[0].x.history) && !r.ctls[0].x.history.length)
  check('rig: saved in the brain as a dated note', d.brain === true && d.path === path.join(brain, 'raw', '2026-12-27-' + slug(projectOf(tmp, 'C:\\Users\\me')) + '-handoff.md') && fs.existsSync(d.path), d.path)
  const n = r.chats.get(d.to); check('rig: the new chat keeps the folder, mode, effort and model', n && n.cwd === c.cwd && n.mode === 'acceptEdits' && n.effort === 'high' && n.chosen === 'claude-sonnet' && !n.session, JSON.stringify(n))
  check('rig: and is called "Chat a · 2"', n.title === 'Chat a · 2' && d.title === 'Chat a · 2')
  check('rig: its token totals carry on from the old chat, kept apart', JSON.stringify(n.carried) === JSON.stringify({ out: 1200000, read: 2.2e7, usd: 9, from: 'a', title: 'Chat a', chats: 1 }) && !c.carried, JSON.stringify(n.carried))
  check('rig: its memory does not: the context meter starts empty', n.use === undefined && r.h.view(n).pct === null && c.use.n === 150000)
  check('rig: links both ways', n.prev?.id === 'a' && c.next?.id === n.id && n.items[0].k === 'note' && n.items[0].from === 'a' && n.items[0].text === 'Carried on from Chat a' && c.items.at(-1).to === n.id && c.items.at(-1).text === 'Continued in Chat a · 2', JSON.stringify([n.items[0], c.items.at(-1)]))
  check('rig: the first message is the handoff, with your note', r.sent[0].hand?.path === d.path && r.sent[0].hand.from === 'a' && r.sent[0].hand.note === 'Keep it calm' && r.sent[0].text.endsWith('A note from me: Keep it calm') && r.sent[0].text.includes('(As a last resort'), JSON.stringify(r.sent[0]))
  check('rig: the new chat is put on the screen', r.opened[0] === n.id)
  check('rig: the note says it came from inside the chat', fs.readFileSync(d.path, 'utf8').includes('From the side, for a.') && fs.readFileSync(d.path, 'utf8').includes('- Written by Claude, from inside that chat'))
  r.h.start({ id: 'a' }); const d2 = await r.done('a'); check('rig: a second time gets the next title and its own note', d2.title === 'Chat a · 3' && d2.path.endsWith('-handoff-2.md') && fs.existsSync(d.path), d2.path)
  const n2 = r.chats.get(d.to); spent[n2.id] = { out: 48000, read: 900000, usd: .4 }; n2.session = 's-n'; r.h.start({ id: n2.id }); const d3 = await r.done(n2.id), n3 = r.chats.get(d3.to)
  check('rig: a chain of three: a → a · 2 → a · 4 carries both, once each', d3.step === 'done' && n3.title === 'Chat a · 4' && n3.carried.out === 1248000 && n3.carried.read === 22900000 && Math.abs(n3.carried.usd - 9.4) < 1e-9 && n3.carried.from === n2.id && n3.carried.chats === 2 && n3.use === undefined, JSON.stringify(n3?.carried))
  check('rig: and the middle chat keeps its own carry as it was', n2.carried.out === 1200000 && n2.carried.chats === 1)
  check('rig: the meta says what it recommends', r.h.view(c).level === 'yes' && r.h.view(c).why === 'Recommended · 75% full, so it will soon summarise and lose detail', JSON.stringify(r.h.view(c)))
  bulk('rig: only chats of your own on the desktop offer it', is => { for (const k of ['see', 'voice', 'studio', 'spare']) { is(r.h.view({ id: 'z', items: [], [k]: k === 'studio' ? 'godot' : true }) === undefined, k); is(!r.h.may({ id: 'z', [k]: 1 }), k) } is(!!r.h.view({ id: 'z', items: [] }), 'own') })
}
{ // fallbacks
  const r = rig({ askable: () => false, tidy: async (p, c, chk) => chk('## Goal\n\nTidied goal from the record.\n\n## Next steps\n\n1. Carry on with it.') }); r.add({ id: 'b', session: 's-b' }); r.h.start({ id: 'b' }); const d = await r.done('b')
  check('rig: no Claude to ask: the record, tidied', d.step === 'done' && d.by === 'tidy' && !r.ctls.length && fs.readFileSync(d.path, 'utf8').includes('Tidied goal from the record.'), JSON.stringify(d))
  check('rig: and the first message has no clause about asking it', !r.sent[0].text.includes('last resort'))
  const r2 = rig({ ctl: async () => { throw Error('Claude did not answer in time.') }, tidy: async () => { throw Error('no model') } }); r2.add({ id: 'c', session: 's-c', items: [{ k: 'user', text: 'Make the page calm' }, { k: 'text', text: 'Calm now.' }] }); r2.h.start({ id: 'c' }); const d2 = await r2.done('c')
  check('rig: Claude fails on the side and no model tidies: the plain record', d2.by === 'record' && fs.readFileSync(d2.path, 'utf8').includes('## Goal\n\nMake the page calm') && fs.readFileSync(d2.path, 'utf8').includes('## Last reply\n\nCalm now.'), fs.readFileSync(d2.path, 'utf8'))
  const r3 = rig({ ctl: async () => ({ response: 'ok' }), tidy: async () => 'heard: nonsense' }); r3.add({ id: 'd', session: 's-d' }); r3.h.start({ id: 'd' }); check('rig: a too-short side answer and a badly shaped tidy: the record', (await r3.done('d')).by === 'record')
  const r4 = rig(); r4.add({ id: 'e' }); r4.h.start({ id: 'e' }); check('rig: no session: the record', (await r4.done('e')).by === 'record' && !r4.ctls.length)
}
{ // where it is saved
  const r = rig(); r.add({ id: 'f', session: 's' }); r.h.start({ id: 'f' }); const d = await r.done('f')
  check('rig: brain off: saved in the data folder, and it says so', d.brain === false && d.path.includes(path.sep + 'handoffs' + path.sep) && d.where === 'The brain is off, so the note was saved in the app’s data folder.' && r.sent[0].text.includes('Here is the handoff note') && r.sent[0].text.includes('# Handoff: Chat f'), JSON.stringify(d))
  const r2 = rig({ brain: at('no-such-brain') }); r2.add({ id: 'g', session: 's' }); r2.h.start({ id: 'g' }); const d2 = await r2.done('g'); check('rig: brain folder missing: the data folder, and it says so', d2.brain === false && /could not be reached/.test(d2.where), JSON.stringify(d2))
  const b3 = at('rig-brain-file'); fs.mkdirSync(b3, { recursive: true }); fs.writeFileSync(path.join(b3, 'raw'), 'a file where the folder should be'); const r3 = rig({ brain: b3 }); r3.add({ id: 'h', session: 's' }); r3.h.start({ id: 'h' }); const d3 = await r3.done('h')
  check('rig: brain cannot be written: the data folder, and it says so', d3.step === 'done' && d3.brain === false && /could not be written/.test(d3.where), JSON.stringify(d3))
  const data4 = at('rig-data-file'); fs.mkdirSync(data4, { recursive: true }); fs.writeFileSync(path.join(data4, 'handoffs'), 'x'); const r4 = rig({ data: data4 }); r4.add({ id: 'i', session: 's' }); r4.h.start({ id: 'i' }); const d4 = await r4.done('i')
  check('rig: nowhere to save: a plain error at "save"', d4.step === 'bad' && d4.at === 'save' && /^The note could not be saved/.test(d4.why) && !r4.sent.length, JSON.stringify(d4))
  check('rig: and no new chat was made', [...r4.chats.keys()].length === 1)
}
{ // errors and Try again
  const gone = at('rig-gone'); fs.mkdirSync(gone); const r = rig({ cwd: gone }), c = r.add({ id: 'j', session: 's', queue: [{ u: 'q', text: 'waiting words' }] }); fs.rmSync(gone, { recursive: true }); r.h.start({ id: 'j' }); const d = await r.done('j')
  check('rig: the folder is gone: a plain error at "open"', d.step === 'bad' && d.at === 'open' && d.why.startsWith('The folder this chat works in is not there any more'), JSON.stringify(d))
  const notes = () => fs.readdirSync(path.join(r.h ? path.dirname(r.said.find(m => m.step === 'open').path) : '')).length; const before = notes()
  fs.mkdirSync(gone); r.said.length = 0; r.h.start({ id: 'j' }); const d2 = await r.done('j')
  check('rig: Try again carries on, with the note already saved', d2.step === 'done' && JSON.stringify(r.steps('j')) === '["open","done"]' && notes() === before, JSON.stringify(r.steps('j')))
  check('rig: what waited in its queue goes with it', JSON.stringify(d2.moved) === JSON.stringify([{ text: 'waiting words', pics: [], had: 0 }]) && !c.queue, JSON.stringify(d2.moved))
  const r2 = rig({ refuse: true }), c2 = r2.add({ id: 'k', session: 's', queue: [{ u: 'q', text: 'keep me' }] }); r2.h.start({ id: 'k' }); const d3 = await r2.done('k')
  check('rig: the new chat cannot start: a plain error, and it is taken away again', d3.step === 'bad' && d3.at === 'open' && /could not start/.test(d3.why) && r2.chats.size === 1 && r2.gone.length === 1 && !c2.next, JSON.stringify(d3))
  check('rig: and what waited goes back to the old box', r2.said.some(m => m.t === 'chat.takeback' && m.id === 'k' && m.text === 'keep me'))
  const r3 = rig(); r3.add({ id: 'l', items: [{ k: 'text', text: 'only Claude spoke' }] }); r3.h.start({ id: 'l' }); const d4 = r3.last('l'); check('rig: nothing to carry over: says so', d4?.step === 'bad' && d4.at === 'write' && /nothing to carry over/.test(d4.why), JSON.stringify(d4))
  r3.h.start({ id: 'nobody' }); check('rig: an unknown chat does nothing', !r3.last('nobody'))
}
{ // after this reply
  const r = rig(), c = r.add({ id: 'm', session: 's', busy: true, queue: [{ u: 'q1', text: 'queued one' }] }); await r.h.start({ id: 'm', note: 'n' })
  check('rig: busy: it waits for this reply, and says so', JSON.stringify(r.steps('m')) === '["after"]' && r.h.view(c).after === true)
  check('rig: what waits leaves the old queue at once', !c.queue)
  check('rig: a message sent meanwhile goes back to the box', r.h.hold('m', 'later words', []) === true && r.said.some(m => m.t === 'chat.takeback' && m.id === 'm' && m.text === 'later words') && /when this reply ends/.test(r.toasts.at(-1)))
  check('rig: a chat that is not moving takes messages as usual', r.h.hold('zz', 'x') === false)
  r.h.turned(c, false); check('rig: still busy: nothing yet', JSON.stringify(r.steps('m')) === '["after"]'); c.busy = false; r.h.turned(c, false); const d = await r.done('m')
  check('rig: the reply ends: it moves, with what waited', d.step === 'done' && JSON.stringify(d.moved.map(x => x.text)) === '["queued one"]' && r.sent[0].hand.note === 'n', JSON.stringify(d))
  const r2 = rig(), c2 = r2.add({ id: 'n', session: 's', busy: true, queue: [{ u: 'q', text: 'give me back' }] }); await r2.h.start({ id: 'n' }); c2.busy = false; r2.h.turned(c2, true)
  check('rig: you stopped Claude: nothing moves, and it says why', r2.last('n').step === 'off' && r2.last('n').why === 'You stopped Claude, so nothing moved yet.' && !r2.sent.length)
  check('rig: and what waited goes back to the old box', r2.said.some(m => m.t === 'chat.takeback' && m.id === 'n' && m.text === 'give me back'))
  const r3 = rig(), c3 = r3.add({ id: 'o', session: 's', busy: true }); await r3.h.start({ id: 'o' }); r3.h.cancel({ id: 'o' }); c3.busy = false; r3.h.turned(c3, false); await nap(50)
  check('rig: Cancel: it no longer waits', r3.last('o').step === 'off' && !r3.sent.length && !r3.h.view(c3).after)
  await r3.h.start({ id: 'o' }); await r3.h.start({ id: 'o' }); await r3.done('o'); check('rig: pressing twice makes one new chat', r3.sent.length === 1)
}
{ // ask_previous_chat
  const r = rig(), old = r.add({ id: 'p', session: 's-p' }), n = r.add({ id: 'p2', prev: { id: 'p', title: 'Chat p' }, turns: 1 }), plain = r.add({ id: 'p3', turns: 1 })
  check('rig: offered only in a chat carried on from another', r.h.tools(n).length === 1 && r.h.tools(n)[0] === ASK_TOOL && !r.h.tools(plain).length && r.h.has('ask_previous_chat') && !r.h.has('ask_helper'))
  let a = await r.h.asked(plain, { question: 'x' }); check('rig: refused where there is no earlier chat, in plain words', a.bad && a.text === REFUSE.none, a.text)
  a = await r.h.asked(n, { question: '  ' }); check('rig: an empty question is refused', a.bad && a.text === REFUSE.empty)
  const before = old.items.filter(i => i.k === 'user' || i.k === 'text').length
  a = await r.h.asked(n, { question: 'Which port did we pick?' }); check('rig: asks the old chat on the side and gives back its answer', !a.bad && a.text.includes('From the side, for p.') && r.ctls.at(-1).c === old && r.ctls.at(-1).s === 'side_question' && r.ctls.at(-1).x.question.includes('Which port did we pick?') && !r.ctls.at(-1).x.history.length, JSON.stringify(a))
  check('rig: its history gets no message, only a dim note', old.items.filter(i => i.k === 'user' || i.k === 'text').length === before && old.items.at(-1).k === 'note' && old.items.at(-1).text === 'The new chat asked: Which port did we pick?')
  const row = n.items.find(i => i.name === 'AskOld'); check('rig: the new chat shows a row with the answer inside', row?.k === 'tool' && row.state === 'ok' && row.sum === 'Which port did we pick?' && row.out.includes('From the side'), JSON.stringify(row))
  a = await r.h.asked(n, { question: 'And the colour?' }); check('rig: a second question in the same turn is refused, ask the person', a.bad && a.text === REFUSE.turn && /Ask the person instead/.test(a.text), a.text)
  n.turns = 2; a = await r.h.asked(n, { question: 'q2' }); check('rig: next turn, one more', !a.bad); n.turns = 3; a = await r.h.asked(n, { question: 'q3' }); check('rig: and a third', !a.bad)
  n.turns = 4; a = await r.h.asked(n, { question: 'q4' }); check('rig: a fourth is refused for good, ask the person', a.bad && a.text === REFUSE.all && a.text.includes('3 times'), a.text)
  n.turns = 9; a = await r.h.asked(n, { question: 'q9' }); check('rig: even turns later', a.bad && a.text === REFUSE.all)
  check('rig: refusals add no rows', n.items.filter(i => i.name === 'AskOld').length === 3)
  const r2 = rig({ askable: c => c.id !== 'q' }), n2 = r2.add({ id: 'q2', prev: { id: 'q', title: 'x' } }); r2.add({ id: 'q' }); a = await r2.h.asked(n2, { question: 'x' }); check('rig: an old chat that cannot be asked says so plainly', a.bad && a.text === REFUSE.cannot && !(n2.asked?.all), a.text)
  const n3 = r2.add({ id: 'q3', prev: { id: 'removed', title: 'x' } }); a = await r2.h.asked(n3, { question: 'x' }); check('rig: an old chat that was removed says so plainly', a.bad && a.text === REFUSE.gone)
  const r3 = rig({ ctl: async () => { throw Error('Claude did not answer in time.') } }), o3 = r3.add({ id: 's', session: 's' }), n4 = r3.add({ id: 's2', prev: { id: 's', title: 'x' } }); a = await r3.h.asked(n4, { question: 'x' })
  check('rig: an error says so plainly, and the row shows it', a.bad && a.text === 'The earlier chat could not answer: Claude did not answer in time. Ask the person instead.' && n4.items.find(i => i.name === 'AskOld').state === 'bad', a.text)
  bulk('rig: every refusal tells Claude to ask the person, briefly', is => { for (const [k, t] of Object.entries(REFUSE)) { if (k === 'empty') continue; is(/Ask the person instead\.$/.test(t), k); is(t.length < 140, k + ' short'); is(!/sorry|unfortunately/i.test(t), k + ' plain') } })
}

// ======== 6. the real engine, with a stand-in Claude ========
const work = at('home', 'work'), data = at('data'), brainDir = at('brain'), logs = at('log'), records = at('home', '.claude', 'projects'); for (const d of [work, data, logs, records]) fs.mkdirSync(d, { recursive: true }) /* the records folder is there before the engine starts, so its token count watches it */
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-handoff.mjs'), WORKSTATION_BRAIN: brainDir, APPDATA: tmp, USERPROFILE: at('home'), HANDOFF_LOG: logs, HANDOFF_RECORDS: '1', WORKSTATION_IDLE_MS: '1500' /* idle chats close soon: asking the old one wakes it again. Its own home: Claude's records, and so the token count, are the stand-in's */ }
let E, log = [], ears = new Set(), errs = '', tok = null
const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
const wait = (f, what, ms = 15000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
const items = id => { const l = []; for (const m of log) { if (m.t === 'chat.item' && m.id === id) l[m.i] = m.item; if (m.t === 'chat.all' && m.chat.id === id) m.items.forEach((x, i) => { l[i] = x }) } return l }
const metaOf = id => log.filter(m => (m.t === 'chat.meta' || m.t === 'chat.all') && m.chat.id === id).at(-1)?.chat
const turn = async (id, text, more = {}) => { const done = wait(m => m.t === 'chat.meta' && m.chat.id === id && !m.chat.busy && !m.chat.queue, 'the end of: ' + text, 20000); tell({ t: 'chat.send', id, text, cwd: work, mode: 'default', ...more }); await done; return items(id).filter(i => i.k === 'text').at(-1)?.text }
const fresh = (id, x = {}) => { const end = wait(m => m.t === 'chat.fresh' && m.id === id && ['done', 'bad', 'off'].includes(m.step), 'fresh chat from ' + id, 25000); tell({ t: 'chat.fresh', id, ...x }); return end }
const steps = id => log.filter(m => m.t === 'chat.fresh' && m.id === id).map(m => m.step), heard = s => { try { return fs.readFileSync(path.join(logs, s + '.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) } catch { return [] } }
const talk = l => l.filter(i => i.k === 'user' || i.k === 'text').length, today = new Date().toLocaleDateString('sv')
/* what the stand-in wrote to Claude's records: every message once, by session */
const written = () => { const by = {}; for (const d of fs.readdirSync(records)) for (const f of fs.readdirSync(path.join(records, d))) for (const l of fs.readFileSync(path.join(records, d, f), 'utf8').split('\n').filter(Boolean)) { const j = JSON.parse(l), s = f.slice(0, -6); if (j.type === 'assistant') by[s] = (by[s] ?? 0) + j.message.usage.output_tokens } return by }
const lifeIn = async (id, s, ms = 30000) => { const t0 = Date.now(); for (let k = 0; Date.now() - t0 < ms; k++) { const l = tok?.life?.[s]; if (l && l.out === written()[s]) return l; if (k % 12 === 11) await turn(id, 'tick fill 30'); await nap(250) } return null } /* the token count has read all of a session's record */
try {
  E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }); E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t === 'tok') tok = m.s; if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
  const hello = wait(m => m.t === 'team' && m.models.some(x => x.id === 'claude-opus' && x.ready), 'the team'); tell({ t: 'hello' }); await hello; tell({ t: 'team.lead', id: 'claude-opus' }); await wait(m => m.t === 'team' && m.lead === 'claude-opus', 'Claude leading')

  // ---- the recommendation, as the chat goes
  await turn('f1', 'plan edit ' + path.join(work, 'a.txt') + ' fill 31'); let f = metaOf('f1').fresh
  check('engine: a new chat at 31% full: "Not needed yet · 31% full"', f?.level === 'no' && f.why === 'Not needed yet · 31% full', JSON.stringify(f))
  await turn('f1', 'fill 58'); f = metaOf('f1').fresh; check('engine: at 58%: "Worth it soon · 58% full"', f.level === 'soon' && f.why === 'Worth it soon · 58% full', JSON.stringify(f))
  await turn('f1', 'compact me fill 20'); f = metaOf('f1').fresh; check('engine: summed up once, roomy again: counted, not needed yet', metaOf('f1').summed === 1 && f.level === 'no' && f.why === 'Not needed yet · 20% full, summarised once', JSON.stringify(f))
  check('engine: the summary leaves its note in the chat', items('f1').some(i => i.k === 'note' && /summed up the earlier part/.test(i.text)))
  await turn('f1', 'compact me fill 30'); f = metaOf('f1').fresh; check('engine: summed up twice: recommended, in plain words', metaOf('f1').summed === 2 && f.level === 'yes' && f.why === 'Recommended · summarised twice, so replies are slower and cost more', JSON.stringify(f))

  // ---- its settings, then a fresh chat from it
  tell({ t: 'chat.mode', id: 'f1', mode: 'acceptEdits' }); tell({ t: 'chat.effort', id: 'f1', effort: 'high' }); const mp = wait(m => m.t === 'chat.meta' && m.chat.id === 'f1' && m.chat.chosen === 'claude-sonnet', 'the model'); tell({ t: 'chat.model', id: 'f1', model: 'claude-sonnet' }); await mp
  const s1 = metaOf('f1').session, life1 = await lifeIn('f1', s1); check('engine: the token count has read the old chat\'s record', !!life1, JSON.stringify(tok?.life ?? null).slice(0, 300))
  const old1 = items('f1').length, talk1 = talk(items('f1'))
  const d = await fresh('f1', { note: 'Keep it calm. My key sk-ant-api03-NOTESECRETabcdefghijkl' })
  check('engine: the steps go write, save, open, done', JSON.stringify(steps('f1')) === '["write","save","open","done"]', JSON.stringify(steps('f1')))
  check('engine: saved in the brain\'s raw folder as <date>-work-handoff.md', d.brain === true && d.path === path.join(fs.realpathSync.native(brainDir), 'raw', today + '-work-handoff.md') && fs.existsSync(d.path), d.path)
  const note = fs.readFileSync(d.path, 'utf8')
  for (const s of [`# Handoff: ${metaOf('f1').title}`, `- Project: work (${work})`, `- Carried on from the desktop chat “${metaOf('f1').title}”`, `- Continues in the chat “${metaOf('f1').title} · 2”`, '- Written by Claude, from inside that chat', '## From you', 'Keep it calm.', '## Goal', `session ${s1}`, '## Next steps']) check('engine: the note has ' + JSON.stringify(s.slice(0, 50)), note.includes(s), note)
  check('engine: and no secrets: not from Claude, not from your note', !/SIDESECRET|NOTESECRET|hunter22/.test(note) && (note.match(/\[removed\]/g) ?? []).length >= 3, note)
  check('engine: the note was asked for on the side, in the right session', heard(s1).some(x => x.k === 'side' && x.text === ASK) && !heard(s1).some(x => x.k === 'user' && /handoff note/i.test(x.text)), JSON.stringify(heard(s1).map(x => [x.k, x.text.slice(-80), x.text === ASK])))
  check('engine: the old chat\'s talk is unchanged', talk(items('f1')) === talk1 && items('f1').length === old1 + 1, JSON.stringify(items('f1').slice(old1)))
  const n1 = d.to, nm = metaOf(n1), om = metaOf('f1')
  check('engine: the new chat: same folder, mode, effort and model', nm.cwd === work && nm.mode === 'acceptEdits' && nm.effort === 'high' && nm.chosen === 'claude-sonnet', JSON.stringify(nm))
  check('engine: called "<old title> · 2"', nm.title === om.title + ' · 2' && d.title === nm.title, nm.title)
  check('engine: the new chat\'s token totals carry on from the old one, kept apart', nm.carried?.out === life1.out && nm.carried.read === life1.in + life1.kept + life1.again && Math.abs(nm.carried.usd - life1.usd) < 1e-3 && nm.carried.from === 'f1' && nm.carried.chats === 1 && !om.carried, JSON.stringify([nm.carried, life1]))
  check('engine: links both ways in the meta', nm.prev?.id === 'f1' && nm.prev.title === om.title && om.next?.id === n1 && om.next.title === nm.title, JSON.stringify([nm.prev, om.next]))
  const ni = items(n1), link = items('f1').at(-1)
  check('engine: the old chat says "Continued in … →" and points at it', link.k === 'note' && link.to === n1 && link.text === 'Continued in ' + nm.title, JSON.stringify(link))
  check('engine: the new chat starts with "Carried on from …"', ni[0]?.k === 'note' && ni[0].from === 'f1' && ni[0].text === 'Carried on from ' + om.title, JSON.stringify(ni[0]))
  const hm = ni[1]; check('engine: then the handoff message, sent by itself', hm?.k === 'user' && hm.hand?.path === d.path && hm.hand.brain === true && hm.hand.from === 'f1' && hm.hand.by === 'claude' && hm.hand.note?.startsWith('Keep it calm'), JSON.stringify(hm))
  check('engine: in the words from the brief, pointing at the note', hm.text.startsWith(`We're carrying on from an earlier chat. Read the handoff note at ${d.path} (and the brain's wiki/index.md if it helps), then tell me in two lines where we are and what's next.`), hm.text)
  check('engine: with one quiet clause about asking the earlier chat, and your note', (hm.text.match(/last resort/g) ?? []).length === 1 && hm.text.includes('\n\nA note from me: Keep it calm'), hm.text)
  check('engine: the screen got the whole new chat before "done"', log.findIndex(m => m.t === 'chat.all' && m.chat.id === n1) < log.findIndex(m => m.t === 'chat.fresh' && m.step === 'done' && m.id === 'f1'))
  await wait(m => m.t === 'chat.meta' && m.chat.id === n1 && !m.chat.busy && m.chat.session, 'the new chat answering'); check('engine: Claude answers in the new chat', /^heard: We're carrying on/.test(items(n1).filter(i => i.k === 'text').at(-1)?.text ?? ''), JSON.stringify(items(n1).at(-1)))
  await wait(() => heard(metaOf(n1).session).some(x => x.k === 'rename'), 'the new session named', 5000).catch(() => {}); await nap(200)
  check('engine: once its first answer is in, the new chat\'s Claude session takes its title', heard(metaOf(n1).session).some(x => x.k === 'rename' && x.text === nm.title) && !heard(s1).some(x => x.k === 'rename'), JSON.stringify(heard(metaOf(n1).session)))
  { const u = metaOf(n1).use; check('engine: the new chat\'s memory starts at its own fill, not the old one\'s', u?.n === 1000 && metaOf(n1).fresh.pct <= 1 && metaOf('f1').use.n === 60000, JSON.stringify([u, metaOf(n1).fresh, metaOf('f1').use])) }
  const how = JSON.parse(await turn(n1, 'how were you started')), flag = n => how.args.includes(n) ? how.args[how.args.indexOf(n) + 1] : undefined
  check('engine: it runs as a fresh session in the same mode, effort and model', !how.args.includes('--resume') && flag('--permission-mode') === 'acceptEdits' && flag('--effort') === 'high' && flag('--model') === 'sonnet' && how.session !== s1, JSON.stringify(how))
  await nap(1200); const saved = JSON.parse(fs.readFileSync(path.join(data, 'chats.json'), 'utf8')); check('engine: both links are saved with the chats', saved.find(c => c.id === n1)?.prev?.id === 'f1' && saved.find(c => c.id === 'f1')?.next?.id === n1 && saved.find(c => c.id === 'f1').summed === 2)

  // ---- ask_previous_chat
  let r = JSON.parse(await turn(n1, 'ask old: Which port did we pick?'))
  check('engine: the tool is offered in the carried-on chat, with its last-resort words', r.listed && /last resort/.test(r.about), JSON.stringify(r).slice(0, 300))
  check('engine: the old chat answers, from its own session', r.out[0] && !r.out[0].bad && r.out[0].text === `answer from ${s1}: the port is 8774`, JSON.stringify(r.out))
  check('engine: the question reached the old session on the side, never as a message', heard(s1).some(x => x.k === 'side' && x.text.includes('Which port did we pick?')) && !heard(s1).some(x => x.k === 'user' && x.text.includes('Which port')))
  check('engine: the old chat\'s talk is still unchanged, with a dim note', talk(items('f1')) === talk1 && items('f1').at(-1).k === 'note' && items('f1').at(-1).text === 'The new chat asked: Which port did we pick?', JSON.stringify(items('f1').at(-1)))
  const row = items(n1).find(i => i.k === 'tool' && i.name === 'AskOld'); check('engine: the new chat shows "Asked the old chat" with the answer folded in', row?.state === 'ok' && row.sum === 'Which port did we pick?' && row.out === `answer from ${s1}: the port is 8774`, JSON.stringify(row))
  r = JSON.parse(await turn(n1, 'ask old twice: Which file?')); check('engine: one question a turn: the second is refused, ask the person', !r.out[0].bad && r.out[1].bad && r.out[1].text === REFUSE.turn, JSON.stringify(r.out))
  r = JSON.parse(await turn(n1, 'ask old: Third?')); check('engine: a third in another turn is answered', !r.out[0].bad, JSON.stringify(r.out))
  r = JSON.parse(await turn(n1, 'ask old: Fourth?')); check('engine: three in all: the fourth is refused for good', r.out[0].bad && r.out[0].text === REFUSE.all, JSON.stringify(r.out))
  check('engine: three rows, three dim notes', items(n1).filter(i => i.name === 'AskOld').length === 3 && items('f1').filter(i => i.k === 'note' && /^The new chat asked/.test(i.text)).length === 3)
  await turn('plain', 'hello'); r = JSON.parse(await turn('plain', 'ask old: anything?')); check('engine: a chat with no earlier chat is not offered the tool, and a call is refused', !r.listed && r.out[0].bad && r.out[0].text === REFUSE.none, JSON.stringify(r))

  // ---- a second fresh chat from the same one
  const d2 = await fresh('f1'); check('engine: again from the same chat: the next title and its own note', d2.step === 'done' && metaOf(d2.to).title === metaOf('f1').title + ' · 3' && path.basename(d2.path) === today + '-work-handoff-2.md' && fs.existsSync(d.path), JSON.stringify(d2))

  // ---- tokens along a chain of three, and nothing counted twice
  { const sn = metaOf(n1).session, life2 = await lifeIn(n1, sn), dn = await fresh(n1), n3 = metaOf(dn.to)
    check('engine: a chain of three: the third carries both earlier chats, once each', life2 && dn.step === 'done' && n3.title === metaOf('f1').title + ' · 4' && n3.carried?.out === life1.out + life2.out && n3.carried.from === n1 && n3.carried.chats === 2 && metaOf(n1).carried.out === life1.out, JSON.stringify([n3?.carried, life1?.out, life2?.out]))
    const settle = async () => { for (let k = 0; k < 60; k++) { const w = Object.values(written()).reduce((a, b) => a + b, 0); if (tok?.today?.out === w) return w; await nap(250) } return -1 }, all = await settle()
    check('engine: today\'s total is what was written, once: no carried tokens in it', all > 0 && tok.today.out === all, JSON.stringify([tok.today.out, written()]))
    check('engine: and the totals by model add up to the same', Object.values(tok.by).reduce((a, m) => a + m.out, 0) === tok.today.out, JSON.stringify(tok.by))
    check('engine: each chat\'s own count is only its own record', tok.life[s1].out === written()[s1] && tok.life[sn].out === written()[sn], JSON.stringify([tok.life[s1], tok.life[sn]])) }

  // ---- fallbacks
  await turn('g1', 'noside please tidy the page'); await turn('g1', 'edit ' + path.join(work, 'b.txt') + ' and keep the old colours'); const g1 = await fresh('g1'), gn = fs.readFileSync(g1.path, 'utf8')
  check('engine: Claude cannot answer on the side: the note comes from the record', g1.step === 'done' && g1.by === 'record' && gn.includes('- Written from the chat’s record') && gn.includes('## Goal\n\nnoside please tidy the page') && gn.includes(path.join(work, 'b.txt')) && gn.includes('## What you said'), gn)
  await turn('g2', 'noside TIDYOK make it calm'); const g2 = await fresh('g2'), tn = fs.readFileSync(g2.path, 'utf8')
  check('engine: the record tidied by a small model when one answers in shape', g2.by === 'tidy' && tn.includes('tidied by a small model') && tn.includes('Ship the tidy settings page.') && !tn.includes('TIDYSECRET'), tn)
  r = JSON.parse(await turn(g1.to, 'ask old: what colour?')); check('engine: asking an old chat that cannot answer on the side says so plainly', r.out[0].bad && /^The earlier chat could not answer: side questions are not available\. Ask the person instead\.$/.test(r.out[0].text), JSON.stringify(r.out))

  // ---- waiting messages and "After this reply"
  { const w = wait(m => m.t === 'chat.item' && m.id === 'q1' && m.item.k === 'tool' && m.item.state === 'run', 'q1 at work'); tell({ t: 'chat.send', id: 'q1', text: 'slow work', cwd: work, mode: 'default' }); await w
    const q = wait(m => m.t === 'chat.meta' && m.chat.id === 'q1' && m.chat.queue?.length, 'a waiting message'); tell({ t: 'chat.send', id: 'q1', text: 'also this', cwd: work }); await q
    const after = wait(m => m.t === 'chat.fresh' && m.id === 'q1' && m.step === 'after', 'after this reply'), end = wait(m => m.t === 'chat.fresh' && m.id === 'q1' && ['done', 'bad'].includes(m.step), 'q1 moved', 25000); tell({ t: 'chat.fresh', id: 'q1', after: true }); await after
    await wait(m => m.t === 'chat.meta' && m.chat.id === 'q1' && m.chat.fresh?.after && !m.chat.queue, 'the queue emptied'); check('engine: "After this reply": it waits, and what waited leaves the old queue', metaOf('q1').busy && metaOf('q1').fresh.after === true && !metaOf('q1').queue)
    const back = wait(m => m.t === 'chat.takeback' && m.id === 'q1' && m.text === 'while waiting', 'the words back'), why = wait(m => m.t === 'toast' && /when this reply ends/.test(m.text), 'the reason'); tell({ t: 'chat.send', id: 'q1', text: 'while waiting', cwd: work }); await back; await why
    check('engine: a message sent meanwhile goes back to the box, and says why', true)
    const dq = await end, at0 = log.findIndex(m => m.t === 'chat.fresh' && m.id === 'q1' && m.step === 'write'), res = log.findIndex(m => m.t === 'chat.meta' && m.chat.id === 'q1' && !m.chat.busy)
    check('engine: nothing was written until the reply ended', at0 > res && res > 0, at0 + ' ' + res)
    check('engine: the waiting message moves to the new chat\'s box', dq.step === 'done' && JSON.stringify(dq.moved?.map(x => x.text)) === '["also this"]', JSON.stringify(dq.moved))
    check('engine: and the old chat never answered it', !items('q1').some(i => i.k === 'user' && i.text === 'also this') && !items('q1').some(i => i.k === 'text' && /also this|while waiting/.test(i.text)), JSON.stringify(items('q1').map(i => i.k + ':' + (i.text ?? i.name)))) }
  { const w = wait(m => m.t === 'chat.item' && m.id === 'q2' && m.item.k === 'tool' && m.item.state === 'run', 'q2 at work'); tell({ t: 'chat.send', id: 'q2', text: 'slow long work', cwd: work }); await w
    const q = wait(m => m.t === 'chat.meta' && m.chat.id === 'q2' && m.chat.queue?.length, 'waiting'); tell({ t: 'chat.send', id: 'q2', text: 'come back', cwd: work }); await q
    const after = wait(m => m.t === 'chat.fresh' && m.id === 'q2' && m.step === 'after', 'after'); tell({ t: 'chat.fresh', id: 'q2', after: true }); await after; await wait(m => m.t === 'chat.meta' && m.chat.id === 'q2' && !m.chat.queue, 'moved out')
    const off = wait(m => m.t === 'chat.fresh' && m.id === 'q2' && m.step === 'off', 'off'), back = wait(m => m.t === 'chat.takeback' && m.id === 'q2' && m.text === 'come back', 'back to its box'); tell({ t: 'chat.stop', id: 'q2' }); const o2 = await off; await back
    check('engine: Stop while it waits: nothing moves, it says why, and the waiting words go back to its box', o2.why === 'You stopped Claude, so nothing moved yet.' && !log.some(m => m.t === 'chat.fresh' && m.id === 'q2' && m.step === 'write'), JSON.stringify(o2)) }
  { const w = wait(m => m.t === 'chat.item' && m.id === 'q3' && m.item.k === 'tool' && m.item.state === 'run', 'q3 at work'); tell({ t: 'chat.send', id: 'q3', text: 'slow work', cwd: work }); await w
    const after = wait(m => m.t === 'chat.fresh' && m.id === 'q3' && m.step === 'after', 'after'); tell({ t: 'chat.fresh', id: 'q3', after: true }); await after; const off = wait(m => m.t === 'chat.fresh' && m.id === 'q3' && m.step === 'off', 'off'); tell({ t: 'chat.fresh.cancel', id: 'q3' }); await off
    await wait(m => m.t === 'chat.meta' && m.chat.id === 'q3' && !m.chat.busy, 'q3 done'); await nap(400); check('engine: Cancel: the reply ends and nothing moves', !log.some(m => m.t === 'chat.fresh' && m.id === 'q3' && m.step === 'write') && !metaOf('q3').fresh.after) }

  // ---- brain off, and errors
  tell({ t: 'prefs', prefs: { brain: false } }); fs.writeFileSync(path.join(data, 'handoffs'), 'a file where the folder goes'); await turn('s1', 'hello brain off')
  const sb = await fresh('s1'); check('engine: brain off and the data folder cannot be written: a plain error at "save"', sb.step === 'bad' && sb.at === 'save' && /^The note could not be saved/.test(sb.why), JSON.stringify(sb))
  fs.rmSync(path.join(data, 'handoffs')); const so = await fresh('s1'); const st = items(so.to)[1]
  check('engine: Try again: saved in the data folder, and it says so', so.step === 'done' && so.brain === false && so.path.startsWith(path.join(data, 'handoffs')) && /brain is off/.test(so.where), JSON.stringify(so))
  check('engine: with the brain off the note goes in the first message', st?.text.includes('Here is the handoff note (a copy is saved at ' + so.path + ')') && st.text.includes('# Handoff: hello brain off') && !st.text.includes('wiki/index.md'), st?.text)
  tell({ t: 'prefs', prefs: { brain: true } })
  const work2 = at('home', 'work2'); fs.mkdirSync(work2); await turn('e1', 'hello in work2', { cwd: work2 }); await nap(2600) /* its process has closed and let go of the folder */; fs.rmSync(work2, { recursive: true, maxRetries: 10 }); const e1 = await fresh('e1')
  check('engine: the folder is gone: a plain error at "open"', e1.step === 'bad' && e1.at === 'open' && e1.why === 'The folder this chat works in is not there any more: ' + work2, JSON.stringify(e1))
  const count = () => fs.readdirSync(path.join(brainDir, 'raw')).filter(f => f.includes('work2')).length; check('engine: its note was kept, put together from the record (Claude cannot be woken in a missing folder)', count() === 1 && /Written from the chat’s record/.test(fs.readFileSync(path.join(brainDir, 'raw', today + '-work2-handoff.md'), 'utf8')))
  fs.mkdirSync(work2); const e2 = await fresh('e1'); check('engine: Try again opens it, with the note already saved', e2.step === 'done' && count() === 1 && e2.path === path.join(fs.realpathSync.native(brainDir), 'raw', today + '-work2-handoff.md'), JSON.stringify(e2))
  tell({ t: 'chat.fresh', id: 'nobody' }); await nap(300); check('engine: an unknown chat does nothing', !log.some(m => m.t === 'chat.fresh' && m.id === 'nobody'))
} catch (e) { check(e.message, false, JSON.stringify(log.slice(-6)).slice(0, 900)) }
if (/TypeError|ReferenceError|SyntaxError/.test(errs)) check('the engine wrote no errors', false, errs)
E?.stdin.end(); await new Promise(ok => { E?.on('exit', ok); setTimeout(ok, 4000) }); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
