/* Only unassigned public links ask for a market. Campaign, credit and
   welcome links already carry their own routing and offer context. */
(function (root) {
  'use strict';
  var path = root.location.pathname.replace(/\/+$/, '');
  var week = /^\/(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\d{1,2}$/i.test(path);
  if (path && path !== '/index.html' && !week) return;
  var params = new URLSearchParams(root.location.search);
  if (['sd', 'dc', 'welcome', 'in', 'ws', 'db'].some(function (key) { return params.has(key); })) return;
  var city = (params.get('city') || '').toLowerCase();
  if (city === 'dcsd') return;
  var picker = document.getElementById('havn-city-picker');
  var routes = { dmv: 'dc', socal: 'sd' };
  var slug = Object.prototype.hasOwnProperty.call(routes, city) ? routes[city] : city;
  params.delete('city');
  var query = params.toString();
  picker.querySelectorAll('a').forEach(function (link) {
    var market = link.pathname.slice(1);
    link.href = (week ? path : '') + link.pathname + (query ? '?' + query : '') + root.location.hash;
    if (slug && (slug === market || slug === link.textContent.toLowerCase().replace(/\s+/g, '-'))) {
      root.location.replace(link.href);
      slug = '';
    }
  });
  document.body.classList.add('choosing-city');
  picker.hidden = false;
})(window);
