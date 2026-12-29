// The video studio, screen side: media bin, preview, timeline (video, titles, audio, music), and the AI editing live in front of you.
// The engine (app/studio/video.mjs) owns the project and every render; this draws it and sends your edits as studio.video.edit ops.
// Nothing here loops while it rests: frames are drawn only while something plays or glides, and never more than 60 a second.
const TRACKS = [['video', 'Video'], ['title', 'Titles'], ['audio', 'Audio'], ['music', 'Music']]
const fmt = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60), x = s - m * 60; return `${m}:${x < 10 ? '0' : ''}${x.toFixed(1)}` }
const r3 = n => Math.round(n * 1000) / 1000
const VIDEO = /\.(mp4|m4v|mov|mkv|webm|avi|wmv)$/i
/* paper edit: who made each clip (Tiffany plans and narrates; agents 1 to 4 draw), each with a colour of their own, as the engine's studio/paper.mjs */
const TAG = ['#ffd166', '#ff7a90', '#5ee0c1', '#8fa8ff', '#ffa95e'], who = n => n ? 'Agent ' + n : 'Tiffany'
const chunks = (ws, most = 4, chars = 24) => { const out = []; let cur = []; for (const [i, w] of ws.entries()) { const len = cur.reduce((a, x) => a + ws[x].w.length + 1, 0); if (cur.length && (cur.length >= most || len + w.w.length > chars)) { out.push(cur); cur = [] } cur.push(i); if (/[,;:.!?…]$/.test(w.w)) { out.push(cur); cur = [] } } if (cur.length) out.push(cur); return out }
import { aiPanel } from './ai.js' /* Tiffany inside the studio: its own conversation (ai.js, app/studio/ai.mjs) */
import { hand } from './hand.js' /* Tiffany's hand: it goes to each spot she changes, just before the change lands (hand.js) */
export function videoStudio({ el, engine, on, toast = () => {} }) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./video.css', import.meta.url).href; document.head.append(css)
  let P = null, sel = null, pps = 60 /* pixels per second */, T = 0 /* the playhead */, playing = null, proxy = null, proxyAt = -1, ver = 0, dragging = null, lastFrame = 0
  const btn = (label, fn, cls = '', title) => el('button', { type: 'button', class: 'vsb ' + cls, title, onclick: e => { e.stopPropagation(); fn(e) } }, label)
  // ---- the frame of the panel
  const name = el('b', { class: 'vsname', title: 'Double-click to rename', ondblclick: () => { const n = prompt('Name this edit', P?.name ?? ''); if (n?.trim()) engine({ t: 'studio.video.name', name: n.trim() }) } }, 'Video')
  const chip = el('div', { class: 'vschip', hidden: true }, el('i'), el('span', {}, 'Tiffany is editing…'))
  const bar = el('div', { class: 'vsprog', hidden: true }, el('i'), el('span', {}, ''))
  const preset = el('select', { class: 'vssel', 'aria-label': 'Export quality' }, ['1080p', 'hevc', 'av1', '720p'].map(p => el('option', { value: p }, { '1080p': 'MP4 1080p (H.264)', hevc: 'MP4 1080p (HEVC, smaller)', av1: 'MP4 1080p (AV1, smallest)', '720p': 'MP4 720p' }[p])))
  const full = btn('Full screen', () => box.classList.toggle('full'), '', 'Full screen (F)'), exp = btn('Export', () => engine({ t: 'studio.video.export', preset: preset.value }), 'main')
  // ---- paper edit: say what it is about; Tiffany plans and narrates it, then her drawing agents fill the timeline while you watch
  const pTopic = el('input', { class: 'vstext', placeholder: 'The history of the Times Square ball drop', 'aria-label': 'What the paper edit is about', onkeydown: e => { if (e.key === 'Enter') startPaper(); else if (e.key === 'Escape') { e.stopPropagation(); pBox.hidden = true } } })
  const pAgents = el('select', { class: 'vssel', 'aria-label': 'Drawing agents' }, [2, 3, 4].map(n => el('option', { value: n, selected: n === 3 }, n + ' drawing agents')))
  const pShape = el('select', { class: 'vssel', 'aria-label': 'Shape' }, el('option', { value: 'tall' }, 'Tall 9:16, for phones'), el('option', { value: 'wide' }, 'Wide 16:9'))
  const pBox = el('div', { class: 'vspaper', hidden: true, role: 'dialog', 'aria-label': 'Paper edit' }, el('h3', {}, 'Paper edit'), el('p', { class: 'vshint' }, 'A short cut-paper history video. Tiffany checks the facts and records the narration, then a small team of agents draws the scenes on this timeline while you watch. Change anything after, then export.'), pTopic, el('div', { class: 'vsrow' }, pAgents, pShape, el('div', { class: 'vsgap' }), btn('Start', () => startPaper(), 'main')))
  function startPaper() { const t = pTopic.value.trim(); if (!t) return pTopic.focus(); pBox.hidden = true; sai.ask(`Make a paper edit about ${t}: ${pShape.value === 'wide' ? 'wide 16:9' : 'tall 9:16'}, with ${pAgents.value} drawing agents. Start with video_paper_plan.`) }
  const head = el('header', {}, el('i', { class: 'vscube' }), name, chip, el('div', { class: 'vsgap' }), bar,
    btn('Paper edit', () => { pBox.hidden = !pBox.hidden; if (!pBox.hidden) requestAnimationFrame(() => pTopic.focus()) }, 'paper', 'A cut-paper history video, made by Tiffany and a team of agents'),
    btn('Import', () => engine({ t: 'studio.video.pick' }), '', 'Bring videos, pictures or sound in from this PC'),
    btn('Render preview', () => { proxy = null; engine({ t: 'studio.video.proxy' }) }, '', 'A quick small render of the whole cut, to play it as it will look'),
    preset, exp, full, btn('Close', () => close(), 'x', 'Close (Esc)'))
  // ---- media bin
  const bin = el('div', { class: 'vsbin' }), binBox = el('aside', { class: 'vsbinbox' }, el('h3', {}, 'Media'), bin, el('p', { class: 'vshint' }, 'Drag files here or onto a track'))
  // ---- preview
  const vid = el('video', { class: 'vsvid', playsInline: true, preload: 'auto' }), still = el('img', { class: 'vsstill', alt: '', hidden: true }), words = el('div', { class: 'vswords' })
  const play = btn('Play', () => playing ? stop() : start(), 'vsplay main'), time = el('span', { class: 'vstime' }, '0:00.0 / 0:00.0')
  const screen = el('div', { class: 'vsscreen' }, vid, still, words), prev = el('div', { class: 'vsprev' }, screen, el('div', { class: 'vstrans' }, play, time))
  // ---- inspector: the chosen clip's own settings
  const insp = el('div', { class: 'vsinsp' })
  // ---- timeline
  const ruler = el('div', { class: 'vsruler' }), head2 = el('div', { class: 'vshead' }), lanes = el('div', { class: 'vslanes' }), labels = el('div', { class: 'vslabels' }, TRACKS.map(([k, n]) => el('div', { class: 'vslab ' + k }, n)))
  const zoom = el('input', { type: 'range', min: 8, max: 400, value: pps, class: 'vszoom', 'aria-label': 'Zoom', oninput: () => { pps = +zoom.value; draw(false) } })
  const scroller = el('div', { class: 'vsscroll' }, ruler, lanes, head2)
  const crewBar = el('div', { class: 'vscrew', hidden: true, 'aria-live': 'polite' }), keys = el('small', {}, 'S split · Del delete · Ctrl+wheel zoom · Space play')
  const tl = el('div', { class: 'vstl' }, el('div', { class: 'vstltop' }, el('span', {}, 'Timeline'), keys, crewBar, el('div', { class: 'vsgap' }), el('span', { class: 'vszl' }, 'Zoom'), zoom), el('div', { class: 'vstlbody' }, labels, scroller))
  const sai = aiPanel({ el, engine, on, app: 'video' })
  const box = el('section', { id: 'vstudio', hidden: true, tabindex: -1, 'aria-label': 'Video studio' }, head, el('div', { class: 'vsmid' }, binBox, prev, insp), tl, sai.node, pBox)
  document.body.append(box)
  for (const [k] of TRACKS) lanes.append(el('div', { class: 'vslane ' + k, 'data-track': k }))
  const lane = k => lanes.querySelector(`[data-track="${k}"]`), nodes = new Map()
  const media = id => P?.media.find(m => m.id === id), clipOf = id => P?.clips.find(c => c.id === id)

  // ---- drawing: clips are kept by id, so a change slides them from where they were (at most 60 frames a second)
  let tween = null
  function glide(list) {
    const t0 = performance.now(), D = 460; let last = 0; cancelAnimationFrame(tween)
    const f = now => { if (now - last < 15.5 && now - t0 < D) { tween = requestAnimationFrame(f); return } last = now; const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3)
      for (const g of list) { g.n.style.left = (g.x0 + (g.x1 - g.x0) * e) + 'px'; g.n.style.width = (g.w0 + (g.w1 - g.w0) * e) + 'px' } if (k < 1) tween = requestAnimationFrame(f) }
    tween = requestAnimationFrame(f)
  }
  function draw(animate, touched = []) {
    if (!P) return; const W = Math.max(P.total + 30, (scroller.clientWidth || 1200) / pps) * pps; ruler.style.width = lanes.style.width = W + 'px'
    // the ruler: a label every so many seconds, as the zoom allows
    const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * pps >= 70) ?? 600; ruler.replaceChildren(...Array.from({ length: Math.ceil(W / pps / step) + 1 }, (_, i) => el('span', { style: `left:${i * step * pps}px` }, fmt(i * step).replace(/\.0$/, ''))))
    const seen = new Set(), moves = []
    for (const c of P.clips) { seen.add(c.id); let n = nodes.get(c.id), fresh = !n; const m = media(c.src)
      if (!n) { n = el('div', { class: 'vsclip', 'data-id': c.id }, el('div', { class: 'vspic' }), el('div', { class: 'vsx' }), el('b'), el('small'), el('i', { class: 'vsl' }), el('i', { class: 'vsr' }), el('em', { class: 'vstag' })); n.onpointerdown = e => grab(e, c.id); nodes.set(c.id, n) }
      n.className = 'vsclip ' + c.track + (sel === c.id ? ' on' : '') + (c.xfade ? ' xf' : '') + (c.row != null ? ' r' + c.row : '') + (c.by != null ? ' by' : ''); n.children[6].textContent = c.by != null ? who(c.by) : ''; n.style.setProperty('--tag', TAG[c.by] ?? 'transparent') /* paper edit: who made it */; const lab = c.track === 'title' ? c.text : m?.name ?? '?'; n.children[2].textContent = lab
      n.children[3].textContent = (c.vol !== 1 && c.track !== 'title' ? Math.round(c.vol * 100) + '% · ' : '') + fmt(c.len) + (c.xfade ? ' · cross ' + c.xfade + 's' : '')
      n.children[0].style.backgroundImage = m?.strip && c.track === 'video' ? `url("${m.strip}")` : m?.wave && c.track !== 'title' ? `url("${m.wave}")` : ''
      n.children[0].className = 'vspic' + (c.track === 'video' ? ' strip' : c.track === 'title' ? '' : ' wave')
      n.children[1].style.cssText = `--fi:${(Math.max(c.fadeIn, c.xfade) / c.len) * 100}%;--fo:${(c.fadeOut / c.len) * 100}%`
      if (n.parentNode !== lane(c.track)) { lane(c.track).append(n); fresh = true }
      const x1 = c.at * pps, w1 = Math.max(6, c.len * pps)
      if (animate && !fresh && dragging?.id !== c.id) moves.push({ n, x0: parseFloat(n.style.left) || 0, w0: parseFloat(n.style.width) || 0, x1, w1 }); else { n.style.left = x1 + 'px'; n.style.width = w1 + 'px' }
      if (fresh && animate) { n.classList.add('born') } if (touched.includes(c.id)) { n.classList.remove('lit'); void n.offsetWidth; n.classList.add('lit') } }
    for (const [id, n] of nodes) if (!seen.has(id)) { nodes.delete(id); n.classList.add('gone'); setTimeout(() => n.remove(), 360) }
    drawPaper(); if (moves.length) glide(moves); drawBin(); drawInsp(); drawHead()
  }
  /* paper edit: an empty slot for each beat still being drawn, and the team's line above the timeline (who is doing what) */
  function drawPaper() {
    const vl = lane('video'); for (const n of vl.querySelectorAll('.vsslot')) n.remove(); const pp = P?.paper; crewBar.hidden = !pp; keys.hidden = !!pp; if (!pp) return
    for (const b of pp.beats) if (!P.clips.some(c => c.track === 'video' && c.beat === b.n)) { const n = b.by ?? b.agent; vl.append(el('div', { class: 'vsslot ' + (b.state ?? ''), 'data-beat': b.n, style: `left:${b.at * pps}px;width:${Math.max(6, b.len * pps)}px;--tag:${TAG[n] ?? '#888'}` }, el('b', {}, 'Beat ' + b.n), el('small', {}, b.state === 'drawing' ? who(n) + ' is drawing…' : b.state === 'bad' ? 'Not drawn yet' : 'For ' + who(b.agent)))) }
    crewBar.replaceChildren(...pp.crew.map(m => el('span', { class: 'vscm ' + (m.state ?? ''), style: '--tag:' + (TAG[m.n] ?? '#888'), title: who(m.n) + ': ' + (m.doing ?? '') }, el('i'), el('b', {}, who(m.n)), el('small', {}, m.doing ?? ''))))
  }
  function drawBin() {
    bin.replaceChildren(...(P?.media ?? []).map(m => el('div', { class: 'vsmedia ' + m.kind, draggable: true, title: m.path, ondragstart: e => { e.dataTransfer.setData('text/x-vs-media', m.id); e.dataTransfer.effectAllowed = 'copy' }, ondblclick: () => edit([{ op: 'add', path: m.path, track: m.kind === 'audio' ? 'audio' : 'video' }]) },
      el('div', { class: 'vsthumb', style: m.strip ? `background-image:url("${m.strip}")` : m.wave ? `background-image:url("${m.wave}")` : '' }), el('b', {}, m.name), el('small', {}, `${m.kind} · ${fmt(m.dur)}`))))
    if (!P?.media.length) bin.append(el('div', { class: 'vsempty' }, el('b', {}, 'Nothing here yet'), el('span', {}, 'Import a video, or ask Tiffany to make an edit.')))
  }
  const num = (label, v, min, max, stepv, fn) => el('label', { class: 'vsnum' }, el('span', {}, label), el('input', { type: 'number', value: v, min, max, step: stepv, onchange: e => fn(+e.target.value) }))
  function drawInsp() {
    const c = clipOf(sel); if (!c) return insp.replaceChildren(el('h3', {}, 'Clip'), el('p', { class: 'vshint' }, 'Choose a clip on the timeline to change its sound, fades and words.'), el('div', { class: 'vsrow' }, btn('Add title', () => edit([{ op: 'title', text: 'Title', at: r3(T), len: 3 }]))))
    const m = media(c.src), rows = [el('h3', {}, c.track === 'title' ? 'Title' : m?.name ?? 'Clip'), el('p', { class: 'vshint' }, `${fmt(c.at)} to ${fmt(c.at + c.len)}` + (m ? ` · from ${fmt(c.in)} in the file` : ''))]
    if (c.track === 'title') rows.push(el('input', { class: 'vstext', value: c.text ?? '', 'aria-label': 'Title words', onchange: e => edit([{ op: 'title', id: c.id, text: e.target.value }]) }), el('div', { class: 'vsrow' }, ['top', 'centre', 'lower'].map(p => btn(p[0].toUpperCase() + p.slice(1), () => edit([{ op: 'title', id: c.id, pos: p }]), c.pos === p ? 'main' : ''))))
    else rows.push(el('label', { class: 'vsvol' }, el('span', {}, 'Volume ' + Math.round(c.vol * 100) + '%'), el('input', { type: 'range', min: 0, max: 2, step: .05, value: c.vol, oninput: e => { e.target.previousSibling.textContent = 'Volume ' + Math.round(e.target.value * 100) + '%' }, onchange: e => edit([{ op: 'volume', id: c.id, vol: +e.target.value }]) })))
    rows.push(el('div', { class: 'vsrow' }, num('Fade in', c.fadeIn, 0, 10, .1, v => edit([{ op: 'fade', id: c.id, in: v }])), num('Fade out', c.fadeOut, 0, 10, .1, v => edit([{ op: 'fade', id: c.id, out: v }])), c.track !== 'title' && num('Crossfade', c.xfade, 0, 5, .1, v => edit([{ op: 'fade', id: c.id, cross: v }]))))
    rows.push(el('div', { class: 'vsrow' }, btn('Split at playhead', split), btn('Delete', () => edit([{ op: 'delete', id: c.id }]), 'bad'), btn('Delete and close gap', () => edit([{ op: 'delete', id: c.id, ripple: true }]), 'bad')))
    insp.replaceChildren(...rows)
  }
  function drawHead() { head2.style.transform = `translateX(${T * pps}px)`; time.textContent = `${fmt(T)} / ${fmt(P?.total ?? 0)}`; showWords() }
  function showWords() { const t = (P?.clips ?? []).filter(c => c.track === 'title' && T >= c.at && T < c.at + c.len && (playing || still.hidden)); words.replaceChildren(...t.map(c => c.look === 'paper-title' ? paperTitle(c) : c.look === 'paper-caption' ? paperCaption(c) : el('div', { class: 'vsw ' + (c.pos ?? 'centre'), style: `font-size:${(c.size ?? .09) * 100}cqh` }, c.text))) }
  /* a paper title or caption while it plays: close to the real thing (the still and the export use the engine's own pictures) */
  const tall = () => P.h > P.w, pct = v => v / P.h * 100
  const paperTitle = c => { const ws = String(c.text ?? '').toUpperCase().split(/\s+/), k = String(c.key ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return el('div', { class: 'vsw ptitle', style: `top:${tall() ? 10 : 4}%;font-size:${pct(tall() ? P.w * .118 : P.h * .105) * .95}cqh` }, ws.map(w => k && w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === k ? el('span', { class: 'pk' }, w) : w).flatMap(x => [x, ' '])) }
  const paperCaption = c => { const ws = c.words ?? [], d = T - c.at; let i = 0; for (const [j, w] of ws.entries()) if (w.t <= d) i = j; const ch = chunks(ws).find(x => x.includes(i)) ?? []; return el('div', { class: 'vsw pcap', style: `top:${tall() ? 81 : 86}%;font-size:${pct(tall() ? P.w * .056 : P.h * .058)}cqh` }, ch.map(j => el('span', { class: j === i ? 'on' : '' }, ws[j].w)).flatMap(x => [x, ' '])) }
  // ---- your edits: sent to the engine, which answers with the new state
  const edit = ops => engine({ t: 'studio.video.edit', ops })
  const split = () => { const c = clipOf(sel); if (c && T > c.at && T < c.at + c.len) edit([{ op: 'split', id: c.id, t: r3(T) }]); else toast('Put the playhead over the chosen clip to split it.') }
  // moving and trimming by hand, snapping to clip edges and the playhead
  function snap(x, id) { const lim = 8 / pps; let best = x, d = lim; for (const c of P.clips) if (c.id !== id) for (const e of [c.at, c.at + c.len]) if (Math.abs(e - x) < d) { d = Math.abs(e - x); best = e } if (Math.abs(T - x) < d) best = T; if (x < lim) best = 0; return best }
  function grab(e, id) {
    e.stopPropagation(); const c = clipOf(id), n = nodes.get(id); if (!c) return; sel = id; draw(false); const r = n.getBoundingClientRect(), edge = e.clientX - r.left < 8 ? 'l' : r.right - e.clientX < 8 ? 'r' : 'm'
    const x0 = e.clientX, y0 = e.clientY; let at = c.at, len = c.len, track = c.track, moved = false; dragging = { id }; try { n.setPointerCapture(e.pointerId) } catch {} n.classList.add('drag')
    n.onpointermove = f => { const dx = (f.clientX - x0) / pps; if (Math.abs(f.clientX - x0) + Math.abs(f.clientY - y0) > 3) moved = true; if (!moved) return
      if (edge === 'm') { let a = Math.max(0, c.at + dx); const s1 = snap(a, id), s2 = snap(a + c.len, id) - c.len; a = Math.abs(s1 - a) <= Math.abs(s2 - a) ? s1 : s2; at = Math.max(0, a)
        const over = document.elementFromPoint(f.clientX, f.clientY)?.closest?.('.vslane')?.dataset.track; if (over && (over === 'title') === (c.track === 'title') && !(c.track === 'video' && media(c.src)?.kind !== 'video' && over !== 'video')) { track = over; if (n.parentNode !== lane(track)) lane(track).append(n) } }
      else if (edge === 'l') { const room = c.src && media(c.src)?.kind !== 'image' ? c.in : c.at; const a = Math.min(c.at + c.len - .1, Math.max(c.at - room, snap(c.at + dx, id))); at = Math.max(0, a); len = c.len - (at - c.at) }
      else { const max = c.src && media(c.src)?.kind !== 'image' ? media(c.src).dur - c.in : 3600; len = Math.min(max, Math.max(.1, snap(c.at + c.len + dx, id) - c.at)) }
      n.style.left = at * pps + 'px'; n.style.width = Math.max(6, len * pps) + 'px' }
    n.onpointerup = () => { n.onpointermove = n.onpointerup = null; n.classList.remove('drag'); dragging = null; if (!moved) { T = Math.max(0, (e.clientX - lanes.getBoundingClientRect().left) / pps); drawHead(); return scrubbed() }
      if (edge === 'm') edit([{ op: 'move', id, at: r3(at), track }]); else if (edge === 'l') edit([{ op: 'trim', id, head: r3(at - c.at) }]); else edit([{ op: 'trim', id, len: r3(len) }]) }
  }
  // the playhead: click or drag on the ruler or an empty lane; a still frame of the real render follows when you stop
  const seekAt = x => { T = Math.max(0, Math.min((P?.total ?? 0) + 30, (x - lanes.getBoundingClientRect().left) / pps)); if (playing) stop(); drawHead(); scrubbed() }
  for (const n of [ruler, lanes]) n.addEventListener('pointerdown', e => { if (e.target.closest('.vsclip')) return; if (e.target.closest('.vslane')) { sel = null; draw(false) } n.setPointerCapture(e.pointerId); seekAt(e.clientX); n.onpointermove = f => seekAt(f.clientX); n.onpointerup = () => { n.onpointermove = n.onpointerup = null } })
  let frameWait = 0; const scrubbed = () => { clearTimeout(frameWait); frameWait = setTimeout(() => { if (P?.clips.length && T < P.total) engine({ t: 'studio.video.frame', at: r3(T) }) }, 160) }
  scroller.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); pps = Math.max(8, Math.min(400, pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); zoom.value = pps; draw(false) }, { passive: false })
  // ---- playing: the quick render of the whole cut when it is up to date; otherwise the clips themselves, one after another
  let loop = 0, lastDraw = 0, cur = null
  const clipAt = t => P.clips.filter(c => c.track === 'video' && t >= c.at && t < c.at + c.len).sort((a, b) => b.at - a.at)[0]
  function start() {
    if (!P?.clips.length) return; if (T >= P.total - .05) T = 0; still.hidden = true; playing = { t0: performance.now(), T0: T }; play.textContent = 'Pause'
    if (proxy && proxyAt === ver) { cur = 'proxy'; if (vid.src !== proxy) vid.src = proxy; vid.currentTime = T; vid.play().catch(() => {}) } else follow()
    const f = now => { if (!playing) return; loop = requestAnimationFrame(f); if (now - lastDraw < 15.5) return; lastDraw = now
      if (cur === 'proxy') T = vid.currentTime; else { T = playing.T0 + (now - playing.t0) / 1000; const c = clipAt(T); if (c?.id !== cur?.id) follow() }
      if (T >= P.total) { T = P.total; stop() } drawHead() }
    loop = requestAnimationFrame(f)
  }
  function follow() { const c = clipAt(T), m = c && media(c.src); cur = c ?? { id: null }; if (!m || m.kind !== 'video') { vid.pause(); vid.removeAttribute('src'); vid.load(); still.hidden = true; return } if (vid.src !== m.url) vid.src = m.url; vid.currentTime = c.in + (T - c.at); vid.volume = Math.min(1, c.vol); vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}) }) }
  function stop() { playing = null; cancelAnimationFrame(loop); vid.pause(); play.textContent = 'Play'; drawHead() }
  // ---- drag and drop: from the bin onto a track, or files from Windows (found on this PC by name and size)
  const dropAt = e => { const l = e.target.closest?.('.vslane'); return l ? { track: l.dataset.track === 'title' ? 'video' : l.dataset.track, at: r3(Math.max(0, (e.clientX - lanes.getBoundingClientRect().left) / pps)) } : {} }
  box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('dropping'); e.dataTransfer.dropEffect = 'copy' })
  box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('dropping') })
  box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('dropping'); const id = e.dataTransfer.getData('text/x-vs-media'), at = dropAt(e)
    if (id) { const m = media(id); if (m && at.track) edit([{ op: 'add', path: m.path, track: m.kind === 'audio' && at.track === 'video' ? 'audio' : at.track, at: at.at }]); return }
    const files = [...e.dataTransfer.files].map(f => ({ name: f.name, size: f.size })); if (files.length) { toast('Finding ' + (files.length > 1 ? files.length + ' files' : files[0].name) + ' on this PC…'); engine({ t: 'studio.video.drop', files, ...at }) } })
  // ---- keys
  box.addEventListener('keydown', e => { if (e.target.closest('input,select,textarea')) return; const k = e.key
    if (k === ' ') { e.preventDefault(); playing ? stop() : start() } else if (k === 's' || k === 'S') split(); else if ((k === 'Delete' || k === 'Backspace') && sel) edit([{ op: 'delete', id: sel }]); else if (k === 'f' || k === 'F') full.click()
    else if (k === 'Escape') { e.stopPropagation(); box.classList.contains('full') ? box.classList.remove('full') : close() } else if (k === '+' || k === '=') { pps = Math.min(400, pps * 1.25); zoom.value = pps; draw(false) } else if (k === '-') { pps = Math.max(8, pps / 1.25); zoom.value = pps; draw(false) }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { T = Math.max(0, T + (k === 'ArrowLeft' ? -1 : 1) / (P?.fps ?? 30) * (e.shiftKey ? 30 : 1)); drawHead(); scrubbed() } })
  // ---- the engine's messages
  on('studio.video.state', m => { const firstTime = !P; P = m.p; ver++; screen.style.setProperty('--ar', P.w / P.h); if (sel && !clipOf(sel)) sel = null; if (m.touched?.length && m.ai) sel = m.touched[0]; name.textContent = P.name; draw(!firstTime, m.touched ?? []); if (m.ai && m.touched?.length) { const c = clipOf(m.touched[0]); if (c) { T = c.at; drawHead(); const sx = c.at * pps - scroller.clientWidth / 3; if (sx > scroller.scrollLeft + scroller.clientWidth * .6 || c.at * pps < scroller.scrollLeft) scroller.scrollTo({ left: Math.max(0, sx), behavior: 'auto' }) } } })
  /* Tiffany's hand: where her next step lands on this screen (the clip, the spot on its track, the button), brought into view first */
  function handAt(m) {
    if (m.op === 'state') return { t: scroller }; if (m.op === 'frame') return { t: screen }; if (m.op === 'export') return { t: exp }; if (m.op === 'name') return { t: name }
    const x = Math.max(0, +m.at || 0) * pps, w = Math.max(6, (+m.len || 1) * pps), px = m.id ? x + w * (m.spot ?? .5) : x + Math.min(40, w / 2); if (px + 24 > scroller.scrollLeft + scroller.clientWidth || px - 24 < scroller.scrollLeft) scroller.scrollTo({ left: Math.max(0, px - scroller.clientWidth / 3), behavior: 'auto' }) /* the very spot, in view */
    const n = m.id && nodes.get(m.id); if (n?.isConnected) return { t: n, spot: [m.spot ?? .5, .5] }
    const slot = m.op === 'scene' && lane('video').querySelector(`.vsslot[data-beat="${m.beat}"]`); if (slot) return { t: slot }
    const l = lane(m.track) ?? lane('video'), r = l.getBoundingClientRect(); return { t: { x: r.left + x + Math.min(40, w / 2), y: r.top + r.height / 2 } }
  }
  on('studio.video.hand', m => { if (box.hidden || playing) return; const a = handAt(m), o = { spot: a.spot, home: box }; m.op === 'state' ? hand.to(a.t, m.say, o) : hand.point(a.t, m.say, o) })
  on('studio.video.ai', m => { chip.hidden = !m.on; chip.lastChild.textContent = m.text || 'Tiffany is editing…'; box.classList.toggle('ai', !!m.on) })
  on('studio.video.show', () => open())
  on('studio.video.frame', m => { if (!m.url || playing) return; still.src = m.url + (m.url.includes('?') ? '&' : '?') + 'v=' + (++lastFrame); still.hidden = false; T = m.at; drawHead() })
  on('studio.video.progress', m => { bar.hidden = false; bar.style.setProperty('--p', m.p ?? 0); bar.lastChild.textContent = m.err ? 'Did not finish' : m.done ? (m.kind === 'proxy' ? 'Preview ready' : 'Saved') : (m.kind === 'proxy' ? 'Preview ' : 'Exporting ') + Math.round((m.p ?? 0) * 100) + '%'; bar.classList.toggle('bad', !!m.err); bar.classList.toggle('done', !!m.done && !m.err)
    if (m.done) { setTimeout(() => { if (bar.classList.contains('done') || bar.classList.contains('bad')) bar.hidden = true }, 4000); if (m.kind === 'proxy' && m.url) { proxy = m.url; proxyAt = ver; toast('The preview is ready. Press Play.') } else if (m.to && !m.err) toast('Saved ' + m.to) } })
  function open(p) { const was = box.hidden; box.hidden = false; sai.recall(); if (was) { engine({ t: 'studio.video.open', path: p }); box.focus({ preventScroll: true }) } else if (p) engine({ t: 'studio.video.open', path: p }); requestAnimationFrame(() => draw(false)) }
  function close() { stop(); hand.hide(); if (!box.hidden) engine({ t: 'studio.stop', app: 'video', closed: true }) /* closed: its Tiffany stops too */; box.hidden = true; box.classList.remove('full') }
  addEventListener('resize', () => { if (!box.hidden) draw(false) })
  sai.node.addEventListener('fold', () => requestAnimationFrame(() => draw(false)))
  const api = { open, close, ask: () => { open(); sai.focus() }, isVideo: p => VIDEO.test(p ?? ''), get open_() { return !box.hidden } }
  window.__studio = { ...(window.__studio ?? {}), video: api }
  return api
}
