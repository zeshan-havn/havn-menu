// Generates cities.html (the Miami/Phoenix/Chicago Havn OS menu page) from index.html.
// It is index.html with these changes, each asserted to apply exactly once:
//   - static Open Graph metadata for SMS link previews (crawlers do not run cities.js),
//   - no havnclub.com/hybrid/tracking.js (it reports visitors as DC/SD to HQ),
//   - no havnclub.com/main-tasting/tracking.js (the DC/SD Tasting Menu tracker),
//   - an accurate description of the order summary and outgoing text,
//   - /cities.js in place of /menu.js (cities.js loads menu.js once Havn OS has answered).
// Run after any edit to index.html:  node qa/cities/build-cities-page.mjs
// `--check` exits non-zero if cities.html is stale. DC/SD keep serving the untouched index.html.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const index = readFileSync(join(root, 'index.html'), 'utf8');

function once(html, find, replace) {
  if (html.split(find).length !== 2) throw new Error(`index.html must contain ${find} exactly once`);
  return html.replace(find, replace);
}
const tag = (src) => `<script src="${src}"></script>`;

let out = once(index, '<body class="menu-page m-menu-checking">', '<body class="menu-page m-os-city m-menu-checking">');
// Some browsers send the whole document URL for fonts referenced from
// inline CSS. Request them from a stylesheet with its own referrer policy.
// Verify the exact same faces before replacing the generated city block.
const faces = readFileSync(join(root, 'assets/fonts/city-menu.css'), 'utf8');
out = once(out, '<style>\n' + faces + '</style>',
  '<link rel="stylesheet" href="/assets/fonts/city-menu.css" referrerpolicy="no-referrer">');
// The order summary shows the items and containers. The actual message also
// carries the chosen window and notes. Leave the separate tasting sheet alone.
const summary = '<div class="m-compose-bubble" id="m-compose-bubble"></div>\n    <p class="m-compose-hint">';
out = once(out, summary + 'This opens in messages as shown', summary + 'Your text also includes your delivery time and any notes.');
// Consume a private fragment before any other scripts can read it. The
// generated OS page does not include the HQ acquisition trackers.
out = once(out, '<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="referrer" content="no-referrer">\n' + tag('/protected-order.js'));
// All city/menu/welcome routes rewrite to cities.html. Keep this generic so one
// city cannot inherit another city's deadline or welcome offer in a cached card.
// A menu-free brand card: the DC/SoCal menu-preview.jpg listed dishes (salads) that the
// Miami/Phoenix/Chicago menus did not have (Miami customer, Nov 17 2026).
const preview = [
  '<meta property="og:title" content="Havn Club - Weekly Menu">',
  `<meta property="og:description" content="Explore this week's chef-made Havn menu and choose your meals.">`,
  '<meta property="og:image" content="https://menu.havnclub.com/assets/brand/menu-preview-cities.jpg">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta property="og:type" content="website">',
  '<meta property="og:site_name" content="Havn Club">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="twitter:title" content="Havn Club - Weekly Menu">',
  '<meta name="twitter:image" content="https://menu.havnclub.com/assets/brand/menu-preview-cities.jpg">',
].join('\n');
out = once(out, '</title>', '</title>\n' + preview);
out = once(out,  '<script defer src="https://havnclub.com/hybrid/tracking.js"></script>'  + '\n', '');
out = once(out,  '<script defer src="https://havnclub.com/main-tasting/tracking.js"></script>'  + '\n', '');
// Havn OS supplies these cities’ menu and cutoff. The acquisition release covers DMV and SoCal.
out = once(out, tag('/acquisition-manifest.js') + '\n', '');
out = once(out, '<link rel="preconnect" href="https://api.havnclub.com">' + '\n', '');
out = once(out, tag('/menu.js'), tag('/cities.js'));
for (const banned of ['hybrid/tracking.js', 'main-tasting/tracking.js', tag('/menu.js')]) {
  if (out.includes(banned)) throw new Error(`cities.html must not load ${banned}`);
}

const target = join(root, 'cities.html');
if (process.argv.includes('--check')) {
  let current = '';
  try { current = readFileSync(target, 'utf8'); } catch { /* missing counts as stale */ }
  if (current !== out) { console.error('cities.html is stale: run node qa/cities/build-cities-page.mjs'); process.exit(1); }
  console.log('cities.html is current');
} else {
  writeFileSync(target, out);
  console.log('wrote cities.html');
}
