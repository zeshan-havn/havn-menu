import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const route = read('city-route.js');
const html = read('index.html').split('id="havn-city-picker"')[1].split('</nav>')[0];
const links = Array.from(html.matchAll(/<a href="(.*?)"><span><strong>(.*?)<\/strong><small>(.*?)<\/small><\/span><\/a>/g), ([, pathname, textContent, area]) => ({pathname, textContent, area}));
const markets = {
  dc: ['DMV'], sd: ['SoCal'], miami: ['South Florida'], phoenix: ['Phoenix'], chicago: ['Chicagoland'],
  'ny': ['NYC / NJ'],
  'boston': ['Boston'],
  'dallas': ['Dallas'],
  'cincinnati': ['Cincinnati'],
  'indianapolis': ['Indianapolis'],
  'louisville': ['Louisville'],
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
assert.equal(links.find(a => a.pathname === '/dallas').area, 'Dallas &amp; Frisco');
assert.equal(load('/jan03?city=frisco&utm_source=site').target, '/jan03/dallas?utm_source=site');
assert.equal(load('/?city=fresno').target, undefined);
assert.equal(load('/?city=greater-dallas').target, '/dallas');
assert.match(links.find(a => a.pathname === '/dc').area, /Baltimore, Annapolis/);
assert.match(links.find(a => a.pathname === '/miami').area, /Miami &amp; Fort Lauderdale/);
assert.equal(load('/?city=fort-lauderdale&utm_content=chef').target, '/miami?utm_content=chef');
assert.equal(load('/jan03?city=annapolis').target, '/jan03/dc');
for (const slug of ['ny','boston','dallas','cincinnati','indianapolis','louisville','new-jersey','long-island']) {
  assert.equal(load('/jan03?city=' + slug).target, '/jan03/' + slug);
  assert.equal(load('/' + slug + '/').hidden, true);
  assert.ok(read('_redirects').includes('/' + slug + ' '));
  assert.ok(read('_redirects').includes('/:week/' + slug + '/*'));
}
assert.equal(load('/?city=NYC%20%2F%20NJ').target, '/ny');
assert.equal(load('/?city=NJ').target, '/new-jersey');
console.log('PASS anonymous menu, weekly links, 11 regions and campaign routes');

const redirects = read('_redirects');
for (const [alias, target] of Object.entries({
  frisco:'dallas', 'fort-lauderdale':'miami', socal:'sd', 'orange-county':'sd',
  nyc:'ny', nj:'new-jersey', dmv:'dc', baltimore:'dc', annapolis:'dc',
  scottsdale:'phoenix', evanston:'chicago', 'oak-park':'chicago', indy:'indianapolis'
})) {
  assert.equal(load('/?city=' + alias + '&utm_campaign=test#order').target, '/' + target + '?utm_campaign=test#order');
  for (const week of ['', '/:week']) {
    assert.ok(redirects.includes(week + '/' + alias + '  ' + week + '/' + target + '  302\n'));
    assert.ok(redirects.includes(week + '/' + alias + '/*  ' + week + '/' + target + '/:splat  302\n'));
  }
}
