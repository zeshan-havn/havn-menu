// Run with node qa/cities/order-week.mjs /path/to/havn-os-next. All network traffic stays local.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
const { chromium } = createRequire(join(resolve(process.argv[2]), 'package.json'))('playwright');
const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const shared = JSON.parse(read('acquisition-manifest.json'));
const week = read('menu.js').match(/delivery-week: (\d{4}-\d{2}-\d{2})/)[1];
const release = shared.menu.id === 'delivery-' + week
  ? shared : JSON.parse(read('assets/menus/' + week + '/acquisition-manifest.json'));
assert.equal(release.menu.id, 'delivery-' + week);
assert.equal(release.menu.catalog.length, 15);
const prior = { window: {} };
runInNewContext(read('previous-menu.js'), prior);
const prev = prior.DELIVERY_WEEK;
const prevRows = prior.window.HAVN_PREVIOUS_MENU_SECTIONS.flatMap(s => s.items);
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
try {
  for (const path of ['dc', 'sd/welcome/quiz', 'chicago/welcome/quiz', 'miami', 'phoenix/welcome/quiz', 'boston']) {
    const slug = path === 'dc' ? 'washington-dc' : path.startsWith('sd') ? 'san-diego' : path.split('/')[0];
    const core = ['washington-dc', 'san-diego'].includes(slug);
    const page = await browser.newPage({ viewport: {width:390, height:844} });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let selected = prev, pending = false;
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      const file = url.pathname.slice(1);
      if (route.request().method() !== 'GET') return route.fulfill({status: 204});
      if (file === 'intake/menu-status') return route.fulfill({ json: {
        city: url.searchParams.get('city'), ordering_allowed: !pending, pending, operations_state: 'open', status:'open',
        delivery_dates:[shared.menu.id.slice(9)], release_digest:shared.releaseDigest, menu_id:shared.menu.id, menu_version:shared.menu.version,
      }});
      if (file === 'api/public/cities/' + slug + '/menu-status') {
        const items = (selected === week ? release.menu.catalog : prevRows).filter(i => slug !== 'boston' || selected === week || !['wellness_shots','salad','salad_2','oats'].includes(i.id))
          .map(i => ({id:'item_'+i.id,slot:i.id,name:i.name === 'Wellness Shots Collection'?'Wellness Shots':i.name,available:true}));
        return route.fulfill({json:{open:true, menuId:'id-'+selected, deliveryDate:selected, catalogWeek:selected, items}});
      }
      if (file === 'api/public/cities/' + slug) return route.fulfill({json:{slug, welcomeOffer:{tiers:[{minMeals:5,offCents:2000},{minMeals:7,offCents:4000}]}}});
      if (url.origin !== 'http://127.0.0.1:3218') return route.fulfill({body:''});
      if (/^[a-z-]+\.css$/.test(file)) return route.fulfill({contentType:'text/css',body:read(file)});
      if (file === path) return route.fulfill({contentType:'text/html', body:read(core?'index.html':'cities.html')});
      if (/^[a-z-]+\.js$/.test(file)) return route.fulfill({contentType:'application/javascript',body:read(file)});
      if (/^assets\/(previous|current|fonts|brand)\/[a-z0-9._-]+$/i.test(file)) return route.fulfill({path:new URL('../../'+file,import.meta.url).pathname});
      return route.fulfill({body:''});
    });
    const verify = async date => page.waitForFunction(value =>
      !document.body.matches('.m-pending,.m-menu-checking') && document.querySelector('#m-menu-date')?.dateTime === value &&
      window.HAVN_MENU_CATALOG?.week === value, date, {timeout:6000});
    await page.goto('http://127.0.0.1:3218/'+path);
    await verify(prev);
    if (slug !== 'boston') assert.equal(await page.evaluate(() => window.HAVN_MENU_CATALOG.items.length),15);
    assert.doesNotMatch(await page.locator("#m-menu").innerText(), /undefined/);
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
    if (process.env.QA_DIR) await page.screenshot({path:join(process.env.QA_DIR,slug+'-before.png')});
    await page.locator('#m-menu .m-add').first().click({timeout:3000});
    assert.equal(await page.locator('#m-menu .m-qty').first().textContent(),'1');
    selected = week;
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await verify(week);
    assert.equal(await page.evaluate(() => window.HAVN_MENU_CATALOG.items.length),release.menu.catalog.length);
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
    if (process.env.QA_DIR) await page.screenshot({path:join(process.env.QA_DIR,slug+'-after.png')});
    assert.equal(await page.locator('#m-menu .m-qty').first().textContent(),'0');
    if (core) {
      pending = true;
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.waitForSelector('body.m-pending',{timeout:3000});
    }
    assert.deepEqual(errors,[]);
    console.log(path, prev, '→', selected, 'OK');
    await page.close();
  }
} finally { await browser.close(); }
