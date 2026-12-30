// The Connecting chapter's opening (setup.js): what Tiffany already found on this PC floats around her as the apps' own icons. Hover or focus one to
// lift it and show Connect; one click does the whole thing. Only a real result counts (a sign-in done, an account found, a link made): then the icon
// is built again by her cubes, flies into orbit round her ring with a snap and a chime, a segment of the meter fills, and the part it unlocks comes in.
// Nothing here types a password, and Later is always there. What opens for a sign-in opens through openfor.js: an account already here counts without
// opening anything, and what opened closes by itself once it worked (and on Close, Esc, or the setup moving on).
import { KINDS, discordSignedIn } from './openfor.js'
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
const LAUNCH = [['epic', 'Epic Games', /^Epic Games/i, 'Epic'], ['battle', 'Battle.net', /^Battle\.net/i, 'Battle.net'], ['riot', 'Riot Games', /^Riot (Client|Games)/i, 'Riot'], ['xbox', 'Xbox', /^Xbox$/i, 'Xbox'], ['gog', 'GOG Galaxy', /^GOG Galaxy/i, 'GOG'], ['ea', 'EA app', /^EA( app)?$/i, 'EA'], ['ubisoft', 'Ubisoft Connect', /^Ubisoft Connect/i, 'Ubisoft']]
/// what she can connect: how she finds it, whether it is connected now, the one click (as a setup action), and what it unlocks on the desktop
export const SERVICES = [
  { id: 'claude', name: 'Claude', app: /^Claude$/i, found: () => true, done: x => KINDS.claude.done(x.S), act: { t: 'signin' }, page: true, unlock: { hi: '#ask' } },
  { id: 'spotify', name: 'Spotify', app: /^Spotify/i, found: x => !!x.app || !!window.__pill?.state?.on && window.__pill.state.app !== 'apple', done: x => KINDS.spotify.done(x.S), act: { t: 'spotify.login' }, page: true, unlock: { g: 'pill' } },
  { id: 'applemusic', name: 'Apple Music', app: /^Apple Music/i, found: x => !!x.app, done: x => !!x.app, unlock: { g: 'pill' }, note: () => 'Ready, no sign-in needed' },
  { id: 'steam', name: 'Steam', app: /^Steam$/i, found: x => !!x.app || x.acc() > 0, done: x => x.acc() > 0, act: { to: 'look', t: 'games', then: true }, later: true, unlock: { hi: '#shelf3d #play' }, note: x => x.acc() ? `${x.acc()} account${x.acc() > 1 ? 's' : ''}, ready` : '' },
  ...LAUNCH.map(([id, name, app, from]) => ({ id, name, app, found: x => !!x.app || x.games(from) > 0, done: x => x.games(from) > 0, unlock: { hi: '#shelf3d #play' }, note: x => x.games(from) ? `${x.games(from)} game${x.games(from) > 1 ? 's' : ''} found` : 'Sign in in its own app' })),
  { id: 'discord', name: 'Discord', app: /^Discord$/i, found: x => !!x.app, done: x => discordSignedIn(x.S) /* signed in, not just open: the sign-in page says count 0 too */, act: { to: 'host', t: 'discord', on: true }, page: true, unlock: { hi: '#shelf3d #chat2' } },
  { id: 'brave', name: 'Brave', app: /^Brave/i, found: x => !!x.app, done: x => x.S.prefs?.browser !== false, pref: ['browser', true], unlock: { g: 'webs' } },
  { id: 'rgb', name: 'PC lights', app: /^OpenRGB/i, found: x => !!x.app || x.rgb === true, done: x => x.rgb === true && x.S.prefs?.rgbSync !== false, pref: ['rgbSync', true] },
]
export const COVERS = new Set(['connect-claude', 'connect-spotify', 'connect-steam', 'connect-launchers', 'connect-discord', 'connect-browser']) /* the steps the scene takes care of */
/// ctx: { S, el, on, apply, speak(line), look, B (builder), root, calm(), reveal(g), glow(q), ringAt(), band, say(text) }
export function connectScene(ctx) {
  const { S, el, on } = ctx, look = () => window.__look, apply = (...a) => ctx.apply?.(...a); let box = null, meter = null, orbit = [], items = [], timer = 0, t0 = performance.now(), halo = 0, lastLine = '', waiting = null, open = false, rgbOk = null, closing = null
  const games = from => (S.gamesInfo?.games ?? []).filter(g => g.from === from).length, acc = () => S.gamesInfo?.accounts?.length ?? 0
  const ctxFor = svc => ({ S, app: (S.apps ?? []).find(a => svc.app?.test(a.name)) ?? null, games, acc, rgb: rgbOk })
  const centre = () => ctx.ringAt() ?? [innerWidth / 2, innerHeight * .36]
  function icon(svc, a, size) {
    const data = a && S.icons?.get(a.path); if (a && data === undefined) { S.icons?.set(a.path, null); try { ctx.host?.({ t: 'icon', path: a.path }) } catch {} }
    return data ? el('img', { src: data, alt: '', draggable: false, style: `width:${size}px;height:${size}px` }) : el('span', { class: 'su-mono', style: `width:${size}px;height:${size}px;font-size:${size * .46}px`, 'data-icon-for': a?.path ?? '' }, svc.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 1)) /* no icon yet: its first letter, until the real one arrives */
  }
  on('icon', m => { if (!box || !m.data) return; for (const n of box.querySelectorAll('.su-mono[data-icon-for]')) if (n.dataset.iconFor === m.path) n.replaceWith(el('img', { src: m.data, alt: '', draggable: false, style: n.getAttribute('style').replace(/font-size:[^;]+;?/, '') })) })
  // ---- found: only what is really here
  function find() { return SERVICES.map(svc => { const x = ctxFor(svc); return svc.found(x) ? { svc, x, won: !!svc.done(x) } : null }).filter(Boolean) }
  // ---- the meter: one segment per app, round her ring
  const counted = () => items.filter(i => i.won || i.svc.act || i.svc.pref) /* what one click can connect, or is connected: an app that signs in only in its own window and has nothing yet does not count against you */
  function drawMeter() {
    if (!meter) return; const C = counted(), n = C.length, k = C.filter(i => i.won).length, [cx, cy] = centre(), R = Math.min(innerWidth, innerHeight) * .27, gap = n > 1 ? .06 : 0
    const arcs = C.map((it, i) => { const a0 = -Math.PI / 2 + i / n * Math.PI * 2 + gap / 2, a1 = a0 + Math.PI * 2 / n - gap, p = a => `${(R * Math.cos(a)).toFixed(1)},${(R * Math.sin(a)).toFixed(1)}`; return `<path d="M${p(a0)}A${R},${R} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)}" class="${it.won ? 'on' : ''}"/>` }).join('')
    meter.svg.innerHTML = arcs; meter.svg.setAttribute('viewBox', `${-R - 8} ${-R - 8} ${2 * R + 16} ${2 * R + 16}`); Object.assign(meter.svg.style, { left: cx - R - 8 + 'px', top: cy - R - 8 + 'px', width: 2 * R + 16 + 'px', height: 2 * R + 16 + 'px' })
    meter.label.textContent = `${k} of ${n} connected`; meter.label.style.left = cx + R + 18 + 'px'; meter.label.style.top = cy - 10 + 'px'
  }
  // ---- the scene: a loose arc of icons, each at its own depth, drifting
  function place(it, i, n, now) { const [cx, cy] = centre(), rx = Math.min(innerWidth * .36, 640), ry = Math.min(innerHeight * .3, 300), a = Math.PI * (1.08 + .84 * (n > 1 ? i / (n - 1) : .5)), z = .82 + .18 * Math.sin(i * 2.1), d = Math.sin(now / 1000 * .55 + i * 1.7) * 7
    it.x = cx + Math.cos(a) * rx; it.y = cy + Math.sin(a) * ry + ry * .18; it.z = z; it.node.style.translate = `${(it.x - it.w / 2).toFixed(1)}px ${(it.y - it.w / 2 + d).toFixed(1)}px`; it.node.style.setProperty('--z', z.toFixed(3)) }
  function orbitStep(now) { const [cx, cy] = centre(), R = Math.min(innerWidth, innerHeight) * .27 * 1.12, sp = .25 + halo * 2.2; orbit.forEach((o, i) => { const a = now / 1000 * sp + i / orbit.length * Math.PI * 2, x = cx + Math.cos(a) * R * (1 + halo * .15), y = cy + Math.sin(a) * R * .32, back = Math.sin(a) < 0; o.style.translate = `${(x - 18).toFixed(1)}px ${(y - 18).toFixed(1)}px`; o.style.opacity = back ? .55 : 1; o.style.scale = back ? .82 : 1; o.style.zIndex = back ? 1 : 3 }) }
  function tick() { const now = performance.now(); items.forEach((it, i) => place(it, i, items.length, now)); orbitStep(now); halo = Math.max(0, halo - .01) }
  const run = on2 => { clearInterval(timer); timer = on2 ? setInterval(tick, 33) : 0 } /* 30 a second, only while the scene or her orbit shows */
  function addOrbit(it, from) {
    const o = el('span', { class: 'su-orb', title: it.svc.name }, icon(it.svc, it.x0, 28)); box.append(o); orbit.push(o); orbitStep(performance.now())
    if (from && !ctx.calm()) { o.animate([{ translate: `${from.left}px ${from.top}px`, scale: 2.2 }, { translate: o.style.translate, scale: 1 }], { duration: 700, easing: 'cubic-bezier(.3,1.4,.5,1)' }) } /* it flies into her orbit and snaps */
  }
  // ---- a real success
  const LINES = ['won-1', 'won-2', 'won-3']
  async function won(it) {
    if (it.won) return; it.won = true; it.node.classList.add('won'); it.node.classList.remove('wait'); it.node.querySelector('.su-go2')?.replaceChildren('Connected'); waiting = waiting === it ? null : waiting
    try { look()?.pulse?.(); look()?.pulse?.(); look()?.level?.(100) } catch {} ctx.B?.reward(it.x); const r = it.node.getBoundingClientRect()
    if (ctx.B && !ctx.calm()) await ctx.B.part(it.node.querySelector('.su-tile')); addOrbit(it, r); drawMeter()
    const u = it.svc.unlock; if (u?.g) ctx.reveal(u.g); if (u?.hi) ctx.glow(u.hi) /* the payoff is real: the part it brings comes in now */
    if (counted().every(i => i.won)) { halo = 1; setTimeout(() => ctx.B?.wave(ctx.built()), 400); await ctx.speak('Everything’s connected. This is the full experience.', 'vo/all-connected.ogg'); return }
    const pick = LINES.filter(l => l !== lastLine)[Math.floor(Math.random() * 2)]; lastLine = pick; ctx.speak({ 'won-1': 'Connected.', 'won-2': 'Nice, that’s linked.', 'won-3': 'Got it. That’s one more piece of you here.' }[pick], `vo/${pick}.ogg`)
  }
  function failed(it, quiet) { ctx.open?.close(it.svc.id, 'failed'); if (it.won) return; it.node.classList.remove('wait'); it.node.querySelector('.su-go2')?.replaceChildren('Connect'); if (waiting === it) waiting = null; if (!quiet) ctx.speak('Let’s try that later.', 'vo/later.ogg') }
  /** one click: the setup action, then wait for the real result */
  async function connect(it) {
    if (it.won || !open) return; const s = it.svc
    if (s.pref) { try { apply?.({ pref: s.pref[0] }, { label: s.name, value: s.pref[1] }) } catch {} setTimeout(check, 120); return }
    if (!s.act) return
    if (s.later) { try { apply?.({ id: 'connect-' + s.id }, { label: 'Connect', action: s.act }) } catch {} it.node.querySelector('.su-go2')?.replaceChildren('After the setup'); ctx.say('I’ll open it when we’re done.'); return } /* it opens its own window: after the setup */
    it.node.classList.add('wait'); waiting = it; const O = ctx.open
    if (O && KINDS[s.id]?.peek) { it.node.querySelector('.su-go2')?.replaceChildren('Checking…'); await Promise.race([O.peek(s.id), new Promise(r => setTimeout(r, 6000))]); if (!open || waiting !== it) return; if (s.done(ctxFor(s))) return won(it) } /* already signed in here: nothing opens */
    it.node.querySelector('.su-go2')?.replaceChildren('Waiting for you…')
    const h = O ? O.openFor(s.id, s.act) : (apply?.({ id: 'connect-' + s.id }, { label: 'Connect', action: s.act }), null)
    if (h?.ok) return won(it); if (s.page) ctx.speak('Sign in on their page. I’ll take it from there.', 'vo/page.ogg')
    h?.settled.then(why => { if (why === 'done') return check(); if (open && !it.won && why !== 'step' && why !== 'setup') failed(it, why !== 'timeout') }) /* closed without signing in: Connect again */
  }
  function check() { if (!open) return; for (const it of items) if (!it.won) { const x = ctxFor(it.svc); if (it.svc.done(x)) won(it) } }
  for (const t of ['snap', 'games', 'discord', 'engine', 'prefs']) on(t, () => setTimeout(check, 60))
  on('spotify.linked', m => { if (!open) return; const it = items.find(i => i.svc.id === 'spotify'); if (!it) return; if (m.ok) { S.spotifyLinked = true; won(it) } else failed(it) })
  on('rgb.state', m => { rgbOk = !!m.ok; if (open) check() })
  function close() { open = false; run(false); clearTimeout(closing); box?.remove(); box = null; orbit = []; items = []; waiting = null }
  return {
    /// opens the scene; gives back how many it found (0: nothing to show)
    show() {
      items = find().map(f => ({ ...f, x0: f.x.app })); if (!items.length) return 0; open = true; t0 = performance.now(); orbit = []
      box = el('div', { class: 'su-found', role: 'group', 'aria-label': 'Apps found on this PC' }); meter = { svg: document.createElementNS('http://www.w3.org/2000/svg', 'svg'), label: el('span', { class: 'su-meter-l' }) }; meter.svg.setAttribute('class', 'su-meter'); box.append(meter.svg, meter.label)
      items.forEach((it, i) => { const note = it.svc.note?.(it.x) ?? ''; it.w = 92; it.node = el('button', { type: 'button', class: 'su-app' + (it.won ? ' won' : ''), 'aria-label': `${it.svc.name}${it.won ? ', connected' : ', connect'}`, onclick: () => connect(it) },
        el('span', { class: 'su-tile' }, icon(it.svc, it.x0, 52), it.won ? el('i', { class: 'su-tick', 'aria-hidden': 'true' }) : null), el('b', { class: 'su-name' }, it.svc.name), note ? el('small', { class: 'su-note' }, note) : null, el('span', { class: 'su-go2' }, it.won ? 'Connected' : it.svc.act || it.svc.pref ? 'Connect' : 'Found')); box.append(it.node) })
      ctx.root.append(box); tick(); run(true); drawMeter(); items.filter(i => i.won).forEach(it => addOrbit(it)) /* what is already connected is already hers */
      for (const it of items) if (!it.won && KINDS[it.svc.id]?.peek) ctx.open?.peek(it.svc.id).then(() => check()) /* signed in already? found out of sight, and it counts, reward and all, with nothing opened */
      if (ctx.B && !ctx.calm()) items.forEach((it, i) => { it.node.classList.add('su-wait'); ctx.B.part(it.node, { after: i * .1, done: () => { it.node.classList.remove('su-wait'); it.node.classList.add('su-solid') } }) })
      return items.length
    },
    found: () => items.map(i => ({ id: i.svc.id, name: i.svc.name, won: i.won })),
    has: id => SERVICES.some(s => s.id === id && s.found(ctxFor(s))),
    /// Connect all: one after another; a sign-in page waits for its result, a failure is left for later
    async all(alive) { for (const it of items) { if (!alive() || it.won || !(it.svc.act || it.svc.pref)) continue; await connect(it); if (it.svc.later || it.svc.pref) { await new Promise(r => setTimeout(r, 900)); continue } const t = performance.now(); while (alive() && !it.won && waiting === it && performance.now() - t < 90000) await new Promise(r => setTimeout(r, 400)); if (!it.won && waiting === it) failed(it) } },
    /// spoken: "connect Spotify", "connect all"
    hear(h) { if (!open) return false; if (/ connect (all|everything) /.test(h)) return 'all'; const it = items.find(i => h.includes(' ' + i.svc.name.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim() + ' ')); if (it && / connect /.test(h)) { connect(it); return true } return false },
    left: () => items.filter(i => !i.won && (i.svc.act || i.svc.pref)).length, open: () => open,
    /// the finale: the icons she earned circle her a while longer
    /// the chapter moves on: the icons go, the ones she earned rest until the finale
    park() { open = false; for (const it of items) it.node?.remove(); meter?.svg.remove(); meter?.label.remove(); items = []; waiting = null; run(false); if (box) box.hidden = true; if (!orbit.length) close() },
    unpark() { if (!box || !orbit.length) return; box.hidden = false; halo = .8; run(true); clearTimeout(closing); closing = setTimeout(close, 8000) },
    /// a connection made away from the scene (a local model set up while the setup carried on): its icon flies into her orbit, and rests there until the finale
    gain({ name, from }) {
      if (!box) { box = el('div', { class: 'su-found', role: 'group', 'aria-label': 'Connected' }); ctx.root?.append(box) } box.hidden = false; addOrbit({ svc: { name } }, from); halo = 1; run(true)
      clearTimeout(closing); closing = setTimeout(() => { if (open || !box) return; run(false); box.hidden = true }, 6000)
    },
    close,
  }
}
