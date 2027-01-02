// Joins the parts of voice control: words come in from the listener, commands go to the hands or the screen, bigger requests to an AI.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { live } from './live.mjs'
import { desk, searchUrl } from './desk.mjs'
/* the wake word and app names put right where they were heard as something close (looks/shared/hear.js, shared with the setup; a page script, so loaded as it is) */
const H = import('data:text/javascript;base64,' + fs.readFileSync(new URL('./looks/shared/hear.js', import.meta.url)).toString('base64')).catch(() => null); let mend = null; H.then(h => { mend = h?.mend ?? null })
const WHOLE = process.env.WS_DESKTOP === 'whole'
export function voice({ here, say, toast, clean, better = null, links = () => null, apps, games = () => [], play = () => {}, choose = () => {}, think, stop, answer, state }) {
  let p = null, n = 0, shown = 0; const waiting = new Map()
  function hands(o) {
    if (!p) { const me = p = spawn(path.join(here, 'Hands.exe'), [], { env: clean(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); me.stdin.on('error', () => {}); const gone = () => { if (p === me) p = null; for (const [k, w] of waiting) if (w.me === me) { waiting.delete(k); w.no(Error('The part that controls Windows stopped.')) } }; me.on('error', gone); me.on('exit', gone); readline.createInterface({ input: me.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); clearTimeout(w.t); m.ok ? w.ok(m.out) : w.no(Error(m.out)) }) }
    const id = ++n, me = p; return new Promise((ok, no) => { waiting.set(id, { ok, no, me, t: setTimeout(() => { waiting.delete(id); no(Error('Windows took too long to answer.')) }, 25000) }); me.stdin.write(JSON.stringify({ id, ...o }) + '\n') })
  }
  /* the whole-desktop edition (WS_DESKTOP=whole, set by Workstation.exe) has no Explorer to start apps through: the screen asks the shell core (launcher.js, apps.launch) */
  const launch = to => { if (WHOLE && /^shell:AppsFolder\\/i.test(to)) return void say({ t: 'shell.launch', app: to.slice(17) }); if (WHOLE && /^[a-z]:\\/i.test(to)) return void say({ t: 'shell.launch', app: to }) /* a shortcut, file or folder by its path: the core starts it (or Files opens it), never Explorer */; spawn(...(/^https:/.test(to) ? ['rundll32.exe', ['url.dll,FileProtocolHandler', to]] : ['explorer.exe', [to]]), { env: clean(), detached: true, stdio: 'ignore' }).on('error', e => toast(e.message)).unref() }
  const speak = text => say({ t: 'speak', text }), site = u => { if (/^(tiffany|brave)$/.test(links() ?? '')) return void say({ t: 'link', url: u }) /* where Settings says links go: the desktop's own browser, or Brave (the window routes it) */; hands({ do: 'opening', site: true }).catch(() => {}); launch(u) }
  const name = i => apps()[i]?.name ?? '', short = i => name(i).replace(/\s*\(.*\)/, '')
  const WORDS = { 'win:left': 'Left half', 'win:right': 'Right half', 'win:max': 'Maximized', 'win:min': 'Minimized', 'win:close': 'Closed the window', 'win:restore': 'Restored', 'keys:play': 'Play / pause', 'keys:next': 'Next song', 'keys:prev': 'Previous song', 'mute:on': 'Muted', 'mute:off': 'Sound on', 'keys:win+d': 'Desktop', 'keys:enter': 'Enter' }
  function fire(d) {
    const i = d.indexOf(':'), k = d.slice(0, i), v = d.slice(i + 1), did = text => say({ t: 'did', text }), go = (o, text) => hands(o).then(r => did(typeof text === 'function' ? text(r) : text), e => did(e.message))
    switch (k) {
      case 'wake': return say({ t: 'woke' }); case 'hello': return speak('Yes?'); case 'refuse': return speak('I leave that one to your own hands.')
      case 'open': hands({ do: 'opening' }).catch(() => {}); launch(apps()[v].path); return did('Opening ' + short(v))
      case 'focus': return hands({ do: 'focus', name: short(v) }).then(() => did(short(v)), () => { launch(apps()[v].path); did('Opening ' + short(v)) })
      case 'shut': return go({ do: 'win', what: 'close', name: short(v) }, 'Closed ' + short(v)); case 'min': case 'max': return go({ do: 'win', what: k, name: short(v) }, short(v))
      case 'files': say({ t: 'files.find', text: v }); return did('Looking in your files: ' + v)
      case 'site': site('https://' + v); return did(v); case 'find': site(searchUrl(v)); return did('Searching: ' + v); case 'findyt': site(searchUrl(v, 'youtube')); return did('YouTube: ' + v)
      case 'win': return go({ do: 'win', what: v }, WORDS[d]); case 'keys': return go({ do: 'keys', keys: v }, WORDS[d] ?? v); case 'type': return hands({ do: 'type', text: v }).catch(e => toast(e.message))
      case 'vol': return go({ do: 'vol', to: v }, r => 'Volume ' + r + '%'); case 'mute': return go({ do: 'mute', on: v === 'on' }, WORDS[d]); case 'scroll': return hands({ do: 'scroll', by: +v }).catch(() => {}); case 'lock': return hands({ do: 'lock' })
      case 'play': return play(v); case 'pick': return choose(v)
      case 'page': case 'ask': return say({ t: 'voicedo', kind: k, text: v }); case 'off': return say({ t: 'voicedo', kind: 'off', text: '' })
      case 'dictate': return say({ t: 'dictate', on: v === 'on' }) /* voice typing ended by "stop typing" (typing.js shows it) */
      case 'stop': say({ t: 'hush' }); return stop() ? did('Stopped') : undefined; case 'again': L.wake(45000); return speak('To buy it, say confirm purchase.'); case 'yes': case 'no': answer(k === 'yes'); return did(k === 'yes' ? 'Yes' : 'No')
    }
  }
  let setupOn = false, quietTill = 0
  const L = live({ fire, think: (text, did) => think(text, did.map(d => d.replace(/^(open|focus|shut):(\d+)$/, (_, k, i) => k + ' ' + name(i)))) })
  return {
    hands, speak, wake: ms => L.wake(ms), desk: desk({ hands, launch, app: s => { const a = L.app(s); return a && apps()[a.i] } }),
    on(m) { L.asleep(); if (m.on) { L.set({ apps: apps(), games: games(), places: m.places, shapes: m.shapes, busy: state }); hands({ do: 'volume' }).catch(() => {}); better?.names([...apps().map(a => a?.name), ...games().map(g => g?.name)]) } else { better?.off(); if (!state()) p?.stdin.end() } },
    /* the setup (shared/setup.js) listens for answers: every phrase goes to the screen, and none is acted on or passed to an AI */
    setup(on) { setupOn = !!on },
    /* her own voice (Kokoro) plays in the page: what the microphone hears meanwhile, and just after, is her, so it is dropped (the window also feeds the listener silence) */
    quiet(on) { quietTill = Date.now() + (on ? 60e3 : 350) } /* never longer than a minute, should the page go before it says she has finished */,
    ear(m) { if (m.w === 'better') return void better?.heard(m); if (m.w === 'stats') return; if (Date.now() < quietTill) return; if (setupOn) { const t = Date.now(); if (m.w === 'end' || t - shown > 60) { shown = t; say({ t: 'heard', text: m.text, end: m.w === 'end', setup: true, t0: m.t0, last: m.last, why: m.why, by: m.by }) } return } if (m.w === 'end' && mend && m.text) { const t = mend(m.text, apps().map(a => a?.name?.replace(/\s*\(.*\)/, ''))); if (t !== m.text) m = { ...m, text: t, was: m.was ?? m.text } } if (m.w === 'words') L.words(m); else if (m.w === 'end') L.end(m); if (L.awake() || state()) { const t = Date.now(); if (m.w === 'end' || t - shown > 60) { shown = t; say({ t: 'heard', text: m.text, end: m.w === 'end' }) } } },
    games: list => L.set({ games: list }), apps: () => L.set({ apps: apps() }) /* the app list read again (an app installed while she listens) */, close() { p?.stdin.end() },
    /* voice typing (Win+H in the whole-desktop edition, typing.js): what is said is typed into the app in front, with no wake word */
    dictate(on) { L.dictate(on); if (on) L.wake(60000); say({ t: 'dictate', on: !!on }) },
  }
}
