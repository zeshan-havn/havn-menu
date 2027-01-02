// Only the local synthetic fixture may serve this test. No traces, request
// dumps, deep links, SMS addresses, draft tokens or display passes in evidence.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { entries } from './creator-server.mjs'
// For the additional $25 fixture, start creator-server.mjs 3208 --retail
// and pass 3208 as the optional final argument after the ordinary test port.
const [, , checkout, output, port='3207', retailPort] = process.argv
if (!checkout || !output || !/^\d{4,5}$/.test(port)) throw Error('Supply an OS checkout, new results folder and loopback port.')
if (retailPort && !/^\d{4,5}$/.test(retailPort)) throw Error('Invalid second loopback port.')
const out=resolve(output)
await mkdir(out)
const {osPublic}=await import(pathToFileURL(join(resolve(checkout),'packages/contracts/src/creator/os.ts')))
const {chromium}=createRequire(join(resolve(checkout),'package.json'))('playwright')
const browser=await chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-background-networking']})
const page=await browser.newPage({viewport:{width:375,height:775},reducedMotion:'reduce',serviceWorkers:'block'})
page.setDefaultTimeout(4600)
let origin='http://127.0.0.1:'+port
let phase='fixtures'
let errors=0, badContract=0, outbound=0, tracking=0, drafts=0, leak=false
let current, mode='', statusMode='', edited=false
const checks=[]
const pass=(name)=>{checks.push(name); console.log('PASS',name)}
const by=(id)=>page.locator('#'+id)
const waitPrice=(value)=>page.waitForFunction(expected=>document.getElementById('m-r-total').textContent===expected &&
  document.getElementById('m-send').hasAttribute('href'),value)
const noDraft=async()=>assert.equal(await by('m-send').getAttribute('href'),null)
const shot=async(name)=>{
  assert.ok(!page.url().includes('pass='))
  await by('m-sheet').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{}))))
  await page.screenshot({path:join(out,name+'.png')})
}
const visit=async(path,pmode='',smode='')=>{
  mode=pmode
  statusMode=smode
  current=null
  await page.goto(origin+path)
  if (path.includes('#pass=malformed')) await by('m-city-error').waitFor()
  await page.locator('body:not(.m-menu-checking), #m-city-error').first().waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.equal(await page.evaluate(()=>!(location.hash || /#pass=|displayPass|[a-d]{24}\.[a-d]{43}/.test(
    document.documentElement.innerHTML+JSON.stringify([history.state,sessionStorage,localStorage,document.cookie])))),true)
}
const add=async(qty,slot='cheat')=>{
  const el=page.locator('#m-menu .m-stepper[data-id="'+slot+'"]')
  await el.locator('.m-add').click()
  for(let i=1;i<qty;i++) await el.locator('.m-inc').click()
}
const review=async()=>{
  await by('m-bar-review').click()
  await page.locator('#m-sheet.open').waitFor()
  assert.equal(await by('m-sheet').getAttribute('role'),'dialog')
  assert.equal(await by('m-sheet').getAttribute('aria-modal'),'true')
  assert.ok(await by('m-sheet-close').evaluate(el=>document.activeElement===el))
}
const wrapFocus=async()=>{
  await page.keyboard.press('Shift+Tab')
  assert.ok(await by('m-sheet').evaluate(el=>el.contains(document.activeElement) && document.activeElement.id!=='m-sheet-close'))
  await page.keyboard.press('Tab')
  assert.ok(await by('m-sheet-close').evaluate(el=>document.activeElement===el))
}
const focus=()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')))
const close=async()=>{
  await page.keyboard.press('Escape')
  await by('m-sheet').waitFor({state:'hidden'})
  assert.ok(await by('m-bar-review').evaluate(el=>document.activeElement===el))
}
page.on('pageerror',()=>{errors++})
page.on('console',msg=>{if(msg.type()==='error' && !msg.text().includes('Failed to load resource')) errors++})
await page.route('**/*',async r=>{
  const request=r.request()
  const url=new URL(request.url())
  if(url.origin!==origin) {outbound++;return r.abort()}
  const draft=url.pathname==='/api/public/order-drafts'
  if(/pass=|[a-d]{24}\.[a-d]{43}/.test(request.url()+JSON.stringify(request.headers())+(!draft?request.postData()||'':''))) leak=true
  if(url.pathname.includes('/events')) tracking++
  if(url.pathname.endsWith('/menu-status') && statusMode) {
    if(statusMode==='outage')return r.fulfill({status:503,json:{}})
    const item=entries.find(entry=>url.pathname.endsWith('/'+entry.slug+'/menu-status'))
    const value=structuredClone(item.status)
    if(statusMode==='full'){value.open=false;value.closedReason='full'}
    if(statusMode==='new-week'){value.deliveryDate='2027-01-10';value.menuId+='next'}
    if(statusMode==='invalid-delivery')value.deliveryDate='2027-02-29'
    if(statusMode==='wrong'){value.items[0].name='Unpublished item'}
    return r.fulfill({json:value})
  }
  if(!draft)return r.continue()
  drafts++
  const body=request.postDataJSON()
  if(!osPublic.orderDrafts.request.safeParse(body).success) badContract++
  current={slug:body.citySlug,selected:body.lines[0].qty,hasPass:typeof body.displayPass==='string',
    hasProtein:body.lines.some(line=>line.note==='extra protein'),container:body.container,window:body.windowId,
    path:body.landingPath,advanced:body.menuId?.endsWith('next')===true}
  if(mode==='offline')return r.fulfill({status:503,json:{}})
  if(mode==='changed')return r.fulfill({status:422,json:{error:'menu_changed',why:'No diagnostic copy in UI'}})
  if(mode==='late' && current.selected===4)await new Promise(resolve=>setTimeout(resolve,850))
  try {
    const res=await r.fetch({maxRedirects:0})
    if(!res.ok())return r.fulfill({response:res})
    const reply=await res.json()
    // A valid date and a valid price from the wrong publication must still fail.
    if(mode==='wrong-week') {
      // Delivery can now be on the exact catalog date.
      const next=new Date(reply.weekOf+'T00:00:00Z')
      next.setUTCDate(next.getUTCDate()+7)
      reply.weekOf=next.toISOString().slice(0,10)
    }
    if(!osPublic.orderDrafts.response.safeParse(reply).success) badContract++
    if(mode==='missing-week')delete reply.weekOf
    if(mode==='invalid-week')reply.weekOf='2027-02-29'
    const q=reply.quote
    if(mode==='mispriced')q.totalCents++
    if(mode==='duplicate'){q.welcomeOffCents=100;q.totalCents-=100}
    if(mode==='wrong-line')q.lines[0].qty++
    if(mode==='stale')reply.expiresAt=new Date(Date.now()-1000).toISOString()
    if(mode==='refresh'){
      if(edited){q.creatorDiscountCents-=100;q.totalCents+=100}
      else {reply.expiresAt=new Date(Date.now()+2250).toISOString();edited=true}
    }
    return r.fulfill({json:reply})
  } catch {await r.abort().catch(()=>{})}
})
try {
  for (const entry of entries) {
    const {slug,city,status}=entry
    phase='signed-'+slug
    assert.ok(osPublic.city.response.safeParse(city).success)
    assert.ok(osPublic.menuStatus.response.safeParse(status).success)
    const path = slug === 'washington-dc' ? 'creator-dc' : slug === 'san-diego' ? 'creator-sd' : slug
    await visit('/qa/creator/'+path)
    assert.equal(await page.locator('.topbar-city').innerText(),city.name)
    assert.equal(await page.locator('#m-menu .m-card').count(),status.items.length)
    await add(4)
    await waitPrice('$1')
    assert.ok(current.hasPass && current.path==='/'+slug && current.slug===slug)
    await review()
    assert.equal(await by('m-r-offer-label').innerText(),'Creator price')
    assert.equal(await by('m-r-sub').innerText(),'$48')
    assert.equal(await by('m-r-offer').innerText(),'−$47')
    assert.ok(await by('m-send').evaluate(el=>/^sms:\+12025550180\?&body=/.test(el.getAttribute('href')) &&
      /\([A-Z0-9]{6}\)$/.test(decodeURIComponent(el.getAttribute('href')))))
    await shot('receipt-'+slug)
  }
  pass('13 cities with contract-checked settings, matching published slots, signed draft, server-priced receipt and unsent tokenized SMS')
  phase='picker-and-note'
  await page.locator('#m-pick-window [data-window-id=late]').click()
  await noDraft()
  await page.locator('#m-pick-container [data-container="BPA-free"]').click()
  await waitPrice('$1')
  assert.ok(current.window==='late' && current.container==='plastic')
  await close()
  await page.locator('#m-menu .m-card-name').first().click()
  await by('m-custom-input').fill('Extra protein')
  await page.keyboard.press('Escape')
  await waitPrice('$8.98')
  assert.ok(current.hasProtein)
  await review()
  assert.ok(await by('m-send').evaluate(el=>{
    const body=decodeURIComponent(el.getAttribute('href'))
    return body.includes('extra protein') && body.includes('Sunday evening') && body.includes('BPA-free containers')
  }))
  assert.doesNotMatch(await by('m-compose-bubble').innerText(),/extra protein|Sunday evening/i)
  assert.equal(await page.locator('#m-sheet .m-compose-hint').innerText(),'Your text also includes your delivery time and any notes.')
  await shot('extra-protein')
  await by('m-send').evaluate(el=>{el.click();el.click()})
  await by('qa-blocked').waitFor()
  assert.equal(await page.locator('body').getAttribute('data-qa-composers'),'1')
  await noDraft()
  await page.getByRole('button',{name:'Get a fresh price'}).click()
  await waitPrice('$8.98')
  pass('Window, container, line-level extra protein, Escape and focus return, double tap and one-use composer recovery')
  phase='conditional'
  await visit('/boston/welcome/follower?utm_source=example')
  await shot('follower')
  await add(6)
  await add(3,'chia')
  await waitPrice('$92.01')
  assert.ok(!current.hasPass && current.path==='/boston/welcome/follower')
  assert.equal(await by('m-r-offer-row').isVisible(),false)
  await page.locator('.m-stepper[data-id=chia] .m-dec').evaluate(el=>{el.click();el.click();el.click()})
  await page.locator('.m-stepper[data-id=cheat] .m-inc').click()
  await waitPrice('$64.01 if eligible')
  await review()
  assert.match(await by('m-gate').innerText(),/confirm eligibility/)
  await by('m-send').scrollIntoViewIfNeeded()
  await shot('follower-7')
  pass('Follower page shows one conditional offer. Six meals plus three sides do not qualify. Seven meals with $5.01 fees reconcile to $64.01')
  phase='stale signed menu'
  await visit('/qa/follower/phoenix','changed')
  await add(7)
  await review()
  await page.getByRole('button',{name:'Try again'}).waitFor()
  await noDraft()
  assert.equal(await by('m-gate').innerText(),'Open the menu link in your latest Havn text to see your price.')
  assert.doesNotMatch(await page.locator('body').innerText(),/diagnostic|testers?|menu_changed/i)
  mode=''
  await page.getByRole('button',{name:'Try again'}).click()
  await waitPrice('$64.01')
  assert.equal(await by('m-r-offer').innerText(),'−$25')
  assert.ok(current.hasPass && current.path==='/phoenix')
  pass('A stale signed quote blocks handoff without displaying server details. A fresh quote restores the $25 discount once, including fees')
  phase='credits'
  await visit('/qa/credit/new-jersey')
  await add(4)
  await waitPrice('$40.67')
  await review()
  assert.match(await by('m-sheet').innerText(),/Credits\s+−\$12.34/)
  await shot('credits')
  pass('Combined account and item credits shown once without identifiers or stacked discounts')
  phase='failures'
  const beforeInvalidDate=drafts
  await visit('/qa/creator/miami','','invalid-delivery')
  await add(4)
  await review()
  assert.equal(await by('m-gate').innerText(),'Ordering is currently closed.')
  await noDraft()
  assert.equal(drafts,beforeInvalidDate)
  for(const invalid of ['offline','mispriced','duplicate','wrong-line','wrong-week','missing-week','invalid-week','stale','expired']){
    phase='failures-'+invalid
    await visit('/qa/'+(invalid==='expired'?'expired':'creator')+'/miami',invalid)
    await add(4)
    await review()
    await page.getByRole('button',{name:'Try again'}).waitFor()
    await noDraft()
    if (invalid==='offline' || invalid==='wrong-week') {
      assert.equal(await by('m-r-total').innerText(),'—')
      if (invalid==='offline') await shot('outage')
      mode=''
      const retry=page.getByRole('button',{name:'Try again'})
      if(invalid==='wrong-week'){
        await retry.focus()
        await page.keyboard.press('Enter')
        assert.ok(await by('m-sheet').evaluate(el=>el.contains(document.activeElement)))
      }else await retry.click()
      await waitPrice('$1')
      if(invalid==='wrong-week'){
        assert.ok(await by('m-send').evaluate(el=>document.activeElement===el))
        await close()
      }
    }
  }
  pass('Unavailable, incorrect, stacked, mismatched, wrong or missing week, expired draft and expired pass lock Send without unpriced fallback. A current quote restores Send')
  phase='expiry'
  await visit('/qa/creator/dallas','refresh')
  await add(4)
  await waitPrice('$1')
  await review()
  const confirm=page.getByRole('button',{name:'Confirm $2',exact:true})
  await confirm.waitFor()
  await noDraft()
  await shot('changed-total')
  await confirm.click()
  await waitPrice('$2')
  pass('Expired quote refresh, changed amount visible and explicitly acknowledged before Send')
  phase='stale'
  await visit('/qa/creator/miami','late')
  await add(4)
  await page.waitForTimeout(300)
  await page.locator('.m-stepper[data-id=cheat] .m-inc').click()
  await waitPrice('$1')
  await page.waitForTimeout(670)
  assert.ok(current.selected===5 && await by('m-send').evaluate(el=>decodeURIComponent(el.getAttribute('href')).includes('5 Smash')))
  statusMode='full'
  await focus()
  await by('m-pend-banner').waitFor()
  await noDraft()
  statusMode=''
  await focus()
  await waitPrice('$1')
  statusMode='outage'
  await focus()
  await by('m-pend-banner').waitFor()
  await noDraft()
  statusMode=''
  await focus()
  await waitPrice('$1')
  statusMode='wrong'
  await focus()
  await by('m-pend-banner').waitFor()
  await noDraft()
  pass('Delayed earlier result discarded, capacity and outage suspend prices, same menu reopens in place, mismatch locks Send')
  phase='safety'
  const before=drafts
  await visit('/miami#pass=malformed')
  await by('m-city-error').waitFor()
  assert.equal(drafts,before)
  await visit('/qa/creator/miami')
  await page.reload()
  await by('m-city-error').waitFor()
  assert.ok(!errors && !leak && !outbound && !tracking && !badContract)
  pass('Malformed or reloaded signed menu cannot downgrade. No display pass in storage, history, metadata or SMS. No tracking or external requests')
  phase='ordinary'
  await visit('/miami/welcome/quiz?havn_test=1','offline')
  await add(4)
  await review()
  await page.waitForTimeout(620)
  assert.ok(await by('m-send').evaluate(el=>decodeURIComponent(el.getAttribute('href')).endsWith('(miami)')))
  assert.ok(!current.hasPass)
  await shot('ordinary-miami')
  pass('Ordinary Miami welcome quiz retains city-tagged composer on draft outage')
  assert.ok(!errors && !leak && !outbound && !tracking && !badContract)
  phase='M1, M2 and K1'
  for (const width of [390,1280]) {
    await page.setViewportSize({width,height:840})
    await page.emulateMedia({reducedMotion:width===390?'reduce':'no-preference'})
    await visit('/qa/creator/miami')
    await add(3)
    await noDraft()
    await page.locator('#m-menu .m-stepper[data-id=cheat] .m-inc').click()
    await waitPrice('$1')
    await review()
    await wrapFocus()
    assert.equal(await by('m-r-offer-label').innerText(),'Creator price')
    assert.equal(await by('m-r-offer').innerText(),'−$47')
    await shot('creator-four-'+width)
    await close()
    await visit('/miami/welcome/quiz?havn_test=1')
    await add(5)
    await page.waitForFunction(()=>/\([A-Z0-9]{6}\)$/.test(decodeURIComponent(document.getElementById('m-send').getAttribute('href'))))
    const countBefore=drafts
    const sameDraft=await by('m-send').getAttribute('href')
    assert.ok(!current.hasPass && current.selected===5 && current.slug==='miami')
    assert.ok(decodeURIComponent(sameDraft).includes("Hi Chef, Here's my first week:"))
    await by('m-bar-review').focus()
    await page.keyboard.press('Enter')
    await page.locator('#m-sheet.open').waitFor()
    assert.ok(await by('m-sheet-close').evaluate(el=>document.activeElement===el))
    await wrapFocus()
    assert.equal(await by('m-r-sub').innerText(),'$125')
    assert.equal(await by('m-r-total').innerText(),'$110')
    assert.match(await by('m-r-offer').innerText(),/\$15/)
    assert.equal(await by('m-r-offer-label').innerText(),'Welcome offer')
    await shot('ordinary-five-'+width)
    await by('m-sheet').evaluate(el=>{el.scrollTop=el.scrollHeight})
    await close()
    await review()
    assert.equal(await by('m-sheet').evaluate(el=>el.scrollTop),0)
    await wrapFocus()
    await by('m-sheet-close').click()
    await by('m-sheet').waitFor({state:'hidden'})
    assert.ok(await by('m-bar-review').evaluate(el=>document.activeElement===el))
    assert.ok((await by('m-send').getAttribute('href'))===sameDraft)
    assert.equal(drafts,countBefore)
    assert.equal(await page.locator('body').getAttribute('data-qa-composers'),null)
  }
  pass('M1 M2 K1 at 390 and 1280: creator four-meal price label, trapped focus both ways, Escape and Close restore Review, ordinary $110 and draft unchanged')
  if (retailPort) {
    origin='http://127.0.0.1:'+retailPort
    for (const width of [390,1280]) {
      await page.setViewportSize({width,height:844})
      phase='anonymous 422'
      await visit('/boston/welcome/follower')
      await add(7)
      await review()
      const retry=page.getByRole('button',{name:'Try again'})
      await retry.waitFor()
      await noDraft()
      assert.ok(!current.hasPass && current.path==='/boston/welcome/follower')
      const before=drafts
      await retry.click()
      await retry.waitFor()
      assert.equal(drafts,before+1)
      await noDraft()
      assert.equal(await by('m-r-total').innerText(),'—')
      assert.equal(await by('m-gate').innerText(),'Open the menu link in your latest Havn text to see your price.')
      assert.doesNotMatch(await page.locator('body').innerText(),/in your app|testers?|menu_changed|#pass=/i)
      assert.equal(await by('m-gate').locator('a').count(),0)
      await retry.scrollIntoViewIfNeeded()
      await shot('blocked-'+width)
      for (const signed of [true,false]) {
        phase=signed?'signed follower':'anonymous conditional'
        await visit(signed?'/qa/follower/boston':'/miami/welcome/follower')
        await add(5)
        await waitPrice('$125')
        await review()
        assert.equal(current.hasPass,signed)
        assert.equal(current.path,signed?'/boston':'/miami/welcome/follower')
        assert.ok(await by('m-r-offer-row').isHidden())
        assert.doesNotMatch(await by('m-sheet').innerText(),/Welcome offer|\$15/)
        await shot((signed?'signed':'public')+'-five-'+width)
        await close()
        const plus=page.locator('#m-menu .m-stepper[data-id=cheat] .m-inc')
        await plus.click()
        await waitPrice('$150')
        assert.equal(current.selected,6)
        await plus.click()
        await waitPrice('$150'+(signed?'':' if eligible'))
        assert.equal(current.selected,7)
        await review()
        assert.equal(await by('m-r-sub').innerText(),'$175')
        assert.equal(await by('m-r-offer').innerText(),'−$25')
        assert.equal(await by('m-r-offer-label').innerText(),'First order · 7+ meals')
        assert.equal(await by('m-gate').isHidden(),signed)
        await by('m-send').scrollIntoViewIfNeeded()
        await shot((signed?'signed':'public')+'-seven-'+width)
        await close()
        await plus.click()
        await waitPrice('$175'+(signed?'':' if eligible'))
        assert.equal(current.selected,8)
        assert.ok(await by('m-send').evaluate(el=>!/[a-d]{24}\.[a-d]{43}/.test(decodeURIComponent(el.getAttribute('href')))))
      }
    }
    pass('390 and 1280: anonymous HTTP 422 and retry both block handoff and point to the Havn text without links or status. At $25 per meal, signed and public totals for 5/6/7/8 are $125/$150/$150/$175. No welcome stacking. Only the public discount is conditional')
  }
  assert.ok(!errors && !leak && !outbound && !tracking && !badContract)
  await writeFile(join(out,'report.json'),JSON.stringify({checks,cities:entries.length,errors,leak,outbound,tracking,badContract},null,2)+'\n')
} catch(e) {
  console.error('FAIL',phase,'browser errors',errors,'network outside loopback',outbound,'schema failures',badContract,
    'line',e.stack.match(/creator-browser\.mjs:(\d+)/)?.[1],e.name)
  if(!page.url().includes('#'))await shot('failure')
  process.exitCode=1
} finally {await browser.close()}
