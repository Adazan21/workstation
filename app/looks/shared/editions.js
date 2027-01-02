/* The two editions of one product, and the switch between them, in Settings, System (the host's src/Editions.cs does the work).
     Alongside       Workstation sits on top of the normal Windows desktop (Explorer).
     Whole desktop   Workstation starts instead of it when you sign in (WorkstationShell.exe), and the 3D bar is the taskbar.
   The row reads "Replace the Windows desktop" in the Alongside edition and "Go back to the normal Windows desktop" in the whole-desktop
   one. Each opens a plain explanation first (its own page in Settings), then one question with answers to tap, then "Sign out now?"
   (Yes / Later): signing out is how a switch takes effect. Until you sign out the row says the switch is waiting, with Sign out now and
   Undo. It is for this Windows account only.
   Also here: the tray's "Use Windows Explorer for now" asks first (explorer.ask), and Start with Windows says what it means in the
   whole-desktop edition (Workstation is the desktop there, so it always starts).
   host messages: {t:'edition'} asks how it stands; {t:'edition.set', whole}; {t:'signout'}; {t:'explorer.now'}.
   The host answers {t:'edition', whole, set, can, error?, did?} (whole: this sign-in; set: the next sign-in; can: the shell core is here). */
import { host, on, el } from './link.js'
import { sure } from './dialog.js'
/* What isn't there without Explorer, said plainly, each with what Workstation has instead (checked in Windows Sandbox with no Explorer:
   tests\sandbox\checks\inputs.ps1, and the plan, SHELL-PLAN.md). Shown on the explanation page and in Settings, System. */
export const WITHOUT = [
  ['Widgets (Win+W)', 'Windows\' board of news and weather is part of Explorer, so it doesn\'t open.', 'Ask Tiffany for the weather or the news, in the box on your bar or out loud.'],
  ['The Copilot key', 'Windows sends it to Explorer, so it does nothing.', 'Tiffany is your assistant: type in the box on your bar, or say "Tiffany".'],
  ['Web search in Start', 'Start is gone, and its web results with it.', 'The Win key\'s launcher finds your apps and files in a few milliseconds; type a question in the box on your bar and Tiffany looks it up.'],
  ['Virtual desktops (Win+Ctrl+D, Win+Ctrl+arrows)', 'Explorer keeps the extra desktops, so these keys do nothing.', 'Win+Tab shows every window to pick from, Win+Left and Win+Right snap two side by side, Win+D shows the desktop.'],
  ['The touch keyboard and its button', 'Its button lived on Windows\' taskbar, and with no Explorer the keyboard doesn\'t come up.', 'Voice typing (Win+H): Tiffany types what you say. On a touch screen, Ctrl+Shift+Win+E brings Windows\' desktop back for a while.'],
  ['Snap layouts (Win+Z) and snap groups', 'The layouts over the maximise button are Explorer\'s.', 'Win+Left and Win+Right snap to exact halves; Win+Up and Win+Down maximise, restore and minimise.'],
  ['Jump lists', 'Recent files on a taskbar button\'s right-click are Explorer\'s.', 'Recent files in Files, and pinned apps on your 3D bar.'],
  ['Windows\' own pop-ups', 'Clipboard history (Win+V), the emoji panel (Win+.), voice typing (Win+H), notifications and quick settings all need Explorer.', 'Workstation\'s own: Win+V, Win+., Win+H, the clock key\'s notifications (Win+N) and quick settings (Win+A).'],
  ['Windows\' Settings app and the Microsoft Store', 'They can\'t show without Explorer.', 'Workstation\'s Windows settings (Win+I) and Get apps.'],
]
export function editions({ redraw = () => {} } = {}) {
  let E = null, asked = false, busy = false, want = null
  on('edition', async m => {
    E = m; busy = false; redraw()
    if (m.did && m.did === want) { want = null; askSignOut(m.did) } else if (m.error) want = null
  })
  on('explorer.ask', async () => {
    const ok = await sure({ title: 'Use Windows Explorer for now?', text: 'Windows\' own taskbar, Start and desktop come back until you sign out, and Workstation carries on, on top of them. When you next sign in, Workstation is your whole desktop again.', ok: 'Use Explorer for now', no: 'Cancel' })
    if (ok) host({ t: 'explorer.now' })
  })
  const look = () => { if (!asked) { asked = true; host({ t: 'edition' }) } }
  const set = (whole, ask = true) => { busy = true; want = ask ? whole ? 'whole' : 'alongside' : null; host({ t: 'edition.set', whole }); redraw() } /* ask: then "Sign out now?"; Undo needs no sign-out */
  async function askSignOut(did) {
    const ok = await sure({ title: 'Sign out now?', text: (did === 'whole' ? 'Workstation becomes your whole desktop when you sign back in.' : 'The normal Windows desktop comes back when you sign back in.') + ' Save anything open in other apps first. Your chats here are kept.', ok: 'Yes, sign out', no: 'Later' })
    if (ok) host({ t: 'signout' })
  }
  async function confirm(toWhole) {
    const ok = await sure(toWhole
      ? { title: 'Replace the Windows desktop?', text: 'From your next sign-in, Workstation is the whole desktop for this Windows account. Ctrl+Shift+Win+E brings the normal desktop back for a while, and this same row switches back for good.', ok: 'Yes, replace it', no: 'Not now' }
      : { title: 'Go back to the normal Windows desktop?', text: 'From your next sign-in, Windows\' own taskbar, Start and File Explorer are back, with Workstation on top of them.', ok: 'Yes, go back', no: 'Not now' })
    if (ok) set(toWhole)
    return ok
  }
  const btn = (label, fn, main, off) => el('button', { class: 'btn' + (main ? ' main' : ''), type: 'button', disabled: !!off, onclick: fn }, label)
  const row = (name, note, ...btns) => el('div', { class: 'set edition', style: 'cursor:default' }, el('span', {}, el('b', {}, name), el('small', {}, note)), btns.some(Boolean) ? el('div', { class: 'btns' }, ...btns.filter(Boolean)) : '')
  /* the row at the top of System; more: opens the explanation page; lost: the list of what isn't there without Explorer */
  function rows(more, lost) {
    look()
    if (!E) return [row('Replace the Windows desktop', 'Asking how this PC starts…')]
    const whole = !!E.whole, name = whole ? 'Go back to the normal Windows desktop' : 'Replace the Windows desktop', waiting = E.set !== whole
    const out = []
    if (busy) out.push(row(name, 'Switching…', btn('Wait', null, false, true)))
    else if (!whole && !E.can) out.push(row(name, 'This copy of Workstation doesn\'t have the desktop\'s shell (WorkstationShell.exe), so it can\'t replace the Windows desktop. Installing Workstation again adds it.'))
    else if (waiting) out.push(row(name, E.set ? 'Done: Workstation becomes your whole desktop when you next sign in.' : 'Done: the normal Windows desktop comes back when you next sign in.', btn('Sign out now', () => askSignOut(E.set ? 'whole' : 'alongside'), true), btn('Undo', () => set(whole, false))))
    else out.push(row(name, whole ? 'Windows\' own taskbar, Start and File Explorer come back from your next sign-in, with Workstation on top of them.' : 'Make Workstation your whole desktop: no Windows taskbar or Start, your 3D bar does their jobs. For this Windows account only.', btn(whole ? 'Go back…' : 'Replace…', more)))
    if (E.error) out.push(el('p', { class: 'muted edition-error', role: 'alert', style: 'color:#ff9b9b' }, E.error))
    if (lost && (whole || E.set)) out.push(row('What\'s not here without Explorer', 'Widgets, the Copilot key, Start\'s web search, virtual desktops and a few more, each with what Workstation has instead.', btn('See the list', lost)))
    return out
  }
  /* the list, each with what is there instead */
  const without = () => WITHOUT.map(([name, gone, instead]) => el('div', { class: 'set without', style: 'cursor:default' }, el('span', {}, el('b', {}, name), el('small', {}, gone), el('small', { class: 'instead' }, 'Instead: ' + instead))))
  function lost(back) {
    return [btn('‹ System', back), el('h3', {}, 'What\'s not here without Explorer'),
      el('p', { class: 'muted' }, 'As the whole desktop, Workstation starts instead of Windows\' own desktop (Explorer). Normal programs, games, Steam, Discord and browsers all work as before; these few Windows things need Explorer to show:'),
      ...without(), el('p', { class: 'muted' }, 'Ctrl+Shift+Win+E brings Windows\' own desktop back until you sign out, whenever you need one of these.'), el('div', { class: 'btns' }, btn('Done', back, true))]
  }
  /* the explanation, plainly: what changes, what is lost and what replaces it, who it is for, the way out, the way back */
  function page(back) {
    look()
    const whole = !!E?.whole, say = t => el('p', { class: 'muted' }, t), h = t => el('h3', {}, t)
    const go = async () => { if (await confirm(!whole)) back() }
    if (whole) return [btn('‹ System', back), h('Go back to the normal Windows desktop'),
      say('Workstation is your whole desktop now: Windows\' own desktop (Explorer) doesn\'t start when you sign in.'),
      h('What changes'), say('From your next sign-in, Windows\' own taskbar, Start menu and File Explorer windows are back. Workstation carries on, on top of the normal desktop, and still starts with Windows.'),
      h('What stays'), say('Your chats, settings, Tiffany and everything in Workstation stay as they are.'),
      h('Only for you'), say('Only this Windows account changes. Other accounts already have the normal desktop.'),
      h('Coming back'), say('This same row, Replace the Windows desktop, makes Workstation your whole desktop again whenever you like.'),
      h('Just for now'), say('To have Windows\' desktop only until you sign out, press Ctrl+Shift+Win+E, or choose Use Windows Explorer for now from the cube icon by the clock.'),
      h('Not here without Explorer'), ...without(),
      el('div', { class: 'btns' }, btn('Go back to the normal desktop', go, true), btn('Not now', back))]
    return [btn('‹ System', back), h('Replace the Windows desktop'),
      say('Workstation can be your whole desktop: it starts instead of the Windows desktop (Explorer) when you sign in.'),
      h('What changes'), say('Your 3D bar becomes the taskbar: open apps and tray icons sit beside its keys and work the same way. The Win key opens Workstation\'s launcher, folders open in Files, and Workstation\'s own Windows settings, Calculator, Clock and screen snip take the place of Windows\' ones.'),
      h('What you lose'), say('Windows\' own taskbar and Start menu, and these few things that need Explorer to show. Normal programs, games, Steam, Discord and browsers all work as before.'), ...without(),
      h('Only for you'), say('Only this Windows account changes. Other accounts, Safe Mode and the sign-in screen keep the normal desktop.'),
      h('If you need the normal desktop'), say('Press Ctrl+Shift+Win+E at any time and Windows\' own desktop comes back until you sign out. If Workstation fails to start three times in a row, the normal desktop comes back by itself.'),
      h('Switching back'), say('Settings, System, Go back to the normal Windows desktop, then sign out and in.'),
      E && !E.can ? say('This copy of Workstation doesn\'t have the desktop\'s shell (WorkstationShell.exe). Installing Workstation again adds it.') : '',
      el('div', { class: 'btns' }, btn('Replace the Windows desktop', go, true, E && !E.can), btn('Not now', back))]
  }
  /* Start with Windows: a switch in the Alongside edition; in the whole-desktop edition Workstation is the desktop, so it always starts */
  const autostart = (flip, on, fn) => E?.whole ? row('Start with Windows', 'Always, in this edition: Workstation is your desktop, so it starts when you sign in. If you go back to the normal desktop, it starts on top of it.') : flip('Start with Windows', 'Opens when you sign in to your PC', on, fn)
  return { rows, page, lost, autostart, get state() { return E } }
}
