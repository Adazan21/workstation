// Camera: Workstation's own, in place of Windows' Camera (which can't show without Explorer). Pick a camera, take photos (Space) and
// videos with sound, a timer (3, 5 or 10 seconds), a mirror for the picture you see, a grid for lining things up. Photos and videos go to
// Pictures\Camera Roll, named with the day and time, never over another file; the last one sits in the corner and opens in Photos or
// Videos with a click. Videos save as they are made (app/ownapps.mjs): a crash keeps all but the last second.
// The camera turns off when the window is minimised (its light goes out) and comes back when you return, unless a video is recording.
// The page uses the camera itself (getUserMedia); src/AppWindow.cs lets only this app's window (and Sound recorder's, for the
// microphone) use them.
//   Keys: Space or Enter take a photo / start or stop a video, V photo or video, T timer, M mirror, G grid, Escape stops a timer.
import { el, ico } from './link.js'
import { own, sheet, btn, I, mmss, stamp, b64, folderOf, join, calm, pop } from './own.js'
import { openApp } from './appwin.js'
import { dropdowns } from './dropdown.js'

const VTYPES = [['video/mp4;codecs=avc1,mp4a.40.2', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm', 'webm']]
const TIMES = [0, 3, 5, 10]

export function cameraApp({ root, title, toast, ask }) {
  sheet()
  const keep = (() => { try { return JSON.parse(localStorage.ownCamera || '{}') } catch { return {} } })()
  const C = { mode: keep.mode === 'video' ? 'video' : 'photo', mirror: keep.mirror !== false, grid: !!keep.grid, timer: TIMES.includes(keep.timer) ? keep.timer : 0, cam: keep.cam || '', dir: null, state: 'off', last: null, count: 0, t0: 0 }
  const save = () => { localStorage.ownCamera = JSON.stringify({ mode: C.mode, mirror: C.mirror, grid: C.grid, timer: C.timer, cam: C.cam }) }
  let stream = null, rec = null, token = null, chain = Promise.resolve(), failed = null, tick = 0, countT = 0

  const video = el('video', { class: 'cm-video', muted: true, playsInline: true, autoplay: true, 'aria-label': 'What the camera sees' }); video.muted = true
  const grid = el('div', { class: 'cm-grid', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i'))
  const count = el('div', { class: 'cm-count', 'aria-live': 'assertive' }), flash = el('div', { class: 'cm-flash', 'aria-hidden': 'true' })
  const none = el('div', { class: 'cm-none', hidden: true })
  const recAt = el('div', { class: 'cm-recat', role: 'timer' }, el('i'), el('span', {}, '0:00'))
  const view = el('div', { class: 'cm-view' }, video, grid, count, flash, recAt, none)
  const cams = el('select', { class: 'cm-cam', 'aria-label': 'Camera', onchange: () => { if (C.listing || cams.value === C.cam) return; C.cam = cams.value; save(); begin() } })
  const tgl = (label, icon, k, extra) => { const b = btn(label, icon, () => { if (k === 'timer') { C.timer = TIMES[(TIMES.indexOf(C.timer) + 1) % TIMES.length] } else C[k] = !C[k]; save(); dress() }, 'cm-tg ' + (extra ?? '')); return b }
  const timerB = tgl('Timer (T)', I.timer, 'timer', 'cm-timer'), mirrorB = tgl('Mirror what you see (M)', I.mirror, 'mirror'), gridB = tgl('Grid (G)', I.grid, 'grid')
  const top = el('div', { class: 'cm-top' }, el('div', { class: 'cm-pick' }, el('i', { class: 'cm-camico' }, ico(...I.cam)), cams), el('i', { class: 'o3fill' }), gridB, mirrorB, timerB)
  const shutter = el('button', { type: 'button', class: 'cm-shut', 'aria-label': 'Take a photo (Space)', title: 'Take a photo (Space)', onclick: () => shoot() }, el('i', { class: 'cm-sring' }), el('i', { class: 'cm-sdisc' }))
  const lastB = el('button', { type: 'button', class: 'cm-last', 'aria-label': 'Open the last one', title: 'Open the last one', hidden: true, onmousedown: e => e.preventDefault(), onclick: () => { const l = C.last; if (!l) return; if (!openApp(l.kind === 'video' ? 'video' : 'photos', { path: l.path })) openApp('files', { target: { path: C.dir }, select: [l.path] }) } })
  const roll = btn('Camera Roll in Files', I.folder, () => { if (C.dir) openApp('files', { target: { path: C.dir } }) }, 'cm-roll')
  const modes = el('div', { class: 'cm-modes', role: 'radiogroup', 'aria-label': 'Photo or video' }, el('i', { class: 'cm-mslide' }), ...['photo', 'video'].map(m => el('button', { type: 'button', role: 'radio', class: 'cm-mode', 'data-m': m, onclick: () => setMode(m), onmousedown: e => e.preventDefault() }, m === 'photo' ? 'Photo' : 'Video')))
  const bar = el('div', { class: 'cm-bar' }, el('div', { class: 'cm-side' }, lastB, roll), shutter, el('div', { class: 'cm-side end' }, modes))
  const app = el('div', { class: 'o3 cm' }, view, top, bar)
  root.replaceChildren(app); dropdowns(el)

  function dress() {
    app.dataset.mode = C.mode; app.dataset.state = C.state; video.classList.toggle('mirror', C.mirror); grid.hidden = !C.grid
    gridB.setAttribute('aria-pressed', String(C.grid)); mirrorB.setAttribute('aria-pressed', String(C.mirror)); timerB.setAttribute('aria-pressed', String(!!C.timer)); timerB.dataset.s = C.timer ? C.timer + 's' : ''
    timerB.title = C.timer ? `Timer: ${C.timer} seconds (T)` : 'Timer: off (T)'
    for (const b of modes.querySelectorAll('.cm-mode')) b.setAttribute('aria-checked', String(b.dataset.m === C.mode)); modes.style.setProperty('--at', C.mode === 'video' ? 1 : 0)
    const recording = C.state === 'rec', label = C.state === 'count' ? 'Stop the timer (Escape)' : recording ? 'Stop the video (Space)' : C.mode === 'video' ? 'Start a video (Space)' : 'Take a photo (Space)'
    shutter.setAttribute('aria-label', label); shutter.title = label; shutter.disabled = C.state === 'off' || C.state === 'saving'
    modes.querySelectorAll('button').forEach(b => { b.disabled = recording || C.state === 'count' }); cams.disabled = recording; const dd = top.querySelector('button.dd'); if (dd) dd.disabled = recording
    title(recording ? 'Recording ' + mmss((performance.now() - C.t0) / 1000) : '')
  }
  function setMode(m) { if (C.mode === m || C.state === 'rec') return; C.mode = m; save(); dress() }

  // ---- the camera
  async function list() {
    let l = []; try { l = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput') } catch { }
    cams.replaceChildren(...(l.length ? l : [{ deviceId: '', label: 'Camera' }]).map((d, i) => el('option', { value: d.deviceId }, d.label || 'Camera ' + (i + 1))))
    cams.value = l.some(d => d.deviceId === C.cam) ? C.cam : l[0]?.deviceId ?? ''; C.listing = true; cams.dispatchEvent(new Event('change')); C.listing = false /* only the menu's words follow */; top.querySelector('.cm-pick').hidden = l.length < 2
    return l
  }
  async function begin() {
    stopCam(); C.state = 'off'; dress(); none.hidden = true
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: C.cam ? { exact: C.cam } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false }) }
    catch (e) { return nope(e) }
    video.srcObject = stream; try { await video.play() } catch { }
    C.state = 'ready'; view.classList.remove('waking'); if (!calm()) { void view.offsetWidth; view.classList.add('waking') } dress(); list()
  }
  function nope(e) {
    C.state = 'off'; dress()
    const why = /NotAllowed|Security/.test(e?.name) ? ['Windows is not letting apps use the camera', 'Windows settings, Privacy, Camera turns it on.'] : /NotFound|Overconstrained/.test(e?.name) ? ['No camera found', 'Plug one in, then look again.'] : /NotReadable/.test(e?.name) ? ['Another app is using the camera', 'Close it, then look again.'] : ['The camera did not start', String(e?.message ?? e)]
    none.replaceChildren(el('div', { class: 'cm-noneart', 'aria-hidden': 'true' }, ico(...I.cam)), el('b', {}, why[0]), el('p', {}, why[1]), el('button', { type: 'button', class: 'o3t main', onclick: () => begin() }, 'Look again')); none.hidden = false
  }
  function stopCam() { try { stream?.getTracks().forEach(t => t.stop()) } catch { } stream = null; video.srcObject = null }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (C.state === 'ready') { stopCam(); C.state = 'off'; dress() } } else if (C.state === 'off' && none.hidden) begin() }) /* minimised: the camera's light goes out */
  const where = async () => { if (!C.dir) { const d = await folderOf(ask, 'pictures'); C.dir = d ? join(d, 'Camera Roll') : null } return C.dir }

  // ---- taking: the timer first, then the shutter's flash and the picture flying to the corner
  function shoot() {
    if (C.state === 'count') return cancelCount(); if (C.state === 'rec') return stopVideo(); if (C.state !== 'ready') return
    if (C.timer) return countdown(C.timer, () => C.mode === 'video' ? startVideo() : photo())
    C.mode === 'video' ? startVideo() : photo()
  }
  function countdown(n, then) {
    C.state = 'count'; dress(); const step = () => { if (C.state !== 'count') return; if (!n) { count.textContent = ''; C.state = 'ready'; dress(); return then() }
      count.textContent = n; count.classList.remove('beat'); void count.offsetWidth; count.classList.add('beat'); n--; countT = setTimeout(step, 1000) }
    step()
  }
  function cancelCount() { clearTimeout(countT); count.textContent = ''; C.state = 'ready'; dress() }
  async function photo() {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return toast('The camera has no picture yet.')
    const dir = await where(); if (!dir) return toast('Your Pictures folder could not be found.')
    const c = el('canvas', { width: w, height: h }); c.getContext('2d').drawImage(video, 0, 0, w, h)
    shutter.classList.remove('snap'); flash.classList.remove('go'); void shutter.offsetWidth; shutter.classList.add('snap'); if (!calm()) flash.classList.add('go')
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)); const thumb = small(c)
    C.state = 'saving'; dress(); const r = await own('save', { dir, base: 'Photo ' + stamp(), ext: 'jpg', data: await b64(blob) }, 60000); C.state = stream ? 'ready' : 'off'; dress()
    if (!r.ok) return toast('The photo could not be saved: ' + r.error)
    landed({ ...r.data, kind: 'image', thumb })
  }
  const small = c => { const k = 220 / Math.max(c.width, c.height), s = el('canvas', { width: Math.round(c.width * k), height: Math.round(c.height * k) }); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height); return s.toDataURL('image/jpeg', .8) }
  function landed(it) {
    C.last = it; C.count++; lastB.hidden = false; lastB.replaceChildren(...[el('img', { src: it.thumb, alt: '' }), it.kind === 'video' ? el('i', { class: 'cm-lastv' }, ico(I.play)) : null].filter(Boolean)); lastB.title = 'Open ' + it.name
    if (calm()) return; const a = view.getBoundingClientRect(), b = lastB.getBoundingClientRect(), fly = el('img', { class: 'cm-fly', src: it.thumb, alt: '' })
    const vw = video.videoWidth || 16, vh = video.videoHeight || 9, k = Math.min(a.width / vw, a.height / vh), fw = vw * k, fh = vh * k, fx = a.left + (a.width - fw) / 2, fy = a.top + (a.height - fh) / 2
    Object.assign(fly.style, { left: fx + 'px', top: fy + 'px', width: fw + 'px', height: fh + 'px' }); if (C.mirror) fly.style.scale = '-1 1'; app.append(fly)
    /* thrown, not slid: it lifts a little first and curves down into the corner on an arc (as a thing tossed does), turning slightly, and
       the corner's picture takes the hit (squashes, bounces once, settles: own.js pop on motion.js's drop spring) */
    const dx = b.left + b.width / 2 - (fx + fw / 2), dy = b.top + b.height / 2 - (fy + fh / 2), s = b.width / fw, lift = Math.min(90, Math.abs(dy) * .25 + 30)
    fly.animate([{ transform: 'none', opacity: 1, borderRadius: '0px' }, { offset: .18, transform: `translate(${(dx * .06).toFixed(1)}px, ${(-lift * .45).toFixed(1)}px) scale(${(.92 + s * .08).toFixed(3)}) rotate(-1.5deg)`, opacity: 1 }, { offset: .6, transform: `translate(${(dx * .62).toFixed(1)}px, ${(dy * .42 - lift * .55).toFixed(1)}px) scale(${(s + (1 - s) * .34).toFixed(3)}) rotate(4deg)`, opacity: .97 }, { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(4)}) rotate(0deg)`, opacity: .9, borderRadius: `${12 * fw / b.width}px` }], { duration: 560, easing: 'cubic-bezier(.45,0,.55,1)' }).finished.then(() => { fly.remove(); pop(lastB, .8, 'drop') })
  }

  // ---- videos: with sound from the microphone when there is one (without, if the microphone is refused)
  async function startVideo() {
    const dir = await where(); if (!dir) return toast('Your Pictures folder could not be found.')
    let mic = null; try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { toast('Recording without sound: the microphone could not be used.') }
    const both = new MediaStream([...stream.getVideoTracks(), ...(mic?.getAudioTracks() ?? [])]), [type, ext] = VTYPES.find(([t]) => window.MediaRecorder?.isTypeSupported?.(t)) ?? ['', 'webm']
    const b = await own('save.begin', { dir, base: 'Video ' + stamp(), ext }); if (!b.ok) { mic?.getTracks().forEach(t => t.stop()); return toast('The video could not start: ' + b.error) }
    token = b.data.token; failed = null; chain = Promise.resolve(); both.mic = mic
    rec = new MediaRecorder(both, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 6e6 }); rec.mic = mic
    rec.ondataavailable = e => { if (!e.data.size) return; const t = token; chain = chain.then(async () => { const r = await own('save.part', { token: t, data: await b64(e.data) }, 60000); if (!r.ok) failed = r.error }) }
    rec.onstop = () => doneVideo()
    rec.start(1000); C.state = 'rec'; C.t0 = performance.now(); dress()
    const f = () => { if (C.state !== 'rec') return; const s = (performance.now() - C.t0) / 1000; recAt.lastChild.textContent = mmss(s); title('Recording ' + mmss(s)); tick = setTimeout(f, 250) }; f()
  }
  function stopVideo() { if (C.state !== 'rec') return; clearTimeout(tick); C.state = 'saving'; dress(); const c = el('canvas', { width: video.videoWidth || 16, height: video.videoHeight || 9 }); try { c.getContext('2d').drawImage(video, 0, 0, c.width, c.height); C.vthumb = small(c) } catch { C.vthumb = null } try { rec.stop() } catch { doneVideo() } }
  async function doneVideo() {
    rec?.mic?.getTracks().forEach(t => t.stop()); await chain; const t = token; token = null
    const r = await own('save.end', { token: t }, 60000); C.state = stream ? 'ready' : 'off'; dress(); recAt.lastChild.textContent = '0:00'
    if (!r.ok) return toast('The video could not be saved: ' + (failed ?? r.error)); if (failed) toast('Part of the video could not be saved: ' + failed)
    landed({ ...r.data, kind: 'video', thumb: C.vthumb ?? '' })
  }

  addEventListener('keydown', e => {
    if (e.defaultPrevented || e.target.closest('input,select,.dd-menu')) return; const k = e.key.toLowerCase()
    if ((k === ' ' || k === 'enter') && !e.target.closest('button:not(.cm-shut)')) { e.preventDefault(); shoot() }
    else if (k === 'escape' && C.state === 'count') { e.preventDefault(); cancelCount() }
    else if (!e.ctrlKey && !e.altKey) { if (k === 'v') setMode(C.mode === 'photo' ? 'video' : 'photo'); else if (k === 't') timerB.click(); else if (k === 'm') mirrorB.click(); else if (k === 'g') gridB.click() }
  })
  app.tabIndex = -1; dress(); list().then(() => begin()); setTimeout(() => app.focus({ preventScroll: true }), 50)
  addEventListener('pagehide', () => { if (rec && rec.state !== 'inactive') try { rec.stop() } catch { } stopCam() })
  return { again: () => { if (C.state === 'off' && none.hidden) begin() }, state: () => C }
}
