// Sound recorder: Workstation's own, in place of Windows' Sound Recorder (which can't show without Explorer). Pick the microphone right
// here, see its level live while recording, pause, mark moments (flags on the recording's line, as Windows' markers), then play back
// at any speed, rename, find by name, show in Files, delete (asks first; to the Recycle Bin). Recordings go to Documents\Sound recordings
// as .m4a where this Windows' browser can make them (else .webm), named with the day and time, never over another file.
// The recording is made in this page (MediaRecorder; the window may use the microphone: src/AppWindow.cs allows it for this app's
// window only) and saved as it goes, a second at a time (app/ownapps.mjs): if Workstation or the PC stops, all but the last second is
// kept, and comes back as "... (recovered)" next time.
//   Keys: Ctrl+R record / stop, Space pause or play, M mark a moment, F2 rename, Delete delete, Ctrl+F find.
import { el, ico } from './link.js'
import { own, sheet, btn, tbtn, I, mmss, stamp, day, b64, folderOf, join, dirOf, calm } from './own.js'
import { openApp } from './appwin.js'
import { sure } from './dialog.js'
import { dropdowns } from './dropdown.js'

const TYPES = [['audio/mp4;codecs=mp4a.40.2', 'm4a'], ['audio/mp4', 'm4a'], ['audio/webm;codecs=opus', 'webm'], ['audio/webm', 'webm']]
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]
const size = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB'

export function recorderApp({ root, title, toast, ask }) {
  sheet()
  const R = { dir: null, items: [], sel: null, find: '', kept: {}, state: 'idle', t0: 0, banked: 0, marks: [], peaks: [], mic: localStorage.ownMic || '', speed: 1, len: 0 }
  let rec = null, stream = null, actx = null, an = null, raf = 0, token = null, chain = Promise.resolve(), failed = null

  // ---- the stage: the waveform, the time, the big button
  const wave = el('canvas', { class: 'rc-wave', 'aria-hidden': 'true' })
  const time = el('div', { class: 'rc-time', role: 'timer', 'aria-live': 'off' }, '0:00'), tenth = el('small', { class: 'rc-tenth' }, '.0')
  const state = el('div', { class: 'rc-state' }, el('i', { class: 'rc-dot' }), el('span', {}, 'Ready'))
  const mics = el('select', { class: 'rc-mic', 'aria-label': 'Microphone', onchange: () => { R.mic = mics.value; localStorage.ownMic = R.mic } }, el('option', { value: '' }, 'Default microphone'))
  const big = el('button', { type: 'button', class: 'rc-rec', 'aria-label': 'Record (Ctrl+R)', title: 'Record (Ctrl+R)', onclick: () => R.state === 'idle' ? start() : stop() }, el('i', { class: 'rc-halo' }), el('i', { class: 'rc-ring' }), el('i', { class: 'rc-core' }))
  const pause = btn('Pause (Space)', I.pause, () => pauseIt(), 'fill rc-pause')
  const flag = btn('Mark this moment (M)', I.flag, () => markIt(), 'rc-flag')
  const stage = el('section', { class: 'rc-stage' }, el('div', { class: 'rc-top' }, el('i', { class: 'rc-micico' }, ico(...I.mic)), mics), el('div', { class: 'rc-mid' }, wave, el('div', { class: 'rc-clock' }, el('div', { class: 'rc-tbox' }, time, tenth), state)), el('div', { class: 'rc-ctl' }, flag, big, pause))

  // ---- the recordings
  const find = el('input', { type: 'search', class: 'rc-findin', placeholder: 'Find a recording', 'aria-label': 'Find a recording', spellcheck: false, oninput: () => { R.find = find.value.trim().toLowerCase(); list() } })
  const rows = el('div', { class: 'rc-list', role: 'listbox', 'aria-label': 'Your recordings' })
  const head = el('div', { class: 'rc-lhead' }, el('div', { class: 'o3find' }, el('i', { class: 'o3findi' }, ico(...I.search)), find), btn('Show the folder in Files', I.show, () => { if (R.dir) openApp('files', { target: { path: R.dir } }) }))
  const lib = el('section', { class: 'rc-lib', 'aria-label': 'Recordings' }, head, rows)
  const audio = el('audio', { preload: 'metadata' })
  const app = el('div', { class: 'o3 rc' }, stage, lib, audio)
  root.replaceChildren(app); dropdowns(el) /* the microphone list opens as the desktop's glass menu */
  new ResizeObserver(() => { app.classList.toggle('narrow', app.clientWidth < 720); paint() }).observe(app)

  // ---- microphones: names show once the window may use one (after the first recording)
  async function micList() {
    let l = []; try { l = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications') } catch { }
    const keep = R.mic; mics.replaceChildren(el('option', { value: '' }, 'Default microphone'), ...l.map((d, i) => el('option', { value: d.deviceId }, d.label || 'Microphone ' + (i + 1))))
    mics.value = l.some(d => d.deviceId === keep) ? keep : ''; mics.dispatchEvent(new Event('change'))
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', micList)

  // ---- recording
  const where = async () => { if (!R.dir) { const d = await folderOf(ask, 'documents'); R.dir = d ? join(d, 'Sound recordings') : null } return R.dir }
  async function start() {
    if (R.state !== 'idle') return; audio.pause(); R.state = 'arming'; draw()
    const dir = await where(); if (!dir) { R.state = 'idle'; draw(); return toast('Your Documents folder could not be found.') }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: R.mic ? { exact: R.mic } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }) }
    catch (e) { R.state = 'idle'; draw(); return toast(/NotAllowed|Security/.test(e.name) ? 'Windows is not letting apps use the microphone. Windows settings, Privacy, Microphone turns it on.' : /NotFound|Overconstrained/.test(e.name) ? 'That microphone is not there. Plug it in, or pick another.' : /NotReadable/.test(e.name) ? 'Another app is using the microphone.' : 'The microphone did not start: ' + e.message) }
    const [type, ext] = TYPES.find(([t]) => window.MediaRecorder?.isTypeSupported?.(t)) ?? ['', 'webm']
    const b = await own('save.begin', { dir, base: 'Recording ' + stamp(), ext }); if (!b.ok) { quiet(); R.state = 'idle'; draw(); return toast('The recording could not start: ' + b.error) }
    token = b.data.token; failed = null; chain = Promise.resolve(); R.marks = []; R.peaks = []; R.banked = 0; R.t0 = performance.now()
    rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 160000 })
    rec.ondataavailable = e => { if (!e.data.size) return; const t = token; chain = chain.then(async () => { const r = await own('save.part', { token: t, data: await b64(e.data) }, 60000); if (!r.ok) failed = r.error }) }
    rec.onstop = () => finish()
    rec.start(1000)
    try { actx = new AudioContext(); an = actx.createAnalyser(); an.fftSize = 2048; actx.createMediaStreamSource(stream).connect(an) } catch { an = null }
    R.state = 'rec'; draw(); loop(); micList()
  }
  function pauseIt() {
    if (R.state === 'rec') { rec.pause(); R.banked += performance.now() - R.t0; R.state = 'paused'; cancelAnimationFrame(raf); big.style.setProperty('--lv', 0); draw() }
    else if (R.state === 'paused') { rec.resume(); R.t0 = performance.now(); R.state = 'rec'; draw(); loop() }
    else if (R.sel) playIt(R.sel)
  }
  const elapsed = () => R.banked + (R.state === 'rec' ? performance.now() - R.t0 : 0)
  function markIt() { if (R.state !== 'rec' && R.state !== 'paused') return; const t = elapsed() / 1000; R.marks.push(t); flag.classList.remove('hit'); void flag.offsetWidth; flag.classList.add('hit'); toast('Marked at ' + mmss(t)) }
  function stop() { if (R.state !== 'rec' && R.state !== 'paused') return; R.len = elapsed() / 1000; R.state = 'saving'; cancelAnimationFrame(raf); draw(); try { rec.stop() } catch { finish() } }
  async function finish() {
    quiet(); await chain; const t = token; token = null
    const r = await own('save.end', { token: t }, 60000); R.state = 'idle'; draw()
    if (!r.ok) return toast('The recording could not be saved: ' + (failed ?? r.error))
    if (failed) toast('Part of the recording could not be saved: ' + failed)
    const p = r.data.path; R.kept.lens = { ...(R.kept.lens ?? {}), [p]: R.len }; if (R.marks.length) R.kept.marks = { ...(R.kept.marks ?? {}), [p]: R.marks.slice() }
    own('keep', { k: 'lens', v: R.kept.lens }); if (R.marks.length) own('keep', { k: 'marks', v: R.kept.marks })
    R.fresh = p; R.sel = p; await load(); pick(p)
  }
  function quiet() { cancelAnimationFrame(raf); try { stream?.getTracks().forEach(t => t.stop()) } catch { } stream = null; try { actx?.close() } catch { } actx = null; an = null; big.style.setProperty('--lv', 0) }

  // ---- the level: the button's ring breathes with your voice, the line draws what was heard (only while recording)
  let lastPeak = 0, lvS = 0
  function loop() {
    const buf = an ? new Float32Array(an.fftSize) : null
    const f = now => { if (R.state !== 'rec') return; let pk = 0, sum = 0; if (buf) { an.getFloatTimeDomainData(buf); for (const v of buf) { const a = Math.abs(v); if (a > pk) pk = a; sum += v * v } }
      const rms = Math.sqrt(sum / (buf?.length || 1)), lv = Math.min(1, Math.pow(rms * 4.2, 0.7)); lvS = lv > lvS ? lvS + (lv - lvS) * .5 : lvS + (lv - lvS) * .12 /* quick to rise, slow to fall, as a real meter's needle */; big.style.setProperty('--lv', lvS.toFixed(3))
      if (now - lastPeak > 45) { lastPeak = now; R.peaks.push(Math.min(1, Math.pow(pk, 0.6))); if (R.peaks.length > 4000) R.peaks.splice(0, 1000) }
      clock(); paint(); raf = requestAnimationFrame(f) }
    raf = requestAnimationFrame(f)
  }
  function clock() { const s = elapsed() / 1000; time.textContent = mmss(s); tenth.textContent = '.' + Math.floor(s * 10 % 10) }
  function paint() {
    const dpr = devicePixelRatio || 1, w = Math.max(1, wave.clientWidth * dpr | 0), h = Math.max(1, wave.clientHeight * dpr | 0); if (wave.width !== w || wave.height !== h) { wave.width = w; wave.height = h }
    const g = wave.getContext('2d'); g.clearRect(0, 0, w, h); const step = 5 * dpr, bw = 2.6 * dpr, n = Math.floor(w / step), l = R.peaks.slice(-n), mid = h / 2, live = R.state === 'rec' || R.state === 'paused'
    if (!l.length) { g.fillStyle = 'rgba(160,175,205,.2)'; for (let i = 0; i < n; i++) g.fillRect(i * step, mid - dpr / 2, bw, dpr); return }
    const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, 'rgba(255,120,130,0)'); grad.addColorStop(.5, live ? 'rgba(255,95,110,.6)' : 'rgba(150,170,210,.3)'); grad.addColorStop(1, live ? '#ff7180' : 'rgba(180,196,232,.7)'); g.fillStyle = grad
    const x0 = w - l.length * step; for (let i = 0; i < l.length; i++) { const v = Math.max(1.2 * dpr, l[i] * (h * .86)); g.beginPath(); g.roundRect(x0 + i * step, mid - v / 2, bw, v, bw / 2); g.fill() }
    if (live) { g.fillStyle = '#ff7180'; g.fillRect(w - 1.5 * dpr, mid - h * .42, 1.5 * dpr, h * .84) }
  }
  function draw() {
    app.dataset.state = R.state; const s = R.state, live = s === 'rec' || s === 'paused'
    big.setAttribute('aria-label', s === 'idle' ? 'Record (Ctrl+R)' : 'Stop and save (Ctrl+R)'); big.title = big.getAttribute('aria-label'); big.disabled = s === 'arming' || s === 'saving'
    pause.disabled = !live; pause.replaceChildren(ico(...[].concat(s === 'paused' ? I.play : I.pause))); pause.title = s === 'paused' ? 'Go on recording (Space)' : 'Pause (Space)'; pause.setAttribute('aria-label', pause.title)
    flag.disabled = !live; mics.disabled = s !== 'idle'; const dd = stage.querySelector('button.dd'); if (dd) dd.disabled = s !== 'idle'
    state.lastChild.textContent = s === 'rec' ? 'Recording' : s === 'paused' ? 'Paused' : s === 'arming' ? 'Starting...' : s === 'saving' ? 'Saving...' : 'Ready'
    if (s === 'idle') { time.textContent = mmss(R.len); tenth.textContent = '.' + Math.floor(R.len * 10 % 10) }
    title(s === 'rec' ? 'Recording' : s === 'paused' ? 'Paused' : ''); paint()
  }

  // ---- the list
  async function load() {
    const dir = await where(); if (!dir) { rows.replaceChildren(el('div', { class: 'rc-none' }, el('p', {}, 'Your Documents folder could not be found.'))); return }
    const [r, k] = await Promise.all([own('list', { dir, kinds: ['audio', 'video'] }), own('kept')]); if (k.ok) R.kept = k.data ?? {}
    if (!r.ok) { rows.replaceChildren(el('div', { class: 'rc-none' }, el('p', {}, 'Your recordings could not be read: ' + r.error))); return }
    R.items = r.data.items.filter(i => /\.(m4a|webm|weba|mp3|wav|ogg|opus|aac)$/i.test(i.name)); const back = r.data.recovered?.length ?? 0
    if (back) toast(`${back === 1 ? 'A recording' : back + ' recordings'} cut short last time ${back === 1 ? 'was' : 'were'} saved after all.`)
    list()
  }
  const lenOf = it => R.kept.lens?.[it.path]
  function list() {
    const shown = R.items.filter(i => !R.find || i.name.toLowerCase().includes(R.find)); R.bar = null
    rows.replaceChildren(...shown.map(it => row(it)))
    if (!R.items.length) rows.append(el('div', { class: 'rc-none' }, el('div', { class: 'rc-noneart', 'aria-hidden': 'true' }, ...Array.from({ length: 11 }, (_, i) => el('i', { style: `--i:${i}` }))), el('b', {}, 'No recordings yet'), el('p', {}, 'Press the red button, or Ctrl+R. Recordings save as they go, so nothing is lost if the PC stops.')))
    else if (!shown.length) rows.append(el('div', { class: 'rc-none' }, el('p', {}, `No recording is called "${find.value}".`)))
    R.fresh = null
  }
  function row(it) {
    const on = R.sel === it.path, len = lenOf(it), marks = R.kept.marks?.[it.path] ?? [], now = audio.dataset.path === it.path && !audio.paused
    const name = el('b', { class: 'rc-name', title: it.name }, it.name.replace(/\.[^.]+$/, ''))
    const r = el('div', { class: 'rc-row' + (on ? ' on' : '') + (R.fresh === it.path ? ' new' : '') + (now ? ' playing' : ''), role: 'option', tabindex: '0', 'aria-selected': String(on), 'data-path': it.path, onclick: e => { if (!e.target.closest('button,input,.rc-seek')) pick(it.path) }, ondblclick: e => { if (!e.target.closest('button,input,.rc-seek')) playIt(it.path) }, onkeydown: e => keyRow(e, it) },
      el('div', { class: 'rc-rh' }, btn(now ? 'Pause' : 'Play', now ? I.pause : I.play, () => playIt(it.path), 'fill rc-play'),
        el('div', { class: 'rc-rt' }, name, el('small', {}, day(it.at), ' · ', len ? mmss(len) : size(it.size), marks.length ? ` · ${marks.length} mark${marks.length === 1 ? '' : 's'}` : ''))))
    if (on) {
      const fill = el('i', { class: 'rc-fill' }), knob = el('i', { class: 'rc-knob' }), cur = el('span', { class: 'rc-cur' }, '0:00'), all = el('span', { class: 'rc-all' }, len ? mmss(len) : '')
      const seek = el('div', { class: 'rc-seek', role: 'slider', tabindex: '0', 'aria-label': 'Position', 'aria-valuemin': 0 }, el('i', { class: 'rc-track' }), fill, ...marks.map(m => el('i', { class: 'rc-mark', style: `left:${len ? Math.min(100, m / len * 100) : 0}%`, title: 'Mark at ' + mmss(m), onpointerdown: e => { e.stopPropagation(); go(it.path, m) } })), knob)
      const sp = tbtn(R.speed + '×', () => { R.speed = SPEEDS[(SPEEDS.indexOf(R.speed) + 1) % SPEEDS.length]; audio.playbackRate = R.speed; sp.textContent = R.speed + '×' }, 'rc-speed'); sp.title = 'Playback speed'
      const drag = e => { const b = seek.getBoundingClientRect(), d = durOf(it); if (!d) return; go(it.path, Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * d) }
      seek.onpointerdown = e => { seek.setPointerCapture(e.pointerId); seek.classList.add('held'); drag(e); seek.onpointermove = drag }; seek.onpointerup = () => { seek.onpointermove = null; seek.classList.remove('held') }
      seek.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); go(it.path, (audio.dataset.path === it.path ? audio.currentTime : 0) + (e.key === 'ArrowRight' ? 5 : -5)) } }
      r.append(el('div', { class: 'rc-player' }, el('div', { class: 'rc-pl' }, cur, seek, all), el('div', { class: 'rc-acts' }, btn('Back 10 seconds', I.back10, () => go(it.path, audio.currentTime - 10)), btn('On 10 seconds', I.fwd10, () => go(it.path, audio.currentTime + 10)), sp, el('i', { class: 'o3fill' }), btn('Rename (F2)', I.pen, () => rename(it)), btn('Show in Files', I.show, () => openApp('files', { target: { path: dirOf(it.path) }, select: [it.path] })), btn('Delete', I.trash, () => remove(it), 'danger'))))
      R.bar = { fill, knob, cur, all, seek, it }; tick()
    }
    return r
  }
  function keyRow(e, it) {
    if (e.target !== e.currentTarget) return; const all = [...rows.querySelectorAll('.rc-row')], i = all.indexOf(e.currentTarget)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = all[Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) pick(n.dataset.path) }
    else if (e.key === 'Enter') { e.preventDefault(); playIt(it.path) } else if (e.key === 'F2') { e.preventDefault(); rename(it) } else if (e.key === 'Delete') { e.preventDefault(); remove(it) }
  }
  function pick(p) { const was = R.sel; R.sel = p; list(); const r = rows.querySelector('.rc-row.on'); if (r && was !== p && !calm()) r.classList.add('opening'); r?.scrollIntoView({ block: 'nearest' }); if (rows.contains(document.activeElement) || document.activeElement === document.body) r?.focus({ preventScroll: true }) }

  // ---- playing
  const durOf = it => audio.dataset.path === it.path && isFinite(audio.duration) && audio.duration > 0 ? audio.duration : lenOf(it) ?? 0
  async function src(p) { if (audio.dataset.path === p) return true; const r = await own('url', { paths: [p] }); const u = r.ok ? r.data.urls[p] : null; if (!u) { toast('That recording is not there any more.'); return false } audio.dataset.path = p; audio.src = u; audio.playbackRate = R.speed; return true }
  async function playIt(p) { if (R.state !== 'idle') return; if (audio.dataset.path === p && !audio.paused) { audio.pause(); return } if (!await src(p)) return; if (R.sel !== p) pick(p); audio.play().catch(e => toast('It could not play: ' + e.message)) }
  async function go(p, t) { if (!await src(p)) return; const d = durOf({ path: p }); audio.currentTime = Math.max(0, d ? Math.min(d - 0.05, t) : t); tick() }
  function tick() { const b = R.bar; if (!b) return; const mine = audio.dataset.path === b.it.path, d = durOf(b.it), t = mine ? audio.currentTime : 0, f = d ? Math.min(1, t / d) : 0; b.fill.style.width = f * 100 + '%'; b.knob.style.left = f * 100 + '%'; b.cur.textContent = mmss(t); if (d) b.all.textContent = mmss(d); b.seek.setAttribute('aria-valuenow', Math.round(t)); b.seek.setAttribute('aria-valuemax', Math.round(d)) }
  let pt = 0; const playing = () => { cancelAnimationFrame(pt); const f = () => { tick(); if (!audio.paused) pt = requestAnimationFrame(f) }; pt = requestAnimationFrame(f) }
  const relist = () => { const r = rows.querySelector('.rc-row.on'); for (const x of rows.querySelectorAll('.rc-row')) { const now = x.dataset.path === audio.dataset.path && !audio.paused; x.classList.toggle('playing', now); const b = x.querySelector('.rc-play'); if (b) { b.replaceChildren(ico(...[].concat(now ? I.pause : I.play))); b.title = now ? 'Pause' : 'Play'; b.setAttribute('aria-label', b.title) } } return r }
  audio.addEventListener('play', () => { playing(); relist() }); audio.addEventListener('pause', () => { tick(); relist() }); audio.addEventListener('ended', () => { tick(); relist() })
  audio.addEventListener('loadedmetadata', () => { if (!isFinite(audio.duration)) { const was = audio.currentTime; audio.currentTime = 1e7; audio.addEventListener('durationchange', () => { audio.currentTime = was; tick() }, { once: true }) } tick() }) /* a .webm from a recorder doesn't say its length until read to the end */

  // ---- rename, delete
  function rename(it) {
    const r = rows.querySelector(`.rc-row[data-path="${CSS.escape(it.path)}"]`), nm = r?.querySelector('.rc-name'); if (!nm) return
    const ext = /\.[^.]+$/.exec(it.name)?.[0] ?? '', box = el('input', { class: 'rc-rename', value: it.name.slice(0, it.name.length - ext.length), 'aria-label': 'New name', spellcheck: false })
    let done = false; const end = async ok => { if (done) return; done = true; const v = box.value.trim(); if (!ok || !v || v + ext === it.name) return list()
      if (audio.dataset.path === it.path) { audio.pause(); audio.removeAttribute('src'); audio.load(); delete audio.dataset.path } /* Windows keeps a file that is playing from being renamed */
      const x = await own('rename', { path: it.path, name: v }); if (!x.ok) { toast(x.error); return list() }
      for (const k of ['lens', 'marks']) if (R.kept[k]?.[it.path] != null) { R.kept[k] = { ...R.kept[k], [x.data.path]: R.kept[k][it.path] }; delete R.kept[k][it.path]; own('keep', { k, v: R.kept[k] }) }
      Object.assign(it, x.data); R.sel = it.path; list(); rows.querySelector('.rc-row.on')?.focus() }
    box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(true) } else if (e.key === 'Escape') { e.preventDefault(); end(false) } }; box.onblur = () => end(true)
    box.onclick = e => e.stopPropagation(); nm.replaceWith(box); box.focus(); box.select()
  }
  async function remove(it) {
    if (!await sure({ title: `Delete "${it.name.replace(/\.[^.]+$/, '')}"?`, text: 'It goes to the Recycle Bin, so you can still get it back from there.', ok: 'Delete', no: 'Keep it', danger: true })) return
    if (audio.dataset.path === it.path) { audio.pause(); audio.removeAttribute('src'); audio.load(); delete audio.dataset.path }
    const r = await ask('files.op', { op: 'delete', items: [it.path] }); if (!r.ok) return toast('It could not be deleted: ' + r.error); if (r.data?.refused) return toast(r.data.refused)
    const row = rows.querySelector(`.rc-row[data-path="${CSS.escape(it.path)}"]`); if (row && !calm()) { row.classList.add('going'); await new Promise(z => setTimeout(z, 260)) }
    const i = R.items.indexOf(it); R.items = R.items.filter(x => x !== it); if (R.sel === it.path) R.sel = R.items[Math.min(i, R.items.length - 1)]?.path ?? null; list(); setTimeout(load, 1500)
  }

  addEventListener('keydown', e => { if (e.defaultPrevented || document.querySelector('.dlg-wrap')) return; /* the whole window is this app: its keys work wherever the keyboard is */
    if (e.target.closest('input')) return; const k = e.key.toLowerCase()
    if (e.ctrlKey && k === 'r') { e.preventDefault(); R.state === 'idle' ? start() : stop() } else if (e.ctrlKey && k === 'f') { e.preventDefault(); find.focus() }
    else if (k === ' ' && !e.target.closest('button')) { e.preventDefault(); pauseIt() } else if (k === 'm' && !e.ctrlKey) markIt()
  })
  addEventListener('pagehide', () => { if (rec && rec.state !== 'inactive') try { rec.stop() } catch { } })
  draw(); micList(); load()
  return { again: () => { }, state: () => R }
}
