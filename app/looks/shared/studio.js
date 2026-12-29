// Studio apps (Godot now; the other studio apps can use the same): a small glowing "Tiffany is building…" while a chat works in one,
// and the bar's way in ("godot", "game engine", "make a game"). Docking the app's window is dock.js's job.
import { engine, on, el } from './link.js'

export function studio() {
  const glow = el('div', { id: 'studio-busy', role: 'status', style: 'display:none;position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:60;align-items:center;gap:8px;padding:6px 14px 6px 10px;border-radius:999px;font-weight:600;font-size:12px;color:#d8fff0;background:rgba(10,30,26,.82);border:1px solid rgba(53,211,153,.55);box-shadow:0 0 18px rgba(53,211,153,.45),inset 0 0 8px rgba(53,211,153,.18); pointer-events:none' },
    el('i', { style: 'width:8px;height:8px;border-radius:50%;background:#35d399;box-shadow:0 0 10px #35d399' }), el('span', {}, 'Tiffany is building…'))
  document.body.append(glow)
  const busy = new Map(); let beat = null
  /* a soft pulse by a slow timer, not a CSS animation: that would redraw the whole screen at the monitor's full rate */
  const pulse = () => { const dim = glow.dataset.dim !== '1'; glow.dataset.dim = dim ? '1' : '0'; glow.style.opacity = dim ? '.72' : '1'; glow.style.boxShadow = dim ? '0 0 8px rgba(53,211,153,.25)' : '0 0 20px rgba(53,211,153,.5),inset 0 0 8px rgba(53,211,153,.18)' }
  on('studio.busy', m => {
    if (m.on) busy.set(m.app || 'app', m.text || 'Tiffany is building…'); else busy.delete(m.app || 'app')
    glow.style.display = busy.size ? 'flex' : 'none'; if (busy.size) glow.lastChild.textContent = [...busy.values()].pop()
    if (busy.size && !beat) beat = setInterval(pulse, 700); if (!busy.size && beat) { clearInterval(beat); beat = null }
  })
}

/* the bar: what was typed, lower case. A hint that opens Workstation Engine (our Godot) (the project open now, else the newest, else a new one). exact: the whole phrase, so Enter picks it */
const WAYS = ['godot', 'engine', 'workstation engine', 'game engine', 'make a game', 'make a video game', 'build a game']
export const studioHints = l => {
  l = String(l ?? '').trim(); if (l.length < 3) return []
  const hit = WAYS.find(w => w.startsWith(l) || l === w); if (!hit) return []
  return [{ t: 'Workstation Engine', s: 'Build a game with Tiffany, live', i: '▶', exact: l === hit || l === 'godot' || l === 'engine', go: () => engine({ t: 'godot.open' }) }]
}
