// How Tiffany says words spelt the same but said two ways (app/tts.mjs spoken()): text only, nothing is played or even made into sound.
// Where the words around make it a verb ("Music lives in", "close Chrome", "use the mic") it is spelt as said; the noun ("their lives") is left alone.
// If the voice runtime is in app\tts (get-voice.cmd), each fix is also run through her own phonemiser (espeak-ng, as kokoro-js uses it) to show the
// sound it gives, and every setup line is checked to already sound as the fixes would make it.   node tests/tts-words-test.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app')
const { spoken, homographs } = await import(pathToFileURL(path.join(APP, 'tts.mjs')).href)
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 400))) }

// ---- the text: [what she is given, what she says, what it should sound like (phonemes, when the runtime is here)]
const CASES = [
  ['Music lives in a little pill by the typing bar.', 'Music livz in a little pill by the typing bar.', 'lˈɪvz'],
  ['Every chat lives in Conversations.', 'Every chat livz in Conversations.', 'lˈɪvz'],
  ['Choose what lives where, in Settings.', 'Choose what livz where, in Settings.', 'lˈɪvz'],
  ['Their lives in the city changed.', 'Their lives in the city changed.', 'lˈaɪvz'],
  ['Save lives. Nine lives.', 'Save lives. Nine lives.', 'lˈaɪvz'],
  ['Close Chrome, then close the tabs.', 'Cloze Chrome, then cloze the tabs.', 'klˈoʊz'],
  ['Want me to close?', 'Want me to cloze?', 'klˈoʊz'],
  ['It is close to full, and so close it hurts.', 'It is close to full, and so close it hurts.', 'klˈoʊs'],
  ['Close friends only.', 'Close friends only.', 'klˈoʊs'],
  ['Use the mic, or use four agents.', 'Yooz the mic, or yooz four agents.', 'jˈuːz'],
  ['What is the use? The use of it.', 'What is the use? The use of it.', 'jˈuːs'],
  ['The pace keeper uses each session.', 'The pace keeper yoozes each session.', 'jˈuːz'],
  ['Its uses are many.', 'Its uses are many.', 'jˈuːs'],
  ['Record your voice.', 'Rekord your voice.', 'ɹᵻkˈoːɹd'],
  ['A record the size of a house.', 'A record the size of a house.', 'ɹˈɛkɚd'],
  ['Wind it up.', 'Wined it up.', 'wˈaɪnd'],
  ['The wind down the valley.', 'The wind down the valley.', 'wˈɪnd'],
  ['Tear it apart.', 'Tair it apart.', 'tˈɛɹ'],
  ['A tear down her cheek.', 'A tear down her cheek.', 'tˈɪɹ'],
  ['Excuse me.', 'Excuze me.', 'kjˈuːz'],
  ['I’ll close it. That’s close enough. You can use Claude.', 'I’ll cloze it. That’s close enough. You can yooz Claude.', ''],
  ['I live here. A live show.', 'I live here. A live show.', ''],
]
for (const [a, b] of CASES) check(`"${a}" is said as "${b}"`, spoken(a) === b, spoken(a))
check('the older fixes still apply alongside: Markdown out, OLED and PC spelt as said', spoken('Read the **OLED** note on your PC.') === 'Read the oh-led note on your P C.', spoken('Read the **OLED** note on your PC.'))

// ---- the setup's recorded lines never pass through spoken(), so they are worded to need no fix
const S = JSON.parse(fs.readFileSync(path.join(APP, 'looks', 'setup', 'script.json'), 'utf8')), lines = S.chapters.flatMap(c => c.steps.flatMap(s => [s.say, ...(s.choices ?? []).map(x => x.say).filter(Boolean)]))
check('no setup line uses "lives"', lines.every(l => !/\blives\b/i.test(l)), lines.filter(l => /\blives\b/i.test(l)).join(' | '))

// ---- the sound each gives, through her own phonemiser, when the runtime is installed
const PH = path.join(APP, 'tts', 'node_modules', 'phonemizer', 'dist', 'phonemizer.js')
if (!fs.existsSync(PH)) console.log('info  the voice runtime is not in app\\tts, so the phonemes are not checked (get-voice.cmd)')
else {
  const { phonemize } = await import(pathToFileURL(PH).href), ph = async t => (await phonemize(t, 'en-us')).join(' ')
  for (const [a, b, want] of CASES) if (want) { const p = await ph(b); check(`"${b}" sounds as ${want}`, p.includes(want), p) }
  const differ = []; for (const l of lines) if (await ph(homographs(l)) !== await ph(l)) differ.push(l)
  check('every setup line already sounds as the fixes would make it (no verb read as the noun)', !differ.length, differ.join(' | '))
}

console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
