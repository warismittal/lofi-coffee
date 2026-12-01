// Getting the words out of a document, entirely in the browser:
//   .txt .md       — read as text
//   .html .htm     — parsed, scripts/styles dropped, block elements become paragraphs
//   .docx          — it's a zip: we read the central directory, inflate word/document.xml
//                    with the browser's own DecompressionStream, and walk <w:p>/<w:t>
//   .pdf           — pdf.js, loaded on demand from cdnjs, text rebuilt line by line
// The backend (api/engine/reader.py) can do the same for docx/txt/html and, with pypdf, pdf.

export interface DocText { title: string; text: string; kind: string; pages?: number }

const ext = (name: string) => (name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '')
const titleOf = (name: string) => name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim() || 'untitled'

export const ACCEPT = '.txt,.md,.markdown,.html,.htm,.docx,.pdf,text/plain,text/markdown,text/html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export async function extractText(file: File): Promise<DocText> {
  const e = ext(file.name)
  const title = titleOf(file.name)
  if (e === 'docx') return { title, text: await docxText(await file.arrayBuffer()), kind: 'docx' }
  if (e === 'pdf') { const r = await pdfText(await file.arrayBuffer()); return { title, text: r.text, kind: 'pdf', pages: r.pages } }
  if (e === 'html' || e === 'htm') return { title, text: htmlText(await file.text()), kind: 'html' }
  if (e === 'doc' || e === 'pages' || e === 'odt' || e === 'rtf') throw new Error(`.${e} files can't be read here — save it as .docx, .pdf or .txt first`)
  return { title, text: decodeText(new Uint8Array(await file.arrayBuffer())), kind: e || 'txt' }
}

/** Text files in the wild: UTF-8, UTF-16 (Windows Notepad), or old Windows-1252. */
export function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2))
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2))
  const utf8 = new TextDecoder('utf-8').decode(b)
  const bad = (utf8.match(/\uFFFD/g) || []).length
  return bad > Math.max(2, utf8.length * 0.002) ? new TextDecoder('windows-1252').decode(b) : utf8.replace(/^\uFEFF/, '')
}

// ----------------------------------------------------------------- html --
export function htmlText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script,style,noscript,nav,footer,header,aside').forEach((n) => n.remove())
  const out: string[] = []
  const walk = (n: Node) => {
    if (n.nodeType === 3) { out.push(n.textContent || ''); return }
    if (n.nodeType !== 1) return
    const tag = (n as Element).tagName
    const block = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|SECTION|ARTICLE|TR|PRE)$/.test(tag)
    if (tag === 'BR') out.push('\n')
    if (block) out.push('\n\n')
    n.childNodes.forEach(walk)
    if (block) out.push('\n\n')
  }
  walk(doc.body)
  return out.join('').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*/g, '\n\n').trim()
}

// ----------------------------------------------------------------- docx --
/** Minimal zip reader: find one entry by name and return its bytes. */
async function unzipEntry(buf: ArrayBuffer, wanted: string): Promise<Uint8Array | null> {
  const dv = new DataView(buf)
  const u8 = new Uint8Array(buf)
  let eocd = -1
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('this .docx looks damaged (no zip directory)')
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  const dec = new TextDecoder()
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break
    const method = dv.getUint16(p + 10, true)
    const csize = dv.getUint32(p + 20, true)
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true)
    const local = dv.getUint32(p + 42, true)
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen))
    if (name === wanted) {
      const ln = dv.getUint16(local + 26, true), lx = dv.getUint16(local + 28, true)
      const data = u8.subarray(local + 30 + ln + lx, local + 30 + ln + lx + csize)
      if (method === 0) return data
      if (method !== 8) throw new Error('unsupported compression in this .docx')
      if (typeof DecompressionStream === 'undefined') throw new Error('this browser can’t unzip .docx files — try a .txt or .pdf')
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return new Uint8Array(await new Response(stream).arrayBuffer())
    }
    p += 46 + nlen + xlen + clen
  }
  return null
}

export async function docxText(buf: ArrayBuffer): Promise<string> {
  const xml = await unzipEntry(buf, 'word/document.xml')
  if (!xml) throw new Error('no document text found in this .docx')
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml')
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const paras: string[] = []
  for (const p of Array.from(doc.getElementsByTagNameNS(W, 'p'))) {
    let t = ''
    const walk = (n: Element) => {
      for (const c of Array.from(n.children)) {
        if (c.namespaceURI === W && c.localName === 't') t += c.textContent || ''
        else if (c.namespaceURI === W && c.localName === 'tab') t += ' '
        else if (c.namespaceURI === W && (c.localName === 'br' || c.localName === 'cr')) t += '\n'
        else walk(c)
      }
    }
    walk(p)
    paras.push(t.trim())
  }
  return paras.filter(Boolean).join('\n\n')
}

// ------------------------------------------------------------------ pdf --
// pdf.js is bundled (no CDN), and runs on the main thread through its "fake worker",
// so it works offline, inside sandboxed pages and with strict content policies.
interface PdfItem { str?: string; transform?: number[]; hasEOL?: boolean }
interface PdfJs {
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; useSystemFonts?: boolean; disableFontFace?: boolean }): {
    promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: PdfItem[] }> }>; destroy?: () => Promise<void> }>
  }
}
let pdfLib: Promise<PdfJs> | null = null
function pdfjs(): Promise<PdfJs> {
  pdfLib ||= (async () => {
    const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
    ;(globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker
    return (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJs
  })()
  return pdfLib
}

export async function pdfText(buf: ArrayBuffer): Promise<{ text: string; pages: number }> {
  const lib = await pdfjs()
  let doc
  try {
    doc = await lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true }).promise
  } catch (e) {
    const msg = String((e as Error)?.message || e)
    throw new Error(/password/i.test(msg) ? 'this pdf is password-protected — remove the password and try again' : 'that pdf couldn’t be opened — it may be damaged')
  }
  const pages: string[] = []
  for (let n = 1; n <= Math.min(doc.numPages, 400); n++) {
    const { items } = await (await doc.getPage(n)).getTextContent()
    let out = '', lastY: number | null = null, lastH = 12
    for (const it of items) {
      if (typeof it.str !== 'string' || !it.transform) continue
      const y = it.transform[5], h = Math.abs(it.transform[3]) || lastH
      if (lastY != null && it.str) {
        const gap = lastY - y
        if (gap > h * 1.7) out = out.trimEnd() + '\n\n'                    // paragraph break
        else if (gap > h * 0.5) out = /-$/.test(out) ? out.slice(0, -1) : out.trimEnd() + ' ' // same paragraph, next line
      }
      out += it.str
      if (it.hasEOL) out += ' '
      if (it.str) { lastY = y; lastH = h }
    }
    pages.push(out.trim())
  }
  try { await doc.destroy?.() } catch { /* noop */ }
  // drop running headers/footers that repeat on most pages (page numbers, titles)
  const text = pages.join('\n\n').split('\n\n').filter((p) => !/^\s*(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?\s*$/i.test(p)).join('\n\n')
  return { text: text.replace(/[ \t]+/g, ' '), pages: doc.numPages }
}
