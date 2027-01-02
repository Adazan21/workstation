// Acts on what you say while you are still saying it. Gets the words so far, several times a second, and fires each command
// as soon as it is certain which one it is. What it does not know goes, whole, to the leading AI. Pure logic: no sound, no Windows.
const DROP = new Set('the my a an please just this that me now'.split(' ')), JOIN = new Set('and then also after next oh uh um okay ok so plus now'.split(' '))
const WAKE = /^(tiffany|tiffanys|tiffany's|tiffani|tiffanie|tiffaney|tiffeny|tiffiny|tiffney|tifany|tiphany|tiffan|tiffa)$/ // the name you call it by; a half-heard name counts once more words or a pause follow
const NUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, half: 50, max: 100, maximum: 100, full: 100 }
export const SITES = { youtube: 'youtube.com', gmail: 'mail.google.com', google: 'google.com', netflix: 'netflix.com', reddit: 'reddit.com', twitter: 'x.com', instagram: 'instagram.com', github: 'github.com', amazon: 'amazon.com', facebook: 'facebook.com', twitch: 'twitch.tv', wikipedia: 'wikipedia.org', 'google maps': 'maps.google.com', 'google drive': 'drive.google.com' }
// phrase | phrase = what it does. '!' waits until you pause or move on, because it is annoying to get wrong.
const FIXED = Object.fromEntries(`
close window|close it|close=!win:close
minimize|minimize window|minimize it=win:min
maximize|maximize window|maximize it|make it full screen|full screen|make it bigger=win:max
restore window|make it smaller=win:restore
snap left|put it on left|move it to left|on left|put it on left side=win:left
snap right|put it on right|move it to right|on right|put it on right side=win:right
switch window|switch windows|go to other window=keys:alt+tab
show desktop|minimize everything=keys:win+d
volume up|turn it up|turn volume up|turn music up|turn sound up|turn up volume|turn up music|louder=vol:+10
volume down|turn it down|turn volume down|turn music down|turn sound down|turn down volume|turn down music|quieter=vol:-10
turn it up bit|turn it up little bit|turn music up bit|turn music up little bit|turn volume up bit|turn volume up little bit|bit louder|turn it up little|little louder|little bit louder=vol:+5
turn it down bit|turn it down little bit|turn music down bit|turn music down little bit|turn volume down bit|turn volume down little bit|bit quieter|turn it down little|little quieter|little bit quieter=vol:-5
turn it up lot|turn music up lot|turn volume up lot|lot louder|way louder=vol:+25
turn it down lot|turn music down lot|turn volume down lot|lot quieter|way quieter=vol:-25
mute|mute it|mute sound|mute music|mute volume=!mute:on
unmute|unmute it|unmute sound=!mute:off
play|resume=!keys:play
pause|stop music=!keys:play
play music|resume music|pause music|pause it|pause video|play video=keys:play
next song|skip song|skip track|next track|skip it=keys:next
previous song|last song|previous track|go back song=keys:prev
scroll down|keep scrolling=scroll:-6
scroll=!scroll:-6
scroll up=scroll:6
page down=keys:pgdn
page up=keys:pgup
scroll to top|go to top=keys:ctrl+home
scroll to bottom|go to bottom=keys:ctrl+end
press enter|hit enter=!keys:enter
press escape|hit escape=keys:esc
press tab=keys:tab
copy|copy it=!keys:ctrl+c
paste|paste it=!keys:ctrl+v
undo|undo it=!keys:ctrl+z
save|save it=!keys:ctrl+s
select all|select everything=keys:ctrl+a
new tab|open new tab=keys:ctrl+t
close tab=!keys:ctrl+w
next tab=keys:ctrl+tab
previous tab|last tab=keys:ctrl+shift+tab
refresh|refresh page|reload=keys:f5
go back|back=!keys:alt+left
go forward=!keys:alt+right
take screenshot|screenshot=keys:win+shift+s
lock computer|lock pc|lock screen=!lock:
go home=page:home
workshop mode=page:workshop
tiffany mode|jarvis mode=page:jarvis
game mode|gaming mode|games mode|open game mode|start game mode|go to game mode|switch to game mode|stop watching|back to games|go back to games|back to my games=page:games
work mode|workstation mode|leave game mode|exit game mode|close game mode=page:work
discord|open discord|show discord|show me discord|bring up discord|go to discord|launch discord|start discord=page:discord
close discord|hide discord|put discord away=page:discord off
browser|open browser|show browser|show me browser|bring up browser|go to browser|open web browser|open tiffany browser|open your browser|open tiffany's browser=page:browser
close browser|hide browser|put browser away|close web browser=page:browser off
what time is it|what's time|what is time=page:time
how is computer|how's computer|how is computer doing|how's computer doing|how hot is computer|how is pc|how's pc=page:health
what is claude doing|what's claude doing=page:status
stop listening=!off:
shut down computer|shut down pc|shut down|shutdown|restart computer|restart pc|reboot|delete everything|format drive=!refuse:
`.trim().split('\n').flatMap(l => { const [a, b] = l.split(/=(?=[^=]*$)/); return a.split('|').map(p => [p.split(' ').filter(w => !DROP.has(w)).join(' '), b]) }))
const STARTERS = new Set([...Object.keys(FIXED).map(k => k.split(' ')[0]), 'open', 'launch', 'start', 'set', 'type', 'write', 'search', 'google', 'look', 'ask', 'tell', 'show', 'go', 'switch', 'bring', 'close', 'find'])
const clean = w => w.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}']/gu, '')
const plain = n => n.replace(/\([^)]*\)|[®™©_]/g, ' ').replace(/\bv?\d+(\.\d+)+\b/g, ' ').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
// how a word sounds, roughly, so "spatifi" still finds Spotify
const sound = s => s.replace(/ph/g, 'f').replace(/ck|c(?![eihy])|q/g, 'k').replace(/c/g, 's').replace(/x/g, 'ks').replace(/z/g, 's').replace(/[aeiouyhw\s]/g, '').replace(/(.)\1+/g, '$1')
function far(a, b) { let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const r = [i]; for (let j = 1; j <= b.length; j++) r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = r } return p[b.length] }
const like = (a, b) => { const x = a.replace(/ /g, ''), y = b.replace(/ /g, ''); if (x === y) return 1; if (Math.min(x.length, y.length) < 4) return 0; const r = 1 - far(x, y) / Math.max(x.length, y.length); return sound(x) === sound(y) && sound(x).length > 1 ? Math.max(r, .6) + .2 * (r > .45) : r }

export function live({ fire, think, now = Date.now, awakeFor = 9000 }) {
  let apps = [], games = [], places = [], shapes = [], awake = 0, u = null, asked = 0, busy = () => false
  /* voice typing (Win+H, typing.js): every word is typed as it is said, with no wake word, until "stop typing" or it is switched off; gap:
     something was typed already, so the next sentence starts with a space */
  let dict = false, gap = false
  const begin = () => dict ? { at: 0, on: true, called: true, seen: '', times: 0, typed: 0, held: null, did: [], lost: false, spoke: false, anchor: '', dict: true } : ({ at: 0, on: now() < awake, called: false, seen: '', times: 0, typed: null, held: null, did: [], lost: false, spoke: false, anchor: '' })
  const set = o => { if (o.apps) apps = o.apps.map((a, i) => ({ ...a, i, say: plain(a.name) })).filter(a => a.say.length > 1); if (o.games) games = o.games.map((a, i) => ({ ...a, i, say: plain(a.name) })).filter(a => a.say.length > 1); places = o.places ?? places; shapes = (o.shapes ?? shapes).map(s => s.toLowerCase()); busy = o.busy ?? busy }
  // the best program for some spoken words, or null
  function app(words, apps_ = apps) {
    const said = plain(words.join(' ')); if (said.length < 2) return null; let best = null, top = .74
    for (const a of apps_) { let s = like(said, a.say); const w = a.say.split(' '); if (w.length > 1) { if (said.length > 3 && w.some(x => x === said)) s = Math.max(s, .9 - w.length * .01); else if (said.length > 4 && w.some(x => x.length > 4 && like(said, x) > .8)) s = Math.max(s, .78 - w.length * .01) } if (s > top) { top = s; best = a } }
    return best && { ...best, score: top }
  }
  const more = words => { const s = plain(words.join(' ')) + ' '; return apps.some(a => a.say.startsWith(s)) }
  function named(t, i, max = 4) { let hit = null; for (let n = 1; n <= max && i + n <= t.length; n++) { const w = t.slice(i, i + n).map(x => x.w), site = SITES[w.join(' ')]; if (n > 1 && JOIN.has(w[n - 1])) break; const a = app(w), exact = site ? 1 : a?.score ?? 0; if (exact && (!hit || exact > hit.score + .001 || exact > .99)) hit = { score: exact, n, app: site && !(a?.score === 1) ? null : a, site } } if (hit) hit.more = i + hit.n === t.length && more(t.slice(i, i + hit.n).map(x => x.w)); return hit }

  // one command starting at t[i]: { do, n, more: could go on, slow }, 'wait' when the words so far only begin one, or null
  function parse(t, i) {
    const w = t.slice(i).map(x => x.w), left = w.length, hits = []; let begun = false
    for (const k in FIXED) { const p = k.split(' '); let n = 0; while (n < p.length && n < left && p[n] === w[n]) n++; if (n === p.length) hits.push({ do: FIXED[k].replace(/^!/, ''), n, slow: FIXED[k][0] === '!' }); else if (n === left || n === left - 1 && p[n].startsWith(w[n])) begun = true }
    let best = hits.sort((a, b) => b.n - a.n)[0] ?? null; if (best) best.more = begun
    const open = /^(open|opens|launch|start)$/.test(w[0]), go = w[0] === 'switch' && w[1] === 'to' ? 2 : w[0] === 'bring' ? 1 : w[0] === 'go' && w[1] === 'to' ? 2 : w[0] === 'show' ? 1 : 0, shut = /^(close|quit|minimize|maximize)$/.test(w[0])
    if (go && left > go) for (const p of places) { const q = plain(p).split(' ').filter(x => !DROP.has(x)); if (q.every((x, k) => w[go + k] === x || like(w[go + k] ?? '', x) > .8)) return { do: 'page:show ' + p, n: go + q.length }; if (q.length > left - go && q.slice(0, left - go).every((x, k) => x === w[go + k])) begun = true }
    if ((open || go && w[0] !== 'show' || shut) && left > (go || 1)) { const s = go || 1, h = named(t, i + s); if (h && !(best && best.n >= s + h.n)) return { do: open ? h.app ? 'open:' + h.app.i : 'site:' + h.site : h.app ? (go ? 'focus:' : w[0] === 'minimize' ? 'min:' : w[0] === 'maximize' ? 'max:' : 'shut:') + h.app.i : 'site:' + h.site, n: s + h.n, more: h.more, slow: /^(close|quit)$/.test(w[0]) } }
    if (shapes.includes(w[0]) && w[1] === 'shape') return { do: 'page:shape ' + w[0][0].toUpperCase() + w[0].slice(1), n: 2 }
    const v = w[0] === 'set' || w[0] === 'turn' ? 1 : 0; if (/^(volume|sound|music)$/.test(w[v])) { let k = v + 1; if (/^(up|down)$/.test(w[k])) k++; if (/^(to|at)$/.test(w[k])) k++; if (k > v + 1 || v === 0) { let n = null, j = k; for (; j < left; j++) { const d = /^\d+$/.test(w[j]) ? +w[j] : NUM[w[j]]; if (d === 100 && n === 1) { n = 100; continue } if (d == null || n != null && (n % 10 || d > 9 || n < 20)) break; n = (n ?? 0) + d } if (n != null) return { do: 'vol:' + Math.min(100, n), n: j + (/^(percent|per)$/.test(w[j]) ? 1 : 0), more: j === left, slow: n === 1 }; if (k > v + 1 && w[k - 1] !== 'up' && w[k - 1] !== 'down') begun = true } }
    // "play Terraria": the longest run of words that names a game you have
    if (w[0] === 'play' && left > 1 && games.length && !/^(music|video|song|next)$/.test(w[1])) { let hit = null; for (let n = 1; n <= 6 && 1 + n <= left; n++) { const a = app(w.slice(1, 1 + n), games); if (a && (!hit || a.score > hit.score)) hit = { ...a, n } } if (hit) return { do: 'play:' + hit.id, n: 1 + hit.n, slow: true }; if (left < 4) return 'wait' }
    if (best) return best
    if (w[0] === 'type') return { do: 'type', n: 1, rest: true }
    // "find the pdf I downloaded last week", "search my files for taxes": Files' own search, which reads the sentence (FilesSearch.cs)
    if ((w[0] === 'find' || w[0] === 'search' && w[1] === 'my') && left > 1 && /^(my|the|a|an|that|those|file|files|folder|folders|document|documents|photo|photos|picture|pictures|pdf|pdfs|video|videos|song|songs|screenshot|screenshots)$/.test(w[1] ?? '')) return { do: 'files', n: 1, rest: true }
    const s = w[0] === 'search' ? 1 : w[0] === 'google' ? 1 : w[0] === 'look' && w[1] === 'up' ? 2 : 0; if (s) { const yt = w[1] === 'youtube'; return { do: yt ? 'findyt' : 'find', n: s + yt, rest: true } }
    if (/^(ask|tell)$/.test(w[0]) && /^(claude|cloud|clod|claud)$/.test(w[1] ?? '')) return { do: 'ask', n: 2 + (w[2] === 'to'), rest: true }
    if (begun || (open || go || shut) && left <= (go || 1) + 1 || left === 1 && [...STARTERS].some(x => x.startsWith(w[0]))) return 'wait'
    return null
  }
  // the words that matter, each knowing its place in what was really said
  const read = text => { const raw = text.split(/\s+/).filter(Boolean); const all = raw.map((r, i) => ({ w: clean(r), raw: r, i, next: raw[i + 1] })).filter(x => x.w); return { raw, all } }
  const lean = (all, from) => all.filter(x => x.i >= from && !DROP.has(x.w))
  const act = (d, n) => { u.at = n; u.times = 0; u.held = null; u.did.push(d); awake = now() + awakeFor; fire(d) }

  function step(text, pause, end) {
    u ??= begin(); let { raw, all } = read(text); if (!all.length) return
    if (u.lost) return
    if (!u.called) { // spoken to? The name has to come near the start, or be followed by a command
      const k = all.findIndex(x => WAKE.test(x.w)); if (k >= 0 && (k < all.length - 1 || pause || end || !/^(tiffan|tiffa)$/.test(all[k].w))) { u.called = u.on = true; u.early = k < 2 || k < 4 && all.slice(0, k).every(x => JOIN.has(x.w) || /^(hey|hi|yo)$/.test(x.w)); u.at = all[k].i + 1; awake = now() + awakeFor; if (!u.told) { u.told = true; fire('wake:') } }
    }
    if (!u.on) return
    if (u.anchor && raw[u.at - 1] !== undefined && clean(raw[u.at - 1]) !== u.anchor) { for (const d of [-1, 1, -2, 2]) if (raw[u.at - 1 + d] !== undefined && clean(raw[u.at - 1 + d]) === u.anchor) { u.at += d; break } }
    for (let guard = 0; guard < 20; guard++) {
      if (u.typed != null) return typing(raw, pause, end)
      if (u.rest) { if (!end) return; const s = raw.slice(u.at).join(' ').replace(/[.,?!]+$/, '').replace(/^(for|to)\s+/i, '').trim(), d = u.rest; u.rest = null; if (!s) return; if (/^find/.test(d) && /\b(and|then) (then )?(tell|read|show|open|find|write|type|send|play|say|give|pick|click|copy|save|put|make)\b|\btell me\b/i.test(s)) { u.spoke = true; think('look up ' + s, u.did.filter(x => x !== 'wake:')); u.at = raw.length; return } act(d + ':' + s, raw.length); return } // wanting an answer, not a page
      let t = lean(all, u.at); while (t.length && JOIN.has(t[0].w) && !(t.length === 1 && !end)) { u.at = t[0].i + 1; t = t.slice(1) }
      if (!t.length || JOIN.has(t[0].w)) return
      const first = t[0].w
      // spending money takes more than a yes that somebody else, or a video, might say
      if (busy() === 'buy' && /^(yes|yeah|yep|confirm|buy|no|nope|don't|cancel|stop)$/.test(first)) { if (!end && !pause) return; const s = t.map(x => x.w).join(' '); if (/^(yes )?(confirm purchase|confirm|buy it)$/.test(s)) return act('yes:', raw.length); if (/^(no|nope|don't|cancel|stop)/.test(s)) return act('no:', raw.length); if (end && /^(yes|yeah|yep)$/.test(s)) return act('again:', raw.length); if (!end) return }
      if (busy() === 'ask' && /^(yes|yeah|yep|go|do|no|nope|don't|cancel|stop)$/.test(first)) { if (!end && !pause) return; const s = t.map(x => x.w).join(' '); if (/^(yes|yeah|yep|go ahead|do it|yes please|yes do it|yes go ahead)$/.test(s)) return act('yes:', raw.length); if (/^(no|nope|don't|cancel|stop)/.test(s)) return act('no:', raw.length) }
      if (/^(stop|cancel|nevermind)$/.test(first) && (t.length === 1 ? pause || end || busy() : JOIN.has(t[1].w)) || first === 'never' && t[1]?.w === 'mind') return act('stop:', t[first === 'never' ? 1 : 0].i + 1)
      if (/^(don't|dont|never)$/.test(first) || first === 'do' && t[1]?.w === 'not') { u.spoke = true; return } // "don't close it" does nothing at all
      const c = parse(t, 0)
      if (c === 'wait' && !end) { hold('wait' + t.length); return }
      if (c && c !== 'wait') {
        if (c.rest) { u.at = t[c.n - 1].i + 1; if (c.do === 'type') { u.typed = 0; u.sure = ''; continue } u.rest = c.do; awake = now() + awakeFor; continue }
        const after = t[c.n], tail = !after, last = t[c.n - 1].i + 1
        // something more was said that belongs to it, such as "play some jazz": that is one request, not two
        const own = after && !JOIN.has(after.w) && !STARTERS.has(after.w) && !WAKE.test(after.w) && !parse(t, c.n)?.do
        if (!own) { if (!tail || end || pause && !(c.more && !end && !c.slow)) { act(c.do, last); u.anchor = t[c.n - 1].w; continue } const n = hold(c.do + '@' + last); if (n >= (c.slow ? 99 : c.more ? 3 : 2)) { act(c.do, last); u.anchor = t[c.n - 1].w; continue } return }
        if (t.length === c.n + 1 && !end) { hold('own' + t.length); return }
      }
      // not a command it knows: the whole request goes to the AI once you finish, and nothing in it is acted on by halves
      if (busy() === 'pick') { if (!end) return; const s = t.map(x => x.w).join(' '); return s ? act('pick:' + s, raw.length) : undefined }
      if (typeof busy() === 'string' && !end) return // it is waiting for an answer: hear the whole of it first
      if (!u.called || !(u.early || u.did.length)) { if (end || !u.called) u.lost = !u.called; return }
      if (!end) return
      const s = raw.slice(u.at).join(' ').trim(); u.at = raw.length; if (s) { u.spoke = true; awake = now() + awakeFor; think(s, u.did.filter(d => d !== 'wake:')) } return
    }
  }
  /* at the end the careful listener's words replace the quick one's: where it had got to is found again in them (word by word, by the fewest changes), so nothing done is done twice */
  function realign(was, now, at) {
    const A = was.split(/\s+/).filter(Boolean).map(clean), N = now.split(/\s+/).filter(Boolean).map(clean), n = A.length, m = N.length; if (!at || !m) return at
    const c = (a, b) => a === b ? 0 : a.slice(0, 3) === b.slice(0, 3) ? .5 : 1, F = [], G = []
    for (let i = 0; i <= n; i++) { F[i] = []; for (let j = 0; j <= m; j++) F[i][j] = !i ? j : !j ? i : Math.min(F[i - 1][j] + 1, F[i][j - 1] + 1, F[i - 1][j - 1] + c(A[i - 1], N[j - 1])) }
    for (let i = n; i >= 0; i--) { G[i] = []; for (let j = m; j >= 0; j--) G[i][j] = i === n ? m - j : j === m ? n - i : Math.min(G[i + 1][j] + 1, G[i][j + 1] + 1, G[i + 1][j + 1] + c(A[i], N[j])) }
    const i = Math.min(at, n); let best = 0, cost = 1e9; for (let j = 0; j <= m; j++) { const k = F[i][j] + G[i][j] + Math.abs(j - i) * 1e-3; if (k < cost) { cost = k; best = j } } return best
  }
  const hold = k => { if (u.held === k) u.times++; else { u.held = k; u.times = 1 } return u.times }
  // dictation: a word is typed once the next one, or a pause, shows it is complete
  function typing(raw, pause, end) {
    const w = raw.slice(u.at); let upto = pause || end ? w.length : w.length - 1; const tail = w.map(clean), stop = tail.findIndex((x, i) => x === 'press' && tail[i + 1] === 'enter' || x === 'stop' && tail[i + 1] === 'typing'); if (stop >= 0) { let s = stop; while (s && JOIN.has(tail[s - 1])) s--; upto = Math.min(upto, s) } else if (!pause && !end) while (upto && /^(press|stop|and|then)$/.test(tail[upto - 1])) upto--
    for (; u.typed < upto; u.typed++) { u.spoke = true; fire('type:' + (u.typed || u.dict && gap ? ' ' : '') + w[u.typed]); if (u.dict) gap = true; awake = now() + awakeFor }
    if (stop >= 0 && tail[stop + 1] && u.dict) { /* voice typing goes on after a new line, and ends on "stop typing" (nothing after it is acted on) */
      if (tail[stop] === 'press') { fire('keys:enter'); gap = false; u.at += stop + 2; u.typed = 0; return typing(raw, pause, end) }
      dict = false; gap = false; u.typed = null; u.lost = true; fire('dictate:off'); return
    }
    if (stop >= 0 && tail[stop + 1]) { if (tail[stop] === 'press') fire('keys:enter'); u.at += stop + 2; u.typed = null; if (!end) return step(raw.join(' '), pause, end) }
  }
  return {
    set, app: s => app(s.toLowerCase().split(' ')), awake: () => now() < awake, dictate: on => { dict = !!on; gap = false; u = null }, dictating: () => dict, wake: ms => { awake = Math.max(awake, now() + ms) }, asleep: () => { awake = 0; u = null }, // also forgets half a sentence
    words(m) { step(m.text, !!m.pause, false) },
    end(m) { if (u && m.was && m.was !== m.text) { if (u.typed != null) m = { ...m, text: m.was } /* typing as you speak: what is typed stays as it was */; else u.at = realign(m.was, m.text, u.at) } step(m.text, true, true); const only = u && u.called && !u.spoke && u.typed == null && !u.did.some(d => d !== 'wake:') && u.at >= read(m.text).raw.length; if (only) fire('hello:'); u = null; return only },
  }
}
