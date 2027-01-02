// Makes app/looks/shared/emoji-data.js, the emoji picker's list (typing.js), from Unicode's own data files (not kept here; fetch them
// fresh when a new emoji version is wanted):
//   https://unicode.org/Public/emoji/latest/emoji-test.txt   (every emoji, its name and group)
//   https://raw.githubusercontent.com/unicode-org/cldr-json/main/cldr-json/cldr-annotations-full/annotations/en/annotations.json   (search words)
//   node tests/make-emoji-data.mjs <emoji-test.txt> <annotations.json> [max version, default 15.1]
// Only emoji Windows' own emoji font draws are kept (up to the version given). Skin-tone versions are not listed one by one: an emoji that
// has all five, made the simple way (the tone right after its first character), is marked so the picker adds the tone you chose.
import fs from 'node:fs'; import path from 'node:path'
const [src, ann, maxArg = '15.1'] = process.argv.slice(2); const max = parseFloat(maxArg)
if (!src || !ann) { console.log('usage: node tests/make-emoji-data.mjs <emoji-test.txt> <annotations.json> [max version]'); process.exit(1) }
const words = JSON.parse(fs.readFileSync(ann, 'utf8')).annotations.annotations
const TONES = ['\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}']
const NAMES = { 'Smileys & Emotion': 'Smileys', 'People & Body': 'People', 'Animals & Nature': 'Animals and nature', 'Food & Drink': 'Food and drink', 'Travel & Places': 'Travel and places', 'Activities': 'Activities', 'Objects': 'Objects', 'Symbols': 'Symbols', 'Flags': 'Flags' }
const groups = [], all = new Set(); let g = null
for (const line of fs.readFileSync(src, 'utf8').split(/\r?\n/)) {
  const gm = /^# group: (.+)$/.exec(line); if (gm) { g = NAMES[gm[1]] ? { name: NAMES[gm[1]], list: [] } : null; if (g) groups.push(g); continue }
  const m = /^([0-9A-F ]+?)\s*;\s*fully-qualified\s*#\s*(\S+)\s+E(\d+\.\d+)\s+(.+)$/.exec(line); if (!m) continue
  all.add(m[2]); if (!g || parseFloat(m[3]) > max) continue
  if (TONES.some(t => m[2].includes(t))) continue /* a skin-tone version: the picker makes it */
  g.list.push({ e: m[2], name: m[4].replace(/^flag: /, 'flag ') })
}
const toned = e => { const c = [...e]; const head = c[0], rest = c.slice(c[1] === '\uFE0F' ? 2 : 1).join(''); return TONES.map(t => head + t + rest) }
const clean = s => s.toLowerCase().replace(/[|\n]/g, ' ').trim()
let n = 0, tn = 0
const out = groups.map(gr => ({ name: gr.name, list: gr.list.map(x => {
  const a = words[x.e] ?? words[x.e.replace(/\uFE0F/g, '')], kw = [...new Set((a?.default ?? []).map(clean).filter(w => w && !clean(x.name).split(/\s+/).includes(w)))]
  const t = toned(x.e).every(v => all.has(v)) ? 1 : 0; n++; tn += t
  return [x.e, clean(x.name), kw.join(','), t].join('|')
}).join('\n') }))
const file = path.join(import.meta.dirname, '..', 'app', 'looks', 'shared', 'emoji-data.js')
fs.writeFileSync(file, `// The emoji picker's list (typing.js), made by tests/make-emoji-data.mjs from Unicode's emoji-test.txt (Emoji ${fs.readFileSync(src, 'utf8').match(/# Version: (\S+)/)?.[1] ?? ''}, up to ${max} here: what Windows' emoji font draws) and CLDR's English\n// search words. Copyright Unicode, Inc., under the Unicode License V3 (THIRD-PARTY-NOTICES.txt). One line an emoji: the emoji | its name |\n// more words to find it by | 1 when it takes a skin tone (added right after its first character).\nexport const GROUPS = ${JSON.stringify(out)}\n`)
console.log(`${n} emoji in ${out.length} groups, ${tn} take a skin tone: ${file} (${Math.round(fs.statSync(file).size / 1024)} KB)`)
