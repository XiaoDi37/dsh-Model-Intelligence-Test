// Isolated SVG renderer. Only fixed WASM and bundled font bytes are read from disk; never user paths or resources.
import { parentPort, workerData } from 'node:worker_threads'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { capWasmMemory } from './visual-scoring.js'

const MAX_BYTES = 1024 * 1024, MAX_SIDE = 8192, MAX_PIXELS = 16777216, OUTPUT = 768
function fail(message) { throw new Error(message) }
function inspect(source) {
  if (typeof source !== 'string' || Buffer.byteLength(source) > MAX_BYTES || !source.trim()) fail('SVG 为空或超过 1 MiB')
  if (/<!DOCTYPE|<!ENTITY/i.test(source) || /<\?(?!xml(?:\s|\?))/i.test(source)) fail('SVG 不允许 DTD、实体或处理指令')
  const errors = []
  const doc = new DOMParser({ onError(level, message) { if (level !== 'warning') errors.push(message) } }).parseFromString(source, 'image/svg+xml')
  if (errors.length || !doc?.documentElement || doc.documentElement.localName !== 'svg' || doc.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg') fail('SVG XML 无效或缺少 SVG 命名空间')
  for (let n = doc.firstChild; n; n = n.nextSibling) if (n !== doc.documentElement && n.nodeType !== 7 && n.nodeType !== 8 && !(n.nodeType === 3 && !n.nodeValue.trim())) fail('SVG 必须只有一个根元素')
  const unsafe = value => /(?:javascript|vbscript|file|https?|ftp|data):|@import|@font-face|expression\s*\(|-moz-binding|behavior\s*:|[\\\u0000-\u0008\u000b\u000c\u000e-\u001f]/i.test(value) || /url\s*\(\s*(?!["']?#[A-Za-z_][\w:.-]*["']?\s*\))/i.test(value)
  let count = 0
  function walk(node, depth = 0) {
    if (++count > 20000 || depth > 100) fail('SVG 结构过于复杂')
    if (node.nodeType === 7 || node.nodeType === 10 || node.nodeType === 5) fail('SVG 不允许处理指令或实体')
    if (node.nodeType === 1) {
      if (node.namespaceURI !== 'http://www.w3.org/2000/svg' || /^(?:script|foreignObject|image|feImage|iframe|object|embed|audio|video|font|font-face)$/i.test(node.localName)) fail('SVG 含不允许的活动元素、图片或外部字体')
      if (node.attributes.length > 100) fail('SVG 属性过多')
      for (let i = 0; i < node.attributes.length; i++) {
        const a = node.attributes[i], name = a.localName || a.name, value = a.value
        if (a.name === 'xmlns' || a.prefix === 'xmlns') { if (!['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink'].includes(value)) fail('SVG 命名空间无效'); continue }
        if (/^on/i.test(name) || (a.namespaceURI && a.namespaceURI !== 'http://www.w3.org/1999/xlink') || name === 'base') fail('SVG 不允许活动属性或外部资源')
        if (name === 'href' && !/^#[A-Za-z_][\w:.-]*$/.test(value)) fail('SVG 只能引用内部元素')
        if (unsafe(value)) fail('SVG 不允许外部资源、CSS 导入或活动内容')
      }
      if (node.localName === 'style' && unsafe(node.textContent)) fail('SVG 样式包含不允许的资源或活动内容')
      if (['text', 'tspan', 'textPath'].includes(node.localName)) {
        node.setAttribute('font-family', 'Noto Sans CJK SC')
        node.setAttribute('style', (node.getAttribute('style') || '') + ';font-family: Noto Sans CJK SC !important')
      }
    }
    for (let n = node.firstChild; n; n = n.nextSibling) walk(n, depth + 1)
  }
  walk(doc.documentElement)
  return new XMLSerializer().serializeToString(doc)
}
try {
  const source = inspect(workerData.svg)
  let wasm
  try { wasm = await readFile(new URL('./resvg.wasm', import.meta.url)) }
  catch (e) { if (e.code !== 'ENOENT') throw e; wasm = await readFile(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')) }
  await initWasm(capWasmMemory(wasm))
  let font
  if (/<(?:[A-Za-z_][\w.-]*:)?text(?:\s|>)/i.test(source)) {
    try { font = await readFile(new URL('./visual-font.otf', import.meta.url)) }
    catch (e) { if (e.code !== 'ENOENT') throw e; try { font = await readFile(new URL('./assets/visual-font.otf', import.meta.url)) } catch { fail('此 SVG 含文字，但本地固定字体缺失，无法可靠评分') } }
  }
  const fonts = font ? { fontBuffers: [font], defaultFontFamily: 'Noto Sans CJK SC', sansSerifFamily: 'Noto Sans CJK SC', serifFamily: 'Noto Sans CJK SC', monospaceFamily: 'Noto Sans CJK SC' } : { loadSystemFonts: false }
  let tree, image
  try {
    tree = new Resvg(source, { font: fonts, dpi: 96 })
    const width = tree.width, height = tree.height
    if (![width, height].every(v => Number.isFinite(v) && v > 0 && v <= MAX_SIDE) || width * height > MAX_PIXELS) fail('SVG 画布尺寸超过安全限制')
    tree.free(); tree = null; tree = new Resvg(source, { font: fonts, dpi: 96, fitTo: { mode: 'zoom', value: Math.min(1, OUTPUT / Math.max(width, height)) } })
    image = tree.render()
    if (image.width > OUTPUT || image.height > OUTPUT || image.width < 1 || image.height < 1) fail('SVG 输出尺寸无效')
    const png = image.asPng()
    if (!png.length || png.length > 4 * 1024 * 1024) fail('SVG 输出过大')
    parentPort.postMessage({ ok: true, png: Buffer.from(png).toString('base64'), width: image.width, height: image.height })
  } finally { image?.free(); tree?.free() }
} catch (e) { parentPort.postMessage({ ok: false, error: String(e?.message || 'SVG 渲染失败').slice(0, 180) }) }
