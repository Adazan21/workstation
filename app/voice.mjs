// Joins the parts of voice control: words come in from the listener, commands go to the hands or the screen, bigger requests to an AI.
import { spawn } from 'node:child_process'
import path from 'node:path'
import readline from 'node:readline'
import { live } from './live.mjs'
import { desk, searchUrl } from './desk.mjs'
export function voice({ here, say, toast, clean, apps, games = () => [], play = () => {}, choose = () => {}, think, stop, answer, state }) {
  let p = null, n = 0, shown = 0; const waiting = new Map()
  function hands(o) {
    if (!p) { const me = p = spawn(path.join(here, 'Hands.exe'), [], { env: clean(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); me.stdin.on('error', () => {}); const gone = () => { if (p === me) p = null; for (const [k, w] of waiting) if (w.me === me) { waiting.delete(k); w.no(Error('The part that controls Windows stopped.')) } }; me.on('error', gone); me.on('exit', gone); readline.createInterface({ input: me.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } const w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); clearTimeout(w.t); m.ok ? w.ok(m.out) : w.no(Error(m.out)) }) }
    const id = ++n, me = p; return new Promise((ok, no) => { waiting.set(id, { ok, no, me, t: setTimeout(() => { waiting.delete(id); no(Error('Windows took too long to answer.')) }, 25000) }); me.stdin.write(JSON.stringify({ id, ...o }) + '\n') })
  }
  const launch = to => { spawn(...(/^https:/.test(to) ? ['rundll32.exe', ['url.dll,FileProtocolHandler', to]] : ['explorer.exe', [to]]), { env: clean(), detached: true, stdio: 'ignore' }).on('error', e => toast(e.message)).unref() }
  const speak = text => say({ t: 'speak', text }), site = u => { hands({ do: 'opening', site: true }).catch(() => {}); launch(u) }
  const name = i => apps()[i]?.name ?? '', short = i => name(i).replace(/\s*\(.*\)/, '')
  const WORDS = { 'win:left': 'Left half', 'win:right': 'Right half', 'win:max': 'Maximized', 'win:min': 'Minimized', 'win:close': 'Closed the window', 'win:restore': 'Restored', 'keys:play': 'Play / pause', 'keys:next': 'Next song', 'keys:prev': 'Previous song', 'mute:on': 'Muted', 'mute:off': 'Sound on', 'keys:win+d': 'Desktop', 'keys:enter': 'Enter' }
  function fire(d) {
    const i = d.indexOf(':'), k = d.slice(0, i), v = d.slice(i + 1), did = text => say({ t: 'did', text }), go = (o, text) => hands(o).then(r => did(typeof text === 'function' ? text(r) : text), e => did(e.message))
    switch (k) {
      case 'wake': return say({ t: 'woke' }); case 'hello': return speak('Yes?'); case 'refuse': return speak('I leave that one to your own hands.')
      case 'open': hands({ do: 'opening' }).catch(() => {}); launch(apps()[v].path); return did('Opening ' + short(v))
      case 'focus': return hands({ do: 'focus', name: short(v) }).then(() => did(short(v)), () => { launch(apps()[v].path); did('Opening ' + short(v)) })
      case 'shut': return go({ do: 'win', what: 'close', name: short(v) }, 'Closed ' + short(v)); case 'min': case 'max': return go({ do: 'win', what: k, name: short(v) }, short(v))
      case 'site': site('https://' + v); return did(v); case 'find': site(searchUrl(v)); return did('Searching: ' + v); case 'findyt': site(searchUrl(v, 'youtube')); return did('YouTube: ' + v)
      case 'win': return go({ do: 'win', what: v }, WORDS[d]); case 'keys': return go({ do: 'keys', keys: v }, WORDS[d] ?? v); case 'type': return hands({ do: 'type', text: v }).catch(e => toast(e.message))
      case 'vol': return go({ do: 'vol', to: v }, r => 'Volume ' + r + '%'); case 'mute': return go({ do: 'mute', on: v === 'on' }, WORDS[d]); case 'scroll': return hands({ do: 'scroll', by: +v }).catch(() => {}); case 'lock': return hands({ do: 'lock' })
      case 'play': return play(v); case 'pick': return choose(v)
      case 'page': case 'ask': return say({ t: 'voicedo', kind: k, text: v }); case 'off': return say({ t: 'voicedo', kind: 'off', text: '' })
      case 'stop': say({ t: 'hush' }); return stop() ? did('Stopped') : undefined; case 'again': L.wake(45000); return speak('To buy it, say confirm purchase.'); case 'yes': case 'no': answer(k === 'yes'); return did(k === 'yes' ? 'Yes' : 'No')
    }
  }
  const L = live({ fire, think: (text, did) => think(text, did.map(d => d.replace(/^(open|focus|shut):(\d+)$/, (_, k, i) => k + ' ' + name(i)))) })
  return {
    hands, speak, wake: ms => L.wake(ms), desk: desk({ hands, launch, app: s => { const a = L.app(s); return a && apps()[a.i] } }),
    on(m) { L.asleep(); if (m.on) { L.set({ apps: apps(), games: games(), places: m.places, shapes: m.shapes, busy: state }); hands({ do: 'volume' }).catch(() => {}) } else { if (!state()) p?.stdin.end() } },
    ear(m) { if (m.w === 'words') L.words(m); else if (m.w === 'end') L.end(m); if (L.awake() || state()) { const t = Date.now(); if (m.w === 'end' || t - shown > 60) { shown = t; say({ t: 'heard', text: m.text, end: m.w === 'end' }) } } },
    games: list => L.set({ games: list }), close() { p?.stdin.end() },
  }
}
