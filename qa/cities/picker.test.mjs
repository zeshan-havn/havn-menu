import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const route = read('city-route.js');
const html = read('index.html').split('id="havn-city-picker"')[1].split('</nav>')[0];
const links = Array.from(html.matchAll(/<a href="(.*?)">(.*?)<\/a>/g), ([, pathname, textContent]) => ({pathname, textContent}));
const markets = {
  dc: ['DMV', 'Washington DC', 'Northern Virginia', 'Maryland', 'Baltimore', 'Annapolis'],
  sd: ['SoCal', 'Los Angeles', 'Orange County', 'San Diego'],
  miami: ['Miami', 'Fort Lauderdale'], phoenix: ['Phoenix'], chicago: ['Chicago'],
};
function load(path) {
  const picker = { hidden: true, querySelectorAll: () => links };
  const location = new URL(path, 'https://menu.havnclub.com');
  location.replace = url => { location.target = url; };
  const document = { getElementById: () => picker, body: {classList: {add() {}}} };
  runInNewContext(route, {window: {location}, document, URLSearchParams});
  return {hidden: picker.hidden, target: location.target};
}
for (const path of ['/', '/index.html', '/jan03', '/jan03/']) {
  assert.equal(load(path + '?utm_source=site').hidden, false);
  assert.equal(links.length, Object.values(markets).flat().length);
  for (const [market, names] of Object.entries(markets)) for (const name of names) {
    const link = links.find(a => a.textContent === name);
    assert.equal(link.href, (path.startsWith('/jan03') ? '/jan03' : '') + '/' + market + '?utm_source=site');
  }
}
for (const path of ['/dc', '/sd', '/jan03/chicago', '/miami', '/phoenix', '/welcome/quiz', '/jan03/sms', '/c/example', '/?sd', '/?city=dcsd']) {
  assert.equal(load(path).hidden, true, path);
}
assert.equal(load('/?city=fort-lauderdale&utm_content=chef').target, '/miami?utm_content=chef');
assert.equal(load('/jan03?city=annapolis').target, '/jan03/dc');
console.log('PASS anonymous menu, weekly links, 14 choices and campaign routes');
