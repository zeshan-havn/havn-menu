// The creator app receives a projection of the *published* OS catalog. No
// other fields from the directory, menu or acquisition release cross over.
// Called by the existing weekly publisher after its immutable release is built.
import { readFileSync, existsSync, writeFileSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const os = 'https://havnclub.com/api/public/cities'
const menu = 'https://menu.havnclub.com'
const safeSlug = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(value)
const safeImage = /^\/assets\/releases\/sha256-[a-f0-9]{64}\/[a-z0-9_-]+\.(jpg|jpeg|webp|png)$/

export async function directory(fetchPublic) {
  async function load(url) {
    const response = await fetchPublic(url, {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(2500),
    })
    if (!response.ok) throw new Error('Public menu unavailable')
    return response.json()
  }
  const { cities } = await load(os)
  const slugs = new Set(
    cities.filter((c) => c.open === true && c.creatorOpen === true && safeSlug(c.slug)).map((c) => c.slug),
  )
  return Promise.all(
    [...slugs].sort().map(async (slug) => {
      try {
        return { slug, status: await load(os + '/' + slug + '/menu-status') }
      } catch {
        return { slug, status: null }
      }
    }),
  )
}

// The one historic holiday catalog in menu.js pins old photos in a different
// week. Read only its literal, bounded meal rows. Never execute the site bundle.
export function override(source, week) {
  const marker =
    /var phoenixHolidayMenu = window\.HAVN_MENU_CITY === "([a-z0-9-]+)" && DELIVERY_WEEK === "(\d{4}-\d\d-\d\d)";\s*if \(phoenixHolidayMenu\) \{\s*DELIVERY_WEEK = "(\d{4}-\d\d-\d\d)";\s*SECTIONS = \[([\s\S]*?)\n    \];/.exec(
      source,
    )
  if (!marker || week !== marker[2]) return null
  const catalog = [
    ...marker[4].matchAll(/id: "([a-z0-9_-]+)", name: "([^"\r\n]+)",[^\n]*? img: "([^"\r\n]+)"/g),
  ].map(([, id, name, url]) => ({ id, name, type: 'meal', image: { url } }))
  return { slug: marker[1], week: marker[3], catalog }
}

export function manifests(entries, release, source, exists) {
  const sharedWeek = /^delivery-(\d{4}-\d\d-\d\d)$/.exec(release.menu.id)?.[1]
  if (!sharedWeek || !source.includes('var DELIVERY_WEEK = "' + sharedWeek + '";')) return []
  const special = override(source, sharedWeek)
  const cities = []
  for (const { slug, status } of entries) {
    if (
      !safeSlug(slug) ||
      status?.open !== true ||
      status.closedReason !== null ||
      !status.menuId ||
      !Array.isArray(status.items)
    )
      continue
    const catalog = special?.slug === slug ? special : { week: sharedWeek, catalog: release.menu.catalog }
    if (catalog.week !== status.catalogWeek) continue
    const meals = []
    for (const item of status.items) {
      if (
        item.category !== 'meal' ||
        item.available !== true ||
        typeof item.name !== 'string' ||
        !item.name.trim()
      )
        continue
      const local = catalog.catalog.filter(
        (row) => row.type === 'meal' && row.id === item.slot && row.name === item.name,
      )
      if (local.length !== 1 || meals.some((meal) => meal.name === item.name)) continue
      const url = local[0].image?.url
      if (!safeImage.test(url) || !exists(url)) continue
      meals.push({ id: item.slot, type: 'meal', name: item.name, image: { url } })
    }
    if (meals.length) cities.push({ slug, menu: {id: 'delivery-' + catalog.week, catalog: meals} })
  }
  return cities
}

export function preview(entries, release, source, exists) {
  return { cities: manifests(entries, release, source, exists).map((entry) => ({
    slug: entry.slug,
    meals: entry.menu.catalog.map((row) => ({ name: row.name, picture: menu + row.image.url })),
  })) }
}

export function build(entries) {
  return preview(
    entries,
    JSON.parse(readFileSync(join(root, 'acquisition-manifest.json'), 'utf8')),
    readFileSync(join(root, 'menu.js'), 'utf8'),
    (image) => existsSync(join(root, image)),
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let entries
  if (process.argv[2] === '--from-os') {
    // A public snapshot outage must not block ordinary customer publication
    // or leave last week's preview in place. The app uses its no-picture state.
    try {
      entries = await directory(fetch)
    } catch {
      entries = []
      console.warn('No creator previews: directory unavailable.')
    }
  } else if (process.argv[2] === '--snapshot' && process.argv[3]) {
    entries = JSON.parse(readFileSync(process.argv[3], 'utf8'))
  } else throw new Error('Use --snapshot <local-status-file> or --from-os during weekly publication.')
  const artifact = build(entries)
  const target = join(root, 'creator-preview.json')
  writeFileSync(target + '.tmp', JSON.stringify(artifact) + '\n')
  renameSync(target + '.tmp', target)
  console.log(
    'Creator preview: ' +
      artifact.cities.length +
      ' cities, ' +
      artifact.cities.reduce((n, c) => n + c.meals.length, 0) +
      ' meals.',
  )
}
