import assert from 'node:assert/strict'
import test from 'node:test'
import { directory, preview, build } from './creator-preview.mjs'
import { readFileSync } from 'node:fs'

const release = JSON.parse(readFileSync(new URL('../../acquisition-manifest.json', import.meta.url), 'utf8'))
const sample = release.menu.catalog.find((row) => row.type === 'meal' && row.image?.url)
const meal = {
  name: sample.name,
  slot: sample.id,
  category: 'meal',
  available: true,
  unitCents: 1200,
  private: 'must never pass',
}
const status = {
  open: true,
  closedReason: null,
  menuId: 'test',
  catalogWeek: release.menu.id.slice(9),
  items: [meal],
}

test('13 synthetic city menus, only available exact meals and immutable public pictures', async () => {
  const rows = Array.from({ length: 13 }, (_, n) => ({ slug: 'city-' + n, open: true, creatorOpen: true }))
  const calls = []
  const entries = await directory(async (url, options) => {
    calls.push(url)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    if (!url.endsWith('/menu-status'))
      return Response.json({
        cities: [
          ...rows,
          { slug: 'closed', open: false, creatorOpen: true },
          { slug: 'off', open: true, creatorOpen: false },
          { slug: '../escape', open: true, creatorOpen: true },
        ],
      })
    return Response.json({
      ...status,
      items: [
        meal,
        { ...meal, available: false },
        { ...meal, category: 'side' },
        { ...meal, name: 'Another product' },
      ],
    })
  })
  assert.equal(calls.length, 14)
  assert.equal(entries.length, 13)
  const result = build(entries)
  assert.deepEqual(
    result.cities,
    entries.map(({ slug }) => ({
      slug,
      meals: [{ name: meal.name, picture: 'https://menu.havnclub.com' + sample.image.url }],
    })),
  )
})
test('An outage, unavailable item, changed week, wrong name or slot, or non-meal cannot show a picture', () => {
  const variants = [
    null,
    { ...status, open: false },
    { ...status, closedReason: 'full' },
    { ...status, catalogWeek: '2001-01-01' },
    ...[
      { available: false },
      { available: null },
      { name: 'different' },
      { slot: 'wrong' },
      { category: 'side' },
    ].map((change) => ({ ...status, items: [{ ...meal, ...change }] })),
  ]
  assert.deepEqual(build(variants.map((status, i) => ({ slug: 'city-' + i, status }))), { cities: [] })
})
test('Reject external or missing photos and do not run the menu bundle', () => {
  const source = 'var DELIVERY_WEEK = "' + status.catalogWeek + '"; throw new Error("not executable");'
  const entries = [{ slug: 'one', status }]
  for (const url of [
    'https://example.test/assets/photo.jpg',
    '/assets/current/special.jpg',
    '/assets/releases/../profile.jpg',
  ]) {
    const bad = { menu: { id: release.menu.id, catalog: [{ ...sample, image: { url } }] } }
    assert.deepEqual(
      preview(entries, bad, source, () => true),
      { cities: [] },
    )
  }
  assert.deepEqual(
    preview(entries, release, source, () => false),
    { cities: [] },
  )
})
test('Only the holiday city gets its pinned week and photo', () => {
  const source = readFileSync(new URL('../../menu.js', import.meta.url), 'utf8')
  const old = {
    ...status,
    catalogWeek: '2026-12-27',
    items: [{ ...meal, name: 'Birria Beef Bowl', slot: 'cheat' }],
  }
  const result = preview(
    [
      { slug: 'phoenix', status: old },
      { slug: 'other', status: old },
    ],
    { menu: { id: 'delivery-2026-12-20', catalog: [] } },
    source,
    () => true,
  )
  if (source.includes('var DELIVERY_WEEK = "2026-12-20";')) {
    assert.equal(result.cities.length, 1)
    assert.equal(result.cities[0].slug, 'phoenix')
    assert.match(result.cities[0].meals[0].picture, /\/assets\/releases\/sha256-7f65.+\/cheat.jpg$/)
  } else assert.deepEqual(result, { cities: [] })
})
