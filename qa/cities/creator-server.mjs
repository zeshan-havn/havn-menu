// Browser-only stand-ins. No external fetch, order, SMS, real credential or data.
// The synthetic pass, when requested, is made in the browser and never logged.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, dirname, extname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomInt } from 'node:crypto'
import { override } from './creator-preview.mjs'
import { compose } from './stage-creator-menu.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const menu = JSON.parse(readFileSync(join(root,'acquisition-manifest.json'),'utf8')).menu
const source = readFileSync(join(root,'menu.js'),'utf8')
const week = menu.id.slice('delivery-'.length)
const pinned = override(source, week)
// --retail uses $25 meals without fees. Boston's anonymous follower draft
// returns the same generic 422 for a stale or unavailable price. The
// ordinary test fixture keeps its $12 meals and $5.01 fee.
const retail = process.argv.includes('--retail')
const prices = {mealCents:retail?2500:1200,sideCents:500,addOnCents:750,extraProteinCents:399,minimumMealEquiv:4}
const labels = ['Miami','Phoenix','Chicago','Boston','DMV','SoCal','Cincinnati','Indianapolis',
  'Louisville','New York','New Jersey','Long Island','Dallas']
export const entries = labels.map((name,index) => {
  const slug = name.toLowerCase().replace(/ /g,'-')
  const city = {
    id:'city_' + index, slug, name, timeZone:'America/New_York', labels:[],
    signupUrl:'https://havnclub.com/quiz/'+slug+'/', menuUrl:'https://menu.havnclub.com/'+slug,
    open:true, creatorOpen:true, newCustomers:'open', smsNumber:'+12025550180',
    windows:[{id:'early',label:'Sunday morning'},{id:'late',label:'Sunday evening'}],
    containers:['glass','plastic'], prices, cutoffLabel:'Fri 6 pm',
    welcomeOffer:{tiers:[{minMeals:5,offCents:1500},{minMeals:7,offCents:2500}]}, metaPixelId:null,
  }
  const site = pinned?.slug===slug ? pinned : {week,catalog:menu.catalog}
  const omitted = ['wellness_shots',...(slug==='phoenix'?[]:['oats','salad','salad_2'])]
  const items = site.catalog.filter(row=>!omitted.includes(row.id)).map(row=>{
    const type = menu.catalog.find(i=>i.id===row.id)?.type ?? row.type
    const category = type==='addon'?'add_on':type
    return {id:'item_'+row.id,slot:row.id,name:row.name,category,
      unitCents:category==='meal'?prices.mealCents:category==='side'?prices.sideCents:prices.addOnCents,available:true}
  })
  const status = {open:true,closedReason:null,menuDay:'Tuesday',menuId:'menu_'+slug,catalogWeek:site.week,
    prices,items,deliveryDate:'2027-01-03',cutoffAt:null,cutoffLabel:city.cutoffLabel}
  return {slug,city,status}
})
// Only the loopback fixture models a completed migration of these aliases.
export const labMigrations = { dmv: '/dc', socal: '/sd', 'new-york': '/ny' }
const files = compose(entries, labMigrations)
if (process.env.REGIONAL_MENU === '1') {
  for (const [from, slug, name] of [['dmv','washington-dc','Washington DC'],['socal','san-diego','San Diego']]) {
    const entry = entries.find(row=>row.slug===from)
    entry.slug = entry.city.slug = slug
    entry.city.name = name
    entry.city.menuUrl = 'https://menu.havnclub.com/' + slug
    entry.status.menuId = 'menu_' + slug
  }
}
const testPass = (flag) => flag.repeat(24)+'.'+flag.repeat(43)
const token = () => Array.from({length:6},()=> 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(31)]).join('')
const route = files.get('_redirects').split('\n').filter(row=>row.startsWith('/')).map(row=>row.split(/\s+/))
function resolveRoute(path) {
  for (const [pattern,file] of route) {
    const regex = pattern.replace(/:[a-z]+/g,'[^/]+').replace(/\*/g,'.*')
    if (new RegExp('^'+regex+'$').test(path)) return file
  }
}
export function quote(body) {
  const row = entries.find(v=>v.slug===body.citySlug)
  if (!row || !body.lines?.length || body.menuId!==row.status.menuId) return null
  const ordinary = !body.displayPass && !body.landingPath?.endsWith('/welcome/follower')
  const follower = !body.displayPass && body.landingPath==='/'+row.slug+'/welcome/follower'
  const creator = body.displayPass===testPass('a')
  const credit = body.displayPass===testPass('b')
  const signedFollower = body.displayPass===testPass('d')
  if (!ordinary && !follower && !creator && !credit && !signedFollower) return null
  if ((creator || credit || signedFollower) && body.landingPath!=='/'+row.slug) return null
  if (!ordinary && (!row.city.windows.some(w=>w.id===body.windowId) || !row.city.containers.includes(body.container))) return null
  const lines = body.lines.map(line=>{
    const {id,name,category,unitCents} = row.status.items.find(i=>i.id===line.itemId)
    const surchargeCents = /extra protein/i.test(line.note||'')?prices.extraProteinCents*line.qty:0
    return {menuItemId:id,category,name,qty:line.qty,unitCents,surchargeCents,totalCents:unitCents*line.qty+surchargeCents}
  })
  const meals = lines.reduce((t,row)=>t+(row.category==='meal'?row.qty:0),0)
  const mealEquiv = lines.reduce((t,row)=>t+row.qty/(row.category==='side'?3:1),0)
  if (mealEquiv+1e-9<prices.minimumMealEquiv) return null
  const subtotalCents = lines.reduce((t,row)=>t+row.unitCents*row.qty,0)
  const surchargeCents = lines.reduce((t,row)=>t+row.surchargeCents,0)
  const feeCents = creator || retail ? 0 : 501
  const fullCents = subtotalCents+surchargeCents+feeCents
  const followerDiscountCents = (follower || signedFollower) && meals>=7 ? 2500:0
  // Tier 3 fixture. All local meal prices are equal. The actual browser and
  // production callers receive the computed total from OS and never derive it.
  const covered = Math.min(meals,7) * prices.mealCents
  const creatorDiscountCents = creator ? fullCents - (Math.min(covered,100) + Math.floor((fullCents-covered)/2)) : 0
  const creditCents = credit ? 1234 : 0
  return {weekOf:row.status.catalogWeek,expiresAt:new Date(Date.now()+120000).toISOString(),token:token(),
    quote:{lines,subtotalCents,surchargeCents,feeCents,fullCents,mealEquiv,
      followerDiscountCents,creatorDiscountCents,...(credit?{creditCents}:{}),welcomeOffCents:0,
      credits:[],itemCredits:[],comp:null,totalCents:fullCents-followerDiscountCents-creatorDiscountCents-creditCents}}
}
const shim = function () {
  const match = /^\/qa\/(creator|credit|expired|follower)\/([a-z0-9-]+)$/.exec(location.pathname)
  if (match) {
    const flag = {creator:'a',credit:'b',expired:'c',follower:'d'}[match[1]]
    history.replaceState({},'','/'+match[2]+'#pass='+flag.repeat(24)+'.'+flag.repeat(43))
  }
  window.addEventListener('click',event=>{
    const el=event.target.closest('a')
    if (el && (el.protocol==='sms:' || el.origin!==location.origin)) event.preventDefault()
  },true)
  document.addEventListener('click',event=>{
    const el=event.target.closest('a[href^="sms:"]')
    if (el && el.id==='m-send') {
      const count=Number(document.body.dataset.qaComposers||0)+1
      document.body.dataset.qaComposers=String(count)
      let notice=document.getElementById('qa-blocked')
      if (!notice) {
        notice=document.createElement('p')
        notice.id='qa-blocked'
        notice.setAttribute('role','status')
        el.parentNode.appendChild(notice)
      }
      notice.textContent='Local fixture. Composer intercepted. No text sent.'
    }
  })
}
const types = {'.css':'text/css','.js':'text/javascript','.png':'image/png','.webp':'image/webp',
  '.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'}
const staticFiles = new Set([...readFileSync(join(root,'cities.html'),'utf8')
  .matchAll(/(?:href|src)="(\/[a-z0-9-]+\.(?:js|css))"/g)].map(m=>m[1]))
staticFiles.add('/menu.js')
staticFiles.add('/assets/fonts/city-menu.css')
staticFiles.add('/assets/fonts/store-review.css')
staticFiles.add('/delivery-windows.json')
export function mount(port=3207) {
  const host='127.0.0.1:'+port
  const origin='http://'+host
  const server=createServer(async (req,res)=>{
    function send(status,type,body) {
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"})
      res.end(body)
    }
    const json = (body,status=200)=>send(status,'application/json',JSON.stringify(body))
    try {
      if(req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin)) return json({},403)
      const url=new URL(req.url,origin)
      if (url.origin!==origin) return json({},403)
      const p=url.pathname
      if(p==='/qa.js') return send(200,'text/javascript','('+shim.toString()+')()')
      if(p==='/api/public/events') return send(204,'text/plain','')
      const city=/^\/api\/public\/cities\/([a-z0-9-]+)(\/menu-status)?$/.exec(p)
      if (city) {
        const entry=entries.find(row=>row.slug===city[1])
        if (!entry) return json({},404)
        return json(city[2]?entry.status:entry.city)
      }
      if(p==='/api/public/order-drafts' && req.method==='POST' && req.headers.origin===origin) {
        let body=''
        for await(const part of req) { body+=part; if(body.length>25000) return json({},413) }
        const input=JSON.parse(body)
        if(retail && !input.displayPass && input.citySlug==='boston' && input.landingPath==='/boston/welcome/follower')
          return json({error:'menu_changed',why:'Refresh the menu or open it in your app.'},422)
        const draft=quote(input)
        return draft?json(draft):json({},422)
      }
      if (staticFiles.has(p) || (/^\/assets\/(?:current|brand|fonts|releases)\/[a-zA-Z0-9_/-]+\.(jpg|jpeg|png|webp|woff2|svg)$/.test(p))) {
        return send(200,types[extname(p)],await readFile(join(root,p)))
      }
      const preview = /^\/qa\/(?:creator|credit|expired|follower)\/([a-z0-9-]+)$/.exec(p)
      const routed=resolveRoute(preview?'/'+preview[1]:p)
      if (p==='/qa/return') return send(200,'text/html; charset=utf-8','<p>Local fixture. Return to Havn Club intercepted.</p>')
      if (routed==='/published/review.html') {
        const html=files.get(routed.slice(1))
        return send(200,'text/html; charset=utf-8',url.searchParams.has('qa')
          ? html.replaceAll('href="https://havnclub.com/app"','href="/qa/return"') : html)
      }
      if (routed==='/cities.html') {
        const html=await readFile(join(root,'cities.html'),'utf8')
        return send(200,'text/html; charset=utf-8',html.replace('<head>','<head><script src="/qa.js"></script>'))
      }
      if (routed?.startsWith('/published/') && files.has(routed.slice(1))) return send(200,'application/json',files.get(routed.slice(1)))
      return json({},404)
    } catch { return json({},400) }
  })
  return server.listen(port,'127.0.0.1',()=>console.log('Synthetic menu only '+origin+'/qa/creator/miami'))
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) mount(Number(process.argv[2] || 3207))
