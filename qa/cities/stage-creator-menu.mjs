// Build a deployment overlay in a NEW directory from a public city snapshot.
// This never writes the menu source root, modifies the live redirect table,
// contacts the API, changes a city setting or publishes a menu.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname, resolve, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { manifests } from './creator-preview.mjs'
import { storeReview } from './store-review.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const text = (p) => readFileSync(join(root, p), 'utf8')
const reserved = /^(?:dc|sd|c|review|api|via|in|db|sms|ws|welcome|assets|qa|cities|index|menu|published|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\d{1,2})$/
export function compose(entries, migratedAliases = {}) {
  const table = text('_redirects')
  const anchor = '# City aliases.'
  if (table.split(anchor).length !== 2) throw new Error('Review menu route order before staging.')
  const existing = table.split('\n').filter(line => line.startsWith('/')).map(line => line.split(/\s+/))
  const routes = ['/review/ /published/review.html 200', '/review /published/review.html 200']
  const headers = ['/review', '/review/', '/published/review.html'].map(path =>
    path + '\n  Cache-Control: private, no-store\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex, nofollow')

  const seen = new Set()
  for (const { slug } of entries) {
    if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug) || reserved.test(slug) || seen.has(slug))
      throw new Error('Unsafe, duplicate or reserved city route.')
    seen.add(slug)
    const base = '/' + slug
    const prior = existing.find(([path]) => path === base)
    const legacy = prior && prior[1] === '/cities.html' && prior[2] === '200'
    // A private pass is a fragment and is invisible to the redirect server.
    // Never let a new city quietly capture an existing market alias, or
    // forward the pass to an unrelated public menu via that alias.
    if (prior && !legacy && !(prior[2] === '302' &&
        Object.hasOwn(migratedAliases, slug) && migratedAliases[slug] === prior[1]))
      throw new Error('Menu path already in use: ' + base)
    const asset = base + '/acquisition-manifest.json'
    routes.push(asset + ' /published/' + slug + '.json 200')
    headers.push(asset + '\n  Cache-Control: public,max-age=0,must-revalidate\n  Access-Control-Allow-Origin: *\n  Content-Type: application/json; charset=UTF-8')
    // The browser accepts both forms. Match them explicitly even when an
    // intermediary does not normalize a final slash before testing rules.
    for (const suffix of ['', '/', '/welcome/follower', '/welcome/follower/']) {
      headers.push(base + suffix + '\n  Cache-Control: private, no-store\n  Referrer-Policy: no-referrer')
    }
    if (!legacy) {
      const paths = prior ? ['', '/', '/welcome/follower', '/welcome/follower/']
        : ['', '/', '/welcome', '/welcome/*', '/sms', '/sms/*']
      for (const suffix of paths) {
        routes.push(base + suffix + ' /cities.html 200')
      }
    }
  }
  const published = manifests(entries, JSON.parse(text('acquisition-manifest.json')), text('menu.js'),
    (path) => existsSync(join(root, path)))
  const files = new Map()
  files.set('published/review.html', storeReview())
  for (const {slug} of entries) {
    const row = published.find((entry) => entry.slug === slug)
    // A missing, closed or mismatched catalog cannot leak an older photograph.
    files.set('published/' + slug + '.json', JSON.stringify({menu: row?.menu ?? null}) + '\n')
  }
  files.set('_redirects', table.replace(anchor, routes.join('\n') + '\n' + anchor))
  files.set('_headers', text('_headers') + '\n' + headers.join('\n\n') + '\n')
  return files
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , snapshot, destination] = process.argv
  if (!snapshot || !destination) throw new Error('Supply a public [{slug,status}] JSON snapshot and a new output directory.')
  const target = resolve(destination)
  if (!relative(root, target).startsWith('..' + sep)) throw new Error('Output must be outside the menu repository.')
  const files = compose(JSON.parse(readFileSync(snapshot, 'utf8')))
  mkdirSync(target)
  mkdirSync(join(target, 'published'))
  for (const [name, body] of files) writeFileSync(join(target, name), body, {flag:'wx'})
  console.log('Created a private routing overlay for ' + (files.size - 3) + ' cities. No site was published.')
}
