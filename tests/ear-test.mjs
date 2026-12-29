// Listening: how well a spoken reply is understood, and how well speech is written out.
// 1. Choosing (no sound needed): real replies, with "not", "actually", hesitations and places, against the setup's own steps (script.json),
//    by the old way (a phrase anywhere in it, the longest wins) and the new (looks/shared/hear.js). Also the setup's own words (back, the other one),
//    and putting her name and app names right.
// 2. The model download (app/ear-models.mjs), from a small server on this PC when the archive is here (EAR_ARCHIVE, or the copy in %TEMP%\wsp\earm\dl).
// 3. Sound (when there is the Kokoro venv or ready clips, and the streaming model in app/ear/model): ~40 phrases in three voices in a small noisy room,
//    made into files by tests/ear-voices.py and fed to the listener exactly as the window feeds it. Nothing is ever played on the speakers.
//    The word error rate and the time from the end of speech to the final words, for the quick listener alone (as before) and with the careful one.
// EAR_FAST=1 skips 2 and 3. EAR_CLIPS: a folder of clips already made. EAR_MODELS: an ear-models folder already installed.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '../app'), EAR = path.join(APP, 'ear')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 900))) }
const H = await import('data:text/javascript;base64,' + fs.readFileSync(path.join(APP, 'looks/shared/hear.js')).toString('base64'))
const J = JSON.parse(fs.readFileSync(path.join(APP, 'looks/setup/script.json'), 'utf8')), ST = {}; for (const c of J.chapters) for (const s of c.steps) ST[s.id] = s
const P = JSON.parse(fs.readFileSync(path.join(HERE, 'ear-phrases.json'), 'utf8'))

// ---- the old way, as setup.js had it: a phrase or label anywhere in the text (longest wins), else a yes, no or "dark"
const norm = s => ' ' + String(s ?? '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '
function oldPick(text, C) {
  const h = norm(text); let best = -1, len = 0; C.forEach((c, i) => { for (const w of [...(c.hear ?? []), c.label]) { const p = norm(w).trim(); if (p && h.includes(' ' + p + ' ') && p.length > len) { best = i; len = p.length } } }); if (best >= 0) return best
  const yes = / (yes|yeah|yep|yup|sure|ok|okay|go on|go for it|do it|please|sounds good|why not|let's do it) /.test(h), no = / (no|nope|nah|not now|skip that|no thanks|leave it|maybe later) /.test(h), dark = / (dark|black|darker) /.test(h)
  return dark ? C.findIndex(c => /black|dark|oled/i.test(c.label)) : no ? C.findIndex(c => c.value === false || (!('value' in c) && /later|not|no\b/i.test(c.label))) : yes ? C.findIndex(c => c.value === true || !!c.action) : -1
}
const newPick = (text, C) => { const r = H.understand(text, C); return r.i >= 0 ? r.i : r.ask ? 'ask' : -1 }

// ---- 1. choosing. [step, what was said, the answer meant ('ask' where asking is right)]
const CASES = [
  ['hello-mic', 'yeah go on', 'Use my mic'], ['hello-mic', 'sure let\'s talk', 'Use my mic'], ['hello-mic', 'no just tap', 'Just tap'], ['hello-mic', 'not the mic', 'Just tap'],
  ['hello-mic', "I'd rather not use the mic", 'Just tap'], ['hello-mic', "um I think I'll just tap for now", 'Just tap'], ['hello-mic', 'use my mic actually no just tap', 'Just tap'],
  ['hello-mic', "I don't want to talk", 'Just tap'], ['hello-mic', 'tapping is fine', 'Just tap'], ["hello-mic", "yes I'd like to use my voice", 'Use my mic'], ['hello-mic', "no thanks I'll tap", 'Just tap'],
  ['hello-mic', 'the first one', 'Use my mic'], ['hello-mic', 'hmm the second one', 'Just tap'], ['hello-mic', 'yeah no just tap', 'Just tap'], ['hello-mic', 'the mic, no, just tap', 'Just tap'],
  ['hello-mic', 'Yeah, go on.', 'Use my mic'], ['hello-mic', 'use the microphone', 'Use my mic'], ['hello-mic', 'talk', 'Use my mic'],
  ['hello-voice', 'install your voice', 'Install my voice'], ['hello-voice', 'the lighter one please', 'A lighter version of my voice'], ['hello-voice', 'Windows voice is fine', "Windows' voice"],
  ['hello-voice', 'the smaller one', 'A lighter version of my voice'], ['hello-voice', "don't download anything just use windows", "Windows' voice"], ['hello-voice', 'the full one', 'Install my voice'],
  ['hello-voice', 'not the full one the light one', 'A lighter version of my voice'], ['hello-voice', "don't install it", "Windows' voice"],
  ['look-speed', 'balanced is fine', 'Balanced'], ['look-speed', 'one hundred and twenty', '120'], ['look-speed', 'keep it on balanced', 'Balanced'], ['look-speed', 'max it out', '120'], ['look-speed', 'go for the saver', 'Saver'],
  ['look-gfx', 'auto please', 'Auto'], ['look-gfx', 'you pick', 'Auto'], ['look-gfx', "lighter, it's a laptop", 'Light'], ['look-gfx', 'full or light, not sure', 'ask'],
  ['look-oled', 'yeah the dark one', 'OLED black'], ['look-oled', 'no keep it grey', 'Off'], ['look-oled', 'sure why not', 'OLED black'], ['look-oled', 'nah', 'Off'], ['look-oled', 'black, actually no, off', 'Off'],
  ['look-bar3d', 'the flat one', 'Flat bar'], ['look-bar3d', 'keep the glass one', '3D bar'], ['look-bar3d', 'three d please', '3D bar'],
  ['look-calm', "no it's fine keep the motion", 'Keep the motion'], ['look-calm', 'yes please calmer', 'Less motion'], ['look-big', 'bigger please', 'Larger text'], ['look-big', 'no the usual size is fine', 'Usual size'],
  ['talk-ghost', 'no thanks', 'No thanks'], ['talk-ghost', 'yeah finish my sentences', 'Finish my sentences'],
  ['chats-mode', 'ask me first', 'Asks before changes'], ['chats-mode', 'just do it', 'Just does it, asks if risky'], ['chats-mode', 'plans only please', 'Plans only'],
  ['chats-effort', 'medium', 'Medium'], ['chats-effort', 'extra high', 'Extra high'], ['chats-effort', 'keep it on default', 'Default'], ['chats-effort', 'high, no wait, medium', 'Medium'], ['chats-effort', 'um either medium or high', 'ask'],
  ['apps-links', 'open them in your browser', 'Tiffany browser'], ['apps-links', 'brave please', 'Brave'],
  ['apps-search', 'duck duck go', 'DuckDuckGo'], ['apps-search', 'google', 'Google'], ['apps-search', 'bing instead of google', 'Bing'], ['apps-search', 'google, actually duckduckgo', 'DuckDuckGo'],
  ['extras-spotify', 'no hide it', 'Hide it'], ['extras-spotify', 'show it', 'Show the pill'], ['extras-pause', 'no keep playing', 'Keep playing'], ['extras-pause', "don't pause it", 'Keep playing'],
  ['extras-reels-sound', 'quiet please', 'Quiet'], ['extras-reels-sound', 'with sound', 'Sound on'], ['extras-rgb', 'erm yeah go on then', 'RGB on'],
  ['does-notify', "don't bother me", "Don't"], ['does-notify', 'yeah tell me', 'Tap me'], ['does-brain', 'yeah I want it to remember', 'Shared brain'],
  ['does-spare', "I'll add them myself", "I'll add them"], ['does-spare', 'let the chats add them', 'Let chats add'],
  ['connect-claude', 'sign me in', 'Sign in now'], ["connect-claude", "I'm already signed in", 'Later'], ['connect-claude', 'maybe later', 'Later'],
  ['connect-spotify', 'connect spotify', 'Connect Spotify'], ['connect-spotify', 'not now', 'Later'], ['connect-phone', 'keep it off for now', 'Keep it off'], ['connect-phone', 'turn it on', 'Turn it on'],
  ['extras-start', 'not yet', 'Not yet'], ['extras-start', 'yes start with windows', 'Start with Windows'],
]
const tally = { old: { right: 0, wrong: 0, none: 0 }, now: { right: 0, wrong: 0, asked: 0, none: 0 } }, misses = []
for (const [id, said, want] of CASES) {
  const C = ST[id].choices, w = want === 'ask' ? 'ask' : C.findIndex(c => c.label === want); if (w === -1) { check('the case names a real answer: ' + id + ' ' + want, false); continue }
  const o = oldPick(said, C), n = newPick(said, C), name = k => k === 'ask' ? 'ask' : k < 0 ? 'nothing' : C[k].label
  if (o === w) tally.old.right++; else if (o < 0) tally.old.none++; else tally.old.wrong++
  if (n === w) tally.now.right++; else if (n === 'ask') tally.now.asked++; else if (n < 0) tally.now.none++; else tally.now.wrong++
  if (n !== w) misses.push(`${id}: "${said}" → ${name(n)} (meant ${want})`)
}
/* written after the matcher was tuned on the replies above, and never tuned on: how it does on replies it has not seen */
const UNSEEN = [
  ['hello-mic', "talking's fine", 'Use my mic'], ['hello-mic', "I'll stick to tapping", 'Just tap'], ['hello-mic', 'voice please', 'Use my mic'], ['hello-mic', "nah I'll tap", 'Just tap'], ['hello-mic', "let's use the microphone", 'Use my mic'],
  ['hello-voice', 'the light version', 'A lighter version of my voice'], ['hello-voice', 'install it', 'Install my voice'], ['hello-voice', 'just the windows one', "Windows' voice"],
  ['look-speed', 'saver mode', 'Saver'], ['look-speed', 'full please', 'Full'], ['look-speed', 'the fastest', '120'], ['look-gfx', 'lean', 'Lean'], ['look-gfx', 'automatic is fine', 'Auto'],
  ['look-oled', 'turn it off', 'Off'], ['look-oled', 'true black please', 'OLED black'], ['look-bar3d', 'flat is better', 'Flat bar'], ['look-bar3d', 'I like the 3D one', '3D bar'],
  ['chats-mode', 'only plans', 'Plans only'], ['chats-mode', 'ask before changing things', 'Asks before changes'], ['chats-effort', 'low is fine', 'Low'], ['chats-effort', 'max', 'Max'],
  ['extras-pause', 'yeah pause it', 'Pause it'], ['extras-pause', 'no let it keep playing', 'Keep playing'], ['connect-phone', 'leave it off', 'Keep it off'], ['connect-phone', 'yes turn it on', 'Turn it on'],
  ['privacy-updates', "don't check", "Don't check"], ['privacy-updates', 'yes check for updates', 'Check for updates'], ['extras-reels-sound', 'mute it', 'Quiet'], ['connect-discord', 'open discord', 'Open Discord'], ['connect-discord', 'later thanks', 'Later'],
]
{ const t = { o: 0, n: 0, nw: 0, ow: 0 }, miss = []; for (const [id, said, want] of UNSEEN) { const C = ST[id].choices, w = C.findIndex(c => c.label === want), o = oldPick(said, C), n = newPick(said, C); if (o === w) t.o++; else if (o >= 0) t.ow++; if (n === w) t.n++; else { if (typeof n === 'number' && n >= 0) t.nw++; miss.push(id + ': \"' + said + '\" → ' + (n === 'ask' ? 'ask' : n < 0 ? 'nothing' : C[n].label)) } }
  console.log(`      unseen replies, ${UNSEEN.length}: old ${t.o} right, ${t.ow} wrong; new ${t.n} right, ${t.nw} wrong` + (miss.length ? '. Not right: ' + miss.join(' | ') : ''))
  check('on unseen replies it is right at least 85% of the time, and never wrong', t.n >= .85 * UNSEEN.length && t.nw === 0, miss.join(' | ')) }
const pct = (a, b) => (100 * a / b).toFixed(0) + '%'
console.log(`      choosing, ${CASES.length} replies. Old: ${tally.old.right} right (${pct(tally.old.right, CASES.length)}), ${tally.old.wrong} wrong, ${tally.old.none} not understood. New: ${tally.now.right} right (${pct(tally.now.right, CASES.length)}), ${tally.now.wrong} wrong, ${tally.now.asked} asked, ${tally.now.none} not understood.` + (misses.length ? ' Not right: ' + misses.join(' | ') : ''))
check('the new way gets at least 95% of replies right', tally.now.right >= .95 * CASES.length, misses.join(' | '))
check('the new way never picks a wrong answer', tally.now.wrong === 0, misses.join(' | '))
check('it does better than the old way', tally.now.right > tally.old.right)
{ const C = ST['look-gfx'].choices, r = H.understand('full or light', C); check('close answers are asked about, not guessed', !!r.ask && r.ask.map(i => C[i].label).sort().join() === 'Full,Light', JSON.stringify(r))
  const pair = r.ask.map(i => C[i]), q = H.understand('the second one', pair); check('"the second one" settles the question', q.i >= 0 && pair[q.i] === C[r.ask[1]], JSON.stringify(q)) }
check('it shows the words that made the choice', H.understand('um yeah, go on then', ST['hello-mic'].choices).words.join() === 'go on then')
check('a spoken mic name is found ("the SSL one")', H.understand('the SSL one', [{ label: 'Windows default', hear: ['default'] }, { label: 'Microphone (Realtek Audio)', hear: [] }, { label: 'Microphone (SSL 2 USB Audio Device)', hear: [] }]).i === 2)
for (const [t, want] of [['no, the other one', 'other'], ['that\'s the wrong one', 'other'], ['go back', 'back'], ['skip the setup', 'quit'], ['next', 'skip'], ['yeah go on', ''], ['not now', '']]) check(`"${t}" asks the setup for ${want || 'nothing'}`, H.intent(t) === want, H.intent(t))
const names = ['Spotify', 'Steam', 'Discord', 'Hollow Knight', 'Google Chrome', 'Blender']
for (const [t, want] of [['tiffani open spotify', 'Tiffany open spotify'], ['tiff any open Steam', 'Tiffany open Steam'], ['Tiffany OpenStem.', 'Tiffany Open Steam.'], ['Tiffany open spot if i', 'Tiffany open Spotify'], ['Tiffany, play Hollow Night', 'Tiffany, play Hollow Knight'], ['Tiffany opened Discord.', 'Tiffany open Discord.'],
  ['Tiffany how loud is it in here', 'Tiffany how loud is it in here'], ['Tiffany open the stream', 'Tiffany open the stream'], ['I closed the window', 'I closed the window'], ['what did Claude say about the build', 'what did Claude say about the build']])
  check(`"${t}" is put right as "${want}"`, H.mend(t, names) === want, H.mend(t, names))

// ---- 1b. words that sound alike, any answer, and picking while you still talk
for (const [id, said, want, rec] of [['chats-effort', 'hi', 'High'], ['chats-effort', 'Hi.', 'High'], ['chats-pacemax', 'hi', 'High'], ['look-speed', 'fool', 'Full'], ['look-gfx', 'lite', 'Light'], ['hello-mic', 'tab', 'Just tap'], ['hello-mic', 'mike', 'Use my mic'],
  ['look-speed', 'yes', 'Balanced'], ['look-speed', 'yeah go on', '120', 2], ['apps-search', 'sure', 'Brave Search'], ['look-oled', 'yep', 'OLED black'], ['hello-voice', 'sounds good', 'Install my voice'], ['connect-spotify', 'nah', 'Later'], ['connect-phone', 'no', 'Keep it off'],
  ['look-gfx', 'you choose', 'Auto', 0], ['chats-mode', 'whatever you think', 'Asks before changes'], ['look-speed', 'the recommended one', 'Saver', 3], ['apps-links', 'up to you', 'Tiffany browser', 1], ['chats-effort', 'the last one', 'Max'], ['apps-search', 'second one', 'Google'], ['chats-effort', 'the first', 'Default']]) {
  const C = ST[id].choices, x = H.understand(said, C, { rec }); check(`"${said}" on ${id}${rec !== undefined ? ' (recommended ' + C[rec].label + ')' : ''} picks ${want}`, x.i >= 0 && C[x.i].label === want, JSON.stringify(x)) }
{ const x = H.understand('nope', ST['chats-effort'].choices); check('a plain no where there is no "no" answer skips the step', x.skip === true && x.i === -1, JSON.stringify(x)) }
check('"the second part of the video" behind you is not "the second one"', H.understand('the second part of the video', ST['look-speed'].choices).i === -1)
/* the setup's early picking, given partials as they would come (times in ms): [step, [[ms, partial], ...], answer it should pick, by when (ms)] */
for (const [id, seq, want, by] of [
  ['chats-effort', [[0, 'hi']], 'High', 0], ['hello-mic', [[0, 'yeah']], 'Use my mic', 0], ['look-gfx', [[0, 'lite']], 'Light', 0],
  ['hello-mic', [[0, 'use'], [150, 'use my'], [300, 'use my mic']], 'Use my mic', 300], ['look-speed', [[0, 'balanced is'], [150, 'balanced is fine']], 'Balanced', 150],
  ['hello-mic', [[0, 'not the'], [150, 'not the mic']], 'Just tap', 400], ['chats-effort', [[0, 'medium or'], [150, 'medium or high']], null, 0], ['hello-mic', [[0, 'use my mic actually']], null, 0],
  ['apps-search', [[0, 'I think google would be'], [150, 'I think google would be good']], 'Google', 150]]) {
  const P = H.picker(ST[id].choices); let got = null, at = null; seq.forEach(([ms, t], k) => { if (got !== null) return; let x = P.see(t, ms), when = ms; const next = seq[k + 1]?.[0] ?? 1e9; if (x?.wait != null && ms + x.wait < next) { when = ms + x.wait; x = P.see(t, when) } /* the setup looks again when told to */ if (x && x.i >= 0) { got = ST[id].choices[x.i].label; at = when } })
  check(`early: ${seq.map(x => '"' + x[1] + '"').join(' → ')} ${want ? 'picks ' + want + ' by ' + by + ' ms' : 'waits'}`, want ? got === want && at <= by : got === null, got + ' at ' + at) }
{ const P = H.picker(ST['hello-mic'].choices), a = P.see('yeah', 0), b = P.see('yeah no', 100), c = P.see('yeah no just tap', 200), d = c?.wait != null ? P.see('yeah no just tap', 200 + c.wait) : c; check('early: "yeah" then "yeah no just tap" changes the pick to Just tap within 250 ms', a?.i === 0 && !b && d?.i === 1, JSON.stringify([a?.i, b, d?.i])) }

// ---- 2. the download, from a server on this PC
const FAST = !!process.env.EAR_FAST, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ear-')), nap = ms => new Promise(r => setTimeout(r, ms))
const ARCH = process.env.EAR_ARCHIVE || path.join(os.tmpdir(), 'wsp', 'earm', 'dl', 'sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8.tar.bz2')
let MODELS = process.env.EAR_MODELS || ''
if (!FAST && fs.existsSync(ARCH)) {
  const { earService, MODEL } = await import('file:///' + path.join(APP, 'ear-models.mjs').replace(/\\/g, '/'))
  let hits = 0; const srv = http.createServer((q, s) => { hits++; const size = fs.statSync(ARCH).size, m = /bytes=(\d+)-/.exec(q.headers.range ?? ''); if (m) { const a = +m[1]; s.writeHead(206, { 'Content-Range': `bytes ${a}-${size - 1}/${size}`, 'Content-Length': size - a }); fs.createReadStream(ARCH, { start: a }).pipe(s) } else { s.writeHead(200, { 'Content-Length': size }); fs.createReadStream(ARCH).pipe(s) } })
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const data = path.join(tmp, 'data'), said = []
  const E = earService({ data, here: APP, say: m => said.push(m), base: `http://127.0.0.1:${srv.address().port}/m.tar.bz2` })
  E.act['ear.state'](); check('before: not installed, and its size is told', said.at(-1)?.installed === false && said.at(-1).size === MODEL.size)
  const t0 = Date.now(); E.act['ear.install'](); for (let i = 0; i < 600 && !(said.at(-1)?.installed || said.at(-1)?.doing?.step === 'error'); i++) await nap(100)
  const st = said.at(-1); check(`it downloads, unpacks and checks the model (${((Date.now() - t0) / 1000).toFixed(1)} s)`, st?.installed === true && !st.doing, JSON.stringify(st))
  check('progress was shown on the way', said.some(m => m.doing?.step === 'download' && m.progress > 0) && said.some(m => m.doing?.step === 'unpack'))
  check('only the four files it needs are kept', fs.readdirSync(path.join(data, 'ear-models', 'parakeet-110m')).sort().join() === 'decoder.int8.onnx,encoder.int8.onnx,joiner.int8.onnx,ok.json,tokens.txt' && !fs.existsSync(path.join(data, 'ear-models', 'parakeet-110m.tar.bz2')))
  E.act['ear.expect']({ phrases: ['Use my mic', 'Just tap', 42, null] }); E.names(['Spotify (Microsoft Store)', 'Steam']); const x = JSON.parse(fs.readFileSync(path.join(data, 'ear-models', 'expect.json'), 'utf8'))
  check('what to expect is written for the listener', x.phrases.join() === 'Use my mic,Just tap,42' && x.names.join() === 'Spotify,Steam' && x.until > Date.now(), JSON.stringify(x))
  srv.close(); if (!MODELS) MODELS = path.join(data, 'ear-models')
} else console.log('      (download skipped: ' + (FAST ? 'EAR_FAST' : 'no archive at ' + ARCH) + ')')

// ---- 3. sound
const venv = 'D:\\Workstation\\tools\\tts\\venv\\Scripts\\python.exe'
let CLIPS = process.env.EAR_CLIPS || path.join(os.tmpdir(), 'ear-clips')
if (!FAST && !fs.existsSync(path.join(CLIPS, 'am_michael-hide-it.wav')) && fs.existsSync(venv)) await new Promise(r => spawn(venv, ['-I', path.join(HERE, 'ear-voices.py'), CLIPS], { stdio: 'ignore' }).on('exit', r))
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const haveSound = !FAST && !process.env.EAR_SKIP_WER && fs.existsSync(path.join(EAR, 'model', 'encoder.onnx')) && P.voices.every(v => P.phrases.every(p => fs.existsSync(path.join(CLIPS, v + '-' + slug(p.text) + '.wav'))))
/* the listener, run as the window runs it (src/Voice.cs): locked in, reading only its folder and the models */
function listen(models, clips, native, before) {
  const args = ['--experimental-permission', '--no-warnings', '--allow-worker', ...(native ? ['--allow-addons'] : []), `--allow-fs-read=${EAR}\\*`, ...(models ? [`--allow-fs-read=${models}\\*`] : []), path.join(EAR, 'ear.js'), ...(models ? [models] : [])]
  const p = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, EAR_STATS: '1' } }); let buf = '', wait = null, by = 'quick'; const out = []
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(l) } catch { continue } if (m.t === 'better') by = m.on ? m.by : 'quick'; wait?.(m) } })
  const until = (t, ms) => new Promise(r => { const k = setTimeout(() => { wait = null; r(null) }, ms); wait = m => { if (m.t === t) { clearTimeout(k); wait = null; r(m) } } })
  return (async () => {
    if (!await until('ready', 20000)) return { out, by, broke: true }; if (models) await until('better', 30000)
    for (const [k, c] of clips.entries()) { before?.(k); p.stdin.write(fs.readFileSync(c).subarray(44)); p.stdin.write(Buffer.alloc(32000)); const m = await until('end', 8000); out.push(m) }
    p.stdin.end(); await new Promise(r => p.on('exit', r)); return { out, by }
  })()
}
const words = s => String(s ?? '').toLowerCase().replace(/[’']/g, '').replace(/\bmaximi[sz]e\b/g, 'maximize').replace(/\bcolou?r\b/g, 'color').replace(/\bset up\b/g, 'setup').replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean)
const edits = (a, b) => { let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q } return p[b.length] }
/* what the setup and the engine tell the listener to expect (as setup.js expect() and voice.mjs do): the step's answers, and the apps a desktop has */
const APPS = ['Spotify', 'Steam', 'Discord', 'Google Chrome', 'Blender', 'Godot', 'Brave', 'YouTube', 'Obsidian', 'Claude']
const hint = (models, p) => { const C = p.step ? ST[p.step].choices : []; fs.writeFileSync(path.join(models, 'expect.json'), JSON.stringify({ phrases: [...C.flatMap(c => [c.label, ...(c.hear ?? [])]), ...(C.length > 1 ? ['the first one', 'the second one'] : [])], names: APPS, until: Date.now() + 60e3 })) }
if (haveSound) {
  const runs = [['quick listener alone (as before)', '', false]]; if (MODELS && fs.existsSync(path.join(MODELS, 'parakeet-110m', 'ok.json'))) { runs.push(['with the careful listener (WebAssembly)', MODELS, false]); if (fs.existsSync(path.join(EAR, 'node_modules', 'sherpa-onnx-node'))) runs.push(['with the careful listener (native)', MODELS, true]) }
  else console.log('      (no model installed: only the quick listener is measured)')
  const table = []
  for (const [name, models, native] of runs) {
    const row = { name, wer: {}, ms: [], pick: [0, 0], pickOld: [0, 0], by: '' }; let E = 0, N = 0
    for (const v of P.voices) {
      const r = await listen(models, P.phrases.map(p => path.join(CLIPS, v + '-' + slug(p.text) + '.wav')), native, models ? k => hint(models, P.phrases[k]) : null); row.by = r.by; let e = 0, n = 0
      P.phrases.forEach((p, i) => { const m = r.out[i], ref = words(p.text), hyp = words(m?.text); e += edits(ref, hyp); n += ref.length; if (m?.ms != null) row.ms.push(m.ms)
        if (p.step) { const C = ST[p.step].choices, w = C.findIndex(c => c.label === p.pick); row.pick[1]++; row.pickOld[1]++; if (newPick(m?.text ?? '', C) === w) row.pick[0]++; else row.missed = [...(row.missed ?? []), v + ' "' + p.text + '" heard as "' + (m?.text ?? '') + '"']; if (oldPick(m?.text ?? '', C) === w) row.pickOld[0]++ }
        if (process.env.EAR_SHOW && words(m?.text).join(' ') !== ref.join(' ')) console.log(`      ${v} "${p.text}" → "${m?.text ?? ''}"`) })
      row.wer[v] = (100 * e / n).toFixed(1); E += e; N += n
    }
    row.all = (100 * E / N).toFixed(1); row.ms.sort((a, b) => a - b); table.push(row)
    console.log(`      ${name} [${row.by}]: WER ${row.all}% (${P.voices.map(v => v + ' ' + row.wer[v] + '%').join(', ')}); end of speech to final words 850 ms + ${row.ms[row.ms.length >> 1] ?? '?'} ms median, ${row.ms[Math.floor(row.ms.length * .9)] ?? '?'} ms p90; setup answers chosen right: ${row.pick[0]}/${row.pick[1]} (old matching ${row.pickOld[0]}/${row.pickOld[1]})` + (row.missed ? '. Missed: ' + row.missed.join(' | ') : ''))
  }
  check('the listener heard every clip', table.every(r => r.ms.length === P.voices.length * P.phrases.length), table.map(r => r.ms.length).join())
  if (table.length > 1) { check('the careful listener has a lower word error rate', table.slice(1).every(r => +r.all < +table[0].all)); check('its final words come within half a second of the pause', table.slice(1).every(r => r.ms[Math.floor(r.ms.length * .9)] < 500)); check('setup answers from speech are chosen right at least 14 times in 15', table.slice(1).every(r => r.pick[0] >= r.pick[1] * 14 / 15)) }
  /* the answers on screen steer it (native only: the WebAssembly build has no hotwords) */
  if (runs.some(r => r[2])) { const f = path.join(MODELS, 'expect.json'), keep = fs.existsSync(f) ? fs.readFileSync(f) : null; try {
    fs.writeFileSync(f, JSON.stringify({ phrases: ['connect all'], names: [], until: Date.now() + 60e3 })); const r = await listen(MODELS, [path.join(CLIPS, 'bf_emma-connect-all.wav')], true)
    check('an expected phrase is heard as it was meant ("connect all", not "connect old")', /connect all/i.test(r.out[0]?.text ?? ''), r.out[0]?.text) } finally { if (keep) fs.writeFileSync(f, keep); else fs.rmSync(f, { force: true }) } }
  { const r = await listen(path.join(tmp, 'nothing-here'), [path.join(CLIPS, 'af_heart-just-tap.wav')], false); check('with no model yet, the quick listener carries on alone', r.by === 'quick' && words(r.out[0]?.text).length > 0, JSON.stringify(r.out)) }
} else if (!FAST) console.log('      (sound skipped: no clips and no Kokoro venv, or no streaming model in app/ear/model)')
// ---- 4. a room that is never quiet: music, or a video talking, plays on through the reply and after it (tests/ear-voices.py music, talk). Fed in real time, as the
// microphone gives it, with the setup's own picking (early on partials, then the final words), timed from the end of the speech.
const BEDS = process.env.EAR_BEDS || path.join(os.tmpdir(), 'ear-beds')
if (!FAST && fs.existsSync(venv)) for (const m of ['music', 'talk']) if (!fs.existsSync(path.join(BEDS, m, 'index.json'))) await new Promise(r => spawn(venv, ['-I', path.join(HERE, 'ear-voices.py'), path.join(BEDS, m), m], { stdio: 'ignore' }).on('exit', r))
function live(models, dir, names, native) {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), args = ['--experimental-permission', '--no-warnings', '--allow-worker', ...(native ? ['--allow-addons'] : []), `--allow-fs-read=${EAR}\\*`, ...(models ? [`--allow-fs-read=${models}\\*`] : []), path.join(EAR, 'ear.js'), ...(models ? [models] : [])]
  const p = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'ignore'] }); let buf = '', on = null; p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { on?.(JSON.parse(l)) } catch {} } })
  return (async () => { await new Promise(r => { on = m => { if (m.t === 'ready') r() } }); if (models) await Promise.race([new Promise(r => { on = m => { if (m.t === 'better') r() } }), nap(20000)])
    const out = []; for (const [n, p0] of names) {
      if (models) hint(models, p0); const C = p0.step ? ST[p0.step].choices : [], P = H.picker(C), pcm = fs.readFileSync(path.join(dir, n)).subarray(44), s1 = idx[n][1], loop = pcm.subarray(pcm.length - 64000), t0 = Date.now(), el = () => (Date.now() - t0) / 1000 - s1
      const row = { n, p: p0, pick: null, pickAt: null, end: null, text: '' }; let wait = null
      const early = t => { clearTimeout(wait); if (!C.length) return; const x = P.see(t, Date.now()); if (!x) return; if (x.wait != null) { wait = setTimeout(() => early(t), x.wait + 5); return } if (row.pick !== x.i) { if (row.pickAt === null) row.pickAt = el(); row.pick = x.i } }
      on = m => { if (m.t === 'words') early(m.text); if (m.t === 'end' && row.end === null) { clearTimeout(wait); row.end = el(); row.text = m.text; if (C.length) { const x = H.understand(m.text, C); if (x.i >= 0 && x.i !== row.pick) { if (row.pickAt === null) row.pickAt = el(); row.pick = x.i } } } }
      for (let k = 0; ; ) { const at = k * 1280, ch = at < pcm.length ? pcm.subarray(at, at + 1280) : loop.subarray((at - pcm.length) % loop.length, (at - pcm.length) % loop.length + 1280); p.stdin.write(ch); k++; const due = t0 + k * 40 - Date.now(); if (due > 0) await nap(due); if (row.end !== null && el() > row.end + .2 || el() > 6) break }
      clearTimeout(wait); out.push(row); p.stdin.write(Buffer.alloc(64000)); await nap(1800) }
    p.stdin.end(); return out })()
}
const ms = x => x === null ? '>6 s' : Math.round(x * 1000) + ' ms', med = a => { const b = a.filter(x => x !== null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null }
if (!FAST && MODELS && fs.existsSync(path.join(MODELS, 'parakeet-110m', 'ok.json')) && fs.existsSync(path.join(BEDS, 'music', 'index.json'))) {
  const native = fs.existsSync(path.join(EAR, 'node_modules', 'sherpa-onnx-node'))
  for (const m of ['music', 'talk']) {
    const dir = path.join(BEDS, m), want = P.phrases.filter(p => p.step || p.kind === 'command').filter((p, i, a) => p.step || a.filter(x => x.kind === 'command').indexOf(p) < 6)
    const rows = (await Promise.all(P.voices.map(v => live(MODELS, dir, want.map(p => [v + '-' + slug(p.text) + '.wav', p]).filter(([n]) => fs.existsSync(path.join(dir, n))), native)))).flat()
    const setup = rows.filter(r => r.p.step), right = setup.filter(r => r.pick !== null && ST[r.p.step].choices[r.pick].label === r.p.pick), picks = setup.map(r => r.pickAt), ends = rows.map(r => r.end), worst = picks.some(x => x === null) ? null : Math.max(...picks)
    console.log(`      ${m} playing on [${native ? 'native' : 'wasm'}]: setup answers right ${right.length}/${setup.length}; end of speech to the pick ${ms(med(picks))} median, ${ms(worst)} worst; to the end of the phrase ${ms(med(ends))} median, ${ms(ends.some(x => x === null) ? null : Math.max(...ends))} worst` + (setup.length - right.length ? '. Wrong or none: ' + setup.filter(r => !right.includes(r)).map(r => r.n.replace('.wav', '') + ' heard "' + r.text + '"').join(' | ') : ''))
    if (m === 'music') { check('with music on: every phrase ends, within 1.4 s of the speech (1.2 s after the last new word, which comes up to 0.2 s after it)', ends.every(x => x !== null && x < 1.4), ends.map(ms).join(' ')); check('with music on: setup answers are picked in under 300 ms (median), 1.2 s at worst', med(picks) !== null && med(picks) < .3 && worst !== null && worst < 1.2); check('with music on: at least 14 in 15 setup answers right', right.length >= setup.length * 14 / 15) }
  }
} else if (!FAST) console.log('      (never-quiet rooms skipped: needs the model and the music/talk clips)')
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
