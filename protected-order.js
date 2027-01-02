/* Private menu pricing. Installed before attribution. A display pass lives only
   in this closure and is never a customer identifier, price or ordering grant.
   The matching draft token opens one unsent text, never an order by itself. */
(function (root) {
  "use strict";
  var here = new URL(root.location.href);
  var fragment = new URLSearchParams(here.hash.slice(1));
  var follower = /^\/[a-z0-9-]+\/welcome\/follower\/?$/.test(here.pathname);
  var signed = fragment.has("pass") || here.searchParams.has("pass") || !!(root.history.state || {}).havnPrivateMenu;
  // A second link to the same city can be a same-document navigation.
  // Do not keep quoting with the first visitor’s context or attribution.
  root.addEventListener("hashchange", function (event) {
    if (!new URLSearchParams(root.location.hash.slice(1)).has("pass")) return;
    event.stopImmediatePropagation();
    var send = document.getElementById("m-send");
    if (send) send.removeAttribute("href");
    document.body.inert = true;
    root.location.reload();
  }, true);
  if (!signed && !follower) return;
  var pass = fragment.get("pass");
  var valid = !signed || (!here.searchParams.has("pass") && fragment.getAll("pass").length === 1 &&
    /^[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{43}$/.test(pass || ""));
  var local = ["127.0.0.1", "localhost", "[::1]"].indexOf(here.hostname) !== -1;
  var origin = local ? here.origin : "https://havnclub.com";
  if (!local && here.origin !== "https://menu.havnclub.com") valid = false;
  if (signed) {
    here.hash = "";
    here.searchParams.delete("pass");
    try {
      root.history.replaceState(Object.assign({}, root.history.state, { havnPrivateMenu: true }), "", here.pathname + here.search);
    } catch (_) { valid = false; }
  }
  if (signed && !/^\/[a-z0-9][a-z0-9-]{0,39}\/?$/.test(here.pathname)) valid = false;
  if (!valid) pass = null;

  function cents(v) { return Number.isSafeInteger(v) && v >= 0; }
  function dollars(v) { return "$" + (v / 100).toFixed(v % 100 ? 2 : 0); }
  function calendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
    var date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  // A later publication or interrupted response cannot authorize an old cart.
  // Cross-check display arithmetic. OS remains the only source of the price.
  function checked(reply, cart, catalogWeek) {
    var q = reply && reply.quote;
    if (!q || !/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(reply.token || "") ||
        reply.weekOf !== catalogWeek || !(Date.parse(reply.expiresAt) > Date.now() + 1000) ||
        !Array.isArray(q.lines) || q.lines.length !== cart.length ||
        !Array.isArray(q.credits) || q.credits.length || !Array.isArray(q.itemCredits) || q.itemCredits.length ||
        q.comp != null || ![q.subtotalCents, q.surchargeCents, q.feeCents, q.welcomeOffCents,
          q.creatorDiscountCents, q.followerDiscountCents, q.totalCents, q.fullCents,
          q.creditCents === undefined ? 0 : q.creditCents].every(cents)) return false;
    var subtotal = 0, surcharge = 0, meals = 0;
    var seen = new Set();
    for (var line of q.lines) {
      var item = cart.find(function (row) { return row.itemId === line.menuItemId; });
      if (!item || seen.has(item.itemId) || line.name !== item.name || line.category !== item.category ||
          item.qty !== line.qty || line.unitCents !== item.unitCents || !cents(line.surchargeCents) ||
          !cents(line.totalCents) || line.qty * line.unitCents + line.surchargeCents !== line.totalCents) return false;
      seen.add(item.itemId);
      subtotal += line.qty * line.unitCents;
      surcharge += line.surchargeCents;
      if (line.category === "meal") meals += line.qty;
    }
    var off = q.followerDiscountCents;
    var creator = q.creatorDiscountCents;
    var credits = q.creditCents || 0;
    var returning = 0;
    if (q.returning !== undefined) {
      if (!q.returning || !['first_timer', 'second_timer', 'inactive'].includes(q.returning.segment) ||
          !cents(q.returning.cents)) return false;
      returning = q.returning.cents;
    }
    if (![subtotal, surcharge, q.fullCents].every(cents) || !Number.isFinite(q.mealEquiv) || q.mealEquiv < meals ||
        subtotal !== q.subtotalCents || surcharge !== q.surchargeCents ||
        subtotal + surcharge + q.feeCents !== q.fullCents ||
        (off && (meals < 7 || off !== Math.min(2500, q.fullCents))) ||
        (credits && (creator || off)) || (follower && (creator || q.welcomeOffCents || credits)) ||
        (follower && returning) ||
        [off, creator, q.welcomeOffCents, returning].filter(Boolean).length > 1) return false;
    return q.totalCents + credits + off + creator + q.welcomeOffCents + returning === q.fullCents;
  }

  function controller(city, status, details) {
    var key = null, active = null, lastTotal = null, lastCart = "", changed = false;
    var serial = 0, timer, request, latest;
    var renewal = null, needsPass = false, renewed = false;
    var send = document.getElementById("m-send");
    var bar = document.getElementById("m-bar-total");
    var gate = document.getElementById("m-gate");
    var sheet = document.getElementById("m-sheet");
    var total = document.getElementById("m-r-total");
    var subtotal = document.getElementById("m-r-sub");
    var credit = document.getElementById("m-r-offer-row");
    var offer = document.getElementById("m-r-offer");
    var offerLabel = document.getElementById("m-r-offer-label");
    send.removeAttribute("href");
    var action = document.createElement("button");
    action.type = "button";
    action.className = "m-send";
    action.hidden = true;
    send.parentElement.insertBefore(action, send);
    var retry, opening = false;
    var rows = ["Extra protein", "Fees", "Credits"].map(function (label) {
      var row = document.createElement("li");
      row.hidden = true;
      row.innerHTML = "<span>" + label + "</span><i></i><span></span>";
      credit.parentElement.insertBefore(row, credit);
      return row;
    });
    gate.setAttribute("role", "status");
    gate.setAttribute("aria-live", "polite");

    function clear() {
      active = null;
      renewal = null;
      serial++;
      clearTimeout(timer);
      if (request) request.abort();
      request = null;
    }
    function controlsFocused() {
      return sheet && !sheet.hidden && sheet.classList.contains("open") &&
        (document.activeElement === action || document.activeElement === send);
    }
    function lock(message, button, callback, shortMessage) {
      // Keep a focused button mounted through the wait, without a working draft.
      var focused = controlsFocused();
      send.removeAttribute("href");
      send.classList.add("m-send-off");
      send.setAttribute("aria-disabled", "true");
      send.textContent = "Send the order text";
      send.hidden = !!button || !!focused;
      action.hidden = !send.hidden;
      action.textContent = button || send.textContent;
      action.classList.toggle("m-send-off", !button);
      if (button) action.removeAttribute("aria-disabled");
      else action.setAttribute("aria-disabled", "true");
      retry = callback;
      credit.hidden = true;
      rows.forEach(function (row) { row.hidden = true; });
      subtotal.textContent = total.textContent = "—";
      bar.textContent = shortMessage || message;
      gate.hidden = false;
      gate.textContent = message;
      if (focused && document.activeElement !== action) action.focus();
    }
    function refresh() {
      key = null;
      if (latest) update(latest);
    }
    // Only the signed-in app can replace a display pass. Keep the open cart
    // and the last confirmed total in this document, never in storage.
    function canRenew() {
      return signed && valid && !follower && root.ReactNativeWebView &&
        typeof root.ReactNativeWebView.postMessage === "function";
    }
    function renew() {
      if (renewal !== null) return;
      clear();
      key = null;
      needsPass = true;
      pass = null;
      if (!canRenew()) return failed(true);
      renewal = String(serial);
      lock("Getting your price…");
      var mine = serial;
      timer = setTimeout(function () {
        if (serial === mine) failed();
      }, 15000);
      try { root.ReactNativeWebView.postMessage("havn:renew:" + renewal); }
      catch (_) { failed(); }
    }
    root.addEventListener("havn:menu-price", function (event) {
      var next = event.detail;
      if (!renewal || !next || next.request !== renewal || !canRenew()) return;
      clear();
      if (typeof next.pass !== "string" || !/^[A-Za-z0-9_-]{24}\.[A-Za-z0-9_-]{43}$/.test(next.pass))
        return failed();
      pass = next.pass;
      needsPass = false;
      renewed = true;
      refresh();
    });
    function refreshPrice() {
      if (canRenew() && active && active.expires <= Date.now() + 1000) return renew();
      refresh();
    }
    function failed(menuChanged) {
      clear();
      key = null;
      if (canRenew() && menuChanged) {
        if (!renewed) return renew();
        needsPass = true;
        pass = null;
        return lock("Check that this week’s menu is still open.", "Try again", renew);
      }
      if (menuChanged) return lock("Open the menu link in your latest Havn text to see your price.",
        "Try again", refresh, "Reopen your Havn text.");
      lock("We couldn’t get your price.", "Try again", refresh);
    }
    function confirm() {
      changed = false;
      display();
      if (!send.hidden && send.hasAttribute("href")) send.focus();
    }
    function ready() {
      var data = status();
      return active && active.key === key && data && data.open && data.menuId === active.menu &&
        data.catalogWeek === active.week && data.deliveryDate === active.delivery && active.expires > Date.now() + 1000;
    }
    function display() {
      if (!ready()) return refresh();
      var focused = controlsFocused();
      var q = active.quote;
      var discount = q.creatorDiscountCents || q.followerDiscountCents || q.welcomeOffCents ||
        (q.returning && q.returning.cents) || 0;
      var amount = dollars(q.totalCents);
      var suffix = follower && q.followerDiscountCents ? " if eligible" : "";
      subtotal.textContent = dollars(q.subtotalCents);
      total.textContent = amount + suffix;
      bar.textContent = amount + suffix;
      [q.surchargeCents, q.feeCents, q.creditCents || 0].forEach(function (v, i) {
        rows[i].hidden = !v;
        rows[i].lastElementChild.textContent = (i === 2 ? "−" : "") + dollars(v);
      });
      credit.hidden = !discount;
      offerLabel.textContent = q.creatorDiscountCents ? "Creator price" :
        q.followerDiscountCents ? "First order · 7+ meals" :
        q.returning && q.returning.cents ? "Returning customer offer" : "Welcome offer";
      offer.textContent = "−" + dollars(discount);
      gate.hidden = !(changed || follower);
      gate.textContent = changed ? "Your total is now " + amount + suffix + "." :
        follower ? "We’ll confirm eligibility by text. $25 off a first order of 7 meals or more." : "";
      action.hidden = !changed;
      action.removeAttribute("aria-disabled");
      action.classList.remove("m-send-off");
      action.textContent = "Confirm " + amount + suffix;
      retry = confirm;
      send.hidden = changed;
      send.classList.toggle("m-send-off", changed);
      if (changed) {
        send.removeAttribute("href");
        send.setAttribute("aria-disabled", "true");
      } else {
        send.removeAttribute("aria-disabled");
        send.textContent = "Send order text · " + amount + suffix;
        send.setAttribute("href", active.href);
      }
      // Respect a move to Close or another control while the request was in flight.
      if (focused) (changed ? action : send).focus();
    }
    action.addEventListener("click", function () { if (retry) retry(); });
    send.addEventListener("click", function (event) {
      if (opening || changed || !ready() || send.getAttribute("href") !== active.href) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!opening && !changed) refreshPrice();
        return;
      }
      opening = true;
      var opened = active;
      // Let the browser open its own unsent Messages composer. A later click
      // requires a fresh draft, even on a same-document return.
      root.setTimeout(function () {
        opening = false;
        if (active !== opened) return;
        clear();
        key = null;
        lock("Need another order text?", "Get a fresh price", refresh);
      }, 0);
    }, true);
    function update(input) {
      latest = input;
      var data = status();
      var cancel = function (reason) {
        clear();
        key = null;
        lock(reason);
      };
      if (!valid) return cancel("Reopen your original menu link to see your price.");
      if (!data || !data.open || data.closedReason !== null || !Array.isArray(data.items) ||
          !data.menuId || !calendarDate(data.catalogWeek) || !calendarDate(data.deliveryDate) || !input.available)
        return cancel("Ordering is currently closed.");
      // The quote names its publication week. The delivery window can fall on a different day.
      var week = data.catalogWeek, delivery = data.deliveryDate;
      var cart = [];
      var equivalents = 0;
      for (var line of input.lines) {
        var matched = data.items.filter(function (row) {
          return row.slot === line.slot && row.available === true && row.name === line.name;
        });
        if (matched.length !== 1) return cancel("The menu changed. Please reopen your menu.");
        var row = matched[0];
        if (!cents(row.unitCents) || !row.id || !Number.isSafeInteger(line.qty) || line.qty < 1 || line.qty > 50 ||
            !["meal", "side", "add_on"].includes(row.category)) return cancel("Please check the number of items.");
        if (line.note.length > 500) return cancel("Shorten the notes for " + line.name + ".");
        equivalents += row.category === "side" ? line.qty / 3 : line.qty;
        cart.push({ itemId: row.id, qty: line.qty, note: line.note,
          name: row.name, category: row.category, unitCents: row.unitCents });
      }
      var min = data.prices && data.prices.minimumMealEquiv;
      if (!cart.length) return cancel("Choose your meals.");
      if (!Number.isFinite(min) || min < 0) return cancel("Please reopen your menu.");
      if (equivalents + 1e-9 < min) {
        var need = Math.ceil(min - equivalents - 1e-9);
        return cancel("Add " + need + " more " + (need === 1 ? "meal." : "meals."));
      }
      var extra = details(input.window, input.container);
      if (!extra || !extra.windowId || !extra.container || !/^\+1\d{10}$/.test(extra.number))
        return cancel("Check your delivery and container choices.");
      var basket = JSON.stringify([input.lines, input.window, input.container]);
      var identity = JSON.stringify([cart, extra, data.menuId, week, delivery, input.text]);
      var text = (follower ? "Hi Chef, Here's my first week:" : "Hi Chef, Here's my order:") +
        "\n\n" + input.text + "\n\n(";
      var prefix = "sms:" + extra.number + "?&body=";
      // The native composer accepts at most 4,500 encoded characters. A
      // six-character quote token never changes the encoded length.
      try {
        if (prefix.length + encodeURIComponent(text + "AAAAAA)").length > 4500)
          return cancel("Your order text is too long. Shorten the notes or remove an item.");
      } catch (_) { return cancel("Check the notes for an incomplete character."); }
      if (needsPass) return renew();
      if (identity === key && active && ready()) return display();
      if (identity === key && !active) return lock("Getting your price…");
      clear();
      key = identity;
      var mine = serial;
      var fields = {
        citySlug: city, menuId: data.menuId, windowId: extra.windowId, container: extra.container,
        landingPath: follower ? "/" + city + "/welcome/follower" : "/" + city,
        lines: cart.map(function (row) {
          return Object.assign({ itemId: row.itemId, qty: row.qty }, row.note ? { note: row.note } : {});
        })
      };
      if (signed) fields.displayPass = pass;
      lock("Getting your price…");
      timer = setTimeout(function () {
        if (mine !== serial) return;
        request = new AbortController();
        var limit = setTimeout(function () { if (mine === serial && request) request.abort(); }, 6000);
        root.fetch(origin + "/api/public/order-drafts", {
          method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
          headers: { "Content-Type": "application/json" }, referrerPolicy: "no-referrer",
          body: JSON.stringify(fields), signal: request.signal
        }).then(function (res) {
          // Stale menus and unavailable prices share one public recovery path.
          // Never display a response reason or infer an account or rollout state.
          if (res.status === 422) return res.json().then(function (issue) {
            if (mine === serial) failed(issue && issue.error === "menu_changed");
          });
          if (!res.ok) throw new Error("No price");
          return res.json();
        }).then(function (reply) {
          if (mine !== serial) return;
          if (!checked(reply, cart, week)) {
            if (canRenew() && reply && Date.parse(reply.expiresAt) <= Date.now() + 1000) return failed(true);
            return failed();
          }
          request = null;
          renewed = false;
          var price = reply.quote.totalCents;
          var token = reply.token;
          var seen = lastCart === basket && lastTotal !== null;
          changed = seen && (changed || price !== lastTotal);
          lastTotal = price;
          lastCart = basket;
          active = { key: identity, quote: reply.quote, menu: fields.menuId, week: week, delivery: delivery,
            expires: Date.parse(reply.expiresAt), href: prefix + encodeURIComponent(text + token + ")") };
          display();
          timer = setTimeout(function () {
            if (mine === serial) refreshPrice();
          }, Math.min(2147483647, Math.max(1, active.expires - Date.now() - 1000)));
        }).catch(function () {
          if (mine === serial) failed();
        }).finally(function () { clearTimeout(limit); });
      }, 220);
    }
    root.addEventListener("focus", function () { if (active && !ready()) refreshPrice(); });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && active && !ready()) refreshPrice();
    });
    return update;
  }

  root.HAVN_ORDER_QUOTE = Object.freeze({ follower: follower, valid: valid, controller: controller });
})(window);
