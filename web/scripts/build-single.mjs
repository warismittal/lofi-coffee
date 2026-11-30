// Bundle the whole app (JS + CSS + JSON + logo) into ONE offline HTML file: dist-single/lofi-coffee.html
// Usage: node scripts/build-single.mjs [--out path] [--node-modules path]
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const out = resolve(arg('--out', resolve(root, 'dist-single/lofi-coffee.html')))
const nodePaths = arg('--node-modules', '') ? [arg('--node-modules')] : []

const res = await build({
  entryPoints: [resolve(root, 'src/main.tsx')], bundle: true, minify: true, format: 'iife', target: 'es2022',
  jsx: 'automatic', write: false, outdir: 'out', loader: { '.json': 'json' }, nodePaths,
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' }, legalComments: 'none',
})
const js = res.outputFiles.find((f) => f.path.endsWith('.js')).text
const css = res.outputFiles.find((f) => f.path.endsWith('.css'))?.text || ''
const logo = (name) => `data:image/png;base64,${readFileSync(resolve(root, 'public', name)).toString('base64')}`
const inline = (text) => text.replace(/\.\/(logo-192|mark-256|favicon)\.png/g, (_, n) => logo(`${n}.png`))
const html = `<title>Lofi Coffee</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="icon" href="${logo('favicon.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Figtree:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&family=Caveat:wght@500;700&display=swap" rel="stylesheet">
<style>${inline(css)}</style>
<div id="root"></div>
<script>${inline(js)}</script>`
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, html)
console.log(`wrote ${out} (${(html.length / 1024).toFixed(0)} KB)`)
