// Every connection the first-run setup makes (connect.js's found apps, and the connect steps in looks/setup/script.json) opens through here, by one
// rule: connect without opening anything when it can (a sign-in already on this PC counts at once), and when something has to open for a sign-in,
// it closes by itself the moment the real success arrives, the setup's band shows a Close for it, Esc closes it, and a step change closes whatever
// is left, whether it worked, failed or was skipped. setup.js makes one (openers) and routes its choices through apply; connect.js asks it too.
const fr = q => (q && document.querySelector(q)) || null
const shutSettings = () => { const s = fr('#settings'); if (s && !s.hidden) s.querySelector('.btn')?.click() }
/* Discord's last word on its sign-in: {t:'discord', signed} (Discord.cs, read from the address only). An older window never says it: then an unread
   count, or a channel's name in the panel's header, is as good a sign. A window that has just gone says nothing either way: what it said before stands (kept on S) */
export const discordSignedIn = S => { const d = S.discord, p = S.discordPane; if (typeof d?.signed === 'boolean') S.discordSigned = d.signed; if (typeof S.discordSigned === 'boolean') return S.discordSigned
  return !!(d?.count > 0 || (p?.on && p.title && !/log ?in|sign ?in|register|verify|qr/i.test(p.title))) }
/// each connection: whether it is connected now (only a real result), how it opens and closes, the page-drawn frame round what opens (made clickable
/// while it shows: the setup makes the rest of the desktop inert), how to find out silently, and the host's word that Esc was pressed inside it
export const KINDS = {
  claude: { name: 'Claude', done: S => S.snap?.signedIn === true, match: x => (x.to ?? 'engine') === 'engine' && x.t === 'signin',
    open: o => o.engine({ t: 'signin' }), close: o => { o.engine({ t: 'signin.close' }); o.host({ t: 'front' }) } /* the console window goes, and the desktop comes to the front */,
    gone: m => m.t === 'signin.state' && m.open === false, shown: m => m.t === 'signin.state' && m.open === true,
    quiet: 'the engine asks Claude Code whether it is signed in (claude auth status), with no window' },
  spotify: { name: 'Spotify', frame: '#siterail', done: S => !!(window.__pill?.state?.linked || S.spotifyLinked), match: x => (x.to ?? 'engine') === 'engine' && x.t === 'spotify.login',
    open: o => { o.host({ t: 'site', esc: true, tell: true }); o.engine({ t: 'spotify.login' }) } /* Spotify's page opens beside the desktop (pill.js) */,
    close: o => { o.host({ t: 'site', on: false }); o.host({ t: 'site', esc: false, tell: true }); [...document.querySelectorAll('.dlg-wrap .dlg')].filter(d => /Spotify/.test(d.getAttribute('aria-label') ?? '')).forEach(d => d.querySelector('.btn:not(.main)')?.click()) } /* and its key question, if it asked */,
    gone: m => m.t === 'site' && m.on === false, shown: m => m.t === 'site' && m.on === true, esc: 'site.esc',
    quiet: 'the engine keeps its link (the player says linked), with no window' },
  discord: { name: 'Discord', frame: '#discordpane', done: discordSignedIn, match: x => x.to === 'host' && x.t === 'discord' && x.on === true,
    open: o => { o.host({ t: 'discord', esc: true, tell: true }); o.host({ t: 'discord', on: true }) },
    close: o => { o.host({ t: 'discord', on: false }); o.host({ t: 'discord', esc: false, tell: true }) },
    gone: m => m.t === 'discord' && m.on === false, shown: m => m.t === 'discord' && m.on === true, esc: 'discord.esc',
    peek: o => o.host({ t: 'discord', peek: true, tell: true }) /* made out of sight, asked, let go (Discord.cs Peek) */, peeked: S => typeof S.discord?.signed === 'boolean' || typeof S.discordSigned === 'boolean',
    quiet: 'Discord is loaded out of sight in its own profile and its address says channel page or sign-in' },
  settings: { name: 'Settings', frame: '#settings', done: () => false, match: x => x.to === 'settings', open: (o, x) => o.S.showSettings?.(x.t), close: () => shutSettings(),
    gone: () => false, quiet: 'nothing to find: it is a part of the desktop' },
}
/// openers({ S, host, engine, on, apply, focus, changed }): apply is the desktop's own (app.js); focus() gives the keyboard back to the setup; changed(list) when what is open changes
export function openers({ S, host, engine, on, apply, focus, changed }) {
  const o = { S, host: m => { try { host?.(m) } catch {} }, engine: m => { try { engine?.(m) } catch {} } }, live = new Map(), peeks = new Map(), wins = new Set()
  const list = () => [...live.values()]
  const tell = () => { try { changed?.(list()) } catch {} }
  /** openFor(id, x, step) -> { close(why), settled, ok }: opens one connection, or nothing at all when it is connected already */
  function openFor(id, x = {}, step = null) {
    const k = KINDS[id]; if (!k) return null; if (k.done(S)) return { id, ok: true, close() {}, settled: Promise.resolve('done') }
    const was = live.get(id); if (was) return was
    let res; const h = { id, name: k.name, step, open: true, seen: false, why: '', frame: null, inert: false, settled: new Promise(r => { res = r }) }
    h.close = (why = 'closed') => { if (!h.open) return; h.open = false; h.why = why; live.delete(id); clearTimeout(h.cap); try { k.close(o, x) } catch {} if (h.frame) h.frame.inert = h.inert; tell(); res(why); if (why === 'done' || why === 'button' || why === 'esc') try { focus?.() } catch {} }
    const f = fr(k.frame); if (f) { h.frame = f; h.inert = f.inert; f.inert = false } /* its own × works: the setup holds the rest of the desktop inert */
    h.cap = setTimeout(() => h.close('timeout'), 10 * 60e3); live.set(id, h); tell(); try { k.open(o, x) } catch { h.close('failed') } return h
  }
  function check(m) {
    for (const h of list()) { const k = KINDS[h.id]; if (k.done(S)) { wins.add(h.id); h.close('done'); continue } if (m && k.shown?.(m)) h.seen = true; else if (m && h.seen && k.gone(m)) h.close('user') /* put away by its own × */ }
  }
  for (const t of ['snap', 'discord', 'discord.dock', 'site', 'media', 'spotify.linked', 'signin.state']) on(t, m => setTimeout(() => check(m), 0)) /* after the desktop's own listeners have kept what it said */
  on('spotify.linked', m => { const h = live.get('spotify'); if (!h) return; if (m.ok) { S.spotifyLinked = true; wins.add('spotify'); h.close('done') } else setTimeout(() => h.close('failed'), 1400) }) /* its page says why first */
  for (const id in KINDS) if (KINDS[id].esc) on(KINDS[id].esc, () => live.get(id)?.close('esc')) /* Esc pressed inside it (the window forwards it while the setup shows) */
  /** silently: whether it is connected, without opening anything. Resolves true or false, or null when it cannot be told this way */
  function peek(id) {
    const k = KINDS[id]; if (!k) return Promise.resolve(null); if (k.done(S)) return Promise.resolve(true); if (!k.peek) return Promise.resolve(null); if (k.peeked(S)) return Promise.resolve(k.done(S))
    if (peeks.has(id)) return peeks.get(id)
    const p = new Promise(r => { const t0 = performance.now(), tick = () => { if (k.peeked(S) || k.done(S)) return r(k.done(S)); if (performance.now() - t0 > 25000) { peeks.delete(id); return r(null) } setTimeout(tick, 250) }; k.peek(o); tick() }) /* an older window never answers: null, and it opens as before when asked */
    peeks.set(id, p); return p
  }
  /** the setup's apply, with every connection routed through openFor; a choice kept for after the setup (then) opens nothing now */
  function routed(s, c) { const x = c?.action; const id = x && !x.then && Object.keys(KINDS).find(k => KINDS[k].match(x)); if (!id) return apply?.(s, c); return openFor(id, x, s) }
  return {
    openFor, peek, apply: routed, live: list, any: () => live.size > 0, won: id => wins.has(id),
    close: (id, why) => live.get(id)?.close(why),
    /** everything left open goes: a step change, Esc, the band's Close, the setup closing */
    closeAll: why => { for (const h of list()) h.close(why) },
    /** a step opened something for a sign-in: its own advance waits for the result (or Close) */
    held: step => list().some(h => h.step && h.step === step),
    settle: () => Promise.race(list().map(h => h.settled)),
  }
}
