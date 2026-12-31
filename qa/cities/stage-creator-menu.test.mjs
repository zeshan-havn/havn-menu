import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compose } from './stage-creator-menu.mjs'
import { entries, labMigrations } from './creator-server.mjs'

// Use a literal first-match router. The local hosting emulator normalizes
// trailing slashes, but a downstream cache or the fixture may not.
const firstMatch = table => {
  const routes = table.split('\n').filter(line=>line.startsWith('/')).map(line=>line.split(/\s+/))
  return path => routes.find(([pattern]) => {
    const regex=pattern.replaceAll('.','\\.').replace(/:[a-z]+/g,'[^/]+').replaceAll('*','.*')
    return new RegExp('^'+regex+'$').test(path)
  })
}
const privateHeader = (headers, path) => {
  const blocks=headers.split(/\n\n+/).filter(block=>block.startsWith(path+'\n'))
  assert.equal(blocks.length,1,path)
  assert.match(blocks[0],/^  Cache-Control: private, no-store$/m,path)
  assert.match(blocks[0],/^  Referrer-Policy: no-referrer$/m,path)
}

test('All city and follower paths with and without a slash resolve before weekly fallback',()=>{
  const files=compose(entries, labMigrations)
  const route=firstMatch(files.get('_redirects'))
  for(const {slug} of entries){
    const base='/'+slug
    for(const suffix of ['', '/', '/welcome/follower','/welcome/follower/']){
      const path=base+suffix
      const [pattern,target,status]=route(path)
      assert.ok(pattern.startsWith(base),path+' reached '+pattern)
      assert.deepEqual([target,status],['/cities.html','200'],path)
    }
    const asset=base+'/acquisition-manifest.json'
    assert.deepEqual(route(asset),[asset,'/published/'+slug+'.json','200'])
  }
  const ordinary=firstMatch(readFileSync(new URL('../../_redirects',import.meta.url),'utf8'))
  for(const path of ['/sd','/dc/','/sd/oct19/','/phoenix/nov01/','/may10/welcome/quiz',
    '/may10/dc/sms','/may10/miami','/unknown/','/unknown/welcome/follower/','/review/extra']){
    assert.deepEqual(route(path),ordinary(path),path)
  }
})

test('All city and follower pages have exact private no-referrer rules for both slash forms',()=>{
  const headers=compose(entries, labMigrations).get('_headers')
  for (const {slug} of entries) {
    for(const suffix of ['', '/', '/welcome/follower','/welcome/follower/']){
      privateHeader(headers,'/'+slug+suffix)
    }
    assert.ok(headers.includes('/'+slug+'/acquisition-manifest.json\n  Cache-Control: public,max-age=0,must-revalidate'))
  }
})

test('Only settings-derived public menus are inserted before weekly fallbacks',()=>{
  const files=compose(entries, labMigrations)
  const rules=files.get('_redirects')
  const existing=readFileSync(new URL('../../_redirects',import.meta.url),'utf8').split('\n').filter(Boolean)
  assert.equal(entries.length,13)
  for (const row of existing) assert.ok(rules.split('\n').includes(row))
  for (const {slug} of entries) {
    const base='/'+slug
    const manifest=base+'/acquisition-manifest.json /published/'+slug+'.json 200'
    assert.ok(rules.indexOf(manifest)>=0 && rules.indexOf(manifest)<rules.indexOf(base+' '))
    assert.ok(rules.indexOf(base+' ')<rules.indexOf('/:week/welcome/*'))
    assert.ok(files.get('_headers').includes(base+'/welcome/follower\n  Cache-Control: private, no-store'))
  }
  for(const slug of ['dc','sd','c','review','ws','sms','may1','../escape','a?x','bad/sub','A','api','assets']){
    assert.throws(()=>compose([{slug,status:null}]))
  }
  assert.throws(()=>compose([entries[0],entries[0]]))
})
test('Immutable matching acquisition image discovery excludes prices, identity, wrong city, date and unavailable items',()=>{
  const files=compose(entries, labMigrations)
  for (const row of entries) {
    const result=JSON.parse(files.get('published/'+row.slug+'.json'))
    assert.equal(result.menu.id,'delivery-'+row.status.catalogWeek)
    assert.equal(result.menu.catalog.length,row.status.items.filter(i=>i.category==='meal').length)
    for(const dish of result.menu.catalog){
      const published=row.status.items.find(item=>item.slot===dish.id)
      assert.equal(dish.name,published.name)
      assert.equal(dish.type,'meal')
      assert.deepEqual(Object.keys(dish),['id','type','name','image'])
      assert.match(dish.image.url,/^\/assets\/releases\/sha256-[a-f0-9]{64}\/[a-z0-9_-]+\.jpg$/)
      assert.deepEqual(Object.keys(dish.image),['url'])
    }
  }
  const changed=structuredClone(entries)
  changed[0].status.items[0].available=false
  changed[1].status.items[0].name='Not a published dish'
  changed[2].status.catalogWeek='2001-01-01'
  changed[3].status=null
  const result=compose(changed, labMigrations)
  for(const i of [0,1]) assert.equal(JSON.parse(result.get('published/'+changed[i].slug+'.json')).menu.catalog.some(d=>d.id===changed[i].status.items[0].slot),false)
  for(const i of [2,3]) assert.equal(JSON.parse(result.get('published/'+changed[i].slug+'.json')).menu,null)
})
test('Review routes stay exact and independent of all real city, ordering, attribution and payment scripts',()=>{
  const files=compose([])
  const html=files.get('published/review.html')
  const routes=files.get('_redirects').split('\n').filter(row=>row.startsWith('/')).join('\n')
  assert.ok(routes.includes('/review/ /published/review.html 200'))
  assert.ok(routes.indexOf('/review/ /published/review.html 200')<routes.indexOf('/:week/*'))
  assert.ok(routes.includes('/review /published/review.html 200'))
  assert.ok(!routes.includes('/review/*'))
  for(const path of ['/review','/review/']){
    assert.deepEqual(firstMatch(routes)(path),[path,'/published/review.html','200'])
    privateHeader(files.get('_headers'),path)
  }
  privateHeader(files.get('_headers'),'/published/review.html')
  assert.match(html,/history\.replaceState/)
  assert.ok(html.indexOf('history.replaceState')<html.indexOf('rel="stylesheet"'))
  assert.match(html,/connect-src 'none'/)
  assert.match(html,/https:\/\/havnclub\.com\/app/)
  assert.doesNotMatch(html,/src="[^"]*\.js|\bsms:|fetch\(|sendBeacon|api\/public|\b(?:local|session)Storage|<form/i)
  assert.equal((html.match(/<article class="m-card">/g)||[]).length,5)
})

test('M-REF-149 • city and reviewer fonts inherit no-referrer from a local stylesheet',()=>{
  const files=compose(entries, labMigrations)
  const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8')
  for(const [name,html,expected] of [
    ['city-menu',read('cities.html'),7],
    ['store-review',files.get('published/review.html'),4],
  ]) {
    const path='/assets/fonts/'+name+'.css'
    assert.ok(html.includes('<link rel="stylesheet" href="'+path+'" referrerpolicy="no-referrer">'))
    assert.doesNotMatch(html,/@font-face/)
    const blocks=files.get('_headers').split(/\n\n+/).filter(row=>row.startsWith(path+'\n'))
    assert.equal(blocks.length,1)
    assert.match(blocks[0],/^  Referrer-Policy: no-referrer$/m)
    const faces=read(path.slice(1)).trim().split('\n')
    assert.equal(faces.length,expected)
    for (const face of faces) {
      const match=/^@font-face\{[^{}]*src:url\('\/assets\/fonts\/([a-z0-9-]+\.woff2)'\)[^{}]*\}$/.exec(face)
      assert.ok(match)
      const bytes=readFileSync(new URL('../../assets/fonts/'+match[1],import.meta.url))
      assert.equal(bytes.toString('ascii',0,4),'wOF2')
    }
  }
})

test('Existing market aliases remain intact until their exact handoff',()=>{
  const ordinary = firstMatch(readFileSync(new URL('../../_redirects',import.meta.url),'utf8'))
  const other = firstMatch(compose([entries[0]]).get('_redirects'))
  const migrated = firstMatch(compose(entries, labMigrations).get('_redirects'))
  for (const [slug, destination] of Object.entries(labMigrations)) {
    const row = entries.find(entry=>entry.slug===slug)
    assert.throws(()=>compose([row]), /already in use/)
    assert.throws(()=>compose([row],{[slug]: '/wrong'}), /already in use/)
    assert.equal(ordinary('/'+slug)[1],destination)
    for (const suffix of ['', '/', '/welcome/follower','/welcome/quiz','/sms/campaign']) {
      const path='/'+slug+suffix
      assert.deepEqual(other(path),ordinary(path))
      if (suffix==='/welcome/quiz'||suffix==='/sms/campaign') assert.deepEqual(migrated(path),ordinary(path))
    }
  }
})
