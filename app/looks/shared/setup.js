// The first-run setup happens in the real desktop. It starts empty but for Tiffany, the ring in the middle, and every step builds the real desktop in
// front of you: the floor and towers grow out from her, the typing bar, the pill and the names come in with a glow, the camera flies to each part as
// she talks about it, and what you choose changes the desktop at once. Her voice swells the ring. No drawing of its own: the desktop's film is the stage.
// The words and voice come from looks/setup/script.json. app.js makes it once and calls open() for the first run and for each replay.
import { emit } from './link.js'
import { builder } from './builder.js' /* Tiffany's cubes building each part */
import { connectScene, COVERS } from './connect.js' /* the apps she found, one click each, and a reward for each real connection */
import { openers } from './openfor.js' /* every connection opens through one helper: silently when it can, closed again once it worked or the step moves on */
import { understand, intent, picker } from './hear.js' /* which answer a spoken reply means: the whole of it, by sound and spelling, "not" and "actually" understood */
const SCRIPT = new URL('../setup/script.json', import.meta.url), CSS = new URL('setup.css', import.meta.url).href
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
const OFF = new Set(['false', '0', 'off', 'no', 'none', 'never', 'tap', 'manual', 'later', 'flat', 'skip', ''])
const isOn = v => v !== undefined && v !== null && v !== false && v !== 0 && !OFF.has(String(v).toLowerCase())
// ---- the parts of the desktop the setup holds back, then brings in. Each group shows by a class on <body> (su-g-<group>), so a part the app draws again stays as it was
const GROUPS = {
  world: ['.panel[data-id=core] .sky', '#labels .fact', '#labels .tally', '#qhelp-home'], bar: ['#bar'], pill: ['#pill'], webs: ['#webs'], nav: ['#nav'], extras: ['#spare-badge', '#heard', '#exit'],
  ...Object.fromEntries(['chat', 'files', 'studio', 'pc', 'use', 'runs', 'apps', 'skills', 'brain'].map(id => ['s-' + id, [`#labels .spot[data-id=${id}]`]])),
  ...Object.fromEntries(['chat', 'brain', 'studio'].map(id => ['p-' + id, [`.panel[data-id=${id}].focus`]])) /* a part's panel, built the first time the camera brings it forward */,
}
// ---- what each feature shows: the groups it brings in, where the camera flies (a part of the desktop), a key on the bar to light up, a Settings tab to open, a note to show
const SHOW = {
  look: { g: ['world'] }, pc: { g: ['world', 's-pc'], spec: true }, graphics: { g: ['world', 's-pc'] }, oled: { g: ['world'] }, bar3d: { g: ['bar'] }, voice: { g: ['bar'], hi: '#shelf3d #mic' },
  chats: { g: ['bar', 's-chat', 'nav'], go: 'chat' }, permissions: { g: ['bar', 's-chat', 'nav'], go: 'chat' }, effort: { g: ['bar', 's-chat', 's-use', 'nav'], go: 'chat', hi: '#shelf3d #brain' },
  conversations: { g: ['s-chat', 'nav'], go: 'chat' }, 'spare-time': { g: ['s-chat', 's-runs', 'nav', 'extras'], go: 'chat' }, 'home-tasks': { g: ['bar', 's-skills', 's-files'] },
  notifications: { toast: 'Claude has finished: your report is ready' }, brain: { g: ['s-brain', 'nav'], go: 'brain' }, studio: { g: ['s-studio', 'nav'], go: 'studio' },
  games: { g: ['bar', 'nav'], game: true, hi: '#shelf3d #play' }, spotify: { g: ['pill'] }, rgb: { g: ['world'] }, browser: { g: ['bar', 'webs'], hi: '#shelf3d #web' },
  discord: { g: ['bar'], hi: '#shelf3d #chat2' }, connect: { g: ['bar'], hi: '#shelf3d #gear' } /* the found apps scene does the rest */, phone: { g: ['s-use'] }, privacy: { set: 'Privacy' }, finale: { all: true },
}

// ---- her recommendations: only where this PC makes one answer better (speed and hardware). Never on taste: the look and shape, OLED black, the 3D bar,
// lights, music, Discord, game mode, reels, notifications, connections, privacy. Each rule gives the value she would pick, or null for no opinion.
const RECOMMEND = {
  gfx: P => P.software ? 'lean' : P.strong && P.vram >= 6 && P.ram >= 16 ? 'full' : P.basic || (P.ram && P.ram < 8) ? 'light' : P.gpu ? 'auto' : null /* graphics: Full, Light or Lean */,
  detail: P => P.software || P.basic ? 'saver' : P.hz >= 120 && P.strong && P.vram >= 6 ? 'max' : P.hz ? 'balanced' : null /* frame rate */,
  localFirst: P => P.vram ? P.vram >= 8 : null /* local models want a big graphics card */,
  voice: P => P.mics === 0 ? false : null /* no microphone found: just tap */,
  'hello-voice': P => P.voice?.guess ?? (P.cores >= 8 && P.ram >= 8 ? 'full' : P.cores >= 4 ? 'light' : P.cores ? 'windows' : null) /* her own voice, if this PC can run it smoothly (the voice engine's own guess first) */,
}
const SAYS = new Set(['gfx', 'detail']) /* the few steps where she says it out loud */
/* and the local model (localFlow below): the engine's scan suggests the one this PC's memory runs best, the same kind of objective answer, so it is tagged Recommended */
export const recommend = (step, P) => { const f = RECOMMEND[step?.pref] ?? RECOMMEND[step?.id], v = f && P ? f(P) : null; return v ?? null }
const key = c => 'value' in c ? c.value : c.action?.tier ?? c.action?.engine /* what an answer stands for, setting or button */

/// setup({ S, el, engine, on, done, apply, host }): made once by app.js; open() starts it from the top each time
export function setup({ S, el, engine, on, done, apply, host }) {
  let root = null, opened = false, steps = [], cur = -1, token = 0, base = SCRIPT, still = false, at = null
  let ac = null, an = null, wave = null, va = null, vn = null, clip = null, fake = null, lvl = 0, said = { words: [], at: 0, dur: 0, text: '' }, shown = -1, tick = 0
  let listening = false, heardAt = 0, heardTimer = 0, maybe = null, lastVoice = null, micPick = null, recNow = -1, ep = null, hold = null, whichAt = -1, tm = null, picked = -1, escAt = 0, inerts = [], ui = {}, shape0 = null, ringSet = false, peek = false
  const look = () => window.__look, nap = ms => new Promise(r => setTimeout(r, ms)), reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const calm = () => document.body.classList.contains('still') || reduce.matches
  const O = openers({ S, host, engine, on, apply, focus: () => root?.querySelector('.su-choices .su-pick:not([disabled]), .su-nav button')?.focus({ preventScroll: true }), changed: L => { if (!ui.shut) return; ui.shut.hidden = !L.length; ui.shut.textContent = L.length === 1 ? 'Close ' + L[0].name : 'Close them' } }); apply = O.apply /* what a choice opens, it can close */
  async function load() { try { const r = await fetch(SCRIPT, { cache: 'no-store' }); if (r.ok) return await r.json() } catch {} return null }
  const flat = doc => { const out = []; (doc?.chapters ?? []).forEach((c, ci) => (c.steps ?? []).forEach((s, si) => out.push({ ...s, ch: c, ci, si }))); let prev = null, k = -1; for (const s of out) { const id = s.showcase ?? prev ?? ''; if (id !== prev) k++; prev = id; s.show = id; s.st = k } return out }
  const fits = s => (s?.id !== 'hello-voice' || !!(voiceInfo && ('guess' in voiceInfo || 'installed' in voiceInfo))) /* the voice offer only once the voice engine answers */ && !(s?.id === 'connect-ai' && S.prefs?.brainChoice === 'other') /* already covered by the other-model step */ && (!s?.when || S.prefs?.[s.when.pref] === s.when.is) /* a step only for some: shown when that setting is as it says */
  // ---- bringing the desktop in
  let B = null /* the builder while open */
  const has = g => document.body.classList.contains('su-g-' + g), els = g => (GROUPS[g] ?? []).flatMap(q => [...document.querySelectorAll(q)])
  const solid = (n, quick) => { n.classList.remove('su-wait', 'su-solid', 'su-fade'); void n.offsetWidth; const c = quick ? 'su-fade' : 'su-solid'; n.classList.add(c); setTimeout(() => n.classList.remove(c), 700) } /* the real part solidifies under the cubes */
  function reveal(g, fresh = true) {
    if (!g || has(g)) return; const list = els(g)
    if (!fresh || calm() || !B) { document.body.classList.add('su-g-' + g); if (fresh) list.forEach(n => solid(n, true)); return } /* Still or reduced motion: no flight, a quick fade */
    list.forEach(n => n.classList.add('su-wait')); document.body.classList.add('su-g-' + g)
    list.forEach((n, k) => B.part(n, { after: k * .12, done: () => solid(n) })) /* cubes leave her ring, outline it, fill it in, and the part appears underneath */
  }
  const all = (fresh = true) => { for (const g in GROUPS) reveal(g, false); try { look()?.build?.(1, !fresh || calm()) } catch {} }
  const built = () => Object.keys(GROUPS).filter(has).flatMap(els)
  function glow(q) { if (!q || calm()) return; for (const n of document.querySelectorAll(q)) { n.classList.remove('su-hi'); void n.offsetWidth; n.classList.add('su-hi'); setTimeout(() => n.classList.remove('su-hi'), 3200) } }
  const fly = id => { try { if (S.focus !== id) window.__go?.(id); const sc = window.__sc; if (sc?.go && sc.now?.() !== id && (id === 'core' || S.focus !== id)) sc.go(id) } catch {} } /* the part comes forward, and the film flies to its scene (and home again) */
  const shut = () => { if (!peek) return; peek = false; const b = document.querySelector('#settings .btn'); if (b && !document.getElementById('settings')?.hidden) b.click() }
  // ---- your PC, read from the desktop's own data: shown once, as a card she builds; after that it only steers her recommendations, quietly
  let specs = null, specsP = Promise.resolve(null), lastMics
  on('mics', m => { lastMics = Array.isArray(m.list) ? m.list.length : null })
  const snapHz = x => [60, 75, 90, 100, 120, 144, 165, 175, 240, 360].reduce((b, v) => Math.abs(v - x) < Math.abs(b - x) ? v : b, 60)
  async function readSpecs() {
    const n = S.snap ?? {}, R = String(window.__gfx?.st?.renderer ?? ''), fromR = (/ANGLE \([^,]*,\s*([^,(]+?)\s*(?:\(|Direct3D|,|\))/.exec(R)?.[1] ?? '').trim(), gpu = String(n.gpu?.name || fromR || '').trim(), name = gpu + ' ' + R
    const hz = await new Promise(res => { const t = [], f = x => { t.push(x); if (t.length < 24) requestAnimationFrame(f); else { const d = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b), m = d[d.length >> 1]; res(m > 0 ? snapHz(1000 / m) : 0) } }; requestAnimationFrame(f); setTimeout(() => res(0), 1500) }) /* the screen's refresh, from a short run of frames */
    lastMics = undefined; try { host?.({ t: 'mics' }) } catch {} await nap(1200)
    return { gpu, vram: n.gpu?.vramTotal > 0 ? Math.round(n.gpu.vramTotal / 2 ** 30) : 0, cpu: String(n.cpu?.name || '').trim(), cores: n.cpu?.cores?.length || 0, ram: n.mem?.total > 0 ? Math.round(n.mem.total / 2 ** 30) : 0, w: Math.round(screen.width * devicePixelRatio), h: Math.round(screen.height * devicePixelRatio), hz,
      strong: /RTX|GTX|Quadro|Radeon(\(TM\))? (RX|Pro|VII)|\bRX \d{3,4}|\bArc(\(TM\))? [AB]\d{3}/i.test(fromR ? R : name) /* as gfx.js judges, by the chip that draws the page when it is known (a laptop may draw on its built-in one) */, software: R === 'none' || /SwiftShader|llvmpipe|softpipe|software|Basic Render/i.test(R), basic: /\bU?HD Graphics\b/i.test(name) && (/Intel/i.test(name) || /^U?HD Graphics/i.test(gpu)), mics: lastMics ?? null }
  }
  const dropSpec = () => { ui.spec?.remove(); if (ui) ui.spec = null }
  function specCard() {
    const P = specs; if (!P || !ui.band) return; dropSpec(); const chip = (k, v) => v ? el('span', { class: 'su-chipx' }, el('small', {}, k), el('b', {}, v)) : null /* a reading that is missing is left out */
    const list = [chip('Graphics', P.gpu && P.gpu + (P.vram ? ` · ${P.vram} GB` : '')), chip('Processor', P.cpu && P.cpu + (P.cores ? ` · ${P.cores} cores` : '')), chip('Memory', P.ram ? `${P.ram} GB` : ''), chip('Screen', P.w && P.h ? `${P.w} × ${P.h}` + (P.hz ? ` · ${P.hz} Hz` : '') : '')].filter(Boolean)
    if (!list.length) return; ui.spec = el('div', { class: 'su-spec su-glass' }, el('b', { class: 'su-spec-h' }, 'Your PC'), el('div', { class: 'su-specs' }, list)); ui.spec.style.bottom = Math.round(innerHeight - ui.band.getBoundingClientRect().top + 16) + 'px'; root.append(ui.spec)
    const card = ui.spec; if (B && !calm()) { card.classList.add('su-wait'); B.part(card, { done: () => solid(card) }) } else solid(card, true)
  }
  function stage(s, first) {
    if (peek2) { try { document.querySelector(peek2)?.click() } catch {} peek2 = null }
    const F = SHOW[s.show] ?? {}; if (!F.game && window.__stage?.playing) try { window.__stage.leave() } catch {} /* out of game mode once the games are done */ if (s.ci === 0 && s.show === 'voice') return /* the first questions (talk or tap, her voice): only her */
    if (F.all) { shut(); fly('core'); all(); if (first && B && !calm()) setTimeout(() => B?.wave(built()), 500); return } /* the finale: one last wave across everything she built */ (F.g ?? []).forEach(g => reveal(g)); if ((F.g ?? []).includes('world')) try { look()?.build?.(1, calm()) } catch {}
    if (!first) return /* the rest happens once as she reaches a feature, not again for each line about it */
    const i = steps.indexOf(s), nx = steps.slice(i + 1).find(x => x.show !== s.show), keep = !F.go && !F.all && nx && SHOW[nx.show]?.go && SHOW[nx.show].go === S.focus /* the next feature needs the part already in front: stay, no trip home and back */
    if (F.game) { try { window.__gaming?.() } catch {} } else if (!keep) fly(F.go ?? 'core'); if (F.go && GROUPS['p-' + F.go] && !has('p-' + F.go)) setTimeout(() => { if (opened && S.focus === F.go) reveal('p-' + F.go) }, 720); /* once it has flown into place */ glow(F.hi); if (F.set) { try { S.showSettings?.(F.set); peek = true } catch {} } else shut(); if (F.toast) emit({ t: 'toast', text: F.toast }); if (F.spec) { const me = token; specsP.then(() => { if (opened && me === token) specCard() }) } /* the readings take a moment the first time */
  }
  // ---- Tiffany is the ring: the desktop's own shape, set to Ring while she shows you round; her voice swells it
  function ring(on) {
    const L = look(); if (!L?.reshape) return
    if (on) { shape0 = S.prefs?.shape ?? null; if (shape0 !== 'Ring') { L.reshape('Ring'); ringSet = true } }
    else if (ringSet) { ringSet = false; if (S.prefs?.shape === 'Ring') L.reshape(shape0 && shape0 !== 'Ring' ? shape0 : 'Cube') } /* back to your own shape, unless you chose one here */
  }
  // ---- her voice: one player for the whole setup, its loudness read as it plays; with no recording the words are timed and the ring moves to them
  function stopVoice() { if (clip && va) { try { host?.({ t: 'speaking', on: false }) } catch {} /* the mic hears again, 0.3 s after she stops */ va.onended = va.onerror = va.onloadedmetadata = null; try { va.pause() } catch {} } clip = null; fake = null }
  function speak(text, audio, secs) {
    stopVoice(); const words = String(text ?? '').split(/\s+/).filter(Boolean), est = secs || words.length * .36 + .6, me = said = { words, at: performance.now(), dur: est, text: String(text ?? '') }; shown = -1; caption(); pace()
    if (!words.length && !audio) return Promise.resolve()
    return new Promise(res => { let end = false, own = null; const timers = [], fin = () => { if (end) return; end = true; timers.forEach(clearTimeout); if (own && (clip === own || fake === own)) stopVoice(); if (said === me) { said.dur = 0; caption() } pace(); res() } /* a line cut short never stops the next one */
      const timed = () => { if (end) return; own = fake = { at: performance.now(), dur: est }; me.at = fake.at; me.dur = est; pace(); timers.push(setTimeout(fin, est * 1000)) }
      timers.push(setTimeout(fin, (est + 6) * 1000)); if (!audio || !va) return timed()
      try { const a = va; own = clip = { a }; const mine = () => clip === own; a.src = new URL(audio, base).href; a.onended = () => mine() && fin(); a.onerror = () => { if (mine()) { stopVoice(); timed() } }; a.onloadedmetadata = () => { if (mine() && isFinite(a.duration)) me.dur = a.duration }; a.play().then(() => { if (mine()) { me.at = performance.now(); pace(); try { host?.({ t: 'speaking', on: true }) } catch {} /* the mic is deaf while her line plays, so she never hears herself */ } }, () => { if (mine()) { stopVoice(); timed() } }) } catch { timed() } })
  }
  /** a small timer runs only while she speaks (25 a second) or listens (4 a second): it reads her loudness, moves the words on and swells the ring */
  function pace() { const want = !opened ? 0 : clip || fake ? 40 : listening ? 250 : 0; if (tick && tick.ms === want) return; clearInterval(tick?.id); tick = want ? { ms: want, id: setInterval(beat, want) } : 0 }
  function beat() {
    let x = 0; if (clip && an && !clip.a.paused) { an.getFloatTimeDomainData(wave); let s = 0; for (let i = 0; i < wave.length; i++) s += wave[i] * wave[i]; x = cl(Math.sqrt(s / wave.length) * 5) }
    else if (fake) { const k = (performance.now() - fake.at) / 1000; if (k < fake.dur) x = cl(.35 + .35 * Math.sin(k * 17) * Math.sin(k * 5.3 + 1) + .2 * Math.sin(k * 29)) * (Math.sin(k * 2.1) > -.7 ? 1 : .1) }
    lvl += (x - lvl) * (x > lvl ? .6 : .25); try { look()?.level?.(Math.max(lvl * 100, listening && picked < 0 ? 16 : 0)) } catch {} caption()
  }
  const progress = () => { if (clip && !clip.a.paused && clip.a.duration > 0 && isFinite(clip.a.duration)) return clip.a.currentTime / clip.a.duration; if (!said.dur) return 1; return cl((performance.now() - said.at) / 1000 / said.dur) }
  function caption() { if (!ui.say) return; const k = still ? 1 : progress(), W = said.words, total = W.reduce((a, w) => a + w.length + 1, 0) || 1; let n = 0, c = 0; for (const w of W) { c += w.length + 1; if (c / total <= k * 1.1 + .03) n++ } if (ui.say.dataset.text !== said.text) { ui.say.dataset.text = said.text; ui.say.replaceChildren(...W.map(w => el('span', {}, w + ' '))); shown = -1 } if (n === shown) return; shown = n; [...ui.say.children].forEach((s, i) => s.classList.toggle('on', i < n)) }
  // ---- the steps
  const step = () => steps[cur]
  function header() { const s = step(); if (!s) return; ui.ch.textContent = s.ch.title ?? ''; const chs = [...new Set(steps.map(x => x.ci))]; ui.prog.replaceChildren(...chs.map(ci => { const list = steps.filter(x => x.ci === ci), k = ci < s.ci ? 1 : ci > s.ci ? 0 : (list.indexOf(s) + 1) / list.length; return el('i', { class: k >= 1 ? 'su-done' : k > 0 ? 'su-on' : '', style: `--k:${k.toFixed(3)}` }) })); ui.count.textContent = `${chs.indexOf(s.ci) + 1} of ${chs.length}`; ui.back.disabled = !steps.slice(0, cur).some(fits) }
  function choices(s) {
    const cs = s?.choices ?? []; picked = -1; ui.ch2.replaceChildren(); ui.ch2.hidden = !cs.length; if (!cs.length) return
    const has = s.pref && S.prefs && s.pref in S.prefs, now = has ? S.prefs[s.pref] : s.default, rv = recommend(s, specs && { ...specs, voice: voiceInfo }), ri = rv === null ? -1 : cs.findIndex(c => key(c) === rv), sel = ri >= 0 ? ri : Math.max(0, cs.findIndex(c => 'value' in c && c.value === now))
    cs.forEach((c, i) => ui.ch2.append(el('button', { type: 'button', class: 'su-pick' + (i === sel ? ' sel' : ''), 'data-i': i, onclick: () => pick(i), onmouseenter: () => mark(i), onfocus: () => mark(i) }, el('b', {}, c.label ?? String(c.value)), c.action?.tier && voiceInfo?.sizes?.[c.action.tier] ? el('small', {}, `about ${Math.round(voiceInfo.sizes[c.action.tier])} MB`) : null, i === ri ? el('small', { class: 'su-rec' }, 'Recommended') : has && 'value' in c && c.value === now ? el('small', {}, 'Now') : null)))
    expect(); return ri
  }
  const mark = i => { [...ui.ch2.children].forEach((b, j) => b.classList.toggle('sel', j === i)) }, selIx = () => [...ui.ch2.children].findIndex(b => b.classList.contains('sel'))
  // ---- her own voice (the voice engine on its own branch): its guess and sizes, a slim progress line while it downloads, and one small moment when it is ready. Nothing happens if no engine answers
  let voiceInfo = null, voiceDone = false
  async function soon(t, a, sec) { for (let k = 0; k < 60 && (clip || fake); k++) await nap(300); if (opened) speak(t, a, sec) } /* after the line she is saying */
  on('voice.state', m => { voiceInfo = { ...voiceInfo, ...m }; if (!opened || !ui.vbar) return
    if (typeof m.progress === 'number' && m.progress < 1) { ui.vbar.hidden = false; ui.vbar.style.setProperty('--p', Math.max(.02, m.progress).toFixed(3)) } else if (m.ready) ui.vbar.hidden = true
    if (m.ready && m.bench && !voiceDone) { voiceDone = true; if (m.bench.stutter || m.bench.ok === false) soon('Your PC would make my voice stutter, so I’ll use a lighter one.', 'vo/voice-lighter.ogg', 3.6); else { try { look()?.pulse?.(); look()?.pulse?.() } catch {} B?.reward(); soon('That’s my voice, everywhere now.', 'vo/voice-ready.ogg', 1.9) } } })
  // ---- a local model (connect-other's first choice): the engine reads this PC and what it already has (local.mjs), she suggests one, and it installs on a
  // slim line in the band while the setup carries on. When it answers, the ring flares, its icon joins her orbit, and she says so. Later is always there
  let sub = null, localWait = null, localPick = null, localDone = false
  on('local.scan', m => { localWait?.(m); localWait = null })
  function lbar(pct, text, how) { if (!ui.lbar) return; ui.lbar.hidden = false; ui.lbar.classList.toggle('bad', how === 'bad'); ui.lbar.classList.toggle('ok', how === 'ok'); ui.lbar.style.setProperty('--p', Math.max(.02, (pct ?? 0) / 100).toFixed(3)); ui.ltext.textContent = text ?? ''; ui.lretry.hidden = how !== 'bad' }
  on('local.progress', m => { if (opened && localPick && !localDone) lbar(m.pct, m.text) })
  on('local.error', m => { if (!localPick || localDone) return; if (!opened) return emit({ t: 'toast', text: m.text }); lbar(100, m.text, 'bad'); soon('That didn’t finish. You can try again.', 'vo/local-fail.ogg', 2.29) })
  on('local.ready', m => { if (!localPick || localDone) return; localDone = true; if (!opened) return emit({ t: 'toast', text: m.name + ' is running on your PC now, and leads your AI team.' })
    const from = ui.lbar?.getBoundingClientRect(); lbar(100, m.name + ' is ready' + (m.tps ? ` · ${Math.round(m.tps)} tokens a second` : '') + (m.slow ? ' · a bit slower, as it shares memory' : ''), 'ok'); setTimeout(() => { if (ui.lbar && localDone) ui.lbar.hidden = true }, 6000); if (!made.includes(m.name)) made.push(m.name)
    try { look()?.pulse?.(); look()?.pulse?.(); look()?.level?.(100) } catch {} B?.reward(); try { cs().gain({ name: m.name, from: from && { left: from.left + from.width / 2 - 18, top: from.top - 18 } }) } catch {} soon('That’s me running on your PC now.', 'vo/local-ready.ogg', 1.88) })
  const sizeNote = x => [x.sizeGB + ' GB', x.kind === 'have' ? 'on your PC' : x.install ? 'with Ollama' : '', x.slow ? 'a bit slower' : ''].filter(Boolean).join(' · ')
  function offer(list) { sub = list; picked = -1; ui.ch2.hidden = false; ui.ch2.replaceChildren(...list.map((o, i) => el('button', { type: 'button', class: 'su-pick' + (i === 0 ? ' sel' : ''), onclick: () => subPick(i), onmouseenter: () => mark(i), onfocus: () => mark(i) }, el('b', {}, o.label), o.note ? el('small', {}, o.note) : null, o.rec ? el('small', { class: 'su-rec' }, 'Recommended') : null))); ui.ch2.firstChild?.focus?.({ preventScroll: true }); expect() }
  function subPick(i) { const o = sub?.[i]; if (!o) return; sub = null; [...ui.ch2.children].forEach((b, j) => b.classList.toggle('picked', j === i)); try { look()?.pulse?.() } catch {} o.fn() }
  async function localFlow(my) {
    sub = []; ui.ch2.replaceChildren(); ui.ch2.hidden = true; const got = new Promise(r => { localWait = r }) /* the scan was asked for as the choice was made */
    await speak('Let me see what your PC can run.', 'vo/local-look.ogg', 1.98); if (my !== token) return
    const m = await Promise.race([got, nap(30000).then(() => null)]); if (my !== token) return
    const sg = m?.suggest, later = { label: 'Later', hear: ['later', 'not now', 'no thanks', 'maybe later', 'skip'], fn: () => go(cur + 1) }
    if (!sg) { offer([later]); await speak('Nothing here suits this PC yet. Later is fine.', 'vo/local-none.ogg', 3.16); return }
    const opt = (x, rec) => ({ label: (x.kind === 'have' ? 'Use ' : 'Get ') + x.name, note: sizeNote(x), rec, hear: [x.kind === 'have' ? 'use it' : 'set it up', x.name.toLowerCase(), ...(x.kind === 'have' ? ['the one i have', 'that one'] : ['download it', 'get it'])], fn: () => localGo(x, my) })
    offer([opt(sg, true), ...(m.alt ? [opt(m.alt, false)] : []), later])
    await speak(sg.kind === 'have' ? `You’ve already got ${sg.name} here. Want me to use it?` : 'Your PC can run Qwen nicely. Want me to set it up?', sg.kind === 'have' ? 'vo/local-have.ogg' : 'vo/local-qwen.ogg', sg.kind === 'have' ? 2.41 : 3.39)
  }
  async function localGo(x, my) { if (my !== token) return; localPick = x; localDone = false; engine({ t: 'local.install', pick: { id: x.id } }); lbar(0, (x.kind === 'have' ? 'Setting up ' : 'Getting ') + x.name)
    await speak('I’ll set it up while we carry on.', 'vo/local-going.ogg', 1.79); if (my === token) go(cur + 1) }
  function retry() { if (!localPick) return; localDone = false; engine({ t: 'local.install', pick: { id: localPick.id } }); lbar(0, 'Trying again: ' + localPick.name) }
  // ---- the Connecting chapter opens on what she found; afterwards the steps it covered are not asked again, and a step for an app you do not have never comes up
  let CS = null, sceneRan = false, sceneOn = false, leftAtEnd = 0, begun = false, micName = '', made = []
  const cs = () => CS ??= connectScene({ S, el, on, host, apply, speak: (t, a) => speak(t, a), say: t => speak(t), calm, reveal, glow, open: O, built: () => built(), ringAt: () => look()?.ringAt?.(), get B() { return B }, get root() { return root } })
  const skipIt = s => (sceneRan && COVERS.has(s.id)) || (/discord/.test(s.id) && !cs().has('discord'))
  async function scene(i, my) {
    ui.ch2.hidden = false; ui.ch2.replaceChildren(el('button', { type: 'button', class: 'su-pick sel su-all', onclick: () => connectAll(my, i) }, el('b', {}, 'Connect all')), el('button', { type: 'button', class: 'su-pick', onclick: () => go(i + 1) }, el('b', {}, 'Later')))
    await speak('I’ve already found these on your PC. Want to connect them?', 'vo/found.ogg', 3.2); if (my !== token) return
    const n = S.gamesInfo?.accounts?.length ?? 0; if (n && cs().found().some(f => f.id === 'steam' && f.won)) await speak(`Found your Steam: ${n === 1 ? 'one account, ready' : n === 2 ? 'two accounts, both ready' : n + ' accounts ready'}.`, 'vo/found-steam.ogg', 2.1) /* she noticed */
  }
  async function connectAll(my, i) { if (my !== token) return; ui.ch2.querySelector('.su-all')?.classList.add('picked'); await cs().all(() => my === token && opened); if (my === token && opened && !cs().left()) { await nap(2600); if (my === token) go(i + 1) } }
  const BRAND = /SSL|Shure|R[øo]de|Yeti|Elgato|HyperX|Focusrite|Scarlett|Audio-?Technica|Sennheiser|Beyerdynamic|Seiren|MOTU|Universal Audio|Volt|Antlion|AKG|Neumann|Fifine|Maono|Samson/i
  const gear = n => { if (!n || !BRAND.test(n)) return ''; const p = (/\(([^)]+)\)/.exec(n)?.[1] ?? n).replace(/\b(USB|Audio|Device|Microphone|Mic)\b/gi, '').replace(/\s+/g, ' ').trim(); return p ? `Your mic’s ${/^[aeiou]/i.test(p) ? 'an' : 'a'} ${p}. Good gear.` : '' }
  const RECAP = { gfx: c => c.label + ' graphics', voice: c => c.value ? 'your mic' : '', oled: c => c.value ? 'OLED black' : '', detail: c => c.value === 'max' ? '120 frames a second' : '', phone: c => c.value ? 'your phone' : '', reels: c => c.value ? 'Reels' : '', rgb: c => c.value ? 'RGB mode' : '' }
  /** what she adds after a line, now and then: something she noticed, something she remembers, the recap at the end */
  function extra(s) {
    const n = S.snap?.projectCount ?? 0, out = []
    if (s.id === 'talk-voice' && listening) out.push(['Since you went with the mic, just say “Tiffany, …” any time.', 'vo/mic-remember.ogg', 4.2])
    if (s.id === 'does-project' && n > 0) out.push([n === 1 ? 'You’ve got one Claude project. It’ll be your skyline.' : `You’ve got ${n} Claude projects. They’ll be your skyline.`, 'vo/projects.ogg', 3.5])
    if (s.ch?.id === 'privacy' && s.si === 0) out.push(['Everything I noticed was read on this PC, and never sent anywhere.', 'vo/noticed.ogg', 3.9])
    if (s.show === 'finale' && s.si === 0) { const won = (CS?.found() ?? []).filter(f => f.won && f.id !== 'claude').map(f => f.name), list = [...new Set([...made, ...won])].slice(0, 3); if (list.length) out.push([`Here’s what we set up: ${list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0]}.`, 'vo/recap.ogg', 1.3]); if (leftAtEnd > 0) out.push(['You can connect the rest any time in Settings.', 'vo/rest.ogg', 2.5]) }
    return out
  }
  async function go(i, dir = 1) {
    while (i >= 0 && i < steps.length && (!fits(steps[i]) || skipIt(steps[i]))) i += dir; if (i < 0) return go(0, 1)
    if (dir > 0 && O.held(step())) { const k = ++token; await O.settle(); if (k !== token || !opened) return } /* a choice opened a sign-in: on once it worked, or was closed */ O.closeAll('step') /* nothing a step opened stays behind it */
    if (sceneOn) { leftAtEnd = cs().left(); cs().park(); sceneOn = false } /* leaving the found apps: the earned icons rest until the finale */
    const my = ++token; sub = null; micPick = null; hideMaybe(); stopVoice(); escOff(); if (i >= steps.length) return finish(); const was = step(); cur = i; const s = step(); header(); const ri = choices(s); recNow = ri; ep = null; if (s.show !== 'pc' && s.show !== 'graphics') dropSpec() /* the card stays while she suggests the graphics */
    if (was && s.st < was.st && s.mic) { document.body.classList.remove(...[...document.body.classList].filter(c => c.startsWith('su-g-'))); try { look()?.build?.(0) } catch {} fly('core'); shut() } /* back to the very start: empty again */
    stage(s, s.st !== at); at = s.st; if (s.show === 'finale' && s.si === 0) CS?.unpark()
    if (s.ch?.id === 'connect' && s.si === 0 && !sceneRan && cs().show()) { sceneRan = sceneOn = true; return scene(i, my) }
    await speak(s.say, s.audio, s.secs); if (my !== token) return
    if (ri >= 0 && SAYS.has(s.pref) && picked < 0) { await speak('I’d recommend this one.', 'vo/recommend.ogg', 1.4); if (my !== token) return } /* on the few steps that matter most she says so; elsewhere the tag is enough */
    for (const [t, a, sec] of extra(s)) { await speak(t, a, sec); if (my !== token) return }
    if (!s.choices?.length) { await nap(450); if (my === token) go(i + 1) }
  }
  /* the studio sound: high-pass at 80 Hz, a touch of warmth, less box, presence at 3.5 kHz, a little air, a gentle compressor, and a booth a quarter of a second long, barely there */
  function studio(c) {
    const f = (type, hz, gain = 0, q = .8) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.gain.value = gain; n.Q.value = q; return n }
    const hp = f('highpass', 80, 0, .7), warm = f('lowshelf', 220, 2.5), box = f('peaking', 380, -2, 1.1), pres = f('peaking', 3500, 3, .9), air = f('highshelf', 10000, 1.5)
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -22; comp.knee.value = 8; comp.ratio.value = 3.2; comp.attack.value = .004; comp.release.value = .16
    const len = Math.round(c.sampleRate * .25), ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp = lp * .6 + (Math.random() * 2 - 1) * .4; d[i] = lp * Math.pow(1 - i / len, 3.5) * (i < c.sampleRate * .004 ? 0 : 1) } }
    const room = c.createConvolver(); room.buffer = ir; const wet = c.createGain(), out = c.createGain(); wet.gain.value = .07; out.gain.value = 1.1
    hp.connect(warm); warm.connect(box); box.connect(pres); pres.connect(air); air.connect(comp); comp.connect(out); comp.connect(room); room.connect(wet); wet.connect(out)
    return { in: hp, out }
  }
  /* after "use my mic": which microphone, by name, when there is more than one (the host lists them; an older one does not answer and Windows' default is used) */
  let micsWait = null; on('mics', m => { micsWait?.(Array.isArray(m.list) ? m.list : []) })
  async function whichMic(my) {
    const list = await Promise.race([new Promise(r => { micsWait = r; host?.({ t: 'mics' }) }), nap(1500).then(() => [])]); micsWait = null
    if (my !== token || list.length < 2) return
    ui.say.textContent = 'Which microphone should I listen to?'; speak('', 'vo/mic-which.ogg', 2.2)
    const rows = [['Windows default', null], ...list.map(n => [n, n])]
    await new Promise(done => { ui.ch2.hidden = false; const btns = rows.map(([label, v]) => el('button', { type: 'button', class: 'su-pick', onclick: () => { micPick = null; hideMaybe(); S.prefs = { ...S.prefs, mic: v }; micName = v || ''; try { apply?.({ pref: 'mic' }, { label, value: v }) } catch {} try { window.__voice?.(true) } catch {} done() } }, el('b', {}, label))); ui.ch2.replaceChildren(...btns); ui.ch2.firstChild?.focus?.({ preventScroll: true })
      micPick = { list: rows.map(([label, v]) => ({ label, hear: v ? [] : ['default', 'windows', 'the usual one', 'whatever windows uses'] })), fn: k => btns[k]?.click(), btns }; expect() }) /* said by name too: "the SSL one" */
    const g = gear(micName); if (g && my === token) await speak(g, 'vo/gear.ogg', 1.6) /* she noticed */
  }
  let peek2 = null /* a part opened for a choice (the AI team), closed again when she moves on */
  /* an answer taken while you are still talking waits here, lit, until you finish (at most 1.5 s), so "actually, no" can still change it */
  const unhold = () => { const h = hold; hold = null; if (h) { clearTimeout(h.timer); h.res() } }
  const held = () => new Promise(res => { unhold(); hold = { cur, res, timer: setTimeout(unhold, 1500) } })
  async function pick(i, o = {}) {
    const s = step(), c = s?.choices?.[i]; if (!c || picked === i) return; const my = ++token; hideMaybe(); picked = i; mark(i); [...ui.ch2.children].forEach((b, j) => b.classList.toggle('picked', j === i)); stopVoice()
    if (o.hold) { await held(); if (my !== token) return } else unhold()
    { const m = s.id === 'hello-voice' ? (c.action?.tier ? 'my voice' : 'the Windows voice') : RECAP[s.pref]?.(c); if (m && !made.includes(m)) made.push(m) } try { apply?.(s, c) } catch (e) { console.warn('setup: ' + (e?.message ?? e)) } if (c.click) { try { document.querySelector(c.click)?.click(); peek2 = c.click } catch {} } /* e.g. opens the AI team to set up another model */ /* app.js saves it as Settings does, so the desktop changes at once; turns the mic on or off for voice; sends any action (some after the setup closes) */
    if (s.pref === 'shape' && 'value' in c) ringSet = false /* you chose a shape here: it stays */
    if (c.action?.t === 'local.scan') return localFlow(my) /* a local model: she looks, suggests one, and it installs while the setup carries on */
    if (s.mic && 'value' in c) { const was = listening; listening = isOn(c.value); if (listening !== was) { engine({ t: 'ear.setup', on: listening }); expect() } if (listening) engine({ t: 'ear.install' }) /* better recognition (108 MB) comes down while the setup carries on; already there, nothing happens */; ear() }
    try { look()?.pulse?.() } catch {}
    await speak(c.say ?? '', c.audio, c.secs); if (my !== token) return
    if (s.mic && listening) { await whichMic(my); if (my !== token) return }
    if (s.id === 'hello-voice') { await speak('You can change my voice any time, in Settings under Voice.', 'vo/voice-change.ogg', 3); if (my !== token) return }
    await nap(300); if (my === token) go(cur + 1) /* no dead pause */
  }
  const skip = () => go(cur + 1), back = () => { if (steps.slice(0, cur).some(fits)) go(cur - 1, -1) }
  async function finish(how = 'finished') {
    if (!opened) return; const my = ++token; stopVoice(); shut(); if (how !== 'finished') B?.stop() /* skipped: everything stands at once */; all(how === 'finished'); fly('core'); ui.band?.classList.add('su-bye'); await nap(calm() ? 100 : how === 'finished' ? 1600 : 450); if (!opened || my !== token) return; close(); done?.(how)
  }
  function escOff() { escAt = 0; ui.out?.classList.remove('sure') }
  // ---- what she hears, once you chose to talk: the whole reply, once you have finished, scored against every answer (hear.js); half a sentence is only shown
  const norm = s => ' ' + String(s ?? '').toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '
  function ear(text) { if (!ui.ear) return; ui.ear.hidden = !listening; if (text !== undefined) { ui.heard.textContent = text.length > 60 ? '…' + text.slice(-60) : text; heardAt = performance.now(); ui.ear.classList.add('got'); setTimeout(() => { if (performance.now() - heardAt > 3900) ui.ear?.classList.remove('got') }, 4000) } pace() }
  /* what she understood, shown back: the words that made the choice in bold, then the answer; the button lights up a moment */
  function told(btn, r, text, label) {
    if (btn) { btn.classList.remove('su-heard'); void btn.offsetWidth; btn.classList.add('su-heard'); setTimeout(() => btn.classList.remove('su-heard'), 1800) } if (!ui.heard) return
    const key = new Set(r.words.flatMap(w => w.replace(/^not /, '').split(' '))), cut = w => w.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]/g, '')
    ui.heard.replaceChildren('“', ...String(text).trim().split(/(\s+)/).map(w => key.has(cut(w)) ? el('b', {}, w) : w), '” → ', el('strong', {}, label)); heardAt = performance.now(); ui.ear?.classList.add('got', 'told')
    setTimeout(() => { if (performance.now() - heardAt > 5900) ui.ear?.classList.remove('got', 'told') }, 6000)
  }
  /* two answers scored close: she asks rather than guesses, with both to tap, and "the first" or "the second" (or either name) settles it */
  function showMaybe(pair, list, fn) {
    if (!ui.maybe) return; maybe = { cur, pair, list, fn }; const [a, b] = pair, name = k => list[k].label ?? String(list[k].value), go1 = k => () => { hideMaybe(); fn(k) }
    if (list === step()?.choices || list === sub) [...ui.ch2.children].forEach((n, j) => n.classList.toggle('su-maybe-on', pair.includes(j)))
    ui.maybe.replaceChildren('Did you mean ', el('button', { type: 'button', class: 'su-ghost', onclick: go1(a) }, name(a)), ' or ', el('button', { type: 'button', class: 'su-ghost', onclick: go1(b) }, name(b)), '?'); ui.maybe.hidden = false
  }
  function hideMaybe() { maybe = null; if (ui.maybe) ui.maybe.hidden = true; if (ui.ch2) [...ui.ch2.children].forEach(n => n.classList.remove('su-maybe-on')) }
  /* the whole reply against these answers (hear.js); a pair she asked about is tried first */
  function decide(text, list, fn, btns) {
    let r = null; const pair = maybe?.list === list && maybe.cur === cur ? maybe.pair : null
    if (pair) { const q = understand(text, pair.map(k => list[k])); if (q.i >= 0) r = { ...q, i: pair[q.i] } }
    if (!r) r = understand(text, list, { rec: list === step()?.choices ? recNow : -1 })
    if (r.i >= 0) { hideMaybe(); told(btns?.[r.i], r, text, list[r.i].label ?? String(list[r.i].value)); if (tm) { tm.pick = Date.now(); tm.how = 'final'; tm.label = list[r.i].label } fn(r.i); return true }
    if (r.ask) { showMaybe(r.ask, list, fn); return true } if (r.skip && list === step()?.choices) { skip(); return true } /* a plain no where there is no "no": this one is skipped */ return false
  }
  /* "no, the other one" just after she took an answer by voice: the other of two, or that question again */
  function undo() {
    const v = lastVoice; if (!v || performance.now() - v.at > 20000) return false; lastVoice = null; const C = steps[v.cur]?.choices ?? []
    if (v.cur === cur) { if (C.length === 2) { pick(1 - v.i); return true } ++token; stopVoice(); picked = -1; [...ui.ch2.children].forEach(b => b.classList.remove('picked')); return true }
    const want = C.length === 2 && !steps[v.cur].mic ? 1 - v.i : -1; go(v.cur, -1); if (want >= 0) setTimeout(() => { if (cur === v.cur && picked < 0) pick(want) }, 60); return true
  }
  /* what to listen out for: the answers on screen, for the careful listener's hotwords (ear-models.mjs writes them where it can read them) */
  function expect() { if (!listening) return; const list = micPick?.list ?? (sub?.length ? sub : step()?.choices) ?? []; try { engine({ t: 'ear.expect', phrases: [...list.flatMap(c => [c.label, ...(c.hear ?? [])]), ...(list.length > 1 ? ['the first one', 'the second one'] : []), 'go back', 'the other one'] }) } catch {} }
  /* while you speak: each new partial is scored, and a clear answer is taken (lit, and held until you finish) before you have finished saying it */
  function early(text) {
    const s = step(), C = s?.choices ?? []; if (!C.length || sub || micPick || sceneOn || !/[a-z0-9]/i.test(text)) return
    if (picked >= 0 && !(hold && hold.cur === cur)) return
    if (!ep || ep.cur !== cur) ep = { cur, P: picker(C, { rec: recNow }), t: 0 }
    clearTimeout(ep.t); const r = ep.P.see(text, performance.now()); if (!r) return
    if (r.wait != null) { ep.t = setTimeout(() => early(text), r.wait + 5); return } /* the same answer for 250 ms is enough */
    if (r.i !== picked) voice(r.i, r.r, text, true)
  }
  /* an answer taken by voice: shown with the words that made it ("changed to" when it replaces one taken a moment ago), and timed */
  function voice(i, r, text, soon) {
    const C = step()?.choices ?? [], again = picked >= 0 && picked !== i; lastVoice = { cur, i, at: performance.now() }
    told(ui.ch2.children[i], r, text, (again ? 'changed to ' : '') + (C[i].label ?? String(C[i].value))); if (tm) { tm.pick = Date.now(); tm.how = soon ? 'early' : 'final'; tm.label = C[i].label; if (again) tm.changed = (tm.changed ?? 0) + 1 }
    pick(i, { hold: soon })
  }
  /* nothing fitted, after you finished: she asks, once a step, and the answers stay there to tap or say */
  function which(text) { if (!/[a-z]{2}/i.test(text) || !ui.maybe) return; maybe = null; ui.maybe.replaceChildren('Which one? Say it, or tap it.'); ui.maybe.hidden = false; if (whichAt !== cur) { whichAt = cur; speak('Which one?', 'vo/which-one.ogg', .92) } }
  /* how long it took, on this PC: written to data/screen.log (start of speech, first words, the pick, the end, the pick after the last word) */
  function clock(m) {
    const now = Date.now(); if (!tm || tm.done) tm = { t0: m.t0 ?? now, first: now }; if (!m.end) return; Object.assign(tm, { end: now, last: m.last, why: m.why, by: m.by, done: true }); const t = tm, d = x => x == null ? '-' : Math.round(x - t.t0) + ' ms'
    setTimeout(() => { try { engine({ t: 'screen.note', text: `[ear] setup "${String(m.text ?? '').slice(0, 60)}": speech start, first words ${d(t.first)}, ${t.pick ? t.how + ' pick ' + d(t.pick) + ' (' + t.label + (t.changed ? ', changed ' + t.changed + 'x' : '') + ')' : 'no pick'}, end ${d(t.end)} (${t.why || '?'}, ${t.by || '?'}); pick after the last word ${t.pick && t.last ? Math.round(t.pick - t.last) + ' ms' : '-'}` }) } catch {} }, 60)
  }
  function hearing(m) {
    if (!opened || !listening) return; const text = String(m.text ?? ''); clock(m)
    if (!m.end) { if (picked < 0 || hold) ear(text); early(text); return } /* while you speak: the caption, and an answer as soon as it is clear */
    const s = step(); if (!s || !text.trim()) { unhold(); return } const want = intent(text); if (picked < 0 || want || hold) ear(text)
    if (want === 'quit') return finish('skipped'); if (want === 'other' && !(picked < 0 && (s.choices ?? []).some(c => (c.hear ?? []).some(h => /\bother\b/.test(h)))) && undo()) return; /* where "the other one" is an answer here (another model), it is that */ if (want === 'back') return back()
    if (hold && hold.cur === cur) { const r = understand(text, s.choices ?? [], { rec: recNow }); if (r.i >= 0 && r.i !== picked) return voice(r.i, r, text, false); return unhold() } /* you finished: the whole of it settles the answer taken early */
    if (picked >= 0) return
    if (micPick) { decide(text, micPick.list, micPick.fn, micPick.btns); return } /* which microphone */
    if (sub) { if (sub.length) decide(text, sub, subPick, [...ui.ch2.children]); return } /* the local model's offer */
    if (sceneOn) { const h = norm(text), r = cs().hear(h); if (r === 'all') return connectAll(token, cur); if (r) return; if (/ (later|not now|no thanks|nah|skip that|move on) /.test(h)) return go(cur + 1) }
    const C = s.choices ?? [], at = cur
    if (C.length && decide(text, C, i => { lastVoice = { cur: at, i, at: performance.now() }; pick(i) }, [...ui.ch2.children])) return
    if (want === 'skip') return skip()
    if (C.length) which(text)
  }
  on('heard', hearing)
  // ---- keys: arrows choose, Enter takes it, Backspace goes back, Esc twice leaves the setup
  function keys(e) {
    if (!opened) return; const k = e.key, s = step(), cs = s?.choices?.length ?? 0, stop = () => { e.preventDefault(); e.stopPropagation() }
    if (k === 'Escape' && O.any()) { stop(); O.closeAll('esc'); return } /* first, what the setup opened */
    if (k === 'Escape') { stop(); if (escAt && performance.now() - escAt < 3000) return finish('skipped'); escAt = performance.now(); ui.out.classList.add('sure'); setTimeout(() => { if (performance.now() - escAt >= 2900) escOff() }, 3000); return }
    if (cur < 0) { if ((k === 'Enter' || k === ' ') && !document.activeElement?.closest?.('.su-nav')) { stop(); begin() } return }
    if (sceneOn) { if (k === 'Enter' || k === ' ') { if (document.activeElement?.closest?.('#setup')) return; stop(); return } if (/^Arrow/.test(k)) { stop(); const f = [...root.querySelectorAll('.su-app, .su-choices .su-pick')], j = f.indexOf(document.activeElement), d = k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1; f[(j + d + f.length) % f.length]?.focus({ preventScroll: true }); return } } /* the icons and buttons: Tab or arrows, Enter connects */
    if (sub?.length) { if (/^Arrow/.test(k)) { stop(); const i = selIx(), d = k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1, j = ((i < 0 ? 0 : i) + d + sub.length) % sub.length; mark(j); ui.ch2.children[j]?.focus({ preventScroll: true }); return } if (k === 'Enter' || k === ' ') { if (document.activeElement?.closest?.('.su-nav')) return; stop(); subPick(Math.max(0, selIx())); return } } /* the local model's offer */
    if (/^Arrow/.test(k)) { stop(); if (cs && picked < 0) { const i = selIx(), d = k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 1, j = ((i < 0 ? 0 : i) + d + cs) % cs; mark(j); ui.ch2.children[j]?.focus({ preventScroll: true }) } else if (!cs) { if (k === 'ArrowRight' || k === 'ArrowDown') skip(); else back() } return }
    if (k === 'Enter' || k === ' ') { if (document.activeElement?.closest?.('.su-nav')) return; stop(); if (cs) pick(Math.max(0, selIx())); else skip(); return }
    if (k === 'Backspace') { stop(); back() }
  }
  // ---- the band: one slim piece of glass at the bottom with her words, your choices, where you are, and the ways out
  function dom() {
    const B = (cls, label, fn) => el('button', { type: 'button', class: cls, onclick: fn }, label)
    ui.ch = el('b', {}); ui.count = el('small', {}); ui.prog = el('span', { class: 'su-prog', 'aria-hidden': 'true' }); ui.heard = el('q', {}); ui.ear = el('span', { class: 'su-ear', hidden: true, role: 'status' }, el('i', {}), el('span', {}, 'Listening'), ui.heard)
    ui.back = B('su-ghost', '‹ Back', back); ui.skip = B('su-ghost', 'Skip this', () => { O.closeAll('skip'); skip() }); ui.shut = el('button', { type: 'button', class: 'su-pick su-shut', hidden: true, onclick: () => O.closeAll('button') }, 'Close'); ui.out = B('su-ghost su-out', 'Skip the setup', () => finish('skipped'))
    ui.say = el('p', { class: 'su-say', 'aria-live': 'polite' }); ui.maybe = el('p', { class: 'su-maybe', hidden: true, role: 'status' }); ui.vbar = el('i', { class: 'su-vbar', hidden: true, title: 'Downloading her voice' }); ui.ch2 = el('div', { class: 'su-choices', role: 'group', 'aria-label': 'Choices', hidden: true })
    ui.ltext = el('small', {}); ui.lretry = el('button', { type: 'button', class: 'su-ghost', hidden: true, onclick: retry }, 'Try again'); ui.lbar = el('div', { class: 'su-lbar', hidden: true, role: 'status', title: 'Setting up a local model' }, el('i', {}), ui.ltext, ui.lretry) /* a local model setting up */
    ui.band = el('section', { class: 'su-band su-glass' }, el('header', { class: 'su-top' }, el('span', { class: 'su-chip' }, ui.ch, ui.count, ui.prog), ui.ear, el('nav', { class: 'su-nav', 'aria-label': 'Setup' }, ui.back, ui.skip, ui.out)), ui.say, ui.maybe, ui.shut, ui.ch2, ui.lbar, ui.vbar)
    root = el('div', { id: 'setup', class: 'su', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Set up Workstation with Tiffany' }, el('link', { rel: 'stylesheet', href: CSS }), el('style', {}, Object.entries(GROUPS).map(([g, q]) => `body.building:not(.su-g-${g}) :is(${q.join(',')}){visibility:hidden!important;opacity:0!important;pointer-events:none!important}`).join('\n')), ui.band)
  }
  async function begin() { if (!opened || cur >= 0 || begun) return; begun = true; try { ac?.resume()?.catch?.(() => {}) } catch {} /* a press lets her voice play */ ui.band.classList.remove('su-hello'); ui.skip.disabled = false; ui.ch2.replaceChildren(); ui.ch2.hidden = true
    const h = new Date().getHours(), tod = h < 5 || h >= 18 ? 'evening' : h < 12 ? 'morning' : 'afternoon', my = token; await speak(`Good ${tod}.`, `vo/${tod}.ogg`, 1.1); if (opened && my === token && cur < 0) go(0) }
  async function open() {
    if (opened) return; const doc = await load(); if (opened) return; steps = flat(doc); if (!steps.length) { console.warn('setup: no script at ' + SCRIPT.href); return }
    opened = true; still = calm(); cur = -1; at = null; listening = false; picked = -1; lvl = 0; sceneRan = sceneOn = begun = false; leftAtEnd = 0; made = []; micName = ''; voiceDone = false; sub = null; dom(); try { engine({ t: 'voice.state' }) } catch {} /* its guess and sizes, if the voice engine is there */
    document.body.classList.remove(...[...document.body.classList].filter(c => c.startsWith('su-g-'))); document.body.classList.add('building'); document.body.append(root)
    for (const c of document.body.children) if (c !== root && !c.inert) { c.inert = true; inerts.push(c) } /* the desktop is the stage: it shows, but only the setup takes clicks and keys */
    if (!document.getElementById('settings')?.hidden) document.querySelector('#settings .btn')?.click() /* opened from Settings: it closes so the desktop can empty */
    fly('core'); try { look()?.build?.(0) } catch {} ring(true)
    va = new Audio(); va.preload = 'auto'; try { ac = new AudioContext(); an = ac.createAnalyser(); an.fftSize = 512; wave = new Float32Array(an.fftSize); an.connect(ac.destination); vn = ac.createMediaElementSource(va); const st = studio(ac); vn.connect(st.in); st.out.connect(an) } catch { ac = an = vn = null }
    B = builder({ origin: () => look()?.ringAt?.() ?? [innerWidth / 2, innerHeight * .36], sound: () => ac && { ac, quiet: () => !!(clip || fake) }, pulse: () => { try { look()?.pulse?.() } catch {} } })
    specs = null; specsP = readSpecs().then(p => { specs = p }, e => console.warn('setup: could not read the PC: ' + (e?.message ?? e)))
    addEventListener('keydown', keys, true); ui.band.classList.add('su-hello'); ui.ch.textContent = 'Hello'; ui.count.textContent = ''; ui.back.disabled = ui.skip.disabled = true
    said = { words: 'Hi, I’m Tiffany. I’ll build your desktop with you, one piece at a time.'.split(' '), at: 0, dur: 0, text: 'hello' }; caption()
    ui.ch2.hidden = false; ui.ch2.replaceChildren(el('button', { type: 'button', class: 'su-pick sel su-go', onclick: begin }, el('b', {}, 'Let’s go')))
    document.activeElement?.blur?.(); setTimeout(() => root?.querySelector('.su-go')?.focus({ preventScroll: true }), 60)
  }
  function close() {
    if (!opened) return; opened = false; ++token; stopVoice(); clearTimeout(heardTimer); pace(); removeEventListener('keydown', keys, true)
    O.closeAll('setup') /* nothing it opened outlives it */
    if (listening) { engine({ t: 'ear.setup', on: false }); engine({ t: 'ear.expect', phrases: [] }) } listening = false; micPick = null; maybe = null; lastVoice = null; unhold(); clearTimeout(ep?.t); ep = null; tm = null
    CS?.close(); sceneOn = false; B?.stop(); B = null; document.querySelectorAll('.su-wait,.su-solid,.su-fade').forEach(n => n.classList.remove('su-wait', 'su-solid', 'su-fade'))
    try { va.pause(); va.removeAttribute('src'); va.load(); vn?.disconnect() } catch {} va = vn = null; try { ac?.close()?.catch?.(() => {}) } catch {} ac = an = wave = null
    shut(); all(false); ring(false); inerts.forEach(c => { c.inert = false }); inerts = []; root?.remove(); root = null; ui = {}
    document.body.classList.remove('building', ...[...document.body.classList].filter(c => c.startsWith('su-g-'))); fly('core'); try { look()?.level?.(0) } catch {} document.getElementById('say')?.focus?.({ preventScroll: true })
  }
  return { open, close }
}
