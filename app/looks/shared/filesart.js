// Files' own drawings (fileswin.js): a crisp, colourful set of file-type icons, glass folders with depth, and the swirls inside the window's
// glass, like the twisted ribbons of colour inside a cat's-eye marble. All of it is SVG made here once and kept (each drawing is a data URL
// the browser decodes once, however many rows show it), so a folder of 2,000 costs what a folder of 20 does. Windows' own shell icons are
// only used where nothing here says more: an app's own icon, a shortcut's, a drive's, and kinds of file this set has no drawing for.

const enc = s => 'data:image/svg+xml,' + s.replace(/\s{2,}/g, ' ').replace(/"/g, "'").replace(/[%#<>?[\\\]^`{|}\n\r\t]/g, encodeURIComponent) /* only what must be escaped: about half the size of escaping everything */
const memo = new Map(), kept = (k, f) => { let v = memo.get(k); if (v === undefined) { v = f(); memo.set(k, v) } return v }

// ---- kinds of file: which drawing, which colour, what the badge says
const EXT = {}
const def = (cat, list) => { for (const e of list.split(' ')) EXT[e] = cat }
def('doc', 'doc docx docm dot dotx odt rtf pages wpd epub mobi')
def('sheet', 'xls xlsx xlsm xlsb xlt ods csv tsv numbers')
def('slides', 'ppt pptx pptm pps ppsx odp key')
def('pdf', 'pdf xps oxps')
def('text', 'txt md markdown log ini cfg conf nfo rst tex srt vtt ass readme')
def('code', 'js mjs cjs ts tsx jsx py pyw cs c h cpp hpp cc java kt go rs rb php swift lua sh bash zsh ps1 psm1 bat cmd vbs html htm css scss sass less json jsonc json5 xml xaml yaml yml toml sql gd gdshader tscn tres glsl hlsl shader vue svelte dart r pl asm csproj sln vcxproj props targets reg gradle makefile cmake ipynb wasm')
def('archive', 'zip rar 7z tar gz tgz bz2 xz zst cab lz lzma jar apk')
def('audio', 'mp3 wav flac m4a aac ogg oga opus wma aiff aif mid midi alac')
def('video', 'mp4 mkv mov avi webm wmv m4v mpg mpeg flv 3gp ogv')
def('image', 'png jpg jpeg jfif gif webp bmp tif tiff heic heif avif svg ico raw cr2 cr3 nef arw dng orf psd xcf kra')
def('app', 'exe msi msix msixbundle appx appxbundle com scr')
def('torrent', 'torrent')
def('disk', 'iso img vhd vhdx vmdk dmg')
def('font', 'ttf otf woff woff2 fon')
def('link', 'lnk url appref-ms website')

/* each kind: its colours (light at the top, deep at the foot), its glyph (on a 24 grid, drawn in lines), and the glyph's ink */
const K = {
  doc: { a: '#6aa8ff', b: '#2a5fd6', g: 'M6 7.5h12M6 11.5h12M6 15.5h12M6 19.5h7.5', name: 'Document' },
  sheet: { a: '#47dc93', b: '#138a50', g: 'M4.5 6.5h15v13h-15zM4.5 11h15M4.5 15.3h15M10 6.5v13', name: 'Spreadsheet' },
  slides: { a: '#ffa25a', b: '#d9581a', g: 'M3.5 5.5h17v11h-17zM12 16.5v3.2M8.5 20h7M8 13.5V11M12 13.5V8.5M16 13.5v-3.5', name: 'Presentation' },
  pdf: { a: '#ff6f79', b: '#c8283c', g: 'M5.5 18.5c3.5-1.2 6.6-6.4 6.5-11.2-.05-2.3-2.2-2.3-2.2.1.1 4.6 4.3 9.6 8.6 10.6 2.2.5 2.4-1.3.2-1.7-4.3-.8-9.8 1-13.1 2.2z', name: 'PDF' },
  text: { a: '#c3cde0', b: '#6c7992', g: 'M6 7.5h12M6 11.5h8.5M6 15.5h12M6 19.5h6', name: 'Text' },
  code: { a: '#3b4662', b: '#171d2c', g: 'M9 7.5L4.5 12 9 16.5M15 7.5l4.5 4.5-4.5 4.5M13.4 5.5l-2.8 13', ink: '#7fe6ff', name: 'Code' },
  archive: { a: '#ffd35c', b: '#d6920d', g: 'M12 2.8v2.2M12 7v2.2M12 11.2v2.2M10.2 14.6h3.6v4a1.8 1.8 0 0 1-3.6 0z', ink: '#5b3700', name: 'Archive' },
  audio: { a: '#ff79bb', b: '#cf2f80', g: 'M9.5 17.5V6.2l9.5-2v11.3M9.5 17.5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0zM19 15.5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0z', name: 'Audio' },
  video: { a: '#c27bff', b: '#7a2fd6', g: 'M3.5 6h17v12h-17zM10 9.2v5.6l4.8-2.8z', name: 'Video' },
  image: { a: '#4fe3c4', b: '#0f9580', g: 'M3.5 5.5h17v13h-17zM3.5 15.5l5-4.8 4 3.8 3-2.8 5 4.6M15.8 8.4h.01', name: 'Picture' },
  app: { a: '#a3afc8', b: '#4b5670', g: 'M3.5 5.5h17v13h-17zM3.5 9.2h17M6 7.3h.01M8.3 7.3h.01M10.6 7.3h.01', name: 'App' },
  torrent: { a: '#b6e35a', b: '#5d9713', g: 'M6.5 4v7.5a5.5 5.5 0 0 0 11 0V4h-3.6v7.5a1.9 1.9 0 0 1-3.8 0V4zM6.5 7.6h3.6M13.9 7.6h3.6', ink: '#203a00', name: 'Torrent' },
  disk: { a: '#b5bfd3', b: '#56617a', g: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z', name: 'Disc image' },
  font: { a: '#ffa3b5', b: '#d4506c', g: 'M3.8 18.5L8.5 5.5l4.7 13M5.6 14h5.8M19.8 11.6v6.9M19.8 13.9a2.6 2.6 0 1 0 0 2.4', name: 'Font' },
  link: { a: '#9fd0ff', b: '#3b78c4', g: 'M9 15l6.5-6.5M10.2 8.5h5.3v5.3', name: 'Shortcut' },
  other: { a: '#aab3c5', b: '#596379', g: 'M7.5 12h.01M12 12h.01M16.5 12h.01', name: 'File' },
}
const extOf = it => { const n = String(it?.name ?? it?.path ?? ''), i = n.lastIndexOf('.'); return i > 0 && i > n.length - 12 ? n.slice(i + 1).toLowerCase() : '' }
/** which kind a file is: doc, sheet, slides, pdf, text, code, archive, audio, video, image, app, torrent, disk, font, link or other */
export const kindOf = it => it?.dir ? 'folder' : EXT[extOf(it)] ?? 'other'
export const kindColor = k => (K[k] ?? K.other).a
export const kindName = k => k === 'folder' ? 'Folder' : (K[k] ?? K.other).name
/* the kinds whose own pictures (a photo, a video's frame, a page, an album's cover) are worth asking Windows for, and the kinds where
   Windows' own icon says more than a drawing here would (an app's icon, a shortcut's, a kind this set does not know) */
const PICTURED = new Set(['image', 'video', 'pdf', 'doc', 'sheet', 'slides', 'audio', 'font'])
const ICONED = new Set(['app', 'link', 'other'])
export const wantsPic = it => !it?.dir && (PICTURED.has(kindOf(it)) || ICONED.has(kindOf(it)) || !!it?.drive)
export const takesIcon = it => !!(it?.drive || it?.device) || ICONED.has(kindOf(it))

/** the icons as class names, never a picture in each row's style: one rule per kind and size, and each kind's colours as --tc and --tb on
    [data-k]. They are plain CSS in fileswin.css (made by iconCss below, and a page check keeps the two the same): a style sheet changed while
    the page runs makes the whole desktop page work its styles out again, which is far too slow to do when Files opens or in a drag */
export function iconCss() {
  return '/* ---- file icons: made by filesart.js iconCss(); remake with: node tests/make-files-icons.mjs */\n' + Object.entries(K).map(([k, c]) => `[data-k="${k}"]{--tc:${c.a};--tb:${c.b}}\n.fw-ic.k-${k}:not(.pic){background-image:url("${drawPage(c, '', false)}")}\n.fw-ic.k-${k}.s:not(.pic){background-image:url("${drawPage(c, '', true)}")}`).join('\n') + `\n[data-k="folder"]{--tc:${FOLDERS.plain.a};--tb:${FOLDERS.plain.b}}\n/* ---- end of file icons */\n`
}

/** the class for a file's icon (small: rows of 24 px, a bigger glyph and no badge); badge(it): what its badge says */
export const fileIconClass = (it, small = false) => 'k-' + (it?.dir ? 'other' : kindOf(it)) + (small ? ' s' : '')
export const badgeOf = it => extOf(it).slice(0, 4).toUpperCase()

/* a file's icon: its page in its colours with a folded corner, a glass sheen, its glyph, and a badge with its extension. small: for rows
   of 24 px, with no words (too small to read) and a bigger glyph */
export function fileIcon(it, small = false) {
  const k = kindOf(it), e = extOf(it).slice(0, 4).toUpperCase()
  return kept('f|' + k + '|' + (small ? '' : e) + '|' + (small ? 's' : 'l'), () => drawPage(K[k] ?? K.other, small ? '' : e, small))
}
function drawPage(c, badge, small) {
  const ink = c.ink ?? '#fff', page = 'M15 3.5h23.5L53 18v38a4.5 4.5 0 0 1-4.5 4.5h-33.5A4.5 4.5 0 0 1 10.5 56V8A4.5 4.5 0 0 1 15 3.5z'
  const gs = small ? 1.2 : .92, gx = 32 - 12 * gs, gy = (small ? 35 : 29) - 12 * gs, bw = 9 + badge.length * 5.9
  return enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>
    <linearGradient id="p" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient>
    <linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".38" stop-color="#fff" stop-opacity=".06"/><stop offset=".39" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="d" x1="0" y1="0" x2="0" y2="1"><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient></defs>
    <path d="${page}" fill="url(#p)"/><path d="${page}" fill="url(#s)"/><path d="${page}" fill="url(#d)"/>
    <path d="M38.5 3.5V14a4 4 0 0 0 4 4H53z" fill="#fff" fill-opacity=".42"/><path d="M38.5 14a4 4 0 0 0 4 4H53" fill="none" stroke="#000" stroke-opacity=".12"/>
    <path d="${page}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width=".8"/><path d="M15 4.2h23.2" stroke="#fff" stroke-opacity=".75" stroke-width=".9" stroke-linecap="round"/>
    <g transform="translate(${gx.toFixed(2)} ${gy.toFixed(2)}) scale(${gs})" fill="none" stroke="${ink}" stroke-width="${small ? 2.1 : 1.9}" stroke-linecap="round" stroke-linejoin="round" opacity=".96"><path d="${c.g}"/></g>
    ${badge ? `<rect x="4" y="41" width="${bw.toFixed(1)}" height="13" rx="3.6" fill="${c.b}"/><rect x="4" y="41" width="${bw.toFixed(1)}" height="13" rx="3.6" fill="url(#s)"/><rect x="4.4" y="41.4" width="${(bw - .8).toFixed(1)}" height="12.2" rx="3.3" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".8"/>
    <text x="${(4 + bw / 2).toFixed(1)}" y="50.6" text-anchor="middle" font-family="Segoe UI Variable Text,Segoe UI,sans-serif" font-size="8.6" font-weight="700" letter-spacing=".35" fill="${c.ink && c.ink !== '#7fe6ff' ? c.ink : '#fff'}">${badge.replace(/[<&>"]/g, '')}</text>` : ''}</svg>`)
}

// ---- folders: frosted glass in a colour, with depth: the back with its tab, the papers inside, and a glass front over them (three
// layers, so the front can tip forward under the hand). Your own folders each have their colour and a glyph on the front.
const FOLDERS = {
  desktop: { a: '#7ab4ff', b: '#2859c9', g: 'M4 5.5h16v10.5H4zM9 19.5h6M12 16v3.5' },
  downloads: { a: '#5ff0bd', b: '#0f8f6c', g: 'M12 4.5v10M7.5 10.5l4.5 4.5 4.5-4.5M6 19h12' },
  documents: { a: '#8fa2ff', b: '#3d4fd6', g: 'M7 4.5h7l3.5 3.5v11.5H7zM9.5 11h5M9.5 14.5h5' },
  pictures: { a: '#ff9f73', b: '#d2492a', g: 'M4 6h16v12H4zM4 15.5l4.5-4.3 3.6 3.4 2.6-2.4L20 17M15.5 9h.01' },
  music: { a: '#ff85c4', b: '#c92f7d', g: 'M9.5 17.5V6.5l9-2v10.8M9.5 17.5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0zM18.5 15.3a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0z' },
  videos: { a: '#c592ff', b: '#7130d0', g: 'M4 6h16v12H4zM10.2 9.3v5.4l4.6-2.7z' },
  plain: { a: '#86b3ff', b: '#2a55b8', g: '' },
}
export const folderKind = it => { const n = String(it?.name ?? '').toLowerCase(); return FOLDERS[n] && it?.group !== 'recent' ? n : 'plain' }
export const folderColor = k => (FOLDERS[k] ?? FOLDERS.plain).a
/** the three layers of a folder as CSS custom properties: --fb (the back), --fp (the papers), --ff (the glass front, with its glyph) */
export function folderVars(kind = 'plain') {
  return kept('d|' + kind, () => { const c = FOLDERS[kind] ?? FOLDERS.plain; return `--fb:url("${folderBack(c)}");--fp:url("${folderPapers()}");--ff:url("${folderFront(c)}")` })
}
const folderBack = c => enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.a}"/><stop offset="1" stop-color="${c.b}"/></linearGradient></defs>
  <path d="M5 15.5A4.5 4.5 0 0 1 9.5 11h12.4a4.5 4.5 0 0 1 3.5 1.7l2.5 3.1h26.6a4.5 4.5 0 0 1 4.5 4.5V48a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z" fill="url(#b)"/>
  <path d="M5 15.5A4.5 4.5 0 0 1 9.5 11h12.4a4.5 4.5 0 0 1 3.5 1.7l2.5 3.1h26.6a4.5 4.5 0 0 1 4.5 4.5V48a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z" fill="#000" fill-opacity=".18"/>
  <path d="M9.5 11.7h12.4a3.8 3.8 0 0 1 2.9 1.4l2.6 3.3h26.5" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".9" stroke-linecap="round"/></svg>`)
const folderPapers = () => enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="11" y="18.5" width="41" height="22" rx="2.2" fill="#dfe7f7" fill-opacity=".55"/><rect x="13.5" y="15.5" width="38" height="22" rx="2.2" fill="#f6f8ff" fill-opacity=".92"/><path d="M18 20.5h18M18 24h24" stroke="#8d9bb8" stroke-opacity=".55" stroke-width="1.2" stroke-linecap="round"/></svg>`)
const folderFront = c => enc(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>
  <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.a}" stop-opacity=".78"/><stop offset=".55" stop-color="${c.a}" stop-opacity=".62"/><stop offset="1" stop-color="${c.b}" stop-opacity=".92"/></linearGradient>
  <linearGradient id="s" x1="0" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".42" stop-color="#fff" stop-opacity=".04"/><stop offset=".43" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
  <path d="M4 27A4.5 4.5 0 0 1 8.5 22.5h47A4.5 4.5 0 0 1 60 27v21a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="url(#f)"/><path d="M4 27A4.5 4.5 0 0 1 8.5 22.5h47A4.5 4.5 0 0 1 60 27v21a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="url(#s)"/>
  <path d="M8.5 23.1h47a3.9 3.9 0 0 1 3.9 3.9" fill="none" stroke="#fff" stroke-opacity=".95" stroke-width="1" stroke-linecap="round"/><path d="M4.6 28v19.5" stroke="#fff" stroke-opacity=".3" stroke-width=".8" stroke-linecap="round"/><path d="M10 52.4h44" stroke="#000" stroke-opacity=".25" stroke-width=".9" stroke-linecap="round"/>
  ${c.g ? `<g transform="translate(23 29) scale(.75)" fill="none" stroke="#fff" stroke-opacity=".92" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${c.g}"/></g>` : ''}</svg>`)

// ---- the marble: twisted ribbons of colour inside the glass, the way they sit inside a cat's-eye marble. Its painter now lives with every
// other panel's motif in glassart.js (the same code, unchanged), so Files and the rest share one set of rules.
export { marbleHues, paintMarble, swirl } from './glassart.js'
