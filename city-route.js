/* Cityless links use the DC menu. Show the city picker on the root only. */
(function (root) {
  'use strict';
  var path = (root.location.pathname || '/').replace(/\/+$/, '');
  var bareRoot = path === '' || path === '/index.html';
  if (!bareRoot || /[?&]city=dcsd\b/i.test(root.location.search || '')) return;
  var picker = document.getElementById('havn-city-picker');
  if (picker) picker.hidden = false;
})(window);
