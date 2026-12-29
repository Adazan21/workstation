// What is wrong right now, in one plain line at the top with the button that fixes it. It takes over the engine's old warning line (#down, app.js)
// and shows the most important problem first: the engine restarting, no internet, Claude Code missing, signed out of Claude, OpenRGB missing.
// Passing troubles (Spotify, Steam, a file) stay in the toast below it, and a chat that failed says so in the chat with its own Try again.
export function trouble({ S, el, on, engine, host, openAt }) {
  const down = document.getElementById('down'); if (!down) return
  const st = { engine: null, offline: !navigator.onLine, rgb: null, shook: 0 }, hide = new Set(JSON.parse(sessionStorage.troubleHidden || '[]')); let drawn = ''
  const lead = () => S.team?.models.find(m => m.id === S.team.lead), claudeLead = () => { const m = lead(); return m ? m.kind === 'claude' : true }
  const fix = () => { const m = lead(); return m?.kind === 'claude' && !m.ready ? m.fix : !m && S.snap?.signedIn === false ? 'signin' : '' }
  const again = () => { st.shook = performance.now(); drawn = ''; draw() } /* still wrong: the line gives a small nudge */
  function pick() {
    if (st.engine) { const long = Date.now() - st.engine > 15e3; return { key: 'engine', tone: 'bad', text: long ? 'The desktop\'s engine has not come back yet. Your chats are kept.' : 'The desktop\'s engine is restarting. Your chats are kept.', acts: long && window.__restart ? [['Restart Workstation', () => window.__restart()]] : [], busy: !long } }
    if (S.screen) return null /* the rest only on the main screen */
    if (st.offline) return { key: 'offline', tone: 'warn', text: 'No internet, so Claude cannot answer right now.', acts: [['Try again', () => { st.offline = !navigator.onLine; st.offline ? again() : draw() }, true]] }
    if (claudeLead() && fix() === 'install') return { key: 'install', tone: 'warn', text: 'Claude Code is not installed on this PC, so chats cannot start.', acts: [['How to install', () => open('https://code.claude.com/docs/en/setup'), true], ...(window.__restart ? [['Restart', () => window.__restart()]] : [])], close: true }
    if (claudeLead() && fix() === 'signin') return { key: 'signin', tone: 'warn', text: 'You are signed out of Claude, so chats cannot start.', acts: [['Sign in', () => engine({ t: 'signin' }), true], ['Open Settings', () => openAt('Connections')]], close: true }
    if (st.rgb && S.prefs?.rgb && S.prefs?.rgbSync !== false) return { key: 'rgb-' + st.rgb, tone: 'warn', text: st.rgb === 'missing' ? 'Your PC lights cannot follow the screen: OpenRGB is not installed.' : st.rgb === 'none' ? 'OpenRGB found no lights it can control.' : 'OpenRGB did not answer, so your PC lights stay as they are.', acts: [...(st.rgb === 'off' ? [['Try again', () => { st.rgb = null; draw() }, true]] : []), ['Open Settings', () => openAt('Look')]], close: true }
    return null
  }
  const open = url => { const a = el('a', { href: url, target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove() } /* the host opens it in your browser */
  function draw() {
    const p = pick(), show = p && !hide.has(p.key), k = show ? [p.key, p.text, p.acts.map(a => a[0]).join(), st.shook].join('|') : ''; if (k === drawn) return; drawn = k
    down.hidden = !show; down.classList.toggle('tr', !!show); if (!show) return; down.dataset.tone = p.tone; down.classList.toggle('busy', !!p.busy)
    down.replaceChildren(el('i', { class: 'trglow', 'aria-hidden': 'true' }), el('span', { class: 'trtext' }, p.text), ...p.acts.map(([label, fn, main]) => el('button', { class: 'btn' + (main ? ' main' : ''), type: 'button', onclick: fn }, label)),
      p.close ? el('button', { class: 'trx', type: 'button', 'aria-label': 'Hide this for now', title: 'Hide this for now', onclick: () => { hide.add(p.key); try { sessionStorage.troubleHidden = JSON.stringify([...hide]) } catch {} draw() } }, '×') : '')
    if (performance.now() - st.shook < 500) down.animate?.([{ translate: '-6px 0' }, { translate: '6px 0' }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' })
  }
  on('engine', m => { st.engine = m.on ? null : st.engine ?? Date.now(); drawn = ''; draw() }) /* runs after app.js wrote its own line, and replaces it */
  on('rgb.state', m => { st.rgb = m.ok ? null : m.why || 'off'; draw() })
  addEventListener('online', () => { st.offline = false; draw() }); addEventListener('offline', () => { st.offline = true; draw() })
  setInterval(draw, 1000); draw()
  return { draw }
}
