// Files' icons as plain CSS: writes filesart.js iconCss() into fileswin.css (between its "file icons" lines), so no style sheet is ever changed
// while the page runs. Run after changing a drawing in filesart.js: node tests/make-files-icons.mjs (shell-files-page-test checks they match).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), SH = path.join(HERE, '..', 'app', 'looks', 'shared'), CSS = path.join(SH, 'fileswin.css')
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'filesicons-')), 'filesart.mjs'); fs.writeFileSync(tmp, fs.readFileSync(path.join(SH, 'filesart.js'), 'utf8').replace("'./glassart.js'", "'./glassart.mjs'")); fs.copyFileSync(path.join(SH, 'glassart.js'), path.join(path.dirname(tmp), 'glassart.mjs')) /* the page's modules as they are (the marble it shares lives in glassart.js), loaded as modules here */
const { iconCss } = await import(pathToFileURL(tmp).href); fs.rmSync(path.dirname(tmp), { recursive: true, force: true })
const css = fs.readFileSync(CSS, 'utf8'), block = iconCss(), a = css.indexOf('/* ---- file icons:'), b = css.indexOf('/* ---- end of file icons */')
const out = a >= 0 && b > a ? css.slice(0, a) + block + css.slice(b + '/* ---- end of file icons */\n'.length) : css.replace(/\n?$/, '\n') + block
fs.writeFileSync(CSS, out); console.log((a >= 0 ? 'updated' : 'added') + ' the file icons in fileswin.css (' + block.length.toLocaleString() + ' characters)')
