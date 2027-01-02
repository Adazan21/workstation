// Your AIs, as bodies in orbit. The one in the centre leads. Those on the near ring help it; those on the far ring rest.
// Not connected: unlit. Ready: dim. Working: lit and moving, with each piece of its work circling it.
import { world } from '../jarvis/world.js'
const mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * k * (k * (k * 6 - 15) + 10), G = Math.PI * (3 - Math.sqrt(5))
const TINT = { 'claude-opus': [1, .34, .13], 'claude-sonnet': [1, .56, .16], 'claude-haiku': [1, .5, .42], 'claude-fable': [.95, .24, .46], codex: [.5, .72, 1], grok: [.42, .92, .78] }, LOCAL = [[.12, .9, .5], [.1, .74, .82], [.5, .9, .2]], OTHER = [[.56, .38, 1], [.86, .4, 1], [.32, .46, 1]], N = 486
// each maker has a shape of its own: a unit-sized place for every cube
const FORM = {
  claude: i => { const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), a = i * G; return [Math.cos(a) * r, y, Math.sin(a) * r, .1] },
  codex: i => { const f = i % 6, k = i / 6 | 0, m = Math.ceil(Math.sqrt(N / 6)), u = ((k % m) + .5) / m * 2 - 1, v = ((k / m | 0) + .5) / m * 2 - 1, s = f % 2 ? .8 : -.8, w = f >> 1; return w === 0 ? [s, u * .8, v * .8, .15] : w === 1 ? [u * .8, s, v * .8, .15] : [u * .8, v * .8, s, .15] },
  local: i => { const y = 1 - 2 * (i + .5) / N, r = 1 - Math.abs(y), a = i * G, c = Math.cos(a), s = Math.sin(a), d = Math.abs(c) + Math.abs(s); return [c / d * r * 1.15, y * 1.2, s / d * r * 1.15, .11] },
  other: i => { const a = i / N * Math.PI * 2 * 15, b = i / N * Math.PI * 2, r = .82 + Math.cos(a) * .3; return [Math.cos(b) * r, Math.sin(a) * .3, Math.sin(b) * r, .11] },
  grok: i => { const f = i % 8, k = i / 8 | 0, m = Math.ceil(Math.sqrt(N / 8)), u = ((k % m) + .5) / m, v = ((k / m | 0) + .5) / m, a = u, b = v * (1 - u), sx = f & 1 ? 1 : -1, sy = f & 2 ? 1 : -1, sz = f & 4 ? 1 : -1, x = sx * (1 - a - b), y = sy * a, z = sz * b, n = Math.hypot(x, y, z) || 1; return [x / n * .95, y / n * .95, z / n * .95, .12] },
}
const SERVICES = { OpenAI: 'https://api.openai.com/v1', OpenRouter: 'https://openrouter.ai/api/v1', 'Google Gemini': 'https://generativelanguage.googleapis.com/v1beta/openai', xAI: 'https://api.x.ai/v1', DeepSeek: 'https://api.deepseek.com/v1', Mistral: 'https://api.mistral.ai/v1', Groq: 'https://api.groq.com/openai/v1', 'Another program on this PC': 'http://127.0.0.1:8080/v1' }

export function team({ S, el, $, on, engine, pace: beat, look, changed }) {
  S.team = null; S.work = []; const chip = el('button', { id: 'brain', type: 'button', title: 'Choose which AI leads and which ones help', onclick: () => open(true) }, el('i', {}), el('span', {}, 'AI')); ($('.sayw') ?? $('#say')).after(chip)
  const models = () => S.team?.models ?? [], get = id => models().find(m => m.id === id), lead = () => get(S.team?.lead) ?? models()[0]
  // everything being worked on now: here, and by Claude in its own app
  const family = m => 'claude-' + (/opus|sonnet|haiku|fable/.exec(m ?? '')?.[0] ?? 'opus')
  const jobs = () => S.fakeWork ?? [...S.work, ...(S.snap?.sessions ?? []).filter(s => s.status === 'busy').map(s => ({ key: s.key, model: family(s.model), text: s.name, main: true })), ...(S.snap?.subagents ?? []).filter(a => a.running).map(a => ({ key: a.key, model: family(a.model), text: a.name })), ...(S.snap?.workflows ?? []).filter(w => w.status === 'running').map(w => ({ key: w.key, model: 'claude-opus', text: w.name }))]
  const tint = m => TINT[m.id] ?? TINT[m.maker] ?? (m.maker === 'local' ? LOCAL : OTHER)[models().filter(x => x.maker === m.maker).indexOf(m) % 3]
  const mark = () => { const m = lead(); if (!m) return; const busy = jobs().some(j => j.model === m.id); chip.lastChild.textContent = m.name; chip.className = busy ? 'busy' : m.ready ? '' : 'off'; chip.firstChild.style.background = `rgb(${tint(m).map(v => Math.round(255 * Math.sqrt(v))).join()})` }

  let box = null, W3 = null, wake = () => {}, bodies = new Map(), sats = new Map(), over = null, held = 0, speed = 1, turn = 0, last = 0, mx = 0, my = 0, px = -1, py = -1, form = null, rest = null, stage = false; const stat = { fps: 0, frames: 0, since: 0 }
  // two rings: helpers near, resting and unlit ones far. A swap trades places, so nothing else has to move.
  function place() {
    const L = lead(); if (!L) return; const now = performance.now()
    for (const m of models()) { const near = m.ready && !m.rest, ring = m.id === L.id ? 0 : near || jobs().some(j => j.model === m.id) ? 1 : 2, b = bodies.get(m.id)
      if (!b) { const l = label(m); bodies.set(m.id, { id: m.id, a: 0, want: 0, ring, p: [0, 0, 0], from: null, t0: 0, s: 0, lit: 0, glow: 0, spin: Math.random() * 6, r: 0, l }) } else if (b.ring !== ring) { b.from = [...b.p]; b.t0 = now; b.ring = ring } bodies.get(m.id).m = m }
    for (const [id, b] of bodies) if (!get(id)) { b.l.remove(); bodies.delete(id) }
    for (const r of [1, 2]) { const l = [...bodies.values()].filter(b => b.ring === r).sort((a, b) => a.want - b.want || a.id.localeCompare(b.id)); l.forEach((b, i) => { b.want = (i + (r === 2 ? .5 : .25)) / l.length * Math.PI * 2; if (!b.s) b.a = b.want }) }
    for (const b of bodies.values()) text(b)
  }
  const does = b => { const j = jobs().filter(x => x.model === b.id); return j.length ? j.length > 1 ? `Working on ${j.length} things` : 'Working' : b.ring === 0 ? b.m.ready ? 'Leads' : b.m.why : !b.m.ready ? b.m.why : b.m.rest ? 'Resting' : 'Ready to help' }
  function label(m) { const l = el('div', { class: 'body', 'data-id': m.id }, el('button', { class: 'who', type: 'button', onclick: () => choose(m.id), onfocus: () => { over = m.id } }, el('b', {}), el('span', {})), el('div', { class: 'acts' })); box.querySelector('.names').append(l); return l }
  function text(b) { const m = b.m, k = JSON.stringify([m, does(b), b.ring]); if (b.k === k) return; b.k = k; const [w, a] = b.l.children; w.children[0].textContent = m.name; w.children[1].textContent = does(b); b.l.className = `body ring${b.ring}` + (m.ready ? '' : ' off'); const go = (t, f) => el('button', { type: 'button', class: 'btn', onclick: e => { e.stopPropagation(); f() } }, t), id = m.id
    a.replaceChildren(...[m.ready && b.ring && go('Make it lead', () => choose(id)), m.ready && b.ring && go(m.rest ? 'Let it help' : 'Let it rest', () => engine({ t: 'team.rest', id, on: !m.rest })), m.fix === 'signin' && go('Sign in to Claude', () => engine({ t: 'team.signin', id })), m.fix === 'login' && go(m.kind === 'grok' ? 'Sign in to Grok' : 'Sign in to Codex', () => engine({ t: 'team.signin', id })), m.fix === 'start' && go('Turn on LM Studio', () => engine({ t: 'team.start' })), m.fix === 'install' && el('small', {}, m.kind === 'codex' ? 'Install it with: npm install -g @openai/codex' : m.kind === 'grok' ? 'Install it in PowerShell with: irm https://x.ai/cli/install.ps1 | iex' : 'Install Claude Code first'), m.fix === 'check' && go('Try again', () => engine({ t: 'team.look' })), m.added && go('Remove', () => engine({ t: 'team.remove', id }))].filter(Boolean)) }
  function choose(id) { const m = get(id); if (!m?.ready || id === S.team.lead) return; const a = bodies.get(id), b = bodies.get(S.team.lead); if (a && b) { b.want = a.want; b.a = a.a; a.want = 0 } S.team.lead = id; m.rest = false; held = 0; engine({ t: 'team.lead', id }); place(); mark(); changed() }

  function open(want) {
    if (!want) { if (!box) return; const old = box; box = null; old.classList.remove('on'); if (stage) { stage = false; look().stage(null); bodies.clear(); sats.clear(); setTimeout(() => old.remove(), 350); chip.focus(); return } bodies.clear(); sats.clear(); setTimeout(() => { old.querySelector('canvas').getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); old.remove() }, 350); W3 = null; look().covered(S.covered); chip.focus(); return }
    if (box) return; engine({ t: 'team.look' }); stage = !!look().stage && !S.covered && !S.barwin; /* the bar's own window draws no scene (whole-desktop edition), so there the panel draws its AIs on its own canvas */ const canvas = stage ? el('div', { class: 'sheet', style: 'position:absolute;inset:0' }) : el('canvas', { 'aria-hidden': 'true' }); over = null; px = -1; form = null
    box = el('div', { id: 'team', class: stage ? 'stage' : '', role: 'dialog', 'aria-label': 'Your AIs' }, canvas, el('div', { class: 'names' }), el('header', {}, el('h2', {}, 'Your AIs'), el('p', {}, 'The one in the centre leads. The others help it. Rest on one to put it in the centre.')), el('div', { class: 'foot' }, el('button', { class: 'btn', type: 'button', onclick: add }, 'Add an AI'), el('button', { class: 'btn', type: 'button', onclick: () => open(false) }, 'Done')))
    document.body.append(box); const mineBox = box; box.addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; mx = px / innerWidth * 2 - 1; my = py / innerHeight * 2 - 1; const t = e.target.closest?.('.body'); hit(t?.dataset.id) }); box.addEventListener('click', e => { if (e.target === canvas && over) choose(over) }); if (stage) { place(); last = 0; look().stage({ step, after, eye, lp, lc }); requestAnimationFrame(() => box?.classList.add('on')); box.querySelector('.foot .btn:last-child').focus(); return }
    const fit = () => { canvas.width = innerWidth; canvas.height = innerHeight }; fit(); try { W3 = world(canvas) } catch (e) { S.teamError = String(e) } look().covered(true)
    addEventListener('resize', fit); place(); last = 0
    const run = now => { if (box !== mineBox) { removeEventListener('resize', fit); return 4 } return frame(now) }; if (W3) wake = beat.run(run); requestAnimationFrame(() => box?.classList.add('on')); box.querySelector('.foot .btn:last-child').focus()
  }
  // the body nearest the cursor, with a little generosity so it is easy to rest on
  function hit(direct) { let best = null, d = 1; if (direct) best = direct; else if (!form && px >= 0) for (const b of bodies.values()) { const q = Math.hypot(px - b.x, py - b.y) / Math.max(56, b.px * 1.15); if (q < d) { d = q; best = b.id } } if (best !== over) { over = best; held = 0 } rest = !!direct }

  function add() {
    const name = el('input', { name: 'name', placeholder: 'Whatever you like to call it' }), url = el('input', { name: 'url', required: true, value: SERVICES.OpenAI, spellcheck: false }), model = el('input', { name: 'model', required: true, placeholder: 'As the service writes it', spellcheck: false }), key = el('input', { name: 'key', type: 'password', autocomplete: 'off', placeholder: 'Leave empty if it needs none' }), why = el('p', { class: 'why', role: 'alert' })
    const f = (t, n) => el('label', {}, t, n); form = el('form', { onsubmit: e => { e.preventDefault(); why.textContent = 'Connecting'; engine({ t: 'team.add', name: name.value, url: url.value, model: model.value, key: key.value }); key.value = '' } }, el('h3', {}, 'Add an AI'), f('Service', el('select', { onchange: e => { url.value = SERVICES[e.target.value] } }, Object.keys(SERVICES).map(s => el('option', {}, s)))), f('Address', url), f('Model', model), f('Name', name), f('Key', key), el('p', { class: 'muted' }, 'The key is locked with your Windows account and only ever sent to that address.'), why, el('div', { class: 'btns' }, el('button', { class: 'btn main' }, 'Connect'), el('button', { class: 'btn', type: 'button', onclick: shut }, 'Cancel'))); form.why = why; box.append(form); model.focus()
  }
  const shut = () => { form?.remove(); form = null }

  // Works out every cube for this moment, into D. The look that lends its stage, or the frame below, then draws them.
  const eye = [0, 19, 27], lp = new Float32Array(40), lc = new Float32Array(30)
  function step(now, D, MAX) {
    const dt = Math.min(.05, (now - (last || now - 16)) / 1000), t = now / 1000 % 3600, k = 1 - Math.exp(-dt * 4); last = now; const all = jobs(); let n = 0; seen = all
    if (px >= 0 && !rest) hit(); speed = mix(speed, over || form ? 0 : 1, 1 - Math.exp(-dt * 5)); turn += dt * .055 * speed
    // resting on a ready body fills its line, then it takes the centre
    const o = bodies.get(over); if (o && o.ring && o.m.ready && !rest && !form) { held += dt; if (held > 1.7) choose(over) } else held = 0
    const put = (x, y, z, s, r, c, e) => { if (n >= MAX) return; const q = n++ * 12; D[q] = x; D[q + 1] = y; D[q + 2] = z; D[q + 3] = r; D[q + 4] = D[q + 5] = D[q + 6] = s; D[q + 7] = 0; D[q + 8] = c[0]; D[q + 9] = c[1]; D[q + 10] = c[2]; D[q + 11] = e }
    eye[0] = mix(eye[0], mx * 2.2 + Math.sin(t * .09) * .8, k * .6); eye[1] = mix(eye[1], 19 - my * 1.6, k * .6); lp.fill(0); lc.fill(0); let lamps = 0; const R = [0, 11.2, 17], order = [...bodies.values()].sort((a, b) => a.ring - b.ring)
    const dust = () => { for (const r of [1, 2]) for (let i = 0, m = r === 1 ? 90 : 130; i < m; i++) { const a = i / m * Math.PI * 2 + turn * (r === 1 ? 1 : .6); put(Math.cos(a) * R[r], 0, Math.sin(a) * R[r] * .8, .075, a, [.2, .25, .36], .35) } }
    for (const b of order) {
      const work = all.filter(j => j.model === b.id), busy = work.length > 0, m = b.m, c = tint(m), big = b.ring === 0 ? 3.1 : b.ring === 1 ? 1.45 : 1.15; let da = b.want - b.a; da -= Math.round(da / Math.PI / 2) * Math.PI * 2; b.a += da * k * .6
      const a = b.a + turn * (b.ring === 2 ? .6 : 1), to = [Math.cos(a) * R[b.ring], 0, Math.sin(a) * R[b.ring] * .8]; if (b.from) { const u = Math.min(1, (now - b.t0) / 1500), e = ease(u); for (let i = 0; i < 3; i++) b.p[i] = mix(b.from[i], to[i], e); b.p[1] += Math.sin(e * Math.PI) * (b.ring === 0 ? 3.4 : -2.4); if (u === 1) b.from = null } else b.p = to
      b.s = mix(b.s || .01, big, k * .7); b.lit = mix(b.lit, busy ? 1 : m.ready ? .36 : .1, k * .5); b.glow = mix(b.glow, busy ? 1 : 0, k * .4); b.spin += dt * (.1 + b.glow * .75) * (m.ready || busy ? 1 : 0); const cs = Math.cos(b.spin), sn = Math.sin(b.spin), F = FORM[m.maker] ?? FORM.other, wave = t * 2.6, hov = over === b.id ? .12 : 0
      const col = c.map(v => mix(.05, v, b.lit) * mix(.55, 1, b.lit)); for (let i = 0; i < N; i++) { const [x, y, z, q] = F(i), w = b.glow * Math.max(0, Math.sin(y * 4 - wave + Math.sin(i * 1.7) * .5)), g = b.s * (1 + w * .06); put(b.p[0] + (x * cs + z * sn) * g, b.p[1] + y * g, b.p[2] + (z * cs - x * sn) * g, q * b.s * (1.15 + w * .3), b.spin, col, (b.lit - .1) * .14 + hov + w * .75 * b.glow) }
      if (lamps < 10) { lp.set([b.p[0], b.p[1] + b.s * .2, b.p[2], b.s * b.s * (.15 + b.lit * 1.2)], lamps * 4); lc.set(c, lamps++ * 3) }
      b.busy = busy
      // its work circles it: one small cluster for each thing it is doing
      work.slice(0, 7).forEach((j, i) => { const key = b.id + j.key; let s = sats.get(key); if (!s) { s = { a: i * 2.4 + Math.random(), g: 0, l: el('div', { class: 'job' + (j.main ? ' main' : '') }, j.text) }; sats.set(key, s); box.querySelector('.names').append(s.l) } s.seen = now; if (s.l.textContent !== j.text) s.l.textContent = j.text; s.g = mix(s.g, 1, k * .6); s.a += dt * (.5 - i * .045)
        const r = b.s * (1.75 + (i % 3) * .3) * s.g, tilt = .35 + (i % 4) * .22, x = b.p[0] + Math.cos(s.a) * r, y = b.p[1] + Math.sin(s.a) * r * Math.sin(tilt) * (i % 2 ? -1 : 1), z = b.p[2] + Math.sin(s.a) * r * Math.cos(tilt), q = b.s * (j.main ? .085 : .06); for (let u = 0; u < 8; u++) put(x + ((u & 1) - .5) * q * 1.25, y + ((u >> 1 & 1) - .5) * q * 1.25, z + ((u >> 2) - .5) * q * 1.25, q, 0, c, 1.1)
        for (let u = 1; u < 9; u++) { const h = s.a - u * .07; put(b.p[0] + Math.cos(h) * r, b.p[1] + Math.sin(h) * r * Math.sin(tilt) * (i % 2 ? -1 : 1), b.p[2] + Math.sin(h) * r * Math.cos(tilt), q * .5 * (1 - u / 9), 0, c, .9) }
        s.at = [x, y, z]; s.q = q; s.b = b
        // work handed over by the lead travels along a line of light
        if (j.from) { const f = bodies.get(j.from); if (f) for (let u = 0; u < 16; u++) { const v = (u / 16 + t * .32) % 1, h = Math.sin(v * Math.PI) * 1.6; put(mix(f.p[0], b.p[0], v), h, mix(f.p[2], b.p[2], v), .1 * Math.sin(v * Math.PI) + .02, t, c, 1.2) } } })
    }
    dust(); for (const [key, s] of sats) if (s.seen !== now) { s.l.remove(); sats.delete(key) }
    return n
  }
  let seen = []
  // the names, once the camera is where it is
  function after(W3) {
    for (const b of bodies.values()) { const busy = b.busy
      const [X, Y] = W3.project([b.p[0], b.p[1] - b.s * 1.32, b.p[2]]), [, top] = W3.project([b.p[0], b.p[1] + b.s, b.p[2]]), [x0, y0] = W3.project(b.p); b.x = x0; b.y = y0; b.px = (Y - top) / 2; b.l.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) translate(-50%,0)`; b.l.classList.toggle('over', over === b.id); b.l.classList.toggle('busy', busy); const L = bodies.get(S.team.lead); b.l.style.opacity = b !== L && over !== b.id && L?.px && b.p[2] < 0 && Math.abs(X - L.x) < L.px * 1.25 && Math.abs(Y - L.y) < L.px * 1.3 ? 0 : 1; b.l.style.zIndex = over === b.id ? 999 : Math.round(b.p[2] * 10 + 300); b.l.style.setProperty('--fill', over === b.id ? Math.min(1, Math.max(0, held - .3) / 1.4) : 0)
    }
    for (const s of sats.values()) { if (!s.at) continue
        const [sx, sy] = W3.project(s.at), front = Math.sin(s.a); s.l.style.transform = `translate(${(sx + 12 + s.q * 26).toFixed(1)}px,${sy.toFixed(1)}px) translate(0,-50%)`; s.l.style.opacity = (s.b.ring === 0 || over === s.b.id ? .5 + front * .5 : 0).toFixed(2)
    }
  }
  function frame(now) {
    if (S.covered || document.hidden) { last = 0; return 4 } const n = step(now, W3.data, W3.MAX), t = now / 1000 % 3600; W3.fly(eye, [0, -.9, 0], .72, 0, 0, 0); after(W3)
    W3.draw(n, { sun: [.35, .86, .38], sunC: [.36, .4, .5], sky: [.09, .11, .17], lp, lc, centre: [0, 0, 0], reach: 20, fy: .5, soft: .12, night: .7, glow: .17, t, top: [.012, .018, .035], low: [.004, .006, .013], fog: .006 })
    stat.frames++; if (now - stat.since > 2000) { stat.fps = Math.round(stat.frames / (now - stat.since) * 1000); stat.frames = 0; stat.since = now } return over || seen.length || mx ? 60 : 30
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && box) { e.stopImmediatePropagation(); form ? shut() : open(false) } }, true)
  on('team', m => { S.team = m; if (box) place(); mark(); changed() }); on('work', m => { S.work = m.jobs; if (box) place(); mark() }); on('snap', () => { if (box) place(); mark() }); on('covered', m => { if (box && !stage) look().covered(true) })
  on('team.added', m => { if (form && m.why) form.why.textContent = m.why; else if (m.id) { shut(); const x = get(m.id); if (x && !x.ready) $('#toast').textContent = x.why } })
  S.teamView = { jobs, tint: id => { const m = get(id); return m ? tint(m) : TINT[id] ?? OTHER[0] }, open, stat, bodies, choose, over: id => { over = id; rest = true } }; return { open, lead, get, isOpen: () => !!box }
}
