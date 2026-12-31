// Verify the standalone store exercise against the actual frozen calculator.
// Never click through to the public app or invoke an OS service.
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const [, , checkout, output, port='3208'] = process.argv
if (!checkout || !output || !/^\d{4,5}$/.test(port)) throw new Error('Supply a creator OS checkout, new evidence directory and loopback port.')
const out=resolve(output)
await mkdir(out)
const {programPrice}=await import(pathToFileURL(join(resolve(checkout),'creator/contracts/price.ts')))
const prices={mealCents:2500,sideCents:1000,addOnCents:2500,extraProteinCents:200,minimumMealEquiv:4}
const {chromium}=createRequire(join(resolve(checkout),'package.json'))('playwright')
const browser=await chromium.launch({headless:true,args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-background-networking']})
const host='http://127.0.0.1:'+port
const report={widths:[],totalsCents:{},errors:0,blocked:0,failed:0}
let width=0
try {
  for (width of [320,375,390,430,1280]) {
    const page=await browser.newPage({viewport:{width,height:width===320?640:820},reducedMotion:'reduce',serviceWorkers:'block'})
    page.setDefaultTimeout(3200)
    const by=id=>page.locator('#'+id)
    const shot=async name=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
      assert.equal(page.url(),host+'/review/')
      await page.screenshot({path:join(out,width+'-'+name+'.png')})
    }
    page.on('pageerror',()=>{report.errors++})
    page.on('console',msg=>{if(msg.type()==='error')report.errors++})
    page.on('response',r=>{if(r.status()>=400)report.failed++})
    await page.route('**/*',r=>{
      const req=r.request()
      const u=new URL(req.url())
      if(u.origin!==host || u.search || u.hash || req.method()!=='GET' ||
        !/^\/(review\/|assets\/(fonts|releases)\/.*|(style|menu)\.css)$/.test(u.pathname)) {
        report.blocked++
        return r.abort()
      }
      return r.continue()
    })
    const response=await page.goto(host+'/review/#pass='+'z'.repeat(24)+'.'+'z'.repeat(43))
    assert.match(response.headers()['cache-control'],/no-store/)
    assert.equal(response.headers()['referrer-policy'],'no-referrer')
    assert.equal(await page.locator('[href^="sms:"],form,iframe').count(),0)
    assert.equal(await page.evaluate(()=>/pass=|z{24}/.test(document.documentElement.innerHTML+JSON.stringify([history.state,sessionStorage,localStorage,document.cookie]))),false)
    await shot('choose')
    const cards=page.locator('.m-card')
    assert.equal(await cards.count(),5)
    assert.ok(await cards.first().locator('.m-add').evaluate(el=>
      el.getBoundingClientRect().bottom<document.querySelector('#bar').getBoundingClientRect().top))
    assert.match(await by('pick').innerText(),/Four to seven meals cost \$1 total/)
    assert.equal(await by('amount').innerText(),'Add 4 more')
    for(let i=0;i<4;i++){
      assert.ok(await by('review').isDisabled())
      await cards.nth(i).locator('.m-add').click()
    }
    assert.ok(await by('review').isEnabled())
    assert.ok(await page.evaluate(()=>[...document.images].every(img=>img.complete && img.naturalWidth>0)))
    const more=cards.first().locator('.m-inc')
    for(const qty of [4,5,6,7,8,9,10]) {
      if(qty===5)await cards.nth(4).locator('.m-add').click()
      if(qty>5)await more.click()
      const frozen=programPrice({kind:'creator',tier:3},[{category:'meal',qty}],prices)
      report.totalsCents[qty]=frozen.totalCents
      await by('review').click()
      const displayed=async id=>Math.round(100*Number((await by(id).innerText()).replace(/[−$]/g,'')))
      assert.equal(await displayed('total'),frozen.totalCents)
      assert.equal(await displayed('subtotal'),frozen.fullCents)
      assert.equal(await displayed('saving'),frozen.creatorDiscountCents)
      assert.equal(await page.locator('#preview .m-r-offer > span:first-child').innerText(),'Creator price')
      assert.match(await by('body').innerText(),/Hello|Hi Chef/)
      assert.ok(await by('preview-title').evaluate(el=>el===document.activeElement))
      if(qty===4 || qty===5 || qty===8)await shot('preview-'+qty)
      if(qty===4) {
        await page.keyboard.press('Escape')
        await cards.first().locator('.m-dec').click()
        assert.equal(await by('amount').innerText(),'Add 1 more')
        assert.ok(await by('review').isDisabled())
        await cards.first().locator('.m-add').click()
        assert.ok(await by('review').isEnabled())
      }
      else if(qty===5)await page.keyboard.press('Escape')
      else if(qty<10)await by('edit').click()
    }
    await by('finish').click()
    await shot('finished')
    assert.equal(await by('finished').locator('a').getAttribute('href'),'https://havnclub.com/app')
    assert.match(await by('finished').innerText(),/No text was sent/)
    await by('again').click()
    assert.equal(await by('count').innerText(),'10 meals')
    await cards.first().locator('.m-dec').click()
    assert.equal(await by('count').innerText(),'9 meals')
    await page.reload()
    assert.equal(await by('count').innerText(),'0 meals')
    assert.equal(await page.evaluate(()=>sessionStorage.length+localStorage.length+document.cookie.length),0)
    report.widths.push(width)
    console.log('PASS',width,'selection, minimum, cents, Escape, edit, preview, return and reset')
    await page.close()
  }
  assert.equal(report.errors+report.blocked+report.failed,0)
  await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n')
  console.log('PASS no API, SMS, tracking, external or failed requests')
} catch(e) {
  console.error('FAIL',width,'line',e.stack.match(/store-review-browser\.mjs:(\d+)/)?.[1],e.name,'errors',report.errors,'blocked',report.blocked,'failed',report.failed)
  process.exitCode=1
} finally {await browser.close()}
