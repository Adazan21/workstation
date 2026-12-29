// Works out which answer a spoken reply means. The setup (setup.js) gives it what was heard and the answers on screen, each with its label and "hear" words.
// The whole reply counts, not a piece of it: words are matched as phrases first, then by sound (Metaphone) and spelling (edit distance) for misheard ones,
// "not", "don't" and "no" turn a phrase against its answer, "actually" and "instead" let the later part win, and "the second one" picks by place.
// When two answers score close, it does not guess: it says which two, so the setup can ask "Did you mean X or Y?".
// No page, no sound, no network: plain functions, so tests/ear-test.mjs runs them as they are.

const YES = ['yes', 'yeah', 'yep', 'yup', 'yea', 'ya', 'sure', 'ok', 'okay', 'alright', 'aye', 'absolutely', 'definitely', 'certainly', 'please', 'go on', 'go for it', 'go ahead', 'do it', 'sounds good', 'why not', 'lets do it', 'lets go', 'of course', 'sure thing', 'i would like that', 'id like that', 'yes please', 'that would be great', 'perfect', 'great', 'cool', 'fine by me', 'go with that', 'sounds great', 'i guess so', 'i suppose so', 'go on then', 'why not then']
const NO = ['no', 'nope', 'nah', 'naw', 'not now', 'no thanks', 'no thank you', 'leave it', 'maybe later', 'not really', 'rather not', 'id rather not', 'ill pass', 'pass', 'im good', 'not today', 'not yet', 'no way', 'skip it', 'dont bother', 'never mind', 'not for me', 'no need']
const NEG = new Set(['not', 'dont', 'no', 'never', 'without', 'doesnt', 'didnt', 'wont', 'cant', 'nothing', 'neither', 'nor', 'none', 'stop', 'avoid', 'skip', 'insteadof', 'ratherthan'])
const STOP = new Set(['hey', 'if', 'she', 'he', 'had', 'has', 'the', 'a', 'an', 'it', 'its', 'i', 'me', 'my', 'mine', 'you', 'your', 'to', 'of', 'and', 'or', 'for', 'on', 'in', 'is', 'be', 'that', 'this', 'one', 'ones', 'them', 'they', 'please', 'just', 'so', 'um', 'uh', 'er', 'erm', 'ah', 'hmm', 'mm', 'like', 'well', 'think', 'guess', 'go', 'with', 'want', 'would', 'id', 'ill', 'im', 'lets', 'can', 'could', 'do', 'use', 'get', 'have', 'we', 'us', 'oh', 'right', 'okay', 'ok', 'yeah', 'yes', 'no', 'not', 'what', 'about', 'how', 'then', 'there', 'here', 'now', 'maybe', 'some', 'any', 'kind', 'sort', 'really', 'very', 'bit', 'little', 'thing', 'option', 'choice', 'answer', 'pick', 'take', 'choose', 'set', 'up', 'turn', 'make', 'keep'])
const WEAK = new Set(['on', 'off', 'me', 'fine', 'same', 'next', 'start', 'play', 'open', 'add', 'keep', 'set up', 'safe', 'save', 'half', 'low', 'high', 'still', 'move', 'show', 'mute'])
const CUT = [['actually'], ['instead'], ['rather'], ['wait'], ['hang', 'on'], ['i', 'mean'], ['on', 'second', 'thought'], ['on', 'second', 'thoughts'], ['scratch', 'that'], ['make', 'that'], ['change', 'that', 'to'], ['change', 'it', 'to'], ['no', 'wait'], ['sorry']]
const PLACE = { first: 0, one: 0, top: 0, second: 1, two: 1, third: 2, three: 2, fourth: 3, four: 3, fifth: 4, five: 4, sixth: 5, six: 5 }
const SAME = [[/\b(a|one) hundred (and )?twenty\b|\bhundred (and )?twenty\b|\bone two zero\b/g, '120'], [/\b(three|3) ?d\b/g, '3d'], [/\b(oh|o) ?led\b/g, 'oled'], [/\bduck ?duck ?go\b/g, 'duckduckgo'], [/\bok(ay)?\b/g, 'okay'], [/\bgrey\b/g, 'gray'], [/\bcolour\b/g, 'color'], [/\bmicrophone\b/g, 'mic'], [/\bmike\b/g, 'mic'],
  [/\b(dark|darker|darkest|blacker)\b/g, 'black'], [/\bbigger\b/g, 'larger'], [/\binstead of\b/g, 'insteadof'], [/\brather than\b/g, 'ratherthan'], [/\bdo not\b/g, 'dont'], [/\bdoes not\b/g, 'doesnt'], [/\bwill not\b/g, 'wont'], [/\bcannot\b/g, 'cant'], [/\bi would\b/g, 'id'], [/\bi will\b/g, 'ill'], [/\bi am\b/g, 'im'], [/\blet us\b/g, 'lets'], [/\b(yeah+|yah|yeh|yea)\b/g, 'yeah'], [/\bno+pe\b/g, 'nope'], [/\bum+\b|\buh+\b|\berm*\b|\bhm+\b/g, ' ']]

/// words as plain tokens: lower case, no apostrophes, punctuation kept as '|' where a clause ends, runs of single letters joined ("s s l" is "ssl")
export function tokens(text) {
  let s = ' ' + String(text ?? '').toLowerCase().replace(/[’‘`]/g, "'").replace(/'/g, '').replace(/[,.;:!?—–()"]+/g, ' | ').replace(/[^a-z0-9| ]+/g, ' ') + ' '
  for (const [a, b] of SAME) s = s.replace(a, b)
  s = s.replace(/\b(?:[a-z] ){2,}(?=\S*)/g, m => m.replace(/ /g, '') + ' ')
  return s.split(/\s+/).filter(Boolean).filter((t, i, a) => t !== '|' || (i > 0 && a[i - 1] !== '|'))
}
const words = text => tokens(text).filter(t => t !== '|')

/// Metaphone (after Lawrence Philips): a word as it sounds, so "tiffany" and "tiffani", or "tap" and "tab", come out alike
export function sound(w) {
  w = String(w).toLowerCase().replace(/[^a-z]/g, ''); if (!w) return ''
  if (/^(kn|gn|pn|ae|wr)/.test(w)) w = w.slice(1); if (w[0] === 'x') w = 's' + w.slice(1); if (w.startsWith('wh')) w = 'w' + w.slice(2)
  const V = c => 'aeiou'.includes(c ?? '#'); let o = ''
  for (let i = 0; i < w.length; i++) {
    const c = w[i], p = w[i - 1], n = w[i + 1], n2 = w[i + 2]; if (c === p && c !== 'c') continue
    switch (c) {
      case 'a': case 'e': case 'i': case 'o': case 'u': if (i === 0) o += 'A'; break
      case 'b': if (!(p === 'm' && i === w.length - 1)) o += 'B'; break
      case 'c': if (n === 'i' && n2 === 'a' || n === 'h') { o += p === 's' ? 'K' : 'X'; if (n === 'h') i++ } else if ('iey'.includes(n ?? '#')) { if (p !== 's') o += 'S' } else o += 'K'; break
      case 'd': if (n === 'g' && 'iey'.includes(n2 ?? '#')) { o += 'J'; i++ } else o += 'T'; break
      case 'g': if (n === 'h' && !V(n2) && i + 2 < w.length) break; if (n === 'n' && (i + 2 === w.length || w.slice(i + 1) === 'ned')) break; if ('iey'.includes(n ?? '#') && p !== 'g') o += 'J'; else o += 'K'; break
      case 'h': if (V(n) && !'csptg'.includes(p ?? '#')) o += 'H'; break
      case 'k': if (p !== 'c') o += 'K'; break
      case 'p': if (n === 'h') { o += 'F'; i++ } else o += 'P'; break
      case 'q': o += 'K'; break
      case 's': if (n === 'h') { o += 'X'; i++ } else if (n === 'i' && (n2 === 'o' || n2 === 'a')) o += 'X'; else o += 'S'; break
      case 't': if (n === 'i' && (n2 === 'o' || n2 === 'a')) o += 'X'; else if (n === 'h') { o += '0'; i++ } else if (!(n === 'c' && n2 === 'h')) o += 'T'; break
      case 'v': o += 'F'; break
      case 'w': case 'y': if (V(n)) o += c.toUpperCase(); break
      case 'x': o += 'KS'; break
      case 'z': o += 'S'; break
      default: o += c.toUpperCase()
    }
  }
  return o
}
/// edit distance (insert, delete, change, and swapping two neighbours), as a likeness from 0 to 1
export function like(a, b) {
  if (a === b) return 1; const m = a.length, n = b.length; if (!m || !n) return 0
  let pp = null, p = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) { const q = [i]; for (let j = 1; j <= n; j++) { q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) q[j] = Math.min(q[j], pp[j - 2] + 1) } pp = p; p = q }
  return 1 - p[n] / Math.max(m, n)
}
const keyOf = ws => ws.map(sound).join(' ')
/// how alike two short phrases are, by spelling and by sound (the better of the two, the sound a little discounted as it is coarser)
export function alike(a, b) { const A = Array.isArray(a) ? a : words(a), B = Array.isArray(b) ? b : words(b); if (!A.length || !B.length) return 0; return Math.max(like(A.join(' '), B.join(' ')), .94 * like(keyOf(A), keyOf(B))) }

/* words that sound the same: a short table for the little words whose sound is too short to tell apart, then the sound itself ("hi" is "high", "fool" is "full") */
const HOMO = { hi: 'high', to: 'two', too: 'two', for: 'four', fore: 'four', won: 'one', ate: 'eight', know: 'no', knew: 'new', lite: 'light', fool: 'full', write: 'right', rite: 'right', quite: 'quiet', lo: 'low', tab: 'tap', taps: 'tap', mike: 'mic', mikes: 'mic', sell: 'cell', otto: 'auto', bean: 'been', lien: 'lean', layer: 'later', maxx: 'max', macs: 'max', mags: 'max', blue: 'blew' }
const sounds = new Map(), key1 = w => { let k = sounds.get(w); if (k === undefined) { k = sound(w); sounds.set(w, k) } return k }
export const same = (t, w) => t === w || HOMO[t] === w || !!t && !!w && t !== '|' && !STOP.has(t) && t.length >= 2 && w.length >= 3 && /^[a-z]+$/.test(t) && /^[a-z]+$/.test(w) && key1(t) === key1(w) && like(t, w) >= .4
const has = (list, ws, at) => { for (let k = 0; k < list.length; k++) if (ws[at + k] === undefined || !same(ws[at + k], list[k])) return false; return true }
const phrase = s => words(s).join(' ')
const polar = list => list.map(p => words(p)).sort((a, b) => b.length - a.length)
const YESW = polar(YES), NOW = polar(NO), DEFERW = polar(['you choose', 'you pick', 'you decide', 'your call', 'up to you', 'whatever you think', 'whatever you like', 'whatever you want', 'whatever you recommend', 'whatever you say', 'the recommended one', 'recommended', 'the one you recommend', 'what you recommend', 'your pick', 'surprise me', 'i dont mind', 'dont mind', 'either is fine', 'whichever', 'you know best'])

/// what each answer can be told by: its phrases (label and hear words, minus a bare yes or no), and whether it is the yes or the no answer
function vocab(choices, o = {}) {
  const yesSet = new Set(YES.map(phrase)), noSet = new Set(NO.map(phrase)), V = choices.map((c, i) => {
    const all = [...(c.hear ?? []), c.label ?? ''].map(phrase).filter(Boolean), label = phrase(c.label ?? '')
    const yes = all.some(p => yesSet.has(p)) || c.value === true, no = all.some(p => noSet.has(p)) || c.value === false || /^(later|not now|not yet|no thanks|off|dont|keep it off|leave them|maybe later)$/.test(label)
    const ps = [...new Set(all.filter(p => !(yesSet.has(p) || noSet.has(p)) || p.split(' ').length > 1 && !['no thanks', 'not now', 'maybe later'].includes(p)))]
    return { i, label, yes, no, ps: ps.map(p => ({ p, w: p.split(' '), label: p === label })) }
  })
  const df = new Map(); for (const v of V) for (const x of v.ps) df.set(x.p, (df.get(x.p) ?? 0) + 1)
  const tdf = new Map(); for (const v of V) for (const t of new Set(v.ps.flatMap(x => x.w))) if (!STOP.has(t)) tdf.set(t, (tdf.get(t) ?? 0) + 1)
  for (const v of V) for (const x of v.ps) x.df = df.get(x.p)
  /* a yes or no that more than one answer claims is no help, and one that none claims is found from the values */
  if (V.filter(v => v.yes).length !== 1) { V.forEach(v => { v.yes = false }); const pick = [o.rec ?? -1, choices.findIndex(c => c.rec), choices.findIndex(c => c.value === true), choices.findIndex(c => !!c.action), 0].find(k => k >= 0 && !V[k].no) ?? 0; V[pick].yes = true } /* yes: the answer that says so, else the recommended one, else on, else the first */
  if (V.filter(v => v.no).length !== 1) { const f = V.filter(v => v.no); V.forEach(v => { v.no = false }); const n = choices.findIndex(c => c.value === false); const k = n >= 0 ? n : f.length ? f.at(-1).i : -1; if (k >= 0 && !V[k].yes) V[k].no = true }
  return { V, tdf }
}

/// understand(text, choices) → { i, score, margin, words, why } when it is sure; { ask: [i, j] } when two are close; { i: -1 } when nothing fits.
/// choices: [{ label, hear: [...], value?, action? }]. words: the words of what was said that made the choice (to show back).
export function understand(text, choices, o = {}) {
  const T = tokens(text), n = choices?.length ?? 0, none = { i: -1, score: 0, margin: 0, words: [], why: 'nothing fits' }
  if (!n || !T.length) return none
  const { V, tdf } = vocab(choices, o), used = new Array(T.length).fill(false), spans = []
  const take = (a, b, c, w, how) => { for (let k = a; k < b; k++) used[k] = true; spans.push({ a, b, c, w, how }) }
  /* 1. phrases said as they are, longest first, then earliest */
  const all = []; V.forEach(v => v.ps.forEach(x => { for (let at = 0; at + x.w.length <= T.length; at++) if (has(x.w, T, at)) all.push({ at, x, c: v.i }) }))
  all.sort((p, q) => q.x.w.length - p.x.w.length || p.at - q.at || (q.x.label ? 1 : 0) - (p.x.label ? 1 : 0))
  for (const m of all) { const L = m.x.w.length; let free = true; for (let k = m.at; k < m.at + L; k++) if (used[k]) free = false; if (!free) continue
    const shared = all.filter(q => q.at === m.at && q.x.p === m.x.p).map(q => q.c); let w = (1 + .6 * (L - 1)) * (m.x.label ? 1.15 : 1) * (L === 1 && WEAK.has(m.x.p) && !m.x.label ? .5 : 1)
    if (shared.length > 1) { for (let k = m.at; k < m.at + L; k++) used[k] = true; for (const c of shared) spans.push({ a: m.at, b: m.at + L, c, w: w / shared.length, how: 'shared' }) } else take(m.at, m.at + L, m.c, w, 'said') }
  /* 1b. a phrase with a word or two in between ("sign me in", "use the other mic"): a little less sure */
  for (const v of V) for (const x of v.ps) { const L = x.w.length; if (L < 2) continue
    for (let at = 0; at < T.length; at++) { if (used[at] || T[at] !== x.w[0]) continue; const got = [at]; let k = at + 1, gap = 0
      for (let j = 1; j < L && k < T.length; ) { if (T[k] === '|') break; if (!used[k] && T[k] === x.w[j]) { got.push(k); j++; k++ } else { if (++gap > 2) break; k++ } }
      if (got.length === L && gap > 0) { const w = (1 + .6 * (L - 1)) * .8 / x.df; for (const g of got) used[g] = true; spans.push({ a: at, b: got.at(-1) + 1, c: v.i, w, how: 'said, apart' }) } } }
  /* 2. yes and no, wherever they were said (their place matters: the later one wins) */
  const pol = []; for (let at = 0; at < T.length; at++) { if (used[at]) continue; for (const [list, s] of [[YESW, 1], [NOW, -1]]) { const hit = list.find(w => has(w, T, at) && w.every((_, k) => !used[at + k])); if (hit) { if (s > 0 && at > 0 && ['not', 'dont'].includes(T[at - 1]) && !used[at - 1]) { used[at - 1] = used[at] = true; break } for (let k = 0; k < hit.length; k++) used[at + k] = true; pol.push({ at, s, len: hit.length }); break } } }
  /* 2b. "you choose", "whatever you think", "the recommended one": the one she recommends, else the yes one */
  const defer = []; for (let at = 0; at < T.length; at++) { if (used[at]) continue; const hit = DEFERW.find(w => has(w, T, at) && w.every((_, k) => !used[at + k])); if (hit) { for (let k = 0; k < hit.length; k++) used[at + k] = true; defer.push({ at, len: hit.length }) } }
  /* 3. "the second one", "number two", "the last one" */
  const places = []; for (let at = 0; at < T.length; at++) { if (used[at]) continue; const t = T[at], nx = T[at + 1]
    let k = null; if (/^(first|second|third|fourth|fifth|sixth|last|top|bottom)$/.test(t) && ['one', 'option', 'choice', 'answer', 'please', undefined, '|'].includes(nx)) k = t === 'last' || t === 'bottom' ? n - 1 : PLACE[t]
    else if (['number', 'option', 'choice'].includes(t) && PLACE[nx] !== undefined) { k = PLACE[nx]; used[at + 1] = true }
    if (k !== null && k < n) { used[at] = true; if (['one', 'option', 'choice'].includes(nx)) used[at + 1] = true; places.push({ at, k }) } }
  /* 4. misheard phrases: by sound and spelling, one to three words at a time, never short or filler words */
  const fuzzy = []; V.forEach(v => v.ps.forEach(x => { const L = x.w.length; if (x.p.replace(/ /g, '').length < 4) return
    for (let at = 0; at + L <= T.length; at++) { const seg = T.slice(at, at + L); if (seg.some((t, k) => used[at + k] || t === '|') || seg.every(t => STOP.has(t) || NEG.has(t))) continue; if (seg.join('').length < 3) continue
      const s = alike(seg, x.w); if (s >= .78) fuzzy.push({ at, L, s, c: v.i, x }) } }))
  fuzzy.sort((p, q) => q.s - p.s || q.L - p.L); for (const f of fuzzy) { let free = true; for (let k = f.at; k < f.at + f.L; k++) if (used[k]) free = false; if (free) take(f.at, f.at + f.L, f.c, (1 + .6 * (f.L - 1)) * f.s * .85 * (f.L === 1 && WEAK.has(f.x.p) ? .5 : 1) / f.x.df, 'sounds like') }
  /* 5. single telling words from an answer's label or phrases, when only that answer has them */
  for (let at = 0; at < T.length; at++) { const t = T[at]; if (used[at] || STOP.has(t) || NEG.has(t) || t === '|' || t.length < 3) continue; const own = V.filter(v => v.ps.some(x => x.w.includes(t))); if (own.length === 1 && tdf.get(t) === 1) take(at, at + 1, own[0].i, own[0].ps.some(x => x.label && x.w.includes(t)) ? .6 : .45, 'word') } /* a word of its label is enough on its own: "the SSL one" */
  /* 6. where "actually", "instead" or "no, …" starts again: only the last part that says anything counts */
  const cuts = [0]; for (let at = 0; at < T.length; at++) { if (used[at]) continue; const c = CUT.find(w => has(w, T, at) && w.every((_, k) => !used[at + k])); if (c) { cuts.push(at, at + c.length); for (let k = 0; k < c.length; k++) used[at + k] = true; at += c.length - 1 } }
  for (const p of pol) if (p.s < 0 && p.len === 1 && (p.at === 0 || T[p.at - 1] === '|') && spans.some(s => s.a > p.at && T.slice(p.at + 1, s.a).every(t => t === '|' || STOP.has(t)))) { cuts.push(p.at, p.at + 1); p.cut = true } /* "no, just tap": the no only says the next words are the answer */
  for (const p of pol) if (p.s < 0 && p.len === 1 && p.at > 0 && !p.cut && spans.some(s => s.b <= p.at) && spans.some(s => s.a > p.at)) { cuts.push(p.at, p.at + 1); p.cut = true } /* "the mic, no, just tap" */
  const marks = [...new Set(cuts)].sort((a, b) => a - b), part = at => { let k = 0; for (let j = 0; j < marks.length; j++) if (at >= marks[j]) k = j; return k }
  const says = k => spans.some(s => part(s.a) === k) || pol.some(p => !p.cut && part(p.at) === k) || places.some(p => part(p.at) === k) || defer.some(p => part(p.at) === k)
  let last = -1; for (let k = marks.length - 1; k >= 0; k--) if (says(k)) { last = k; break } if (last < 0) return none
  const inPart = at => part(at) === last
  /* 7. the score: phrases for their answer, or against it when "not" or "don't" comes just before (then for the no answer, or the other of two) */
  const score = new Array(n).fill(0), why = Array.from({ length: n }, () => []), noIx = V.findIndex(v => v.no), yesIx = V.findIndex(v => v.yes)
  /* a "not" or "don't" up to four words before, with no other answer's words, comma, "but" or "and" between; a bare "no" or "no thanks" is a no, not a not */
  const polAt = new Set(pol.flatMap(p => Array.from({ length: p.len }, (_, k) => p.at + k)))
  const neg = s => { for (let k = s.a - 1; k >= Math.max(0, s.a - 4); k--) { const t = T[k]; if (part(k) !== part(s.a) || t === '|' || t === 'but' || t === 'and' || t === 'or' || spans.some(x => x !== s && k >= x.a && k < x.b)) return false; if (NEG.has(t) && t !== 'no' && !(polAt.has(k) && t !== 'not' && t !== 'dont')) return true /* "rather not use the mic" */ } return false }
  /* words that say little ("keep it", "on") count for less beside an answer's own words */
  const plain = s => T.slice(s.a, s.b).every(t => STOP.has(t) || WEAK.has(t)), rich = new Set(spans.filter(x => inPart(x.a) && !plain(x)).map(x => x.c))
  for (const x of spans) if (inPart(x.a) && plain(x) && [...rich].some(c => c !== x.c)) x.w *= .4
  for (const s of spans) { if (!inPart(s.a)) continue; const seen = T.slice(s.a, s.b).join(' ')
    if (neg(s)) { score[s.c] -= s.w; const alt = n === 2 ? 1 - s.c : noIx >= 0 && noIx !== s.c ? noIx : -1; if (alt >= 0) { score[alt] += s.w * .8; why[alt].push('not ' + seen) } }
    else { score[s.c] += s.w; why[s.c].push(seen) } }
  const lastPol = pol.filter(p => !p.cut && inPart(p.at)).at(-1); if (lastPol) { const k = lastPol.s > 0 ? yesIx : noIx, soft = T[lastPol.at] === 'please' ? .3 : spans.some(s => inPart(s.a)) ? .7 : 1 /* "quiet please": the please is manners; next to a named answer, a yes or no counts a little less */; if (k >= 0) { score[k] += soft; why[k].push(T.slice(lastPol.at, lastPol.at + lastPol.len).join(' ')) } }
  const recIx = o.rec >= 0 && o.rec < n ? o.rec : yesIx; for (const p of defer.filter(p => inPart(p.at))) if (recIx >= 0) { score[recIx] += 1.5; why[recIx].push(T.slice(p.at, p.at + p.len).join(' ')) }
  const skipIt = lastPol && lastPol.s < 0 && noIx < 0 /* a plain no where there is no "no" answer: this one is skipped */
  for (const p of places.filter(p => inPart(p.at))) { score[p.k] += 3; why[p.k].push(T.slice(p.at, p.at + 2).join(' ')) }
  /* "medium or high": both named, either way round, so ask */
  for (let k = 0; k < T.length; k++) if (T[k] === 'or' && inPart(k)) { const a = spans.filter(x => inPart(x.a) && x.b <= k && !neg(x)).at(-1), b = spans.find(x => inPart(x.a) && x.a > k && !neg(x)); if (a && b && a.c !== b.c && !lastPol) { const pair = [a.c, b.c]; return { score: 0, margin: 0, scores: score.map(v => +v.toFixed(3)), i: -1, ask: pair, words: [], why: 'or' } } }
  /* 8. sure, or close enough to ask */
  const order = score.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]), [top, ti] = order[0], [sec, si] = order[1] ?? [0, -1], margin = top - Math.max(0, sec)
  const out = { score: +top.toFixed(3), margin: +margin.toFixed(3), scores: score.map(s => +s.toFixed(3)) }
  if (top >= .5 && sec <= 0 || top >= .7 && margin >= Math.max(.35, .3 * top)) return { ...out, i: ti, words: why[ti], why: why[ti].join(', ') }
  if (top > .3 && sec > .2) return { ...out, i: -1, ask: [ti, si], words: [], why: 'close: ' + choices[ti].label + ' or ' + choices[si].label }
  if (top <= 0 && n === 3 && score.filter(s => s < 0).length === 1) { const rest = order.filter(([s]) => s >= 0).map(([, i]) => i).sort((a, b) => a - b); return { ...out, i: -1, ask: rest, words: [], why: 'not ' + choices[order.at(-1)[1]].label } } /* "don't install it", of three: which of the other two? */
  return { ...none, ...out, ...(skipIt && top <= 0 ? { skip: true, why: 'no' } : {}) }
}

/// early picking, while you are still talking: give it each partial; it says pick (an answer it is sure of, the same twice running or for 250 ms, or at once
/// for a short reply that leaves no doubt), wait (look again in ms), or nothing. Never while the last word is a "not", "or", "actually" and the like.
const HANG = new Set(['not', 'dont', 'no', 'never', 'or', 'and', 'but', 'actually', 'instead', 'rather', 'wait', 'mean', 'either', 'um', 'uh', 'the', 'a', 'maybe', 'without'])
export function picker(choices, o = {}) {
  let top = -1, since = 0, seen = 0
  return {
    see(text, now = Date.now()) {
      const w = words(text), r = understand(text, choices, o); if (r.i < 0 || !w.length || HANG.has(w.at(-1))) { top = -1; return null }
      if (r.i !== top) { top = r.i; since = now; seen = 1 } else seen++
      if (r.margin >= 1 && w.length <= 3 || seen >= 2 || now - since >= 250) return { i: r.i, r }
      return { wait: 250 - (now - since), r }
    },
    reset() { top = -1; seen = 0 },
  }
}

/// what a reply asks of the setup itself, apart from the answers: leave the setup, go back, the other answer (after a wrong pick), skip this one
export function intent(text) {
  const h = ' ' + words(text).join(' ') + ' '
  if (/ (skip|stop|leave|exit|end|quit) (the )?(whole )?setup /.test(h)) return 'quit'
  if (/ (the )?other one | (that s |thats )?(the )?wrong (one|answer)? | not that one | i didnt say that | thats not what i said | undo (that|it)? /.test(h)) return 'other'
  if (/ (go|going) back | back up | previous (one|step|question)? |^ back $/.test(h)) return 'back'
  if (/ (skip this|skip that|next( one| step| question)?|move on|skip) $|^ (skip|next) /.test(h)) return 'skip'
  return ''
}

/// the wake word and the names the desktop knows, put right when they were heard as something close ("tiffani", "stephanie", "spotty fly")
export function mend(text, names = []) {
  const known = new Set(names.filter(Boolean).map(n => String(n).toLowerCase().replace(/[^a-z0-9]/g, '')))
  text = String(text ?? '').replace(/\b(Open|Close|Play|Show|Find|Search|Start|Launch)([A-Z][a-z]+)\b/g, (w, a, b) => known.has(w.toLowerCase()) ? w : a + ' ' + b) /* "OpenSteam": the model ran a command into its name */
  const T = text.split(/(\s+)/), plain = T.map(t => t.toLowerCase().replace(/[^a-z0-9]/g, ''))
  const fix = (i, L, to) => { const tail = (T[i + 2 * (L - 1)] ?? '').match(/[^A-Za-z0-9]+$/)?.[0] ?? ''; T.splice(i, 2 * L - 1, to + tail); plain.splice(i, 2 * L - 1, to.toLowerCase()) }
  const want = [['Tiffany', ['tiffany']], ...names.filter(Boolean).map(s => [s, words(s)])].filter(([, w]) => w.length && w.join('').length >= 4)
  for (let i = 0; i < T.length; i += 2) for (const [to, w] of want) for (const L of [w.length + 2, w.length + 1, w.length, Math.max(1, w.length - 1)]) {
    const seg = []; for (let k = 0; k < L; k++) seg.push(plain[i + 2 * k] ?? ''); if (seg.some(s => !s) || L === w.length && seg.join(' ') === w.join(' ')) continue
    const joined = seg.join(''), wj = w.join(''), sp = like(joined, wj), so = like(sound(joined), sound(wj)), wake = to === 'Tiffany' && i === 0
    if (!STOP.has(joined) && Math.abs(joined.length - wj.length) <= (L === w.length ? 3 : 1) && (sp >= .8 && so >= .85 || so === 1 && sp >= .6 || sp >= .9 && joined.length >= 6 || wake && L === w.length && so >= .74 && sp >= .55)) { fix(i, L, to); break } /* both spelling and sound must agree: "stream" is not "Steam" */
  }
  /* right after her name comes a command: "Tiffany opened Discord" was "Tiffany, open Discord" */
  return T.join('').replace(/^(\W*(?:(?:hey|hi|okay|ok)[,.!]?\s+)?tiffany[,.!]?\s+)(opened|opens|closed|closes|paused|pauses|muted|mutes)\b/i, (_, a, v) => a + ({ opened: 'open', opens: 'open', closed: 'close', closes: 'close', paused: 'pause', pauses: 'pause', muted: 'mute', mutes: 'mute' })[v.toLowerCase()])
}
