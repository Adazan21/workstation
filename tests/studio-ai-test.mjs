// The studio AI (app/studio/ai.mjs) inside the real engine with a stand-in Claude: one conversation per studio, made once and kept;
// answers stream as studio.reply with steps and words; studio.open-chat shows it; the engine starting over keeps the same conversation.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ENGINE = process.env.ENGINE || path.join(HERE, '../app/engine.mjs')
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'sai-'))), at = (...p) => path.join(tmp, ...p), data = at('data')
for (const d of [data, at('home', 'Desktop'), at('home', '.claude', 'projects'), at('pf'), at('pd')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: at('brain'), APPDATA: tmp, USERPROFILE: at('home'), ProgramFiles: at('pf'), ProgramW6432: at('pf'), 'ProgramFiles(x86)': at('pf'), ProgramData: at('pd') }
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 700))) }
const nap = ms => new Promise(r => setTimeout(r, ms))
function engine() {
  const E = spawn(process.execPath, [ENGINE], { env, stdio: ['pipe', 'pipe', 'pipe'] }), ears = new Set(), log = []; let errs = ''
  E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { const m = JSON.parse(l); if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
  const tell = o => E.stdin.write(JSON.stringify(o) + '\n')
  const wait = (f, what, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
  const ask = async (app, text) => { const got = [], h = m => { if (m.t === 'studio.reply' && m.app === app) got.push(m) }; ears.add(h); const done = wait(m => m.t === 'studio.reply' && m.app === app && m.done, 'the answer to ' + text); tell({ t: 'studio.ask', app, text }); await done; ears.delete(h); return got }
  return { E, ears, log, tell, wait, ask, errs: () => errs, stop: () => new Promise(r => { E.once('exit', r); E.stdin.end() }) }
}
const ai = () => JSON.parse(fs.readFileSync(path.join(data, 'studio', 'ai.json'), 'utf8'))
let e = engine()
try {
  const hello = e.wait(m => m.t === 'engine', 'hello'); e.tell({ t: 'hello' }); await hello
  // 1. the first question makes Photo's conversation, in data\studio\photo, with your mode and effort
  const metas = new Set(), mh = m => { if (m.t === 'chat.meta') metas.add(m.chat.id) }; e.ears.add(mh)
  const r1 = await e.ask('photo', 'Make it warmer'), last = r1.at(-1), id = ai().photo
  check('an answer streams in several updates', r1.length >= 3, r1.length)
  check('the words come in as they are written', r1.some(m => !m.done && /^Warming/.test(m.text) && m.text.length < 'Warming it up now.'.length + 1) && r1.some(m => !m.done && m.text === 'Warming it up now.'), JSON.stringify(r1.map(m => m.text)))
  check('the last update has the whole reply', /Warming it up now\.[\s\S]*Done: Make it warmer/.test(last.text), last.text)
  const labels = last.steps.map(s => s.label + ':' + s.state).join(' | ')
  check('steps: the built-in tool, then the studio tools by what they said', /^Reading notes\.txt:ok \| Checking the timeline:ok \| Showing a file:bad$/.test(labels), labels)
  check('a step is shown running before it ends', r1.some(m => m.steps.some(s => s.state === 'run')), JSON.stringify(r1.map(m => m.steps)))
  check('the conversation is remembered in data\\studio\\ai.json', typeof id === 'string' && last.chat === id, JSON.stringify(ai()))
  const meta = [...e.log].reverse().find(m => m.t === 'chat.meta' && m.chat.id === id)?.chat
  check('it works in data\\studio\\photo, with your mode and effort', meta && path.resolve(meta.cwd) === path.resolve(data, 'studio', 'photo') && meta.mode === 'acceptEdits' && meta.effort === 'high' && meta.title === 'Tiffany in Photo', JSON.stringify(meta))
  // 2. how it was started: the brief rides on its system prompt; the effort goes to Claude
  const r2 = await e.ask('photo', 'how were you started'), how = JSON.parse(r2.at(-1).text)
  const sys = how.args[how.args.indexOf('--append-system-prompt') + 1]
  check('the brief is on its system prompt', /You are Tiffany, working inside Photo while the person watches\. Do the work live with the photo_\* tools, look at your result with the snapshot tool \(photo_snapshot\), and keep replies short\./.test(sys), sys.slice(-400))
  check('the effort and mode reach Claude', how.args.includes('--effort') && how.args[how.args.indexOf('--effort') + 1] === 'high' && how.args[how.args.indexOf('--permission-mode') + 1] === 'acceptEdits', how.args.join(' '))
  check('the second question went to the same conversation', ai().photo === id && r2.at(-1).chat === id && [...metas].filter(x => x !== id).length === 0, JSON.stringify([...metas]))
  // 3. Video has its own
  const r3 = await e.ask('video', 'Cut the pauses'), vid = ai().video
  check('Video gets a conversation of its own', vid && vid !== id && r3.at(-1).chat === vid && /Done: Cut the pauses/.test(r3.at(-1).text), JSON.stringify(ai()))
  const vm = [...e.log].reverse().find(m => m.t === 'chat.meta' && m.chat.id === vid)?.chat
  check('in data\\studio\\video', vm && path.resolve(vm.cwd) === path.resolve(data, 'studio', 'video'), vm?.cwd)
  // 4. open as chat: the full conversation goes to the chat view
  const all = e.wait(m => m.t === 'chat.all' && m.chat.id === id, 'chat.all'), show = e.wait(m => m.t === 'chat.show' && m.id === id, 'chat.show'); e.tell({ t: 'studio.open-chat', app: 'photo' })
  const a = await all; await show; check('open-chat shows that conversation in the chat view', a.items.filter(i => i.k === 'user').map(i => i.text).join('|') === 'Make it warmer|how were you started', JSON.stringify(a.items.map(i => i.k)))
  const t = e.wait(m => m.t === 'toast', 'a toast'); e.tell({ t: 'studio.open-chat', app: 'godot' }); check('open-chat before any question says so', /Ask Tiffany something in Workstation Engine first/.test((await t).text))
  // 5. recall: what the panel shows when it opens again
  const p = e.wait(m => m.t === 'studio.past' && m.app === 'photo', 'studio.past'); e.tell({ t: 'studio.recall', app: 'photo' }); const past = await p
  check('recall gives the last things said', past.items.map(i => i.who).join() === 'you,ai,ai,you,ai' && past.chat === id, JSON.stringify(past))
  // 6. nothing to say, no such studio
  const r4 = await e.ask('paint', 'hello'); check('an unknown studio answers at once and starts nothing', r4.length === 1 && r4[0].done && !ai().paint, JSON.stringify(r4))
  // 7. the engine starts over: the same conversation carries on, resumed
  await nap(300); await e.stop(); e = engine(); const h2 = e.wait(m => m.t === 'engine', 'hello'); e.tell({ t: 'hello' }); const h = await h2
  check('after a restart the studio chat is still in the list', h.chats.some(c => c.id === id && c.title === 'Tiffany in Photo'))
  const r5 = await e.ask('photo', 'Add a title'); check('and the next question carries on in it, resumed', ai().photo === id && r5.at(-1).chat === id && /\(resumed\)/.test(r5.at(-1).text), r5.at(-1).text)
  // 8. a deleted conversation: the next question starts a new one
  e.tell({ t: 'chat.forget', id }); await nap(300); const r6 = await e.ask('photo', 'Remove the background'); check('after deleting it a new one is made', ai().photo && ai().photo !== id && r6.at(-1).chat === ai().photo, JSON.stringify(ai()))
  // 9. you close the app: she stops at once, finished or not, and what she still had on the way may not open it again; asked again, she picks up her last project
  const going = e.ask('video', 'keep going after close'); await e.wait(m => m.t === 'studio.reply' && m.app === 'video' && m.steps?.some(s => s.label === 'First look'), 'her first step')
  e.tell({ t: 'studio.stop', app: 'video', closed: true }); const r9 = await going
  check('closing the app ends her answer at once', /Stopped: you closed Video/.test(r9.at(-1).text), r9.at(-1).text)
  const late = await e.wait(m => m.t === 'chat.item' && m.id === ai().video && m.item.k === 'text' && /^after close:/.test(m.item.text), 'her late step', 8000).catch(() => null)
  check('a step still on the way after closing is refused', /closed Video\. Stop now: do not open it again/.test(late?.item.text ?? ''), late?.item.text)
  const r10 = await e.ask('video', 'say back'); const said = r10.at(-1).text
  check('asked again, she is told her last project to open again', /Last time you were working on/.test(said) && said.includes(path.join(data, 'studio', 'video')), said.slice(0, 300))
  const r11 = await e.ask('godot', 'how were you started'), how11 = r11.at(-1).text
  check('inside apps none of the home-screen rules apply: kept, own model and effort, no hand-off brief', !how11.includes('--no-session-persistence') && !how11.includes('one-off task') && !how11.includes('start_project') && !/"--effort","low"/.test(how11) && /"--effort","high"/.test(how11), how11.slice(0, 400))
  check('the engine said nothing went wrong', !/studio ai|tap |TypeError|ReferenceError/.test(e.errs()), e.errs().slice(-600))
} catch (x) { check('test: ' + x.message, false, JSON.stringify(e.log.slice(-6))) }
await e.stop().catch(() => {}); fs.rmSync(tmp, { recursive: true, force: true }); console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
