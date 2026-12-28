/* Only unassigned public links ask for a market. Campaign, credit and
   welcome links already carry their own routing and offer context. */
(function (root) {
  'use strict';
  var path = root.location.pathname.replace(/\/+$/, '');
  var week = /^\/(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\d{1,2}$/i.test(path);
  if (path && path !== '/index.html' && !week) return;
  var params = new URLSearchParams(root.location.search);
  if (['sd', 'dc', 'welcome', 'in', 'ws', 'db'].some(function (key) { return params.has(key); })) return;
  var city = (params.get('city') || '').trim().toLowerCase().replace(/\s*\/\s*/g, '/').replace(/\s+/g, '-');
  if (city === 'dcsd') return;
  var picker = document.getElementById('havn-city-picker');
  var routes = {
    dmv: 'dc', 'washington-dc': 'dc', annapolis: 'dc', baltimore: 'dc', maryland: 'dc', 'northern-virginia': 'dc',
    socal: 'sd', 'los-angeles': 'sd', 'san-diego': 'sd', 'orange-county': 'sd',
    'south-florida': 'miami', 'fort-lauderdale': 'miami', 'greater-phoenix': 'phoenix', chicagoland: 'chicago',
    scottsdale: 'phoenix', tempe: 'phoenix', mesa: 'phoenix', chandler: 'phoenix',
    evanston: 'chicago', 'oak-park': 'chicago', naperville: 'chicago',
    'ft-lauderdale': 'miami', 'miami-beach': 'miami', indy: 'indianapolis',
    nyc: 'ny', 'new-york': 'ny', 'new-york-city': 'ny', 'nyc/nj': 'ny', nj: 'new-jersey',
    'greater-boston': 'boston', 'greater-dallas': 'dallas', frisco: 'dallas', 'greater-cincinnati': 'cincinnati',
    'greater-indianapolis': 'indianapolis', 'greater-louisville': 'louisville'
  };
  var slug = Object.prototype.hasOwnProperty.call(routes, city) ? routes[city] : city;
  params.delete('city');
  var query = params.toString();
  var suffix = (query ? '?' + query : '') + root.location.hash;
  var prefix = week ? path : '';
  if (slug === 'new-jersey' || slug === 'long-island') {
    root.location.replace(prefix + '/' + slug + suffix);
    return;
  }
  picker.querySelectorAll('a').forEach(function (link) {
    var market = link.pathname.slice(1);
    link.href = prefix + link.pathname + suffix;
    if (slug === market) {
      root.location.replace(link.href);
      slug = '';
    }
  });
  document.body.classList.add('choosing-city');
  picker.hidden = false;
})(window);
