// Code in a reply, quietly coloured: a few kinds of word (keyword, text, number, note, name, type, variable), never HTML, and fast enough
// to run again on every piece of a reply that is still arriving. A language it does not know stays plain.
const W = s => `\\b(?:${s.trim().split(/\s+/).join('|')})\\b`
const JS = 'async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield as'
const TS = JS + ' interface type enum implements namespace declare readonly private public protected abstract keyof infer is satisfies'
const CS = 'abstract as async await base break case catch checked class const continue default delegate do else enum event explicit extern finally fixed for foreach get goto if implicit in init interface internal is lock namespace new operator out override params partial private protected public readonly record ref required return sealed set sizeof stackalloc static struct switch this throw try typeof unchecked unsafe using var virtual void volatile when where while with yield bool byte char decimal double float int long object sbyte short string uint ulong ushort nint dynamic'
const PY = 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self'
const SH = 'if then else elif fi for while until do done case esac function in return local export readonly declare unset shift exit break continue source alias'
const PS = 'if else elseif switch foreach for while do until function filter param begin process end return break continue throw try catch finally trap in exit class using'
const STR = `"(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'`, NUM = '\\b(?:0[xX][\\da-fA-F_]+|\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?[a-zA-Z]{0,2})\\b'
const CALL = '(?<![\\w$])[A-Za-z_$][\\w$]*(?=\\s*\\()', TYPE = '\\b[A-Z][a-zA-Z0-9_]*[a-z][a-zA-Z0-9_]*\\b'
// each language: [kind, pattern] in the order they are tried. Kinds: c note, s text, n number, k keyword, f name, t type, v variable
const RULES = {
  js: [['c', '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'], ['s', STR + '|`(?:\\\\[\\s\\S]|[^`\\\\])*`'], ['k', W(JS)], ['n', W('true false null undefined NaN Infinity') + '|' + NUM], ['f', CALL], ['t', TYPE]],
  ts: [['c', '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'], ['s', STR + '|`(?:\\\\[\\s\\S]|[^`\\\\])*`'], ['k', W(TS)], ['n', W('true false null undefined NaN Infinity') + '|' + NUM], ['t', W('string number boolean any unknown never void object bigint symbol') + '|' + TYPE], ['f', CALL]],
  cs: [['c', '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'], ['s', '\\$?@?"(?:""|\\\\.|[^"\\\\])*"|\'(?:\\\\.|[^\'\\\\])\''], ['v', '^\\s*#\\w+[^\\n]*|\\[[A-Z]\\w*(?:\\([^)\\n]*\\))?\\]'], ['k', W(CS)], ['n', W('true false null') + '|' + NUM], ['f', CALL], ['t', TYPE]],
  py: [['c', '#[^\\n]*'], ['s', '[rbfuRBFU]{0,2}(?:"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|' + STR + ')'], ['v', '@[\\w.]+'], ['k', W(PY)], ['n', W('True False None') + '|' + NUM], ['f', CALL], ['t', TYPE]],
  json: [['c', '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'], ['f', '"(?:\\\\.|[^"\\\\\\n])*"(?=\\s*:)'], ['s', '"(?:\\\\.|[^"\\\\\\n])*"'], ['n', W('true false null') + '|-?' + NUM]],
  css: [['c', '\\/\\*[\\s\\S]*?\\*\\/'], ['s', STR], ['k', '@[\\w-]+|!important'], ['f', '[.#][\\w-]+(?=[^{};]*\\{)'], ['n', '#[\\da-fA-F]{3,8}\\b|(?<![\\w-])-?(?:\\d+\\.?\\d*|\\.\\d+)(?:%|(?:px|em|rem|vh|vw|vmin|vmax|lh|ch|deg|turn|s|ms|fr|x)\\b)?'], ['v', '--[\\w-]+'], ['t', '[\\w-]+(?=\\s*:[^;{}]*(?:;|\\}|$))'], ['f', '[\\w-]+(?=\\()']],
  html: [['c', '<!--[\\s\\S]*?-->'], ['k', '<\\/?[\\w-]+|\\/?>|<!doctype[^>]*>'], ['f', '[\\w:@.-]+(?==)'], ['s', '(?<==\\s*)(?:"[^"]*"|\'[^\']*\')'], ['n', '&#?\\w+;']],
  sh: [['c', '(?:^|(?<=\\s))#[^\\n]*'], ['s', '"(?:\\\\.|[^"\\\\])*"|\'[^\']*\''], ['v', '\\$\\{[^}\\n]*\\}|\\$[\\w@#?*!$-]'], ['k', W(SH)], ['t', '(?<=\\s)--?[\\w-]+'], ['n', NUM], ['f', '^\\s*(?:sudo\\s+)?[\\w./-]+|(?<=[|&;]\\s*)[\\w./-]+']],
  ps1: [['c', '<#[\\s\\S]*?#>|#[^\\n]*'], ['s', '@"[\\s\\S]*?"@|@\'[\\s\\S]*?\'@|"(?:`.|[^"`])*"|\'(?:\'\'|[^\'])*\''], ['v', '\\$(?:\\{[^}\\n]*\\}|[\\w:?]+)'], ['k', W(PS)], ['f', '\\b[A-Z][a-zA-Z]+-[A-Z][a-zA-Z0-9]+\\b'], ['t', '(?<=\\s)-[A-Za-z][\\w]*|\\[[\\w.]+\\]'], ['n', NUM]],
  md: [['k', '^#{1,6}\\s[^\\n]*'], ['c', '^\\s*>[^\\n]*'], ['s', '`[^`\\n]+`'], ['f', '\\*\\*[^*\\n]+\\*\\*|__[^_\\n]+__'], ['t', '!?\\[[^\\]\\n]*\\]\\([^)\\n]*\\)'], ['n', '^\\s*(?:[-*+]|\\d+[.)])(?=\\s)']],
}
const ALIAS = { javascript: 'js', jsx: 'js', mjs: 'js', cjs: 'js', node: 'js', typescript: 'ts', tsx: 'ts', mts: 'ts', python: 'py', py3: 'py', csharp: 'cs', 'c#': 'cs', jsonc: 'json', json5: 'json', scss: 'css', less: 'css', xml: 'html', svg: 'html', htm: 'html', xhtml: 'html', vue: 'html', bash: 'sh', shell: 'sh', zsh: 'sh', console: 'sh', shellscript: 'sh', powershell: 'ps1', pwsh: 'ps1', ps: 'ps1', psm1: 'ps1', markdown: 'md' }
export const NAMES = { js: 'JavaScript', ts: 'TypeScript', cs: 'C#', py: 'Python', json: 'JSON', css: 'CSS', html: 'HTML', sh: 'Shell', ps1: 'PowerShell', md: 'Markdown' }
/** the language a fence names (```ts, ```PowerShell), or null when it is not one of ours */
export const langOf = s => { const k = String(s ?? '').trim().toLowerCase(); return RULES[k] ? k : ALIAS[k] ?? null }
const made = {}, built = l => made[l] ??= { re: new RegExp(RULES[l].map(([, p]) => `(${p})`).join('|'), 'gm'), kinds: RULES[l].map(([k]) => k) }
/** [[kind, text], ...] covering all of the text; kind '' is plain */
export function tokens(src, l) {
  const r = RULES[l] && built(l), out = []; if (!r) return [['', src]]; const re = r.re; re.lastIndex = 0; let at = 0, m
  while ((m = re.exec(src))) { if (!m[0]) { re.lastIndex++; continue } let g = 1; while (m[g] === undefined) g++; if (m.index > at) out.push(['', src.slice(at, m.index)]); out.push([r.kinds[g - 1], m[0]]); at = m.index + m[0].length }
  if (at < src.length) out.push(['', src.slice(at)]); return out
}
