/* On a computer, "Send" cannot open a text composer, so it opens a QR code
   that carries the same sms: link to the customer's phone. Phones and tablets
   never get here: HAVN_INTAKE.smsLikely() sends them straight to Messages.
   Everything is drawn in the browser; the order text goes nowhere else. */
(function () {
  "use strict";
  var intake = window.HAVN_INTAKE;
  if (!intake || intake.smsLikely()) return;

  /* Past this a code is too fine to scan off a screen (very long notes). */
  var MAX_HREF = 1400;
  var modal, opener, href, encoder;

  function loadEncoder() {
    if (window.qrcode) return Promise.resolve();
    if (!encoder) {
      encoder = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = "/vendor-qrcode.js";
        s.onload = function () { if (window.qrcode) resolve(); else reject(new Error("encoder absent")); };
        s.onerror = function () { encoder = null; s.remove(); reject(new Error("encoder failed to load")); };
        document.head.appendChild(s);
      });
    }
    return encoder;
  }

  function svg(text) {
    var q = window.qrcode(0, "L");
    q.addData(text);
    q.make();
    var n = q.getModuleCount(), quiet = 4, total = n + 2 * quiet, path = "";
    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if (q.isDark(y, x)) path += "M" + (x + quiet) + " " + (y + quiet) + "h1v1h-1z";
      }
    }
    return '<svg viewBox="0 0 ' + total + " " + total + '" shape-rendering="crispEdges" role="img" ' +
      'aria-label="QR code that opens your text on your phone"><path class="qr-dark" d="' + path + '"/></svg>';
  }

  function build() {
    modal = document.createElement("div");
    modal.className = "qr-modal qr-send";
    modal.hidden = true;
    modal.innerHTML =
      '<div class="qr-card" role="dialog" aria-modal="true" aria-labelledby="qr-send-title">' +
        '<button type="button" class="qr-close" aria-label="Close">&times;</button>' +
        '<p class="qr-eyebrow">On a computer?</p>' +
        '<h2 class="qr-title" id="qr-send-title">Send it from your phone</h2>' +
        '<div class="qr-code" aria-live="polite"></div>' +
        '<ol class="qr-steps">' +
          "<li><b>Scan it</b> with your phone camera.</li>" +
          '<li>Your messages app opens with <span class="qr-what"></span> <b>already written</b>.</li>' +
          '<li><b>Press send.</b><span class="qr-after"></span></li>' +
        "</ol>" +
        '<button type="button" class="qr-here">This computer can text? Send it from here</button>' +
      "</div>";
    modal.addEventListener("click", function (e) {
      if (e.target === modal || e.target.closest(".qr-close")) close();
      else if (e.target.closest(".qr-here")) window.location.href = href;
      else if (e.target.closest(".qr-copy")) copy(e.target.closest(".qr-copy"));
    });
    document.body.appendChild(modal);
  }

  function copy(button) {
    var text = decodeURIComponent(href.split("body=")[1] || "");
    navigator.clipboard.writeText(text).then(function () { button.textContent = "Copied"; },
      function () { button.textContent = "Copy didn’t work"; });
  }

  /* No code to show: the number and the text still get the order through. */
  function fallback(host) {
    var digits = (href.match(/^sms:\+1(\d{3})(\d{3})(\d{4})/) || []).slice(1);
    host.innerHTML = '<p class="qr-wait">Text it to <b></b></p><button type="button" class="qr-copy">Copy the text</button>';
    host.querySelector("b").textContent = digits.length ? "(" + digits[0] + ") " + digits[1] + "-" + digits[2] : "us";
    modal.querySelector(".qr-steps").hidden = true;
  }

  function open(link) {
    if (!modal) build();
    opener = link;
    href = link.getAttribute("href");
    var mine = href, skip = link.hasAttribute("data-skip-direct");
    modal.querySelector(".qr-what").textContent = skip ? "your skip" : "your order";
    modal.querySelector(".qr-after").textContent = skip ? "" : " We’ll confirm before you pay anything.";
    modal.querySelector(".qr-steps").hidden = false;
    var host = modal.querySelector(".qr-code");
    host.innerHTML = '<p class="qr-wait">Preparing your code…</p>';
    modal.hidden = false;
    modal.querySelector(".qr-close").focus();
    if (mine.length > MAX_HREF) return fallback(host);
    loadEncoder().then(function () {
      if (href === mine) host.innerHTML = svg(mine);
    })["catch"](function () {
      if (href === mine) fallback(host);
    });
  }

  function close() {
    modal.hidden = true;
    if (opener) opener.focus();
  }

  /* After the page's own click handlers: a send they refused stays refused. */
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || !e.target.closest) return;
    var link = e.target.closest("a[href^='sms:']");
    if (!link || !/body=./.test(link.getAttribute("href"))) return;
    e.preventDefault();
    open(link);
  });

  /* While open, keys belong to this dialog, not to the order panel behind it. */
  window.addEventListener("keydown", function (e) {
    if (!modal || modal.hidden) return;
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key !== "Tab") return;
    var stops = modal.querySelectorAll("button"), first = stops[0], last = stops[stops.length - 1];
    if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }, true);
})();
