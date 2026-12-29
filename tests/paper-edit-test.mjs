// Paper edit (app/studio/paper.mjs inside app/studio/video.mjs): word times from the sound, the plan laid out on one timeline, agents' scenes drawn in headless Edge
// on the graphics card and tagged with who drew them, paper titles and captions in stills and exports, a tall 1080x1920 MP4. Then the real engine with the stand-in
// Claude (tests/fake-claude.mjs): a paper edit asked for in the studio runs its plan and two agents' scenes through the desktop's MCP door. No tokens are used.
//   node tests/paper-edit-test.mjs        (needs Microsoft Edge and tools\ffmpeg)
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { videoStudio, TOOLS } from '../app/studio/video.mjs'
import { wordTimes, chunks, cleanSvg, layout, scenePage } from '../app/studio/paper.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), FF = 'D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe', PROBE = FF.replace('ffmpeg.exe', 'ffprobe.exe')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 700))) }
const nap = ms => new Promise(r => setTimeout(r, ms))

/* a stand-in voice: each word a burst of tone as long as its syllables, a small gap between words and a long one after a comma or full stop, so the true times are known */
const said = new Map()
function fakeSynth(text) {
  const rate = 24000, ws = text.split(/\s+/).filter(Boolean), parts = [], truth = []; let t = 0
  const sil = s => { parts.push(new Float32Array(Math.round(s * rate))); t += s }
  sil(.12); for (const [i, w] of ws.entries()) { const d = .14 + .11 * Math.max(1, (w.match(/[aeiouy]+/gi) ?? []).length) + (i % 3) * .02; truth.push(t); const a = new Float32Array(Math.round(d * rate)); for (let k = 0; k < a.length; k++) a[k] = .3 * Math.sin(k * (.05 + (i % 5) * .01)) * Math.min(1, k / 200, (a.length - k) / 200); parts.push(a); t += d; sil(/[,.;:!?]$/.test(w) ? .26 : .03) }
  sil(.15); const pcm = new Float32Array(parts.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of parts) { pcm.set(x, i); i += x.length } said.set(text, truth); return { pcm, rate, truth, words: ws }
}

// ---- 1. the small parts
{ let worst = 0, sum = 0, n = 0
  for (const s of ['In nineteen oh seven, a ball of iron and wood dropped for the first time.', 'Fireworks were banned, so the city needed something new to mark midnight.', 'It weighs nearly twelve thousand pounds, and thousands of lights cover it today.']) {
    const f = fakeSynth(s), w = wordTimes(f.words, f.pcm, f.rate); for (const [i, x] of w.entries()) { const e = Math.abs(x.t - f.truth[i]); worst = Math.max(worst, e); sum += e; n++ } }
  check(`word times follow the sound (mean error ${(sum / n * 1000).toFixed(0)} ms, worst ${(worst * 1000).toFixed(0)} ms)`, sum / n < .06 && worst < .15, `${sum / n} ${worst}`) }
{ const ws = 'In nineteen oh seven, a ball began to fall from the tower.'.split(' ').map((w, i) => ({ w, t: i })), c = chunks(ws)
  check('captions come a few words at a time, broken after a comma', c[0].join() === '0,1,2,3' && c.every(x => x.length <= 4) && c.flat().length === ws.length, JSON.stringify(c)) }
{ const s = cleanSvg('<rect onload="x()" width="9"/><script>alert(1)</script><image href="http://x/y.png"/><a href="https://e.com"><circle r="3"/></a><use href="#k"/><foreignObject><div>hi</div></foreignObject>')
  check('agent SVG is cleaned: no scripts, handlers, pictures, links or foreign objects', !/script|onload|image|https?:|foreignObject|<a\b/i.test(s) && /<rect/.test(s) && /<circle/.test(s) && /href="#k"/.test(s), s) }
{ const t = layout(1080, 1920), w = layout(1920, 1080)
  check('tall frame: title above, stage in the middle, captions below', t.title.top + t.title.h <= t.sy + 10 && t.sy + t.S <= t.cap.top && t.S > 900 && w.sy + w.S <= w.cap.top + 40, JSON.stringify({ t, w })) }
{ const p = scenePage({ W: 1080, H: 1920, layers: [{ svg: '<circle r="5"/></script><script>bad()</script>' }], len: 2 })
  check('a scene page has one policy and no way out of its script', (p.match(/Content-Security-Policy/g) ?? []).length === 1 && !/<\/script><script>bad/.test(p) && /script-src 'nonce-/.test(p)) }
check('the paper tools are declared with the video ones', ['video_paper_plan', 'video_paper_scene'].every(n => TOOLS.some(t => t.function.name === n)) && TOOLS.every(t => t.function.name.startsWith('video_')))

// ---- 2. a whole paper edit through the AI's tools, with the stand-in voice
const DATA = path.join(os.tmpdir(), 'paper-edit-test'); fs.rmSync(DATA, { recursive: true, force: true })
const msgs = [], kids = new Set(), s = videoStudio({ data: DATA, say: m => msgs.push(m), toast: t => msgs.push({ t: 'toast', text: t }), track: p => { kids.add(p); return p }, pace: 20, synth: async t => fakeSynth(t) })
const call = async (n, q = {}) => { const r = await s.call(n, q); if (r.bad) console.log('  (bad)', n, r.text.slice(0, 200)); return r }
const before = JSON.parse((await call('video_state')).text)
await call('video_edit', { ops: [{ op: 'title', text: 'An older edit', at: 0, len: 2 }, { op: 'name', name: 'Older edit' }] })
const BEATS = [
  { say: 'In nineteen oh seven, a ball dropped in Times Square for the first time.', title: 'The ball', key: 'ball', scene: 'a tall tower with a glowing ball on top' },
  { say: 'Fireworks had been banned, so the city needed a new way to mark midnight.', title: 'Fireworks banned', key: 'banned', scene: 'fireworks crossed out over a crowd' },
  { say: 'Today it is covered in thousands of lights.', title: 'Lights', key: 'lights', scene: 'a sparkling ball over a crowd' },
]
let t0 = Date.now(), r = await call('video_paper_plan', { topic: 'the Times Square ball drop', agents: 2, beats: BEATS })
const planSecs = (Date.now() - t0) / 1000
check(`the plan records the narration and lays out the beats (${planSecs.toFixed(1)}s)`, !r.bad && /3 beats/.test(r.text) && /Brief for Agent 1/.test(r.text) && /Brief for Agent 2/.test(r.text) && /ONE message with 2 Agent tool calls/.test(r.text), r.text.slice(0, 400))
check('each agent brief names its beats and its agent number', /agent: 1[\s\S]*Beat 1[\s\S]*Beat 3[\s\S]*Brief for Agent 2[\s\S]*agent: 2[\s\S]*Beat 2/.test(r.text), r.text.slice(-900))
let st = JSON.parse((await call('video_state')).text)
check('a new tall project 1080x1920 (the older edit is kept)', st.size.startsWith('1080x1920') && st.paper?.beats.length === 3 && fs.readdirSync(path.join(DATA, 'studio', 'video')).some(f => /^Older edit-.*\.json$/.test(f)), st.size)
const B = st.paper.beats
check('the beats follow one another, each as long as its narration', B[0].at === 0 && Math.abs(B[1].at - B[0].len) < .002 && Math.abs(B[2].at - (B[1].at + B[1].len)) < .002 && B.every(b => b.len > 2), JSON.stringify(B))
check('the narration, a title and a caption for each beat, all by Tiffany', st.clips.filter(c => c.track === 'audio' && c.by === 'Tiffany').length === 3 && st.clips.filter(c => c.track === 'title' && c.by === 'Tiffany').length === 6, JSON.stringify(st.clips))
check('nothing drawn yet: every beat is missing', st.paper.missing.join() === '1,2,3')
const P0 = s.state(), cap = P0.clips.find(c => c.look === 'paper-caption' && c.beat === 1), tit = P0.clips.find(c => c.look === 'paper-title' && c.beat === 2)
check('the caption knows when each word is said', cap.words.length === BEATS[0].say.split(' ').length && cap.words.every((w, i) => i === 0 || w.t > cap.words[i - 1].t) && cap.art.seq.length === cap.words.length && cap.art.seq.every(x => fs.existsSync(x.p)), JSON.stringify(cap.words.slice(0, 4)))
check('titles over captions on the title track (two rows)', tit.row === 0 && cap.row === 1 && tit.art.seq.length === 1 && fs.statSync(tit.art.seq[0].p).size > 2000)
check('the screen saw the team: Tiffany and two agents waiting', (() => { const m = msgs.filter(x => x.t === 'studio.video.state').at(-1)?.p; return m?.paper?.crew.map(c => c.n).join() === '0,1,2' })())

// two agents at once, as Claude's Agent tool would run them
const tower = [{ svg: '<rect x="-150" y="700" width="1300" height="400" fill="#1b2a4a"/>', enter: 'rise' }, { svg: '<path d="M430 200 L570 200 L590 980 L410 980 Z" fill="#e9e2d0"/>' + Array.from({ length: 10 }, (_, i) => `<rect x="450" y="${250 + i * 70}" width="34" height="38" fill="#9aa3ad"/><rect x="516" y="${250 + i * 70}" width="34" height="38" fill="#9aa3ad"/>`).join(''), enter: 'drop', at: .2 }, { svg: '<circle cx="500" cy="150" r="80" fill="#f7c948"/>', enter: 'pop', at: .6, move: { y: 40 }, depth: 3 }]
const fireworks = [{ svg: Array.from({ length: 12 }, (_, i) => `<rect x="495" y="160" width="10" height="120" fill="#ee7b5b" transform="rotate(${i * 30} 500 300)"/>`).join(''), enter: 'pop', loop: 'pulse' }, { svg: '<path d="M300 200 L700 600 M700 200 L300 600" stroke="#d94f3d" stroke-width="40"/>', enter: 'drop', at: .5 }, { svg: Array.from({ length: 9 }, (_, i) => `<circle cx="${80 + i * 105}" cy="900" r="48" fill="#3d5a80"/>`).join(''), enter: 'rise', at: .1 }]
t0 = Date.now(); const [r1, r2] = await Promise.all([call('video_paper_scene', { beat: 1, agent: 1, what: 'the tower', layers: tower }), call('video_paper_scene', { beat: 2, agent: 2, what: 'the fireworks', layers: JSON.stringify(fireworks) /* MCP clients sometimes send a list as text */ })])
const two = (Date.now() - t0) / 1000
check(`two agents draw at the same time (${two.toFixed(1)}s for both)`, !r1.bad && !r2.bad && two < 60, r1.text + r2.text)
check('progress said who is drawing what', msgs.some(m => m.t === 'studio.video.ai' && m.text === 'Agent 2 is drawing the fireworks…') && msgs.some(m => m.t === 'studio.video.ai' && m.text === 'Agent 1 is drawing the tower…'))
const still = JSON.parse(r1.text.split(' The still')[0]).still
check('each scene answers with a half-size still to check', still && fs.existsSync(still) && /PNG/.test(fs.readFileSync(still).subarray(0, 8).toString()))
r = await call('video_paper_scene', { beat: 9, agent: 1, layers: tower }); check('a beat that is not there is refused', r.bad && /no beat 9/.test(r.text))
r = await call('video_paper_scene', { beat: 3, agent: 1, layers: [{ svg: '' }] }); check('a scene with nothing drawn is refused and the beat stays missing', r.bad && JSON.parse((await call('video_state')).text).paper.missing.join() === '3', r.text)
r = await call('video_paper_scene', { beat: 3, agent: 1, what: 'the lights', layers: tower }); check('the last beat drawn', !r.bad && /"beats_left":\[\]/.test(r.text), r.text)
r = await call('video_paper_scene', { beat: 1, agent: 2, what: 'the tower again', layers: tower }); st = JSON.parse((await call('video_state')).text)
const vids = st.clips.filter(c => c.track === 'video')
check('drawing a beat again replaces it, tagged with who drew it last', vids.length === 3 && vids.find(c => c.beat === 1)?.by === 'Agent 2' && vids.find(c => c.beat === 2)?.by === 'Agent 2' && vids.find(c => c.beat === 3)?.by === 'Agent 1', JSON.stringify(vids))
check('each scene sits exactly in its beat', vids.every(c => { const b = st.paper.beats.find(x => x.beat === c.beat); return Math.abs(c.at - b.at) < .002 && Math.abs(c.len - b.len) < .002 }) && st.paper.missing.length === 0)
const pr0 = JSON.parse(execFileSync(PROBE, ['-v', 'error', '-print_format', 'json', '-show_streams', s.state().media.find(m => /beat-1-/.test(m.name)).path]).toString()).streams[0]
check('a scene clip is 1080x1920 H.264 at 12 poses a second', pr0.codec_name === 'h264' && pr0.width === 1080 && pr0.height === 1920 && pr0.r_frame_rate === '12/1', JSON.stringify(pr0).slice(0, 200))
check('the crew is all done', s.state().paper.crew.every(m => m.state === 'ok'), JSON.stringify(s.state().paper.crew))

// the person edits: a paper title's words, and a caption's words (same count keeps the times)
const tid = s.state().clips.find(c => c.look === 'paper-title' && c.beat === 2).id, oldArt = s.state().clips.find(c => c.id === tid).art.seq[0].p
await s.act['studio.video.edit']({ ops: [{ op: 'title', id: tid, text: 'Fireworks forbidden', key: 'forbidden' }] }); await nap(100)
check('changing a paper title draws it again', s.state().clips.find(c => c.id === tid).art.seq[0].p !== oldArt && s.state().clips.find(c => c.id === tid).key === 'forbidden')
const cid = s.state().clips.find(c => c.look === 'paper-caption' && c.beat === 3).id, ow = s.state().clips.find(c => c.id === cid).words
await s.act['studio.video.edit']({ ops: [{ op: 'title', id: cid, text: ow.map((w, i) => i === 1 ? 'IS' : w.w).join(' ') }] }); await nap(100)
const nw = s.state().clips.find(c => c.id === cid).words
check('changing a caption word keeps the times she said them', nw[1].w === 'IS' && nw.every((w, i) => w.t === ow[i].t))

// a still of the middle of beat 2: the yellow strip of the title is in it, and a yellow word in the caption
const b2 = s.state().paper.beats[1]; r = await call('video_preview_frame', { t: b2.at + b2.len * .6 }); const png = /is (.+\.png)/.exec(r.text)?.[1]
const yellow = (y, h) => { const raw = execFileSync(FF, ['-v', 'error', '-i', png, '-vf', `crop=1080:${h}:0:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64e6 }); let n = 0; for (let i = 0; i < raw.length; i += 3) if (raw[i] > 200 && raw[i + 1] > 150 && raw[i + 2] < 110) n++; return n }
const L = layout(1080, 1920), ty = yellow(L.title.top, L.title.h), cy = yellow(L.cap.top - 20, L.cap.h + 40), my = yellow(L.sy + 200, 300)
check(`the still has the yellow strip in the title (${ty} px) and the word being said in yellow (${cy} px)`, ty > 3000 && cy > 300, `${ty} ${cy} ${my}`)
const lit = (() => { const raw = execFileSync(FF, ['-v', 'error', '-i', png, '-vf', `crop=1080:${L.S}:0:${L.sy}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64e6 }); let n = 0; for (let i = 0; i < raw.length; i += 3) if (raw[i] + raw[i + 1] + raw[i + 2] > 60) n++; return n / (raw.length / 3) })()
check(`the still shows the paper scene, not black (${Math.round(lit * 100)}% lit)`, lit > .8, lit)
fs.copyFileSync(png, path.join(os.tmpdir(), 'paper-test-frame.png'))

// export: tall MP4 with the narration; the quick preview started by the last scene is waited for, not refused
t0 = Date.now(); const out = path.join(os.tmpdir(), 'paper-edit-out', 'paper-test.mp4'); r = await call('video_export', { path: out, preset: '1080p' }); const exp = (Date.now() - t0) / 1000
check(`export finished (${exp.toFixed(1)}s), after the preview`, !r.bad && fs.existsSync(out) && msgs.some(m => m.t === 'studio.video.progress' && m.kind === 'proxy' && m.done && !m.err), r.text)
const pj = JSON.parse(execFileSync(PROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', out]).toString()), v = pj.streams.find(x => x.codec_type === 'video'), au = pj.streams.find(x => x.codec_type === 'audio')
check('the MP4 is 1080x1920 H.264 with sound, as long as the edit', v.codec_name === 'h264' && v.width === 1080 && v.height === 1920 && au && Math.abs(+pj.format.duration - st.total) < .25, `${v.width}x${v.height} ${pj.format.duration} vs ${st.total}`)
const vol = (() => { const p = spawn(FF, ['-hide_banner', '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-']); let e = ''; p.stderr.on('data', d => { e += d }); return new Promise(r => p.on('close', () => r(+(/mean_volume: (-?[\d.]+)/.exec(e)?.[1] ?? -99)))) })()
check(`the narration is in it (mean ${await vol} dB)`, await vol > -40)
execFileSync(FF, ['-v', 'error', '-i', out, '-f', 'null', '-']); check('it decodes end to end without errors', true)

// wide works too
r = await call('video_paper_plan', { topic: 'wide test', shape: 'wide', agents: 1, beats: BEATS }); check('a wide paper edit is 1920x1080', !r.bad && s.state().w === 1920 && s.state().h === 1080 && /ONE message with 1 Agent tool call/.test(r.text), r.text.slice(0, 200))
r = await call('video_paper_plan', { topic: 'x', beats: BEATS.slice(0, 2) }); check('fewer than 3 beats is refused', r.bad && /3 to 12 beats/.test(r.text))
s.close(); for (const p of kids) if (p.exitCode === null) try { p.kill() } catch {}

// ---- 3. the real engine and the stand-in Claude: a paper edit asked for in Video, through the MCP door, with the agents' steps in the studio's panel
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'pet-'))), at = (...p) => path.join(tmp, ...p), data = at('data')
for (const d of [data, at('home', 'Desktop'), at('home', '.claude', 'projects'), at('pf'), at('pd')]) fs.mkdirSync(d, { recursive: true })
fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 2, phone: false, buying: false, updateCheck: false, mode: 'acceptEdits', effort: 'high' }))
const env = { ...process.env, WORKSTATION_DATA: data, WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'fake-claude.mjs'), WORKSTATION_IDLE_MS: '1500', WORKSTATION_BRAIN: at('brain'), APPDATA: tmp, USERPROFILE: at('home'), ProgramFiles: at('pf'), ProgramW6432: at('pf'), 'ProgramFiles(x86)': at('pf'), ProgramData: at('pd') }
const E = spawn(process.execPath, [path.join(HERE, '../app/engine.mjs')], { env, stdio: ['pipe', 'pipe', 'pipe'] }), ears = new Set(), log = []; let errs = ''
E.stderr.on('data', d => { errs += d }); readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.t !== 'snap' && m.t !== 'tok') log.push(m); for (const f of ears) f(m) })
const tell = o => E.stdin.write(JSON.stringify(o) + '\n'), wait = (f, what, ms = 20000) => new Promise((ok, no) => { const t = setTimeout(() => { ears.delete(h); no(Error('waited for ' + what)) }, ms), h = m => { if (f(m)) { clearTimeout(t); ears.delete(h); ok(m) } }; ears.add(h) })
try {
  const hi = wait(m => m.t === 'engine', 'hello'); tell({ t: 'hello' }); await hi
  const got = [], h = m => { if (m.t === 'studio.reply' && m.app === 'video') got.push(m) }; ears.add(h)
  const done = wait(m => m.t === 'studio.reply' && m.app === 'video' && m.done, 'the paper edit', 240000); t0 = Date.now(); tell({ t: 'studio.ask', app: 'video', text: 'Make a paper edit about the test tower: tall 9:16, with 2 drawing agents. Start with video_paper_plan.' }); await done; ears.delete(h)
  const last = got.at(-1), labels = last.steps.map(x => x.label + ':' + x.state)
  check(`asked in Video, the paper edit runs to the end (${((Date.now() - t0) / 1000).toFixed(1)}s)`, /Paper edit ready/.test(last.text), last.text.slice(0, 300))
  check('its steps: the plan, the two agents, and each agent drawing', labels.includes('Writing and recording the paper edit:ok') && labels.some(l => /^Agent 1 draws the tower/.test(l)) && labels.some(l => /^Agent 2 draws the ball:ok/.test(l)) && labels.includes('Agent 1 draws the crowd:ok'), labels.join(' | ') + ' || ' + last.text.slice(0, 500))
  const vs = log.filter(m => m.t === 'studio.video.state').at(-1)?.p
  check('the timeline has every beat drawn, tagged by agent', vs?.paper?.beats.every(b => b.state === 'done') && new Set(vs.clips.filter(c => c.track === 'video').map(c => c.by)).size === 2 && vs.w === 1080, JSON.stringify(vs?.paper))
  check('the engine said nothing went wrong', !/TypeError|ReferenceError|studio\.video|paper/i.test(errs), errs.slice(-600))
} catch (x) { check('engine: ' + x.message, false, JSON.stringify(log.slice(-4)).slice(0, 600)) }
await new Promise(r => { E.once('exit', r); E.stdin.end(); setTimeout(r, 8000) }); fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
