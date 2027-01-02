/* Restart Workstation from inside the desktop (Settings > System, or the tray's Restart). If the desktop's own chats or
   their helpers are working, it offers to wait until they finish; nothing is stopped without you choosing it. */
import { host, on, el } from './link.js'
import { sure } from './dialog.js'
export function restarter(S) {
  const busy = () => [...S.chats.values()].filter(c => !c.see && c.busy) /* a stuck helper count never blocks a restart */
  let timer = 0, pill = null
  const done = () => { clearInterval(timer); timer = 0; pill?.remove(); pill = null }
  const go = () => { done(); host({ t: 'restart' }) }
  const waitFor = () => {
    done(); pill = el('div', { id: 'restartwait', role: 'status' }, el('span', {}, 'Restarting when your chats finish…'), el('button', { type: 'button', class: 'btn', onclick: go }, 'Restart anyway'), el('button', { type: 'button', class: 'btn', onclick: done }, 'Cancel'))
    document.body.append(pill); timer = setInterval(() => { if (!busy().length) go() }, 2000)
  }
  async function ask() {
    const b = busy(); if (!b.length) return go()
    const names = b.slice(0, 3).map(c => c.title || 'A chat').join(', ') + (b.length > 3 ? ' and ' + (b.length - 3) + ' more' : '')
    const ok = await sure({ title: 'Restart Workstation', text: `Still working: ${names}. Restarting now stops what ${b.length === 1 ? 'it is' : 'they are'} doing this moment; the conversations stay and you can carry on after.`, ok: 'Restart anyway', no: 'Wait for them' })
    if (ok) go(); else if (ok === false) waitFor()
  }
  on('restart.ask', () => { if (S.nobar) return; ask() }) /* with the bar in its own window, the bar's page asks (in front of apps), never both */
  window.__restart = ask
  return { ask }
}
