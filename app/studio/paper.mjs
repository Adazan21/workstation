// Paper edit: a cut-paper history video, made by a small team of Claude agents on the video studio's one timeline (studio/video.mjs keeps the timeline and the tools).
// This is the look and the making. Each scene is flat paper shapes an agent drew as SVG; here every layer gets paper grain, a slightly torn edge and a soft shadow,
// moves at 12 poses a second like stop-motion, and is drawn frame by frame in a hidden headless Edge (on the graphics card), then made a short clip by ffmpeg.
// Titles (big condensed words, one key word on a yellow paper strip) and captions (the word being said in yellow) are see-through pictures for the title track.
// The narration is Tiffany's voice (Kokoro); each word's time is worked out from the sound itself (its pauses and the length of each word), so the caption follows her.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { spoken } from '../tts.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const nap = ms => new Promise(r => setTimeout(r, ms))
const r3 = n => Math.round(n * 1000) / 1000
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const num = (v, d) => Number.isFinite(+v) && v !== null && v !== '' ? +v : d
const short = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const FPS = 12 /* poses a second: the stop-motion feel */
export const COLOURS = ['#ffd166', '#ff7a90', '#5ee0c1', '#8fa8ff', '#ffa95e'] /* the plan (Tiffany), then agents 1 to 4: the tags on the timeline */
export const who = n => n ? 'Agent ' + n : 'Tiffany'
const EDGE = () => [process.env.WORKSTATION_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => f && fs.existsSync(f))
const TOOLS_DIR = [path.join(HERE, '..', '..', 'tools'), 'D:\\Workstation\\tools'].find(d => fs.existsSync(path.join(d, 'tts', 'model', 'kokoro-v1.0.onnx'))) /* tools\ is not in git: a worktree uses the live copy's */

const T = (name, description, properties, required) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } })
export const TOOLS = [
  T('video_paper_plan', "Starts a paper edit: a 30 to 60 second cut-paper history video (dark navy, flat paper cut-outs that jitter like stop-motion, big condensed titles with one key word on a yellow paper strip, captions that follow Tiffany's narration) made on the studio's one timeline while the person watches, by you and a small team of drawing agents. Before calling it, research the topic (WebSearch and WebFetch if you have them): every fact and date must be true; leave out anything you cannot check and never invent a date or a number. Then give 6 to 10 beats in order (3 to 5 for a short one). It starts a new project (their last one is kept), records the narration, lays out the titles and captions, and answers with exactly what to do next: start the drawing agents.", {
    topic: { type: 'string', description: 'What it is about, as the person said it' },
    name: { type: 'string', description: 'A short project name' },
    shape: { type: 'string', enum: ['vertical', 'wide'], description: 'vertical 1080x1920 (default, for phones) or wide 1920x1080' },
    agents: { type: 'number', description: 'How many drawing agents, 1 to 4 (default 3)' },
    beats: { type: 'array', description: 'The script, in order', items: { type: 'object', properties: {
      say: { type: 'string', description: 'The narration for this beat: one or two short spoken sentences, 8 to 25 words, plain words (numbers as the person would say them are fine)' },
      title: { type: 'string', description: 'The big title on screen, 1 to 4 words, e.g. "THE BALL" or "FIREWORKS BANNED"' },
      key: { type: 'string', description: 'The one word of the title that goes on the yellow strip' },
      scene: { type: 'string', description: 'One line: what the paper picture shows' } }, required: ['say', 'title', 'scene'] } },
  }, ['topic', 'beats']),
  T('video_paper_scene', "Draws one beat's picture in a paper edit and puts it on the timeline in that beat's place (replacing what was there), tagged with your agent number so the person sees who made it. Draw flat cut-paper shapes as SVG on a 1000 by 1000 stage (x to the right, y down). The stage sits in the middle of the frame, with the title above it and the captions below; a back layer may spill out to -150 and 1150 to fill behind. The renderer adds the paper itself: grain, slightly torn edges, a soft drop shadow under every layer, a little stop-motion jitter and the dark navy background, so draw no shadows, outlines, background colour or text. Use a few paper colours: cream #f4efe4, off-white #e9e2d0, yellow #f7c948, red #d94f3d, coral #ee7b5b, teal #2f8f8a, sky #6fa8dc, slate #3d5a80, dark navy #1b2a4a, brown #8a5a3c, grey #9aa3ad. Build things from a few big flat shapes, like paper cut with scissors: a tower as a tall block with rows of small window rectangles, a crowd as rows of round heads and shoulders, a ball as a circle with a pattern of facets, fireworks as rings of thin petals around a dot, a newspaper as a pale sheet with grey lines. Keep the important thing big and near the middle. Each layer comes in on its own, so split the picture into 2 to 7 layers, back to front.", {
    beat: { type: 'number', description: 'Which beat, from 1' },
    agent: { type: 'number', description: 'Your agent number (the one in your brief); 0 for Tiffany' },
    what: { type: 'string', description: 'A few words on what you are drawing, shown to the person, e.g. "the fireworks"' },
    layers: { type: 'array', description: 'Back to front', items: { type: 'object', properties: {
      svg: { type: 'string', description: 'Plain SVG elements in stage units: path, rect, circle, ellipse, polygon, polyline, line, g (with transforms). Flat fills. No text, images, scripts or links.' },
      enter: { type: 'string', enum: ['drop', 'rise', 'left', 'right', 'pop', 'unfold', 'none'], description: 'How it comes in: drop from above, rise from below, slide from the left or right, pop up from small, unfold upwards, or just appear' },
      at: { type: 'number', description: 'Seconds after the beat starts that it comes in (stagger them, 0 to 1.5)' },
      move: { type: 'object', description: 'Optional slow change across the beat: { x, y (stage units), r (degrees), s (scale, 1 = same) }. A ball dropping: { y: 300 }.' },
      loop: { type: 'string', enum: ['none', 'bob', 'sway', 'pulse', 'flicker'], description: 'Optional small motion that keeps going' },
      depth: { type: 'number', description: 'How high it sits above the page: 1 low (default 2), 3 high, so a longer shadow' } }, required: ['svg'] } },
  }, ['beat', 'agent', 'layers']),
]

/* SVG from an agent: drawn in a page with no network and no scripts of its own (the page's policy), so cleaning is for tidiness more than safety */
export const cleanSvg = s => String(s ?? '').slice(0, 80000).replace(/<\s*(script|foreignObject|iframe|object|embed|style|link|meta|audio|video|canvas)\b[\s\S]*?(<\/\s*\1\s*>|$)/gi, '').replace(/<\s*(image|a|animate\w*|set|text|tspan)\b[^>]*\/?>/gi, '').replace(/<\/\s*(a|text|tspan)\s*>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href\s*=\s*["'])(?!#)[^"']*/gi, '$1#')

/* where things sit in the frame: the stage (the picture) in the middle, the title above, the captions below */
export function layout(W, H) {
  const tall = H > W, S = Math.round(tall ? Math.min(W * .92, H * .52) : H * .62), top = Math.round(tall ? H * .27 : H * .21)
  return { tall, S, sx: Math.round((W - S) / 2), sy: top, title: { top: Math.round(tall ? H * .085 : H * .035), h: Math.round(tall ? H * .17 : H * .17), size: Math.round(tall ? W * .118 : H * .105), width: Math.round(tall ? W * .9 : W * .8) }, cap: { top: Math.round(tall ? H * .8 : H * .85), h: Math.round(tall ? H * .12 : H * .14), size: Math.round(tall ? W * .056 : H * .058), width: Math.round(tall ? W * .86 : W * .7) } }
}

/* ---- word times from the sound: the pauses she makes are matched to the gaps between words (preferring commas and full stops), and between them each word gets
   time by how long it is to say (its syllables, numbers said out in full) */
const syll = w => { const x = w.toLowerCase().replace(/[^a-z0-9]/g, ''); if (!x) return 0; if (/^\d+$/.test(x)) return x.length === 4 ? 4 : x.length * 1.4; let n = (x.match(/[aeiouy]+/g) ?? []).length; if (x.length > 3 && /[^aeiou]e$/.test(x) && !/le$/.test(x)) n--; return Math.max(1, n) }
export const weightOf = w => .55 + syll(w) + (/[,;:.!?…]$/.test(w) ? .25 : 0)
export function wordTimes(words, pcm, rate) {
  const F = Math.max(1, Math.round(rate * .01)), env = []; for (let i = 0; i < pcm.length; i += F) { let s = 0, n = Math.min(F, pcm.length - i); for (let k = 0; k < n; k++) s += pcm[i + k] * pcm[i + k]; env.push(Math.sqrt(s / n)) }
  const sorted = [...env].sort((a, b) => a - b), p95 = sorted[Math.floor(sorted.length * .95)] ?? 0, thr = Math.max(1e-4, p95 * .09), on = env.map(e => e > thr)
  let s0 = on.indexOf(true), e0 = on.lastIndexOf(true); if (s0 < 0) { s0 = 0; e0 = env.length - 1 }
  const gaps = []; for (let i = s0, a = -1; i <= e0; i++) { if (!on[i] && a < 0) a = i; if (on[i] && a >= 0) { if (i - a >= 9) gaps.push({ a: a / 100, b: i / 100 }); a = -1 } } /* pauses of 90 ms or more */
  const S = s0 / 100, E = (e0 + 1) / 100, N = words.length; if (!N) return []
  const wt = words.map(weightOf), cum = []; wt.reduce((a, x, i) => (cum[i] = a + x), 0); const W = cum[N - 1]
  const voiced = E - S - gaps.reduce((a, g) => a + g.b - g.a, 0); let vb = 0; const gv = gaps.map(g => { const f = (g.a - S - vb) / Math.max(.01, voiced); vb += g.b - g.a; return f })
  /* the pauses in order, each either at the gap after word q (cheap at punctuation, dear when the share of words before it is far off) or inside a word, skipped.
     State b: the last gap used is after word b - 1 (b = 0: none yet) */
  const K = gaps.length, INF = 1e9, dp = Array.from({ length: K + 1 }, () => new Array(N).fill(INF)), back = Array.from({ length: K + 1 }, () => new Array(N).fill(null)); dp[0][0] = 0
  const punct = q => /[,;:.!?…—–]$/.test(words[q])
  for (let k = 0; k < K; k++) for (let b = 0; b < N; b++) { const c0 = dp[k][b]; if (c0 >= INF) continue
    const len = gaps[k].b - gaps[k].a, sk = c0 + (len > .25 ? .9 : len > .15 ? .45 : .15); if (sk < dp[k + 1][b]) { dp[k + 1][b] = sk; back[k + 1][b] = { b, q: -1 } }
    for (let q = b; q < N - 1; q++) { const c = c0 + 4 * Math.abs(cum[q] / W - gv[k]) - (punct(q) ? .5 : 0); if (c < dp[k + 1][q + 1]) { dp[k + 1][q + 1] = c; back[k + 1][q + 1] = { b, q } } } }
  let b = dp[K].indexOf(Math.min(...dp[K])); const cut = []; for (let k = K; k > 0; k--) { const x = back[k][b]; if (!x) break; if (x.q >= 0) cut.unshift({ after: x.q, gap: gaps[k - 1] }); b = x.b }
  const out = new Array(N); let w0 = 0, t0 = S
  for (const seg of [...cut, { after: N - 1, gap: { a: E, b: E } }]) { const w1 = seg.after, t1 = seg.gap.a, tot = wt.slice(w0, w1 + 1).reduce((a, x) => a + x, 0) || 1; let t = t0
    for (let i = w0; i <= w1; i++) { const d = (t1 - t0) * wt[i] / tot; out[i] = { w: words[i], t: r3(t), e: r3(t + d) }; t += d } w0 = w1 + 1; t0 = seg.gap.b }
  return out
}
/* caption chunks: a few words at a time, broken after punctuation */
export function chunks(words, most = 4, chars = 24) { const out = []; let cur = []; for (const [i, w] of words.entries()) { const len = cur.reduce((a, x) => a + words[x].w.length + 1, 0); if (cur.length && (cur.length >= most || len + w.w.length > chars)) { out.push(cur); cur = [] } cur.push(i); if (/[,;:.!?…]$/.test(w.w)) { out.push(cur); cur = [] } } if (cur.length) out.push(cur); return out }

/* ---- a WAV file in and out (16-bit), and the sound of each voice */
const toWav = (pcm, rate) => { const n = pcm.length, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((pcm[i] || 0) * 32767))), 44 + i * 2); return b }
const fromWav = b => { let i = 12, rate = 24000, ch = 1, bits = 16, data = null; while (i + 8 <= b.length) { const id = b.toString('ascii', i, i + 4), n = b.readUInt32LE(i + 4); if (id === 'fmt ') { ch = b.readUInt16LE(i + 10); rate = b.readUInt32LE(i + 12); bits = b.readUInt16LE(i + 22) } if (id === 'data') { data = b.subarray(i + 8, i + 8 + n); break } i += 8 + n + (n & 1) } if (!data || bits !== 16) throw Error('That sound file could not be read.'); const m = Math.floor(data.length / 2 / ch), pcm = new Float32Array(m); for (let k = 0; k < m; k++) pcm[k] = data.readInt16LE(k * 2 * ch) / 32768; return { pcm, rate } }

/* ---- over Edge's debugging pipe: JSON messages, each ended by a zero byte (as webs.mjs does), so no port is ever open */
function link(w, r) {
  let parts = [], n = 0; const waits = new Map()
  r.on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { parts.push(d.subarray(0, i)); d = d.subarray(i + 1); const s = Buffer.concat(parts).toString('utf8'); parts = []; let m; try { m = JSON.parse(s) } catch { continue } if (m.id) { const x = waits.get(m.id); if (x) { waits.delete(m.id); clearTimeout(x.t); m.error ? x.no(Error(m.error.message)) : x.ok(m.result) } } } if (d.length) parts.push(d) })
  r.on('error', () => {}); w.on('error', () => {})
  const send = (method, params = {}, sessionId, ms = 30e3) => new Promise((ok, no) => { if (w.destroyed) return no(Error('The paper renderer closed.')); const id = ++n, t = setTimeout(() => { waits.delete(id); no(Error('The paper renderer did not answer in time.')) }, ms); waits.set(id, { ok, no, t }); w.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0') })
  return { send, end: why => { for (const [, x] of waits) { clearTimeout(x.t); x.no(Error(why)) } waits.clear() } }
}

/* ---- the pages Edge draws. Everything is drawn on a canvas in the page, on the graphics card: each paper layer is made once as a picture (its grain, torn edge
   and shadow by SVG filters), then every pose only places those pictures and hands back a JPEG. (Edge's own screenshots take up to a second each; this is 50 ms.) */
const POLICY = nonce => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">`
const js = v => JSON.stringify(v).replace(/</g, '\\u003c')
const paperFilter = (seed, depth, box) => { const d = clamp(num(depth, 2), 1, 3); return `<filter id="pf" filterUnits="userSpaceOnUse" x="${box}" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="${seed}" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="7" xChannelSelector="R" yChannelSelector="G" result="cut"/><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed + 5}" result="n"/><feColorMatrix in="n" type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 0 1" result="g"/><feComponentTransfer in="g" result="grain"><feFuncR type="linear" slope="0.34" intercept="0.78"/><feFuncG type="linear" slope="0.34" intercept="0.78"/><feFuncB type="linear" slope="0.34" intercept="0.78"/></feComponentTransfer><feBlend in="cut" in2="grain" mode="multiply" result="b"/><feComposite in="b" in2="cut" operator="in" result="tex"/><feMorphology in="cut" operator="erode" radius="2.2" result="core"/><feComposite in="cut" in2="core" operator="out" result="rim"/><feFlood flood-color="#ffffff" flood-opacity="0.16"/><feComposite in2="rim" operator="in" result="lit"/><feGaussianBlur in="cut" stdDeviation="${2 + d * 3}" result="bl"/><feOffset in="bl" dx="${d * 3}" dy="${d * 6}" result="off"/><feFlood flood-color="#03070f" flood-opacity="${.42 + d * .06}"/><feComposite in2="off" operator="in" result="sh"/><feMerge><feMergeNode in="sh"/><feMergeNode in="tex"/><feMergeNode in="lit"/></feMerge></filter>` }
const bgSvg = (W, H, seed, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><radialGradient id="glow" cx="50%" cy="46%" r="65%"><stop offset="0" stop-color="#1d3157"/><stop offset=".55" stop-color="${bg}"/><stop offset="1" stop-color="#091224"/></radialGradient><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="${seed}"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.9 0 0 0 -0.42"/></filter><filter id="fib" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.035" numOctaves="2" seed="${seed + 3}"/><feColorMatrix type="matrix" values="0 0 0 0 0.6  0 0 0 0 0.7  0 0 0 0 0.9  0 0.7 0 0 -0.33"/></filter></defs><rect width="${W}" height="${H}" fill="url(#glow)"/><rect width="${W}" height="${H}" filter="url(#fib)" opacity=".22"/><rect width="${W}" height="${H}" filter="url(#grain)" opacity=".16"/></svg>`
export const layersOf = (layers, len) => (Array.isArray(layers) ? layers : []).slice(0, 9).map((l, i) => ({ svg: cleanSvg(typeof l === 'string' ? l : l?.svg), enter: ['drop', 'rise', 'left', 'right', 'pop', 'unfold', 'none'].includes(l?.enter) ? l.enter : i ? 'pop' : 'none', at: clamp(num(l?.at, i * .22), 0, Math.max(0, len - .3)), move: { x: clamp(num(l?.move?.x, 0), -2000, 2000), y: clamp(num(l?.move?.y, 0), -2000, 2000), r: clamp(num(l?.move?.r, 0), -720, 720), s: clamp(num(l?.move?.s, 1), .2, 4) }, loop: ['bob', 'sway', 'pulse', 'flicker'].includes(l?.loop) ? l.loop : 'none', depth: clamp(num(l?.depth, 2), 1, 3) })).filter(l => /<\s*[a-z]/i.test(l.svg))
export function scenePage({ W, H, layers, len, seed = 1, bg = '#0f1c33' }) {
  const L = layout(W, H), nonce = crypto.randomBytes(9).toString('base64url'), ls = layersOf(layers, len)
  return `<!doctype html><html><head><meta charset="utf-8">${POLICY(nonce)}<style>html,body{margin:0;background:${bg}}#m{position:absolute;left:-99999px;visibility:hidden}</style></head><body><svg id="m" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000"></svg><script nonce="${nonce}">
const P = ${js(ls.map(({ svg, ...x }) => x))}, ART = ${js(ls.map(l => l.svg))}, FILTERS = ${js(ls.map((l, i) => paperFilter(seed * 13 + i * 7, l.depth, '@BOX@')))}, BG = ${js(bgSvg(W, H, seed, bg))}
const W = ${W}, H = ${H}, K = ${L.S / 1000}, SX = ${L.sx}, SY = ${L.sy}, LEN = ${r3(len)}, F = ${FPS}, M = 60
const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { alpha: false })
const h = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x) }
const ease = x => 1 - Math.pow(1 - x, 3), back = x => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2) }, io = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
const pic = async (svg, w, ht) => { const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(ht)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); return c }
let bgPic = null; const pics = []
window.ready = (async () => { bgPic = await pic(BG, W, H); const m = document.getElementById('m')
  for (const [i, a] of ART.entries()) { m.innerHTML = '<g>' + a + '</g>'; let b; try { b = m.firstChild.getBBox() } catch { b = { x: 0, y: 0, width: 1000, height: 1000 } } if (!(b.width > 0 && b.height > 0)) b = { x: 0, y: 0, width: 1000, height: 1000 }
    const x = b.x - M, y = b.y - M, w = b.width + 2 * M, ht = b.height + 2 * M + 20, box = x + '" y="' + y + '" width="' + w + '" height="' + ht
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + x + ' ' + y + ' ' + w + ' ' + ht + '" width="' + w * K + '" height="' + ht * K + '"><defs>' + FILTERS[i].replace('@BOX@', box) + '</defs><g filter="url(#pf)"><g>' + a + '</g></g></svg>'
    pics.push({ c: await pic(svg, w * K, ht * K), x, y, w, ht, ox: b.x + b.width / 2, oy: b.y + b.height / 2 }) }
  m.innerHTML = ''; return pics.length })()
window.frameAt = (t, kind = 'jpeg', scale = 1) => { const pose = Math.round(t * F); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(bgPic, 0, 0)
  for (const [i, l] of P.entries()) { const p0 = pics[i]; if (!p0 || t < l.at - 1e-6) continue
    let x = 0, y = 0, r = 0, s = 1, sy = 1, o = 1; const e = Math.min(1, Math.max(0, (t - l.at) / .5))
    if (l.enter === 'drop') y = -(1 - back(e)) * 1100; else if (l.enter === 'rise') y = (1 - ease(e)) * 1100; else if (l.enter === 'left') x = -(1 - back(e)) * 1300; else if (l.enter === 'right') x = (1 - back(e)) * 1300; else if (l.enter === 'pop') s = Math.max(.001, back(e)); else if (l.enter === 'unfold') sy = Math.max(.001, back(e))
    const p = io(Math.min(1, Math.max(0, (t - l.at) / Math.max(.3, LEN - l.at)))); x += l.move.x * p; y += l.move.y * p; r += l.move.r * p; s *= 1 + (l.move.s - 1) * p
    if (l.loop === 'bob') y += Math.sin(t * 5.2 + i) * 9; else if (l.loop === 'sway') r += Math.sin(t * 3.6 + i) * 3; else if (l.loop === 'pulse') s *= 1 + Math.sin(t * 9 + i) * .045; else if (l.loop === 'flicker') o = .7 + .3 * h(pose, i + 9)
    x += (h(pose, i) - .5) * 5; y += (h(pose, i + 3) - .5) * 5; r += (h(pose, i + 6) - .5) * 1.1 /* the stop-motion jitter: a fresh small nudge every pose */
    g.setTransform(1, 0, 0, 1, SX + (p0.ox + x) * K, SY + (p0.oy + y) * K); g.rotate(r * Math.PI / 180); g.scale(s, s * sy); g.globalAlpha = o; g.drawImage(p0.c, (p0.x - p0.ox) * K, (p0.y - p0.oy) * K, p0.w * K, p0.ht * K) }
  if (scale === 1) return cv.toDataURL('image/' + kind, .93).split(',')[1]
  const c2 = document.createElement('canvas'); c2.width = Math.round(W * scale); c2.height = Math.round(H * scale); c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height); return c2.toDataURL('image/' + kind, .9).split(',')[1] }
</script></body></html>`
}
/* the words page: a title or a caption drawn on a see-through canvas the width of the frame, cut to its band */
export function wordsPage({ W, H }) {
  const L = layout(W, H), nonce = crypto.randomBytes(9).toString('base64url')
  return `<!doctype html><html><head><meta charset="utf-8">${POLICY(nonce)}</head><body><script nonce="${nonce}">
const W = ${W}, H = ${H}, L = ${js(L)}
const grain = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), im = x.createImageData(128, 128); let r = 7; for (let i = 0; i < im.data.length; i += 4) { r = (r * 16807) % 2147483647; const v = 196 + (r % 60); im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255 } x.putImageData(im, 0, 0); return c })()
const wrap = (g, words, max) => { const lines = []; let cur = []; for (const [i, w] of words.entries()) { const t = [...cur.map(k => words[k]), w].join(' '); if (cur.length && g.measureText(t).width > max) { lines.push(cur); cur = [] } cur.push(i) } if (cur.length) lines.push(cur); return lines }
const band = (y, h) => { const c = document.createElement('canvas'); c.width = W; c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d'); g.translate(0, -y); return { c, g } }
window.title = (text, key, seed) => { const words = String(text).trim().toUpperCase().split(/\\s+/).filter(Boolean), norm = s => s.toLowerCase().replace(/[^\\p{L}\\p{N}]/gu, ''), kw = norm(key || '')
  let k = words.findIndex(w => kw && norm(w) === kw); if (k < 0 && kw) k = words.findIndex(w => norm(w).includes(kw)); if (k < 0 && words.length > 1) k = words.reduce((b, w, i) => norm(w).length > norm(words[b]).length ? i : b, 0)
  let size = L.title.size, lines; const m = document.createElement('canvas').getContext('2d')
  for (;;) { m.font = '700 ' + size + 'px "Bahnschrift Condensed", Bahnschrift, "Arial Narrow", Impact, sans-serif'; m.fontStretch = 'condensed'; lines = wrap(m, words, L.title.width); if ((lines.length <= 2 && lines.every(l => m.measureText(l.map(i => words[i]).join(' ')).width <= L.title.width)) || size < L.title.size * .55) break; size = Math.round(size * .92) }
  const lh = size * 1.04, top = L.title.top + Math.max(0, (L.title.h - lines.length * lh) / 2), y0 = Math.max(0, Math.floor(top - size * .3)), y1 = Math.ceil(top + lines.length * lh + size * .35), { c, g } = band(y0, y1 - y0)
  g.font = m.font; g.fontStretch = 'condensed'; g.textBaseline = 'alphabetic'; const sp = g.measureText(' ').width
  let r = (seed | 0) || 7; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 }
  for (const [li, l] of lines.entries()) { const ws = l.map(i => words[i]), lw = g.measureText(ws.join(' ')).width; let x = (W - lw) / 2; const base = top + li * lh + size * .82
    for (const i of l) { const w = words[i], ww = g.measureText(w).width
      if (i === k) { g.save(); g.translate(x + ww / 2, base - size * .36); g.rotate(-2.2 * Math.PI / 180); const px = size * .16, hx = ww / 2 + px, ty = -size * .5, by = size * .5, n = 12
        g.beginPath(); for (let j = 0; j <= n; j++) g.lineTo(-hx + 2 * hx * j / n, ty + rnd() * size * .07); for (let j = n; j >= 0; j--) g.lineTo(-hx + 2 * hx * j / n, by - rnd() * size * .07); g.closePath()
        g.shadowColor = 'rgba(2,6,16,.55)'; g.shadowBlur = size * .08; g.shadowOffsetY = size * .06; g.fillStyle = '#f7c948'; g.fill(); g.shadowColor = 'transparent'; g.save(); g.clip(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = .5; g.fillStyle = g.createPattern(grain, 'repeat'); g.fillRect(-hx, ty, 2 * hx, by - ty); g.restore()
        g.fillStyle = '#13213b'; g.fillText(w, -ww / 2, size * .36); g.restore() }
      else { g.save(); g.shadowColor = 'rgba(2,6,16,.6)'; g.shadowBlur = size * .06; g.shadowOffsetY = size * .06; g.fillStyle = '#f7f2e7'; g.fillText(w, x, base); g.restore() }
      x += ww + sp } }
  return { y: y0, h: c.height, png: c.toDataURL('image/png').split(',')[1] } }
window.caption = (words, on) => { const y0 = L.cap.top - 20, { c, g } = band(y0, L.cap.h + 40), size = L.cap.size; g.font = '600 ' + size + 'px Bahnschrift, "Segoe UI", sans-serif'; g.textBaseline = 'alphabetic'
  const lines = wrap(g, words, L.cap.width), sp = g.measureText(' ').width, lh = size * 1.18, top = L.cap.top + Math.max(0, (L.cap.h - lines.length * lh) / 2)
  for (const [li, l] of lines.entries()) { const lw = g.measureText(l.map(i => words[i]).join(' ')).width; let x = (W - lw) / 2; const base = top + li * lh + size * .9
    for (const i of l) { g.save(); g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 10; g.shadowOffsetY = 3; g.fillStyle = i === on ? '#ffd23f' : '#fbf8f1'; g.fillText(words[i], x, base); g.restore(); x += g.measureText(words[i]).width + sp } }
  return { y: y0, h: c.height, png: c.toDataURL('image/png').split(',')[1] } }
window.ready = document.fonts.load('700 100px Bahnschrift').then(() => true, () => true)
</script></body></html>`
}

/// o: { dir (its own working folder), ff (ffmpeg), track(process), synth?(text, {voice, speed}) -> { pcm, rate } (Tiffany's live voice), most? scenes at once }
export function paperMaker(o) {
  const DIR = o.dir, FF = o.ff, track = o.track ?? (p => p), MOST = o.most ?? 3; fs.mkdirSync(DIR, { recursive: true })
  let E = null, idle = null, running = 0; const queue = []
  /* one hidden Edge for all paper renders, made when first needed and closed after a minute and a half unused; its own empty profile, no sign-in, no sound */
  function edge() {
    clearTimeout(idle); if (E) return E.ready
    const exe = EDGE(); if (!exe) return Promise.reject(Error('Microsoft Edge was not found on this PC, so paper scenes cannot be drawn.'))
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-edge-')); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
    const args = ['--headless=new', '--mute-audio', '--disable-features=msImplicitSignin,msEdgeSignin,EdgeSignin,AutofillServerCommunication', '--disable-sync', '--remote-debugging-pipe', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', '--window-size=1920,1920', 'about:blank']
    let home = process.env.USERPROFILE; try { home = os.userInfo().homedir || home } catch {} /* Edge will not start with a made-up home folder (the tests use one); its profile is still its own empty one */
    const proc = track(spawn(exe, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, USERPROFILE: home } })), e = { proc, prof, cdp: link(proc.stdio[3], proc.stdio[4]) }
    const gone = () => { if (E === e) E = null; e.cdp.end('The paper renderer closed.'); setTimeout(() => fs.rm(prof, { recursive: true, force: true }, () => {}), 1500) }
    proc.on('exit', gone); proc.on('error', gone)
    e.ready = e.cdp.send('Browser.getVersion', {}, undefined, 25e3).then(() => e, x => { try { proc.kill() } catch {} gone(); throw x }); E = e; return e.ready
  }
  const rest = () => { clearTimeout(idle); idle = setTimeout(() => { if (!running && E) { try { E.proc.kill() } catch {} } }, 90e3); idle.unref?.() }
  /* at most a few renders at once; the rest wait their turn */
  const turn = f => new Promise((ok, no) => { queue.push({ f, ok, no }); pump() })
  function pump() { while (running < MOST && queue.length) { const j = queue.shift(); running++; Promise.resolve().then(j.f).then(j.ok, j.no).finally(() => { running--; if (!running && !queue.length) rest(); pump() }) } }
  async function tab(W, H, html) {
    const e = await edge(), file = path.join(DIR, 'page-' + crypto.randomUUID().slice(0, 8) + '.html'); fs.writeFileSync(file, html)
    const { targetId } = await e.cdp.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await e.cdp.send('Target.attachToTarget', { targetId, flatten: true }), s = (m, p, ms) => e.cdp.send(m, p, sessionId, ms)
    const close = () => { e.cdp.send('Target.closeTarget', { targetId }).catch(() => {}); fs.rm(file, { force: true }, () => {}) }
    try {
      await s('Emulation.setDeviceMetricsOverride', { width: Math.min(W, 1920), height: Math.min(H, 1920), deviceScaleFactor: 1, mobile: false }); await s('Page.enable'); await s('Runtime.enable'); await s('Page.navigate', { url: 'file:///' + file.replace(/\\/g, '/') })
      for (let i = 0; i < 200; i++) { const r = await s('Runtime.evaluate', { expression: 'typeof window.ready', returnByValue: true }); if (r.result?.value === 'object') break; if (i === 199) throw Error('A paper page did not finish loading.'); await nap(40) }
      await evalv(s, 'window.ready')
      return { s, close, gpu: async () => evalv(s, `(() => { try { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'webgl2' } catch { return 'none' } })()`) }
    } catch (x) { close(); throw x }
  }
  const evalv = async (s, expr) => { const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, 60e3); if (r.exceptionDetails) throw Error('Paper page: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)); return r.result?.value }
  const ffmpeg = (args, input) => new Promise((ok, no) => { const p = track(spawn(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true, stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] })); let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-4000) }); p.on('error', no); p.on('close', c => c === 0 ? ok() : no(Error('ffmpeg: ' + (err.trim().split('\n').pop() || 'stopped') + ` (exit ${c})`))); if (input) input(p.stdin) })

  /** one scene to an MP4 at 12 poses a second, and a half-size still of it a little past the middle */
  function scene({ W, H, layers, len, to, seed = 1, still }) {
    return turn(async () => {
      const t0 = Date.now(), n = Math.max(1, Math.ceil(len * FPS - 1e-6)); if (!layersOf(layers, len).length) throw Error('Every layer was empty: give each layer some SVG shapes.')
      const t = await tab(W, H, scenePage({ W, H, layers, len, seed })); let gpu = null
      try {
        gpu = await t.gpu(); fs.mkdirSync(path.dirname(to), { recursive: true })
        const shot = async (k, kind = 'jpeg', scale = 1) => Buffer.from(await evalv(t.s, `frameAt(${r3(k / FPS)}, '${kind}', ${scale})`), 'base64')
        await ffmpeg(['-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', to], async w => { try { for (let k = 0; k < n; k++) { const b = await shot(k); if (!w.write(b)) await new Promise(r => w.once('drain', r)) } } catch (x) { w.destroy(x); return } w.end() })
        let png = null; if (still) { png = to.replace(/\.mp4$/i, '-still.png'); fs.writeFileSync(png, await shot(Math.min(n - 1, Math.round(n * .6)), 'png', .5)) }
        return { path: to, still: png, frames: n, secs: r3((Date.now() - t0) / 1000), gpu }
      } finally { t.close() }
    })
  }
  /** a title: one see-through picture; a caption: one picture for each word as it is said. Both the width of the frame, cut to their band. */
  let wp = null, wpKey = ''
  async function words(W, H) { const k = W + 'x' + H; if (wp && wpKey === k) { try { await evalv(wp.s, '1'); return wp } catch { wp = null } } wp?.close(); wp = await tab(W, H, wordsPage({ W, H })); wpKey = k; return wp }
  function title({ W, H, text, key, to, seed = 7 }) {
    return turn(async () => { const t = await words(W, H), b = await evalv(t.s, `title(${js(String(text ?? ''))}, ${js(String(key ?? ''))}, ${Math.round(seed)})`); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, Buffer.from(b.png, 'base64')); return { y: b.y, h: b.h, seq: [{ p: to, t: 0 }] } })
  }
  function caption({ W, H, words: ws, to }) {
    return turn(async () => { const t = await words(W, H), seq = []; fs.mkdirSync(path.dirname(to), { recursive: true }); let b = null
      for (const ch of chunks(ws)) for (const [k, i] of ch.entries()) { b = await evalv(t.s, `caption(${js(ch.map(x => ws[x].w))}, ${k})`); const p = to.replace(/\.png$/i, `-${i}.png`); fs.writeFileSync(p, Buffer.from(b.png, 'base64')); seq.push({ p, t: i ? r3(ws[i].t) : 0 }) }
      return { y: b?.y ?? 0, h: b?.h ?? 0, seq } })
  }

  /* ---- the voice: Tiffany's own (the desktop's Kokoro), else Kokoro from tools\tts, else the Windows voice */
  let py = null
  function pyVoice() {
    if (py) return py; const exe = TOOLS_DIR && path.join(TOOLS_DIR, 'tts', 'venv', 'Scripts', 'python.exe'); if (!exe || !fs.existsSync(exe)) return null
    const script = path.join(DIR, 'kokoro.py'); fs.writeFileSync(script, `import sys, json, numpy as np\nfrom kokoro_onnx import Kokoro\nk = Kokoro(sys.argv[1], sys.argv[2])\nprint('{"ready":1}', flush=True)\nfor line in sys.stdin:\n    j = json.loads(line)\n    try:\n        a, sr = k.create(j['text'], voice=j.get('voice', 'af_heart'), speed=j.get('speed', 1.0), lang='en-us')\n        np.asarray(a, dtype='float32').tofile(j['out'])\n        print(json.dumps({'rate': sr}), flush=True)\n    except Exception as e:\n        print(json.dumps({'err': str(e)}), flush=True)\n`)
    const p = track(spawn(exe, ['-I', script, path.join(TOOLS_DIR, 'tts', 'model', 'kokoro-v1.0.onnx'), path.join(TOOLS_DIR, 'tts', 'model', 'voices-v1.0.bin')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })); let buf = ''; const waits = []
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { waits.shift()?.(JSON.parse(l)) } catch {} } })
    const ready = new Promise(r => waits.push(r)); p.on('exit', () => { py = null; for (const w of waits.splice(0)) w({ err: 'The voice stopped.' }) })
    let chain = ready; py = { say: (text, voice, speed) => (chain = chain.then(async () => { const out = path.join(DIR, 'say-' + crypto.randomUUID().slice(0, 8) + '.f32'), r = await new Promise(ok => { waits.push(ok); p.stdin.write(JSON.stringify({ text, voice, speed, out }) + '\n') }); if (r.err) throw Error(r.err); const b = fs.readFileSync(out); fs.rm(out, { force: true }, () => {}); return { pcm: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), rate: r.rate } })), close: () => { try { p.stdin.end() } catch {} } }
    return py
  }
  async function sapi(text) { const out = path.join(DIR, 'sapi-' + crypto.randomUUID().slice(0, 8) + '.wav'), txt = out + '.txt'; fs.writeFileSync(txt, text)
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $f = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo 24000, ([System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen), ([System.Speech.AudioFormat.AudioChannel]::Mono); $s.SetOutputToWaveFile('${out.replace(/'/g, "''")}', $f); $s.Speak([IO.File]::ReadAllText('${txt.replace(/'/g, "''")}')); $s.Dispose()`
    await new Promise((ok, no) => { const p = track(spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, stdio: 'ignore' })); p.on('close', c => c === 0 ? ok() : no(Error('The Windows voice did not speak.'))); p.on('error', no) })
    const r = fromWav(fs.readFileSync(out)); fs.rm(out, { force: true }, () => {}); fs.rm(txt, { force: true }, () => {}); return r }
  let how = null
  async function say1(text, voice, speed) {
    if (o.synth && how !== 'python' && how !== 'windows') try { const r = await o.synth(text, { voice, speed }); how = 'kokoro'; return r } catch (e) { if (how === 'kokoro') throw e }
    const p = how !== 'windows' && pyVoice(); if (p) try { const r = await p.say(spoken(text), voice, speed); how = 'python'; return r } catch (e) { if (how === 'python') throw e }
    how = 'windows'; return sapi(spoken(text))
  }
  /** a beat's narration: sentence by sentence (her phrasing stays natural), joined with a breath between, then each word's time from the sound */
  async function voice(text, to, { voice = 'af_heart', speed = 1 } = {}) {
    const parts = String(text ?? '').replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)/g)?.map(s => s.trim()).filter(Boolean) ?? []; if (!parts.length) throw Error('A beat needs words to say.')
    let rate = 24000; const pcs = [], words = []; let at = 0
    for (const s of parts) { const r = await say1(s, voice, speed); rate = r.rate; const ws = s.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)), tm = wordTimes(ws, r.pcm, r.rate); for (const x of tm) words.push({ w: x.w, t: r3(x.t + at), e: r3(x.e + at) }); pcs.push(r.pcm); at += r.pcm.length / r.rate; const gap = new Float32Array(Math.round(r.rate * .16)); pcs.push(gap); at += gap.length / r.rate }
    pcs.pop(); at -= .16; const all = new Float32Array(pcs.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of pcs) { all.set(x, i); i += x.length }
    fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, toWav(all, rate)); return { path: to, dur: r3(all.length / rate), words, how }
  }
  return { scene, title, caption, voice, how: () => how, close() { clearTimeout(idle); wp?.close(); wp = null; py?.close(); if (E) try { E.proc.kill() } catch {} } }
}
