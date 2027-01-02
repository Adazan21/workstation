// Photos, Music and Videos: Workstation's own, in place of Windows' Photos, Media Player (Groove) and Movies & TV (which can't show
// without Explorer). Each is a window of its own (own.js), opened from the launcher or by a double-click on a picture, song or video in
// Files (own.js openOwn: only where Windows' choice for that kind of file is one of those apps; your own VLC or IrfanView still opens).
//   Photos   your Pictures folder as a gallery (Windows' own thumbnails, so it is quick with thousands); a picture opens out of its tile;
//            next and previous in its folder (arrows, the strip at the bottom, a swipe), zoom at the pointer (the wheel, +/-, double-click
//            for real size), drag to look around, rotate (R; only how it shows, the file is never changed), a slideshow (S), its details
//            (I), show in Files, delete (asks first; to the Recycle Bin).
//   Music    opens straight on your Music folder: every folder a click from playing (Play, Shuffle), songs with their own titles,
//            artists and covers (from their tags), a queue that is the folder, shuffle and repeat, and Windows' own media keys and its
//            media controls (and the music pill) see what's playing. It remembers the folder and the volume.
//   Videos   your Videos folder, with "Carry on watching" for what you stopped in the middle of; plays at once, starts where you left
//            off (Start over is one tap), subtitles beside the video (.srt, .vtt with the same name) found by themselves, speed, the
//            controls fade away while it plays and come back with the mouse.
// Files come through the engine's private address on this PC (app/ownapps.mjs: only the files asked for, a random key in each).
import { el, ico, host, on } from './link.js'
import { own, sheet, btn, tbtn, I, mmss, day, folderOf, dirOf, nameOf, stem, calm, playPause, sliders } from './own.js'
import { openApp } from './appwin.js'
import { sure } from './dialog.js'

const size = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : b < 1073741824 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1073741824).toFixed(2) + ' GB'
const wait = ms => new Promise(r => setTimeout(r, ms))
/// a node's new contents, leaving out the ones that aren't there (the DOM would write them as the word "null")
const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter(k => k != null && k !== false))

// ---- Windows' own thumbnails, through the shell core (files.thumbs; at most 256 pixels), asked for a few at a time
function thumbs(ask) {
  const have = new Map(), want = new Map(); let t = 0
  on('shell.ev', m => { if (m.ev !== 'files.thumb') return; const d = m.data ?? {}, k = d.size + '|' + d.path, l = want.get(k); have.set(k, d.img ?? ''); if (have.size > 4000) have.delete(have.keys().next().value); if (l) { want.delete(k); for (const f of l) f(d.img ?? '') } })
  return (p, s = 256) => new Promise(ok => { const k = s + '|' + p; if (have.has(k)) return ok(have.get(k)); const l = want.get(k); if (l) return l.push(ok); want.set(k, [ok]); clearTimeout(t); t = setTimeout(() => { const ps = [...want.keys()].filter(x => x.startsWith(s + '|')).map(x => x.slice(String(s).length + 1)); if (ps.length) ask('files.thumbs', { paths: ps, size: s }) }, 30); setTimeout(() => { if (want.get(k)) { want.delete(k); ok('') } }, 8000) })
}
/// each file's private address (own url), kept
function links() {
  const got = new Map()
  return async paths => { const need = paths.filter(p => !got.has(p)); for (let i = 0; i < need.length; i += 300) { const r = await own('url', { paths: need.slice(i, i + 300) }); if (r.ok) for (const [p, u] of Object.entries(r.data.urls)) got.set(p, u) } return paths.map(p => got.get(p) ?? null) }
}
/// a tile's picture: Windows' thumbnail as it comes; a picture of its own when Windows has none
function tileImg(img, path, thumb, link, fallback) {
  let io = new IntersectionObserver(async es => { if (!es.some(e => e.isIntersecting)) return; io.disconnect(); io = null
    const t = await thumb(path); if (t) { img.src = t; return } if (!fallback) return; const [u] = await link([path]); if (!u) return; if (fallback === 'video') { const f = await frame(u); if (f) img.src = f } else img.src = u }, { rootMargin: '300px' })
  io.observe(img); img.onload = () => img.classList.add('in')
}

/// a picture from a video Windows has no thumbnail for (a .webm, say): a frame a little way in, two videos at a time
let grabbing = 0; const grabQ = []
async function frame(u) {
  if (grabbing >= 2) await new Promise(r => grabQ.push(r)); grabbing++
  try { const v = el('video', { muted: true, preload: 'auto', crossOrigin: 'anonymous' }); v.muted = true; v.src = u
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no; setTimeout(no, 6000) }); v.currentTime = Math.min(1.5, (isFinite(v.duration) ? v.duration : 3) / 3); await new Promise((ok, no) => { v.onseeked = ok; setTimeout(ok, 3000) })
    const k = 320 / Math.max(1, v.videoWidth), c = el('canvas', { width: Math.round(v.videoWidth * k) || 320, height: Math.round(v.videoHeight * k) || 180 }); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); v.removeAttribute('src'); v.load(); return c.toDataURL('image/jpeg', .8) }
  catch { return '' } finally { grabbing--; grabQ.shift()?.() }
}

// ---- the folder view Photos and Videos share: the folder's folders, then its files as tiles
function gallery({ root, ask, kinds, label, empty, openIt, thumb, link, crumbs }) {
  const grid = el('div', { class: 'ga-grid', role: 'list' }), head = el('div', { class: 'ga-head' }), box = el('div', { class: 'ga', 'aria-label': label }, head, el('div', { class: 'ga-scroll' }, grid)), G = { path: null, data: null, top: null } /* top: Up goes no higher than the folder it started in (your Pictures), unless it started elsewhere */
  root.append(box)
  async function go(p, keep) {
    const r = await own('dir', { path: p, kinds }); if (!r.ok) { grid.replaceChildren(el('div', { class: 'ga-none' }, el('b', {}, 'This folder could not be read'), el('p', {}, r.error))); return null }
    G.path = r.data.path; G.data = r.data; const low = G.path.toLowerCase(); if (!G.top || !(low + '\\').startsWith(G.top.toLowerCase() + '\\')) G.top = G.path; draw(keep); return r.data
  }
  function draw() {
    const d = G.data; put(head, d.parent && d.path.toLowerCase() !== G.top?.toLowerCase() ? btn('Up a folder', I.up, () => go(d.parent)) : null, el('div', { class: 'ga-title' }, el('b', {}, d.name), el('small', {}, `${d.files.length} ${label.toLowerCase()}${d.dirs.length ? ` · ${d.dirs.length} folder${d.dirs.length === 1 ? '' : 's'}` : ''}`)), el('i', { class: 'o3fill' }), btn('Show in Files', I.show, () => openApp('files', { target: { path: d.path } })))
    const tiles = [d.dirs.length ? el('div', { class: 'ga-dirs', role: 'listitem' }, d.dirs.map((f, i) => el('button', { type: 'button', class: 'ga-dir', title: f.name, style: `animation-delay:${Math.min(i, 12) * 18}ms`, onclick: () => go(f.path) }, el('i', { class: 'ga-dico' }, ico(I.folder)), el('span', {}, f.name)))) : null,
      ...d.files.map((f, i) => { const img = el('img', { alt: '', draggable: false, decoding: 'async' }); tileImg(img, f.path, thumb, link, f.kind === 'image' ? true : 'video')
        return el('button', { type: 'button', class: 'ga-tile ' + f.kind, role: 'listitem', title: f.name, 'data-i': i, style: `--d:${Math.min(i, 24) * 14}ms`, onclick: e => openIt(d.files, i, e.currentTarget) }, img, f.kind === 'video' ? el('i', { class: 'ga-play' }, ico(I.play)) : null, el('span', { class: 'ga-name' }, stem(f.name))) })]
    grid.replaceChildren(...tiles.filter(Boolean)); if (!d.dirs.length && !d.files.length) grid.append(el('div', { class: 'ga-none' }, el('b', {}, empty[0]), el('p', {}, empty[1])))
    box.querySelector('.ga-scroll').scrollTop = 0
  }
  const tileOf = i => grid.querySelector(`.ga-tile[data-i="${i}"]`)
  return { go, box, tileOf, get path() { return G.path }, get data() { return G.data } }
}

// =========================================================================================== Photos
export function photosApp({ root, args, title, toast, ask }) {
  sheet()
  const thumb = thumbs(ask), link = links(), app = el('div', { class: 'o3 ph' }); root.replaceChildren(app)
  const V = { list: [], i: -1, z: 1, fit: 1, x: 0, y: 0, rot: {}, show: false, slide: 0, info: false }
  const gal = gallery({ root: app, ask, kinds: ['image'], label: 'Photos', empty: ['No pictures here', 'Pictures you save or take with Camera show here.'], thumb, link, openIt: (l, i, from) => open(l, i, from) })

  // ---- the viewer
  const img = el('img', { class: 'ph-img', alt: '', draggable: false }), stage = el('div', { class: 'ph-stage' }, img)
  const name = el('b', { class: 'ph-name' }), pos = el('small', { class: 'ph-pos' }), zoomTxt = el('span', { class: 'ph-zoom' })
  const strip = el('div', { class: 'ph-strip', role: 'listbox', 'aria-label': 'Pictures in this folder' })
  const info = el('aside', { class: 'ph-info', hidden: true, 'aria-label': 'Details' })
  const slideB = btn('Slideshow (S)', I.slides, () => slides()), infoB = btn('Details (I)', I.info, () => { V.info = !V.info; details() })
  const bar = el('div', { class: 'ph-bar' }, btn('Back to the folder (Escape)', I.left, () => close()), el('div', { class: 'ph-t' }, name, pos), el('i', { class: 'o3fill' }),
    btn('Zoom out (-)', I.zoomout, () => zoomBy(1 / 1.25)), zoomTxt, btn('Zoom in (+)', I.zoomin, () => zoomBy(1.25)), btn('Rotate (R)', I.rotate, () => rotate()), el('i', { class: 'o3gap' }), slideB, infoB,
    btn('Show in Files', I.show, () => { const f = cur(); if (f) openApp('files', { target: { path: dirOf(f.path) }, select: [f.path] }) }), btn('Delete (Delete)', I.trash, () => remove(), 'danger'))
  const prevB = el('button', { type: 'button', class: 'ph-nav prev', 'aria-label': 'Previous (Left)', title: 'Previous (Left)', onclick: () => step(-1) }, ico(I.left)), nextB = el('button', { type: 'button', class: 'ph-nav next', 'aria-label': 'Next (Right)', title: 'Next (Right)', onclick: () => step(1) }, ico(I.right))
  const back = el('div', { class: 'ph-back', 'aria-hidden': 'true' })
  const viewer = el('div', { class: 'ph-view', hidden: true, tabindex: '-1', 'aria-label': 'Picture' }, back, bar, el('div', { class: 'ph-mid' }, stage, prevB, nextB, info), strip)
  app.append(viewer)
  const cur = () => V.list[V.i] ?? null

  async function open(list, i, from) {
    V.list = list; V.show = true; viewer.hidden = false; app.classList.add('viewing'); stripDraw(); await showAt(i, from); viewer.focus({ preventScroll: true })
  }
  async function showAt(i, from) {
    if (!V.list.length) return close(); V.i = (i + V.list.length) % V.list.length; const f = cur(); V.z = 1; V.x = V.y = 0
    name.textContent = stem(f.name); pos.textContent = `${V.i + 1} of ${V.list.length}`; title(f.name); stripMark()
    const [u] = await link([f.path]); if (V.list[V.i] !== f) return; if (!u) { toast('That picture is not there any more.'); return }
    const fresh = new Image(); fresh.decoding = 'async'; fresh.src = u
    let ok = true; try { await fresh.decode() } catch { ok = false }
    if (V.list[V.i] !== f) return
    if (!ok) { const t = await thumb(f.path); img.src = t || ''; img.dataset.w = 256; img.dataset.h = 256; if (!t) toast('This kind of picture can\'t show here. Show in Files opens it with another app.') }
    else { img.src = u; img.dataset.w = fresh.naturalWidth; img.dataset.h = fresh.naturalHeight }
    layout(); if (from && !calm()) zoomFrom(from); else if (!calm()) { img.classList.remove('swap'); void img.offsetWidth; img.classList.add('swap') }
    details(); prefetch(); if (V.i >= 0) gal.tileOf(V.i)?.scrollIntoView({ block: 'nearest' })
  }
  const prefetch = async () => { const n = [V.list[(V.i + 1) % V.list.length], V.list[(V.i - 1 + V.list.length) % V.list.length]].filter(Boolean); for (const u of await link(n.map(f => f.path))) if (u) { const x = new Image(); x.src = u } }
  /// the picture grows out of the tile it was opened from
  /// the stage moves and scales so the picture sits exactly on the tile, cropped to it, then lets go: it grows out of the tile
  function tileFrame(tile) {
    const a = tile.getBoundingClientRect(), b = img.getBoundingClientRect(), s = stage.getBoundingClientRect(); if (!a.width || !b.width) return null
    const k = Math.max(a.width / b.width, a.height / b.height), cx = b.left + b.width / 2, cy = b.top + b.height / 2, ox = cx - s.left, oy = cy - s.top, w = a.width / k, h = a.height / k
    return { origin: `${ox}px ${oy}px`, transform: `translate(${a.left + a.width / 2 - cx}px, ${a.top + a.height / 2 - cy}px) scale(${k})`, clipPath: `inset(${oy - h / 2}px ${s.width - ox - w / 2}px ${s.height - oy - h / 2}px ${ox - w / 2}px round ${14 / k}px)` }
  }
  function zoomFrom(tile) {
    const f = tileFrame(tile); if (!f) return; stage.style.transformOrigin = f.origin
    back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }); for (const n of [bar, strip]) n.animate([{ opacity: 0, transform: n === bar ? 'translateY(-8px)' : 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 80, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'backwards' })
    stage.animate([{ transform: f.transform, clipPath: f.clipPath }, { transform: 'none', clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 440, easing: 'cubic-bezier(.2,.9,.2,1)' })
  }
  function layout() {
    const w = +img.dataset.w || 1, h = +img.dataset.h || 1, r = (V.rot[cur()?.path] ?? 0) % 360, side = r % 180 !== 0, box = stage.getBoundingClientRect()
    const room = box.width > 500 ? 28 : 12 /* a little air round the picture */; V.fit = Math.min(1, Math.min((box.width - room * 2) / (side ? h : w), (box.height - room * 2) / (side ? w : h))) || 1
    img.style.width = w + 'px'; img.style.height = h + 'px'; place()
  }
  function place() { const r = V.rot[cur()?.path] ?? 0, s = V.fit * V.z; img.style.transform = `translate(-50%, -50%) translate(${V.x}px, ${V.y}px) rotate(${r}deg) scale(${s})`; zoomTxt.textContent = Math.round(s * 100) + '%'; viewer.classList.toggle('zoomed', V.z > 1.001) }
  function zoomBy(k, cx, cy) {
    const box = stage.getBoundingClientRect(), z = Math.max(1, Math.min(12 / V.fit, V.z * k)); cx ??= box.left + box.width / 2; cy ??= box.top + box.height / 2
    const ox = cx - (box.left + box.width / 2), oy = cy - (box.top + box.height / 2), f = z / V.z; V.x = ox - (ox - V.x) * f; V.y = oy - (oy - V.y) * f; V.z = z; if (z === 1) V.x = V.y = 0
    img.classList.toggle('glide', !calm()); place()
  }
  function rotate() { const f = cur(); if (!f) return; V.rot[f.path] = (V.rot[f.path] ?? 0) + 90; img.classList.toggle('glide', !calm()); V.z = 1; V.x = V.y = 0; layout() }
  stage.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY / 400), e.clientX, e.clientY) }, { passive: false })
  stage.addEventListener('dblclick', e => { if (V.z > 1.001) zoomBy(1 / V.z, e.clientX, e.clientY); else zoomBy(1 / V.fit, e.clientX, e.clientY) })
  let drag = null
  stage.addEventListener('pointerdown', e => { if (e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y, t: performance.now() }; stage.setPointerCapture(e.pointerId); img.classList.remove('glide') })
  stage.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (V.z > 1.001) { V.x = drag.vx + dx; V.y = drag.vy + dy; place() } else { V.x = dx * .9; place() } })
  stage.addEventListener('pointerup', e => { if (!drag) return; const dx = e.clientX - drag.x, quick = performance.now() - drag.t < 500; drag = null; if (V.z <= 1.001) { V.x = 0; img.classList.toggle('glide', !calm()); place(); if (Math.abs(dx) > 70 || quick && Math.abs(dx) > 30) step(dx < 0 ? 1 : -1) } })
  new ResizeObserver(() => { if (V.show) layout() }).observe(stage)
  function step(d) { if (V.list.length < 2) return; stopSlides(false); showAt(V.i + d) }
  function close() {
    stopSlides(false); const t = gal.tileOf(V.i); V.show = false; title('')
    const done = () => { viewer.hidden = true; app.classList.remove('viewing'); img.removeAttribute('src'); t?.focus({ preventScroll: true }) }
    if (!t || calm() || V.z > 1.001) return done(); t.scrollIntoView({ block: 'nearest' }); const f = tileFrame(t); if (!f) return done(); stage.style.transformOrigin = f.origin
    back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' }).finished.then(() => back.getAnimations().forEach(a => a.cancel()), () => { })
    stage.animate([{ transform: 'none', clipPath: 'inset(0px 0px 0px 0px round 0px)' }, { transform: f.transform, clipPath: f.clipPath }], { duration: 320, easing: 'cubic-bezier(.4,0,.2,1)' }).finished.then(done, done)
    for (const n of [bar, strip, prevB, nextB, info]) n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.then(() => n.getAnimations().forEach(a => a.cancel()))
  }
  // ---- the strip of the folder's pictures
  function stripDraw() { strip.replaceChildren(...V.list.map((f, i) => { const t = el('img', { alt: '', draggable: false }); tileImg(t, f.path, s => thumb(s, 96), link, true); return el('button', { type: 'button', class: 'ph-s', role: 'option', 'data-i': i, title: f.name, onclick: () => { stopSlides(false); showAt(i) } }, t) })) }
  function stripMark() { for (const b of strip.querySelectorAll('.ph-s')) { const on = +b.dataset.i === V.i; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)) } const b = strip.querySelector('.ph-s.on'); if (b) strip.scrollTo({ left: b.offsetLeft - strip.clientWidth / 2 + b.offsetWidth / 2, behavior: calm() ? 'auto' : 'smooth' }) }
  // ---- the slideshow: one picture every 4 seconds; any key or click ends it
  function slides() { if (V.slide) return stopSlides(true); viewer.classList.add('slides'); slideB.setAttribute('aria-pressed', 'true'); toast('Slideshow: any key ends it.'); const next = () => { V.slide = setTimeout(async () => { await showAt(V.i + 1); if (V.slide) next() }, 4000) }; V.slide = -1; next() }
  function stopSlides(say) { if (!V.slide) return; clearTimeout(V.slide); V.slide = 0; viewer.classList.remove('slides'); slideB.setAttribute('aria-pressed', 'false'); if (say) toast('Slideshow ended.') }
  // ---- details
  function details() { info.hidden = !V.info; infoB.setAttribute('aria-pressed', String(V.info)); const f = cur(); if (!V.info || !f) return
    const row = (k, v) => el('div', { class: 'ph-ir' }, el('small', {}, k), el('span', {}, v))
    info.replaceChildren(el('b', {}, 'Details'), row('Name', f.name), row('Size', `${img.dataset.w} × ${img.dataset.h} · ${size(f.size)}`), row('Changed', new Date(f.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })), row('Folder', dirOf(f.path))) }
  async function remove() {
    const f = cur(); if (!f) return; stopSlides(false)
    if (!await sure({ title: `Delete "${stem(f.name)}"?`, text: 'It goes to the Recycle Bin, so you can still get it back from there.', ok: 'Delete', no: 'Keep it', danger: true })) return viewer.focus()
    const r = await ask('files.op', { op: 'delete', items: [f.path] }); if (!r.ok) return toast('It could not be deleted: ' + r.error); if (r.data?.refused) return toast(r.data.refused)
    if (!calm()) await img.animate([{ opacity: 1, transform: img.style.transform }, { opacity: 0, transform: img.style.transform + ' translateY(30px) scale(.92)' }], { duration: 240, easing: 'ease-in' }).finished
    const i = V.i; V.list = V.list.filter(x => x !== f); if (gal.data) gal.data.files = gal.data.files.filter(x => x.path !== f.path); stripDraw(); if (!V.list.length) return close(); showAt(Math.min(i, V.list.length - 1)); setTimeout(() => gal.go(gal.path), 1200)
  }
  viewer.addEventListener('keydown', e => {
    if (V.slide && !['Shift', 'Control', 'Alt'].includes(e.key)) { e.preventDefault(); return stopSlides(true) }
    const k = e.key; if (k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); step(1) } else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); step(-1) } else if (k === 'Home') showAt(0); else if (k === 'End') showAt(V.list.length - 1)
    else if (k === 'Escape') { e.preventDefault(); if (V.z > 1.001) zoomBy(1 / V.z); else close() } else if (k === '+' || k === '=') zoomBy(1.25); else if (k === '-') zoomBy(1 / 1.25); else if (k === '0') zoomBy(1 / V.z)
    else if (k.toLowerCase() === 'r' && !e.ctrlKey) rotate(); else if (k.toLowerCase() === 's' && !e.ctrlKey) slides(); else if (k.toLowerCase() === 'i' && !e.ctrlKey) { V.info = !V.info; details() } else if (k === 'Delete') remove()
  })
  viewer.addEventListener('pointerdown', () => stopSlides(true), true)

  async function start(a) {
    const p = typeof a.path === 'string' ? a.path : null
    if (p) { const d = await gal.go(dirOf(p)); const i = d ? d.files.findIndex(f => f.path.toLowerCase() === p.toLowerCase()) : -1; if (d && i >= 0) return open(d.files, i, null); if (!d) return; toast('That picture is not there any more.') }
    else if (!gal.path) { const home = await folderOf(ask, 'pictures'); if (home) await gal.go(home); else gal.box.replaceChildren(el('div', { class: 'ga-none' }, el('b', {}, 'Your Pictures folder could not be found'))) }
  }
  start(args)
  return { again: a => { if (a.path) start(a) }, state: () => ({ ...V, folder: gal.path }) }
}

// =========================================================================================== Music
export function musicApp({ root, args, title, toast, ask }) {
  sheet()
  const M = { folder: null, home: null, data: null, queue: [], order: [], at: -1, shuffle: false, repeat: 'off', tags: {}, art: null, vol: 0.8, kept: {} }
  const audio = el('audio', { preload: 'auto' }), link = links()
  const side = el('nav', { class: 'mu-side', 'aria-label': 'Folders' }), list = el('div', { class: 'mu-list', role: 'list', 'aria-label': 'Songs' })
  const cover = el('div', { class: 'mu-cover' }), hname = el('h2', { class: 'mu-h' }), hsub = el('small', { class: 'mu-hs' })
  const head = el('header', { class: 'mu-head' }, cover, el('div', { class: 'mu-ht' }, el('small', { class: 'mu-kind' }, 'Folder'), hname, hsub, el('div', { class: 'mu-hb' }, el('button', { type: 'button', class: 'o3t main', onclick: () => playFolder(false) }, ico(I.play), 'Play'), el('button', { type: 'button', class: 'o3t', onclick: () => playFolder(true) }, ico(...I.shuffle), 'Shuffle'), btn('Show in Files', I.show, () => { if (M.folder) openApp('files', { target: { path: M.folder } }) }))))
  const main = el('section', { class: 'mu-main' }, head, list)
  // the player along the bottom
  const nArt = el('div', { class: 'mu-nart' }), nT = el('b', { class: 'mu-nt' }, 'Nothing playing'), nA = el('small', { class: 'mu-na' }, 'Pick a song, or Play a folder')
  const playB = btn('Play (Space)', I.play, () => toggle(), 'fill mu-pp'), prevB = btn('Previous (Ctrl+Left)', I.prev, () => skip(-1), 'fill'), nextB = btn('Next (Ctrl+Right)', I.next, () => skip(1), 'fill')
  const shufB = btn('Shuffle', I.shuffle, () => { M.shuffle = !M.shuffle; reorder(); dress() }), repB = btn('Repeat', I.repeat, () => { M.repeat = M.repeat === 'off' ? 'all' : M.repeat === 'all' ? 'one' : 'off'; dress() })
  const cur = el('span', { class: 'mu-time' }, '0:00'), all = el('span', { class: 'mu-time' }, '0:00'), fill = el('i', { class: 'mu-fill' }), knob = el('i', { class: 'mu-knob' })
  const seek = el('div', { class: 'mu-seek', role: 'slider', tabindex: '0', 'aria-label': 'Position', 'aria-valuemin': 0 }, el('i', { class: 'mu-track' }), fill, knob)
  const vol = el('input', { type: 'range', class: 'mu-vol', min: 0, max: 1, step: 0.01, value: M.vol, 'aria-label': 'Volume', oninput: () => { audio.volume = M.vol = +vol.value; audio.muted = false; dress(); keepSoon() } }), volB = btn('Mute', I.vol, () => { audio.muted = !audio.muted; dress() })
  sliders(vol) /* the thumb grows while held and a bubble says how loud (own.js) */
  const now = el('footer', { class: 'mu-now' }, el('div', { class: 'mu-nl' }, nArt, el('div', { class: 'mu-nw' }, nT, nA)), el('div', { class: 'mu-nc' }, el('div', { class: 'mu-btns' }, shufB, prevB, playB, nextB, repB), el('div', { class: 'mu-bar' }, cur, seek, all)), el('div', { class: 'mu-nr' }, volB, vol))
  const glow = el('div', { class: 'mu-glow', 'aria-hidden': 'true' })
  const app = el('div', { class: 'o3 mu' }, glow, side, main, now, audio); root.replaceChildren(app)
  new ResizeObserver(() => app.classList.toggle('narrow', app.clientWidth < 760)).observe(app)

  async function go(p) {
    const r = await own('dir', { path: p, kinds: ['audio'] }); if (!r.ok) { list.replaceChildren(el('div', { class: 'mu-none' }, el('b', {}, 'This folder could not be read'), el('p', {}, r.error))); return null }
    M.folder = r.data.path; M.data = r.data; M.side = r.data
    const inHome = x => M.home && (x.toLowerCase() + '\\').startsWith(M.home.toLowerCase().replace(/\\$/, '') + '\\')
    if (!r.data.dirs.length && r.data.parent && inHome(r.data.parent)) { const up = await own('dir', { path: r.data.parent, kinds: ['audio'] }); if (up.ok && M.folder === r.data.path) M.side = up.data } /* an album with no folders inside: its neighbours stay a click away */
    drawSide(); drawList(); own('keep', { k: 'music', v: { folder: M.folder, vol: M.vol } }); words(r.data.files); return r.data
  }
  function drawSide() {
    const d = M.side ?? M.data, fold = f => el('div', { class: 'mu-f' + (f.path === M.folder ? ' on' : ''), role: 'listitem' }, el('button', { type: 'button', class: 'mu-fn', title: f.name, onclick: () => go(f.path) }, el('i', {}, ico(I.folder)), el('span', {}, f.name)), btn('Play ' + f.name, I.play, async () => { const x = await go(f.path); if (x) playFolder(false) }, 'fill mu-fp'))
    put(side, el('div', { class: 'mu-sh' }, el('b', {}, d.path.toLowerCase() === M.home?.toLowerCase() ? 'Music' : d.name), d.parent && M.home && d.path.toLowerCase() !== M.home.toLowerCase() ? btn('Up a folder', I.up, () => go(d.parent)) : null), el('div', { class: 'mu-fl', role: 'list' }, d.dirs.map(fold)), !d.dirs.length ? el('p', { class: 'mu-sn' }, 'No folders inside this one.') : null)
  }
  function drawList() {
    const d = M.data; hname.textContent = d.name; hsub.textContent = d.files.length ? `${d.files.length} song${d.files.length === 1 ? '' : 's'}` : 'No songs here'; head.querySelectorAll('.mu-hb .o3t').forEach(b => { b.disabled = !d.files.length })
    list.replaceChildren(...d.files.map((f, i) => { const t = M.tags[f.path] ?? {}, playing = M.queue[M.at]?.path === f.path
      return el('div', { class: 'mu-row' + (playing ? ' on' : '') + (playing && !audio.paused ? ' live' : ''), role: 'listitem', tabindex: '0', 'data-p': f.path, style: `--d:${Math.min(i, 20) * 12}ms`, ondblclick: () => playFrom(d.files, i), onkeydown: e => { if (e.key === 'Enter') playFrom(d.files, i); else if (e.key === 'ArrowDown') e.currentTarget.nextElementSibling?.focus(); else if (e.key === 'ArrowUp') e.currentTarget.previousElementSibling?.focus() } },
        el('span', { class: 'mu-no' }, el('b', {}, String(i + 1)), el('i', { class: 'mu-eq', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))), btn('Play ' + (t.title || stem(f.name)), I.play, () => playFrom(d.files, i), 'fill mu-rp'),
        el('span', { class: 'mu-rt' }, el('b', {}, t.title || stem(f.name)), el('small', {}, t.artist || '')), el('span', { class: 'mu-ra' }, t.album || ''), el('span', { class: 'mu-rs' }, size(f.size))) }))
    if (!d.files.length) list.append(el('div', { class: 'mu-none' }, el('div', { class: 'mu-noneart', 'aria-hidden': 'true' }, ico(...MUSICNOTE)), el('b', {}, d.dirs.length ? 'Pick a folder' : 'No songs here'), el('p', {}, d.dirs.length ? 'Each folder on the left plays with one click.' : 'Songs you put in your Music folder show here.')))
    folderArt()
  }
  /// the songs' own titles, artists and albums, a few at a time
  async function words(files) { const need = files.map(f => f.path).filter(p => !M.tags[p]); for (let i = 0; i < need.length; i += 40) { const r = await own('tags.many', { paths: need.slice(i, i + 40) }); if (!r.ok) return; Object.assign(M.tags, r.data.tags); if (M.data?.files === files) drawList() } }
  let artFor = null
  async function folderArt() { const f = M.data?.files[0]; if (!f) { cover.replaceChildren(el('i', {}, ico(I.folder))); return } if (artFor === f.path) return; artFor = f.path; const r = await own('tags', { path: f.path }); if (artFor !== f.path) return; cover.replaceChildren(r.ok && r.data.art ? el('img', { src: r.data.art, alt: '' }) : el('i', {}, ico(...MUSICNOTE))) }

  // ---- playing
  function playFolder(shuf) { const f = M.data?.files ?? []; if (!f.length) return; M.shuffle = shuf; playFrom(f, shuf ? Math.floor(Math.random() * f.length) : 0) }
  function playFrom(files, i) { M.queue = files.slice(); M.at = i; reorder(); load(true) }
  function reorder() { const n = M.queue.length, first = M.at; M.order = [...Array(n).keys()]; if (M.shuffle) { for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [M.order[i], M.order[j]] = [M.order[j], M.order[i]] } const k = M.order.indexOf(first); if (k > 0) [M.order[0], M.order[k]] = [M.order[k], M.order[0]] } }
  async function load(play) {
    const f = M.queue[M.at]; if (!f) return; const [u] = await link([f.path]); if (M.queue[M.at] !== f) return; if (!u) { toast('That song is not there any more.'); return skip(1) }
    audio.src = u; audio.volume = M.vol; if (play) audio.play().catch(e => toast('It could not play: ' + e.message))
    const t = M.tags[f.path] ?? {}; nT.textContent = t.title || stem(f.name); nA.textContent = t.artist || dirOf(f.path).split(/[\\/]/).pop(); title(nT.textContent)
    nArt.replaceChildren(el('i', {}, ico(...MUSICNOTE))); M.art = null; if (!calm()) { now.classList.remove('change'); void now.offsetWidth; now.classList.add('change') }
    const r = await own('tags', { path: f.path }); if (M.queue[M.at] !== f) return; if (r.ok) { M.tags[f.path] = { title: r.data.title, artist: r.data.artist, album: r.data.album }; M.art = r.data.art ?? null; if (r.data.title) nT.textContent = r.data.title; if (r.data.artist) nA.textContent = r.data.artist; title(nT.textContent) }
    nArt.replaceChildren(M.art ? el('img', { src: M.art, alt: '' }) : el('i', {}, ico(...MUSICNOTE))); glow.style.backgroundImage = M.art ? `url("${M.art}")` : ''; app.classList.toggle('lit', !!M.art)
    session(); mark()
  }
  function skip(d) { const n = M.queue.length; if (!n) return; if (d < 0 && audio.currentTime > 3) { audio.currentTime = 0; return } const k = M.order.indexOf(M.at), next = k + d; if (next >= n || next < 0) { if (M.repeat === 'all') M.at = M.order[(next + n) % n]; else { audio.pause(); audio.currentTime = 0; return } } else M.at = M.order[next]; load(true) }
  function toggle() { if (!audio.src) return playFolder(false); audio.paused ? audio.play().catch(() => { }) : audio.pause() }
  audio.addEventListener('ended', () => { if (M.repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => { }) } else skip(1) })
  let failing = 0 /* songs in a row that couldn't play: never round and round a folder of them */
  audio.addEventListener('error', () => { if (!audio.getAttribute('src')) return; failing++; if (failing >= Math.max(1, M.queue.length)) { toast('None of these songs can play here.'); failing = 0; return } toast('This song can\'t play here.'); setTimeout(() => skip(1), 800) })
  audio.addEventListener('playing', () => { failing = 0 })
  for (const ev of ['play', 'pause']) audio.addEventListener(ev, () => { dress(); mark(); if (navigator.mediaSession) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing'; if (!audio.paused) run() })
  audio.addEventListener('loadedmetadata', () => { lastS = -1; tick() })
  let raf = 0; const run = () => { cancelAnimationFrame(raf); const f = () => { tick(); if (!audio.paused) raf = requestAnimationFrame(f) }; raf = requestAnimationFrame(f) }
  let lastS = -1
  function tick() { const d = isFinite(audio.duration) ? audio.duration : 0, t = audio.currentTime, k = d ? t / d : 0; fill.style.width = k * 100 + '%'; knob.style.left = k * 100 + '%'; const s = Math.floor(t); if (s !== lastS) { lastS = s; cur.textContent = mmss(t); all.textContent = mmss(d); seek.setAttribute('aria-valuenow', s); seek.setAttribute('aria-valuemax', Math.round(d)); try { if (d && navigator.mediaSession?.setPositionState) navigator.mediaSession.setPositionState({ duration: d, position: Math.min(t, d), playbackRate: audio.playbackRate }) } catch { } } }
  const seekTo = e => { const b = seek.getBoundingClientRect(), d = audio.duration; if (!isFinite(d)) return; audio.currentTime = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * d; tick() }
  seek.onpointerdown = e => { seek.setPointerCapture(e.pointerId); seek.classList.add('held'); seekTo(e); seek.onpointermove = seekTo }; seek.onpointerup = () => { seek.onpointermove = null; seek.classList.remove('held') }
  seek.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); audio.currentTime = Math.max(0, audio.currentTime + (e.key === 'ArrowRight' ? 5 : -5)); tick() } }
  function dress() {
    const p = !audio.paused; playPause(playB, p) /* the triangle splits into the two bars and back (own.js) */; playB.title = p ? 'Pause (Space)' : 'Play (Space)'; playB.setAttribute('aria-label', playB.title); app.classList.toggle('playing', p)
    shufB.setAttribute('aria-pressed', String(M.shuffle)); repB.setAttribute('aria-pressed', String(M.repeat !== 'off')); repB.dataset.one = M.repeat === 'one' ? '1' : ''; repB.title = M.repeat === 'off' ? 'Repeat: off' : M.repeat === 'all' ? 'Repeat: the whole folder' : 'Repeat: this song'
    volB.replaceChildren(ico(...(audio.muted || M.vol === 0 ? I.mute : I.vol))); vol.style.setProperty('--v', (audio.muted ? 0 : M.vol) * 100 + '%'); vol.setAttribute('aria-valuetext', Math.round((audio.muted ? 0 : M.vol) * 100) + '%')
  }
  function mark() { for (const r of list.querySelectorAll('.mu-row')) { const on = M.queue[M.at]?.path === r.dataset.p; r.classList.toggle('on', on); r.classList.toggle('live', on && !audio.paused) } }
  /// Windows' media keys, its media controls and the music pill see what's playing here
  function session() {
    const ms = navigator.mediaSession; if (!ms) return; const f = M.queue[M.at], t = M.tags[f?.path] ?? {}
    try { ms.metadata = new MediaMetadata({ title: t.title || stem(f?.name), artist: t.artist || '', album: t.album || '', artwork: M.art ? [{ src: M.art, sizes: '512x512' }] : [] }) } catch { }
    for (const [a, h] of [['play', () => audio.play()], ['pause', () => audio.pause()], ['nexttrack', () => skip(1)], ['previoustrack', () => skip(-1)], ['seekto', d => { audio.currentTime = d.seekTime }]]) try { ms.setActionHandler(a, h) } catch { }
  }
  let keepT = 0; const keepSoon = () => { clearTimeout(keepT); keepT = setTimeout(() => own('keep', { k: 'music', v: { folder: M.folder, vol: M.vol } }), 600) }
  addEventListener('keydown', e => { if (e.defaultPrevented || document.querySelector('.dlg-wrap')) return; /* the whole window is this app: its keys work wherever the keyboard is */
    if (e.target.closest('input[type=search]')) return; const k = e.key
    if (k === ' ' && !e.target.closest('button,input')) { e.preventDefault(); toggle() } else if (e.ctrlKey && k === 'ArrowRight') { e.preventDefault(); skip(1) } else if (e.ctrlKey && k === 'ArrowLeft') { e.preventDefault(); skip(-1) }
    else if (!e.target.closest('input,.mu-seek') && (k === 'ArrowRight' || k === 'ArrowLeft') && audio.src && !e.target.closest('.mu-row')) { e.preventDefault(); audio.currentTime = Math.max(0, audio.currentTime + (k === 'ArrowRight' ? 5 : -5)) }
  })
  async function start(a) {
    if (!M.home) { M.home = await folderOf(ask, 'music'); const k = await own('kept'); if (k.ok) M.kept = k.data ?? {}; if (typeof M.kept.music?.vol === 'number') { M.vol = M.kept.music.vol; vol.value = M.vol } dress() }
    const p = typeof a.path === 'string' ? a.path : null
    if (p) { const d = await go(dirOf(p)); const i = d ? d.files.findIndex(f => f.path.toLowerCase() === p.toLowerCase()) : -1; if (i >= 0) return playFrom(d.files, i); if (d) toast('That song is not there any more.'); return }
    if (!M.folder) { const last = M.kept.music?.folder; if (!(last && await go(last))) { if (M.home) await go(M.home); else list.replaceChildren(el('div', { class: 'mu-none' }, el('b', {}, 'Your Music folder could not be found'))) } }
  }
  dress(); start(args)
  return { again: a => { if (a.path) start(a) }, state: () => ({ ...M, paused: audio.paused, src: audio.src, time: audio.currentTime }) }
}
const MUSICNOTE = ['M6 12V3.5l7-1.5V10', 'M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', 'M13 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z']

// =========================================================================================== Videos
export function videoApp({ root, args, title, toast, ask, state: win }) {
  sheet()
  const thumb = thumbs(ask), link = links(), app = el('div', { class: 'o3 vd' }); root.replaceChildren(app)
  const P = { file: null, kept: {}, speed: 1, subs: [], sub: -1, hideT: 0, maxed: false }
  const carry = el('section', { class: 'vd-carry', hidden: true, 'aria-label': 'Carry on watching' })
  app.append(carry)
  const gal = gallery({ root: app, ask, kinds: ['video'], label: 'Videos', empty: ['No videos here', 'Videos you save or make with Camera show here.'], thumb, link, openIt: (l, i) => play(l[i]) })

  const video = el('video', { class: 'vd-v', preload: 'auto', playsInline: true })
  const big = el('button', { type: 'button', class: 'vd-big', 'aria-label': 'Play', tabindex: '-1', onclick: () => toggle() }, ico(I.play))
  const vname = el('b', { class: 'vd-name' }), resume = el('div', { class: 'vd-resume', hidden: true })
  const cur = el('span', { class: 'vd-time' }, '0:00'), all = el('span', { class: 'vd-time' }, '0:00'), fill = el('i', { class: 'vd-fill' }), buf = el('i', { class: 'vd-buf' }), knob = el('i', { class: 'vd-knob' }), hover = el('span', { class: 'vd-hov', hidden: true })
  const seek = el('div', { class: 'vd-seek', role: 'slider', tabindex: '0', 'aria-label': 'Position', 'aria-valuemin': 0 }, el('i', { class: 'vd-track' }), buf, fill, knob, hover)
  const playB = btn('Play (Space)', I.play, () => toggle(), 'fill'), spB = tbtn('1×', () => { const L = [0.5, 0.75, 1, 1.25, 1.5, 2]; P.speed = L[(L.indexOf(P.speed) + 1) % L.length]; video.playbackRate = P.speed; spB.textContent = P.speed + '×' }, 'vd-sp'); spB.title = 'Speed'
  const ccB = btn('Subtitles (C)', I.cc, () => cc()), volB = btn('Mute (M)', I.vol, () => { video.muted = !video.muted; dress() })
  const vol = el('input', { type: 'range', class: 'mu-vol', min: 0, max: 1, step: 0.01, value: 1, 'aria-label': 'Volume', oninput: () => { video.volume = +vol.value; video.muted = false; dress() } })
  sliders(vol) /* the thumb grows while held and a bubble says how loud (own.js) */
  const fullB = btn('Full screen (F)', I.full, () => full())
  const ctl = el('div', { class: 'vd-ctl' }, el('div', { class: 'vd-row' }, cur, seek, all), el('div', { class: 'vd-row' }, btn('Back 10 seconds (Left)', I.back10, () => nudge(-10)), playB, btn('On 10 seconds (Right)', I.fwd10, () => nudge(10)), volB, vol, el('i', { class: 'o3fill' }), spB, ccB, fullB))
  const top = el('div', { class: 'vd-top' }, btn('Back to your videos (Escape)', I.left, () => back()), vname, el('i', { class: 'o3fill' }), btn('Show in Files', I.show, () => { if (P.file) openApp('files', { target: { path: dirOf(P.file.path) }, select: [P.file.path] }) }))
  const fail = el('div', { class: 'vd-fail', hidden: true }), sub = el('div', { class: 'vd-sub', hidden: true, 'aria-live': 'off' })
  const player = el('div', { class: 'vd-player', hidden: true, tabindex: '-1' }, video, sub, big, top, resume, ctl, fail)
  app.append(player)

  async function drawCarry() {
    const k = await own('kept'); if (k.ok) P.kept = k.data ?? {}; const l = Object.entries(P.kept.spots ?? {}).filter(([, s]) => s && s.t > 10 && s.d && s.t < s.d - 15).sort((a, b) => b[1].at - a[1].at).slice(0, 8)
    carry.hidden = !l.length; if (!l.length) return
    carry.replaceChildren(el('b', { class: 'vd-ch' }, 'Carry on watching'), el('div', { class: 'vd-cl' }, l.map(([p, s]) => { const img = el('img', { alt: '' }); tileImg(img, p, thumb, link, 'video')
      return el('button', { type: 'button', class: 'vd-c', title: nameOf(p), onclick: () => play({ path: p, name: nameOf(p), kind: 'video', size: 0, at: s.at }) }, el('div', { class: 'vd-cimg' }, img, el('i', { class: 'vd-cbar', style: `--vk:${(s.t / s.d * 100).toFixed(1)}%` })), el('span', {}, stem(nameOf(p))), el('small', {}, `${mmss(s.d - s.t)} left`)) })))
  }
  async function play(f) {
    P.file = f; fail.hidden = true; resume.hidden = true; vname.textContent = stem(f.name); title(f.name); player.hidden = false; app.classList.add('watching')
    if (!calm()) player.animate([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.9,.2,1)' })
    const [u] = await link([f.path]); if (P.file !== f) return; if (!u) return failed(/\.(avi|wmv|flv|mpe?g|3gp|ts|vob)$/i.test(f.name) ? 'Workstation\'s player doesn\'t know this kind of video (' + (/\.[^.]+$/.exec(f.name)?.[0].slice(1).toUpperCase() ?? '') + ').' : 'That video is not there any more.')
    for (const t of [...video.textTracks]) { t.mode = 'disabled'; t.oncuechange = null } sub.hidden = true; P.subs = []; P.sub = -1
    video.src = u; video.playbackRate = P.speed; player.focus({ preventScroll: true })
    const spot = P.kept.spots?.[f.path]; await new Promise(r => { video.addEventListener('loadedmetadata', r, { once: true }); video.addEventListener('error', r, { once: true }); setTimeout(r, 4000) })
    if (P.file !== f || video.error) return
    if (spot && spot.t > 10 && spot.t < (video.duration || spot.d) - 15) { video.currentTime = spot.t; resume.replaceChildren(el('span', {}, 'Carrying on from ' + mmss(spot.t)), el('button', { type: 'button', class: 'o3t', onclick: () => { video.currentTime = 0; resume.hidden = true } }, 'Start over')); resume.hidden = false; setTimeout(() => { resume.hidden = true }, 7000) }
    video.play().catch(() => { }); subsFor(f)
  }
  function failed(why) { fail.replaceChildren(el('b', {}, 'This video can\'t play here'), el('p', {}, why), el('div', { class: 'vd-fb' }, el('button', { type: 'button', class: 'o3t main', onclick: () => ask('files.run', { path: P.file.path, verb: 'openas' }) }, 'Open with another app'), el('button', { type: 'button', class: 'o3t', onclick: () => back() }, 'Back to your videos'))); fail.hidden = false }
  video.addEventListener('error', () => { if (P.file && video.getAttribute('src')) failed(/\.(avi|wmv|mkv)$/i.test(P.file.name) ? 'Workstation\'s player doesn\'t know this kind of video.' : 'The file may be damaged, or made in a way this player doesn\'t know.') })
  // ---- subtitles beside the video, found by themselves
  async function subsFor(f) { const r = await own('near', { path: f.path }); if (P.file !== f || !r.ok || !r.data.subs.length) { dress(); return } P.subs = r.data.subs; await useSub(0); dress() }
  async function useSub(i) {
    for (const t of [...video.textTracks]) { t.mode = 'disabled'; t.oncuechange = null } sub.hidden = true; P.sub = i; if (i < 0) return dress()
    const r = await own('read', { path: P.subs[i] }); if (!r.ok) return toast('The subtitles could not be read: ' + r.error)
    const t = video.addTextTrack('subtitles', nameOf(P.subs[i]), 'und'); for (const c of cues(r.data.text)) try { t.addCue(new VTTCue(c.a, c.b, c.text)) } catch { } t.mode = 'hidden' /* drawn here, above the controls when they show */; const show = () => { if (P.sub !== i) return; const words = [...(t.activeCues ?? [])].map(c => c.text).join('\n'); sub.textContent = words; sub.hidden = !words }; t.oncuechange = show; show(); dress()
  }
  function cc() { if (!P.subs.length) return toast('No subtitles beside this video. A .srt file with the same name shows by itself.'); useSub(P.sub + 1 >= P.subs.length ? -1 : P.sub + 1); toast(P.sub < 0 ? 'Subtitles off' : 'Subtitles: ' + nameOf(P.subs[P.sub])) }
  // ---- the controls: they fade while it plays, back with the mouse
  const wake = () => { player.classList.remove('idle'); clearTimeout(P.hideT); if (!video.paused) P.hideT = setTimeout(() => { if (!video.paused && !ctl.matches(':hover')) player.classList.add('idle') }, 2600) }
  player.addEventListener('pointermove', wake); player.addEventListener('keydown', wake, true)
  video.addEventListener('click', () => toggle()); video.addEventListener('dblclick', () => full())
  for (const ev of ['play', 'pause']) video.addEventListener(ev, () => { dress(); wake(); if (!video.paused) run(); else remember(); if (!calm() && ev === 'pause') { big.classList.remove('beat'); void big.offsetWidth; big.classList.add('beat') } })
  video.addEventListener('ended', () => { remember(true); dress() }); video.addEventListener('progress', () => tick()); video.addEventListener('loadedmetadata', () => { lastS = -1; tick() })
  let raf = 0, lastS = -1, lastKeep = 0; const run = () => { cancelAnimationFrame(raf); const f = () => { tick(); if (!video.paused) raf = requestAnimationFrame(f) }; raf = requestAnimationFrame(f) }
  function tick() { const d = isFinite(video.duration) ? video.duration : 0, t = video.currentTime, k = d ? t / d : 0; fill.style.width = k * 100 + '%'; knob.style.left = k * 100 + '%'; try { const b = video.buffered; buf.style.width = (d && b.length ? b.end(b.length - 1) / d * 100 : 0) + '%' } catch { }
    const s = Math.floor(t); if (s !== lastS) { lastS = s; cur.textContent = mmss(t); all.textContent = mmss(d); seek.setAttribute('aria-valuenow', s); seek.setAttribute('aria-valuemax', Math.round(d)) } if (performance.now() - lastKeep > 15000 && !video.paused) { lastKeep = performance.now(); remember() } }
  function remember(done) { const f = P.file, d = video.duration; if (!f || !isFinite(d) || !d) return; const s = { t: done ? 0 : video.currentTime, d, at: Date.now() }; P.kept.spots = { ...(P.kept.spots ?? {}), [f.path]: done || s.t < 10 ? null : s }; own('keep', { k: 'spots', v: { [f.path]: done || s.t < 10 ? null : s } }) }
  const seekTo = e => { const b = seek.getBoundingClientRect(), d = video.duration; if (!isFinite(d)) return; video.currentTime = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * d; tick() }
  seek.onpointerdown = e => { seek.setPointerCapture(e.pointerId); seek.classList.add('held'); seekTo(e); seek.onpointermove = seekTo }; seek.onpointerup = () => { seek.onpointermove = null; seek.classList.remove('held') }
  seek.addEventListener('pointermove', e => { const b = seek.getBoundingClientRect(), d = video.duration; if (!isFinite(d)) return; const k = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)); hover.hidden = false; hover.textContent = mmss(k * d); hover.style.left = k * 100 + '%' }); seek.addEventListener('pointerleave', () => { hover.hidden = true })
  const nudge = s => { video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + s)); tick() }
  function toggle() { if (fail.hidden === false) return; video.paused ? video.play().catch(() => { }) : video.pause() }
  function dress() {
    const p = !video.paused; playPause(playB, p); playB.title = p ? 'Pause (Space)' : 'Play (Space)'; playB.setAttribute('aria-label', playB.title); player.classList.toggle('paused', !p); big.replaceChildren(ico(...[].concat(p ? I.pause : I.play)))
    volB.replaceChildren(ico(...(video.muted || video.volume === 0 ? I.mute : I.vol))); vol.style.setProperty('--v', (video.muted ? 0 : video.volume) * 100 + '%'); vol.setAttribute('aria-valuetext', Math.round((video.muted ? 0 : video.volume) * 100) + '%'); ccB.setAttribute('aria-pressed', String(P.sub >= 0)); ccB.classList.toggle('none', !P.subs.length)
  }
  function full() { const on = !document.fullscreenElement; if (on) { player.requestFullscreen?.().catch(() => { }); if (!win?.max) { host({ t: 'app.max', on: true }); P.maxed = true } } else { document.exitFullscreen?.().catch(() => { }); if (P.maxed) { host({ t: 'app.max', on: false }); P.maxed = false } } }
  function back() { remember(); video.pause(); if (document.fullscreenElement) full(); const done = () => { player.hidden = true; app.classList.remove('watching'); video.removeAttribute('src'); video.load(); P.file = null; title(''); drawCarry() }; if (calm()) return done(); player.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.985)' }], { duration: 200, easing: 'ease-in' }).finished.then(done, done) }
  player.addEventListener('keydown', e => {
    if (e.target.closest('input')) return; const k = e.key.toLowerCase()
    if (k === ' ' || k === 'k') { e.preventDefault(); toggle() } else if (k === 'arrowleft' || k === 'j') { e.preventDefault(); nudge(k === 'j' ? -10 : -5) } else if (k === 'arrowright' || k === 'l') { e.preventDefault(); nudge(k === 'l' ? 10 : 5) }
    else if (k === 'escape') { e.preventDefault(); if (document.fullscreenElement) full(); else back() } else if (k === 'f') full(); else if (k === 'm') { video.muted = !video.muted; dress() } else if (k === 'c') cc()
    else if (k === 'arrowup' || k === 'arrowdown') { e.preventDefault(); video.volume = Math.max(0, Math.min(1, video.volume + (k === 'arrowup' ? .05 : -.05))); vol.value = video.volume; dress() }
  })
  addEventListener('pagehide', () => remember())
  async function start(a) {
    const p = typeof a.path === 'string' ? a.path : null; await drawCarry()
    if (p) { const d = await gal.go(dirOf(p)); const f = d?.files.find(x => x.path.toLowerCase() === p.toLowerCase()) ?? { path: p, name: nameOf(p), kind: 'video', size: 0, at: 0 }; return play(f) }
    if (!gal.path) { const home = await folderOf(ask, 'videos'); if (home) await gal.go(home); else gal.box.replaceChildren(el('div', { class: 'ga-none' }, el('b', {}, 'Your Videos folder could not be found'))) }
  }
  dress(); start(args)
  return { again: a => { if (a.path) start(a) }, state: () => ({ ...P, paused: video.paused, time: video.currentTime, src: video.src, folder: gal.path }) }
}

/// .srt or .vtt words to cues {a, b, text}
export function cues(text) {
  const out = [], t = String(text ?? '').replace(/\r/g, '').replace(/^\uFEFF/, ''), at = s => { const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/.exec(s); return m ? (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3] + +m[4].padEnd(3, '0') / 1000 : NaN }
  for (const block of t.split(/\n{2,}/)) { const l = block.split('\n'), i = l.findIndex(x => x.includes('-->')); if (i < 0) continue; const [a, b] = l[i].split('-->'), s = at(a), e = at(b); if (!isFinite(s) || !isFinite(e)) continue; const words = l.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').replace(/\{\\[^}]*\}/g, '').trim(); if (words) out.push({ a: s, b: Math.max(e, s + 0.2), text: words }) }
  return out
}
