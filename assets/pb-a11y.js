/**
 * Planet Beauty — ADA patches for app-injected markup (Boost, Rebuy, UserWay).
 * Theme liquid cannot name those nodes; this observer labels them after render.
 * Does not touch #rebuy-cart / .rebuy-cart (Rebuy cart is configured in Rebuy).
 * Safe to remove with pb-a11y.css.
 */
/* Speed (Dec 22): one shared observer for every ADA patch below, instead of one each.
   Skips <head> churn and our own nodes. Urgent fixes (cart drawer, slides, pager, cart quiet)
   still run on the next frame; label-only fixes run at most every 250ms, plus one sweep
   after load when the browser is idle and after a resize. Fix logic is unchanged. */
(function () {
  if (window.__pbA11yHub) return;
  var subs = [], frameQ = false, lazyT = null, mo = null, attrs = {};
  function own(n) { return !!(n && (n.__pbOwn || (n.parentNode && n.parentNode.__pbOwn))); }
  function allOwn(list) { for (var i = 0; i < list.length; i++) if (!own(list[i])) return false; return true; }
  function call(sub) { try { sub.run(); } catch (e) { setTimeout(function () { throw e; }); } }
  function runFrame() { frameQ = false; subs.forEach(function (x) { if (!x.lazy && x.dirty) { x.dirty = false; call(x); } }); }
  function runLazy() { lazyT = null; subs.forEach(function (x) { if (x.lazy && x.dirty) { x.dirty = false; call(x); } }); }
  function schedule() {
    var f = false, l = false;
    subs.forEach(function (x) { if (x.dirty) { if (x.lazy) l = true; else f = true; } });
    if (f && !frameQ) { frameQ = true; requestAnimationFrame(runFrame); }
    if (l && !lazyT) lazyT = setTimeout(function () { requestAnimationFrame(runLazy); }, 250);
  }
  function sweepAll(lazyOnly) { subs.forEach(function (x) { if (!lazyOnly || x.lazy) x.dirty = true; }); schedule(); }
  function onRecords(list) {
    var head = document.head;
    for (var i = 0; i < list.length; i++) {
      var m = list[i], t = m.target;
      if (head && (t === head || head.contains(t))) continue;
      if (own(t)) continue;
      if (m.type === 'childList' && allOwn(m.addedNodes) && allOwn(m.removedNodes)) continue;
      for (var j = 0; j < subs.length; j++) {
        var x = subs[j];
        if (x.off) continue;
        if (x.sync && x.sync(m)) continue;
        if (m.type === 'childList' ? x.childList : m.type === 'characterData' ? x.chars : x.attrs.indexOf(m.attributeName) > -1) x.dirty = true;
      }
    }
    schedule();
  }
  function on(o) {
    var x = { run: o.run, sync: o.sync, lazy: !!o.lazy, childList: o.childList !== false, chars: !!o.chars, attrs: o.attrs || [], dirty: false, off: false };
    subs.push(x);
    x.attrs.forEach(function (a) { attrs[a] = 1; });
    if (!window.MutationObserver) return x;
    if (!mo) mo = new MutationObserver(onRecords);
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: Object.keys(attrs) });
    return x;
  }
  window.addEventListener('load', function () {
    var go = function () { sweepAll(false); };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 3000 }); else setTimeout(go, 1000);
  });
  var rz = null;
  window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { sweepAll(true); }, 200); });
  window.__pbA11yHub = { on: on, own: function (n) { if (n) n.__pbOwn = 1; return n; } };
})();
(function () {
  var QUICK_VIEW = 'Quick view';
  var NEXT_PAGE = 'Next page';
  var PREV_PAGE = 'Previous page';

  function inRebuyCart(el) {
    return !!(el && el.closest && el.closest('#rebuy-cart, .rebuy-cart'));
  }

  function name(el, label) {
    if (!el || el.getAttribute('aria-label')) return;
    el.setAttribute('aria-label', label);
  }

  function decorate(root) {
    var scope = root && root.querySelectorAll ? root : document;

    scope.querySelectorAll('.boost-sd__btn-quick-view').forEach(function (btn) {
      name(btn, QUICK_VIEW);
    });

    scope.querySelectorAll('.boost-sd__pagination-button--next').forEach(function (btn) {
      name(btn, NEXT_PAGE);
    });

    scope.querySelectorAll('.boost-sd__pagination-button--previous, .boost-sd__pagination-button--prev').forEach(function (btn) {
      name(btn, PREV_PAGE);
    });

    scope.querySelectorAll('.boost-sd__product-image-img--second').forEach(function (img) {
      if (img.getAttribute('alt')) img.setAttribute('alt', '');
    });

    /* Boost titles are lowercase + inline text-transform: capitalize, so the
       code after "Item No." renders as "Babntchv15". Uppercase the code only.
       Edits the text node in place so Boost's React tree stays intact. */
    scope.querySelectorAll('.boost-sd__product-title').forEach(function (title) {
      title.childNodes.forEach(function (node) {
        if (node.nodeType !== 3) return;
        var fixed = node.data.replace(/(item\s+no\.?\s*)([a-z0-9][a-z0-9\-\/.]*)/gi, function (m, label, code) {
          return label + code.toUpperCase();
        });
        if (fixed !== node.data) node.data = fixed;
      });
    });

    /* Filename-like alts (F30): Marvis_Whitening_Mint_Toothpaste_75ml */
    scope.querySelectorAll('img[alt]').forEach(function (img) {
      var alt = img.getAttribute('alt') || '';
      if (!alt || /\s/.test(alt)) return;
      if (alt.indexOf('_') === -1 && !/\.(jpe?g|png|gif|webp|svg)$/i.test(alt)) return;
      img.setAttribute(
        'alt',
        alt.replace(/_/g, ' ').replace(/\.(jpe?g|png|gif|webp|svg)$/i, '').trim()
      );
    });

    /* UserWay decorative wheel: alt="" + role=presentation is invalid. */
    scope.querySelectorAll('img[data-uw-rm-ignore][alt=""][role]').forEach(function (img) {
      img.removeAttribute('role');
    });

    /* listbox cannot have aria-expanded */
    scope.querySelectorAll('.predictive-search-dropdown[aria-expanded]').forEach(function (el) {
      el.removeAttribute('aria-expanded');
    });

    fixSlides();
    decorateRest(scope);
  }
  function fixSlides() {
    /* Hidden slideshow slides were aria-hidden but still tabbable.
       Resource-list cards (Shop by Category) stay clickable while peeking —
       the last slide never clears the slideshow's 70% visibility bar. */
    document.querySelectorAll('slideshow-slide').forEach(function (slide) {
      if (slide.closest('.resource-list__carousel')) {
        if (slide.getAttribute('aria-hidden') !== 'true') slide.removeAttribute('inert');
        return;
      }
      if (slide.getAttribute('aria-hidden') === 'true') {
        if (!slide.hasAttribute('inert')) slide.setAttribute('inert', '');
      } else {
        slide.removeAttribute('inert');
      }
    });
  }
  function decorateRest(scope) {
    /* Rebuy homepage cards: aria-label on a generic div. Skip cart. */
    scope.querySelectorAll('.rebuy-product-block[aria-label]').forEach(function (el) {
      if (inRebuyCart(el) || el.getAttribute('role') === 'group') return;
      el.setAttribute('role', 'group');
    });

    scope.querySelectorAll('.rebuy-checkbox-label').forEach(function (label) {
      if (inRebuyCart(label) || label.textContent.trim()) return;
      var block = label.closest('.rebuy-product-block');
      var title = block && block.querySelector('.rebuy-product-title');
      var span = window.__pbA11yHub.own(document.createElement('span'));
      span.className = 'visually-hidden';
      span.textContent = title ? 'Include ' + title.textContent.trim() : 'Include this item';
      label.appendChild(span);
    });

    scope.querySelectorAll('select.rebuy-select').forEach(function (select) {
      if (inRebuyCart(select)) return;
      if (select.id && document.querySelector('label[for="' + select.id + '"]')) return;
      if (select.getAttribute('aria-label')) return;
      var block = select.closest('.rebuy-product-block');
      var title = block && block.querySelector('.rebuy-product-title');
      select.setAttribute('aria-label', title ? 'Variant for ' + title.textContent.trim() : 'Product variant');
    });

    scope.querySelectorAll('label.rebuy-color-label').forEach(function (label) {
      if (inRebuyCart(label) || label.textContent.trim()) return;
      var text = label.getAttribute('title') || label.getAttribute('aria-label');
      if (!text) return;
      var span = window.__pbA11yHub.own(document.createElement('span'));
      span.className = 'visually-hidden';
      span.textContent = text;
      label.appendChild(span);
    });

    scope.querySelectorAll('.flickity-prev-next-button, .flickity-button').forEach(function (btn) {
      if (inRebuyCart(btn) || btn.getAttribute('aria-label')) return;
      if (btn.classList.contains('previous')) name(btn, 'Previous');
      else if (btn.classList.contains('next')) name(btn, 'Next');
    });
  }

  function run() {
    decorate(document);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }

  window.__pbA11yHub.on({ lazy: true, run: run });
  window.__pbA11yHub.on({ attrs: ['aria-hidden'], run: fixSlides });
})();

/* ==========================================================================
   ADA Step 1 (Oct 26, 2026) — built on the duplicate theme only.
   #1 Rebuy cart drawer inert when closed, #3 variant change announced,
   #4 Boost card links/buttons name the product, #5 Boost sale/regular price
   labels, #10 Boost filter toggles expose open/closed, #11 cart count announced.
   Rollback: restore the previous pb-a11y.js (saved as orig/pb-a11y.js).
   ========================================================================== */
(function () {
  if (window.__pbAdaStep1) return;
  window.__pbAdaStep1 = true;

  /* ---------- shared polite live region ---------- */
  var live;
  function liveRegion() {
    if (live && document.body.contains(live)) return live;
    live = window.__pbA11yHub.own(document.createElement('div'));
    live.id = 'pb-a11y-status';
    live.className = 'visually-hidden';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    document.body.appendChild(live);
    return live;
  }
  var announceTimer;
  function announce(msg) {
    if (!msg) return;
    var el = liveRegion();
    clearTimeout(announceTimer);
    el.textContent = '';
    announceTimer = setTimeout(function () { el.textContent = msg; }, 120);
  }
  function srSpan(text) {
    var s = window.__pbA11yHub.own(document.createElement('span'));
    s.className = 'visually-hidden pb-sr';
    s.textContent = text;
    return s;
  }
  function clean(t) {
    return (t || '').replace(/\s+/g, ' ').replace(/\s*\(\$[\d,.]+\s*value\)/i, '').trim();
  }

  /* ---------- #4 + #5 Boost product cards ---------- */
  function fixBoostCards(scope) {
    scope.querySelectorAll('.boost-sd__product-item').forEach(function (card) {
      var img = card.querySelector('.boost-sd__product-image-img--main');
      var alt = img && img.getAttribute('alt');
      var tEl = card.querySelector('.boost-sd__product-title');
      var title = clean(alt && !/_/.test(alt) ? alt.split(' / ')[0] : (tEl && tEl.textContent));
      if (!title) return;
      var imgLink = card.querySelector('a.boost-sd__product-link-image');
      if (imgLink && imgLink.getAttribute('aria-label') !== title) imgLink.setAttribute('aria-label', title);
      var atc = card.querySelector('.boost-sd__btn-add-to-cart');
      if (atc) {
        var a = 'Add ' + title + ' to cart';
        if (atc.getAttribute('aria-label') !== a) atc.setAttribute('aria-label', a);
      }
      var qv = card.querySelector('.boost-sd__btn-quick-view');
      if (qv) {
        var q = 'Quick view: ' + title;
        if (qv.getAttribute('aria-label') !== q) qv.setAttribute('aria-label', q);
      }
      var priceWrap = card.querySelector('.boost-sd__product-price-content');
      if (priceWrap) {
        var compare = priceWrap.querySelector('.boost-sd__format-currency--price-compare');
        if (compare) {
          if (!compare.querySelector('.pb-sr')) compare.insertBefore(srSpan('Regular price '), compare.firstChild);
          var sale = [].filter.call(priceWrap.querySelectorAll('.boost-sd__format-currency'), function (n) {
            return !n.classList.contains('boost-sd__format-currency--price-compare');
          })[0];
          if (sale && !sale.querySelector('.pb-sr')) sale.insertBefore(srSpan('Sale price '), sale.firstChild);
        }
      }
    });
  }

  /* ---------- #10 Boost filter toggles ---------- */
  function fixBoostFilters(scope) {
    scope.querySelectorAll('.boost-sd__filter-option-title').forEach(function (btn) {
      var label = btn.closest('.boost-sd__filter-option-label');
      if (!label) return;
      var open = !label.classList.contains('boost-sd__filter-option-label--collapsed');
      var v = open ? 'true' : 'false';
      if (btn.getAttribute('aria-expanded') !== v) btn.setAttribute('aria-expanded', v);
    });
  }

  /* ---------- #1 Rebuy cart drawer: not reachable by Tab while closed ---------- */
  function rebuyOpen(el) {
    if (el.getAttribute('aria-hidden') === 'false') return true;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    return /\b(is-visible|visible|rebuy-cart--open|open)\b/.test(el.className);
  }
  function fixRebuyDrawer() {
    var el = document.getElementById('rebuy-cart');
    if (!el) return;
    if (rebuyOpen(el)) {
      if (el.hasAttribute('inert')) el.removeAttribute('inert');
    } else if (!el.hasAttribute('inert')) {
      el.setAttribute('inert', '');
    }
  }

  /* ---------- #11 cart count announced ---------- */
  var lastCount = null;
  function readCartCount() {
    var el = document.querySelector('[ref="cartBubbleCount"]');
    if (!el) return null;
    var n = parseInt((el.textContent || '').trim(), 10);
    if (isNaN(n)) n = parseInt(el.getAttribute('data-minicart-count') || '0', 10) || 0;
    return n;
  }
  function watchCartCount() {
    var n = readCartCount();
    if (n === null) return;
    if (lastCount === null) { lastCount = n; return; }
    if (n !== lastCount) {
      lastCount = n;
      /* Batch 3 #1 (Dec 8): header status region announces cart changes */
    }
  }

  /* ---------- #3 variant change announced (price + stock) ---------- */
  document.addEventListener('variant:update', function (e) {
    var section = (e.target && e.target.closest && e.target.closest('.shopify-section')) || document;
    var variant = e.detail && e.detail.resource;
    setTimeout(function () {
      var price = section.querySelector('[ref="priceContainer"]');
      var text = '';
      if (price) {
        var c = price.cloneNode(true);
        c.querySelectorAll('.price__hidden, .volume-pricing-note').forEach(function (n) { n.remove(); });
        text = c.textContent.replace(/\s+/g, ' ').trim();
      }
      var stock = '';
      if (variant && typeof variant.available === 'boolean') stock = variant.available ? 'In stock' : 'Sold out';
      var inv = section.querySelector('.product-inventory__status, [class*="product-inventory"]');
      if (inv && inv.textContent.trim()) stock = inv.textContent.replace(/\s+/g, ' ').trim();
      announce([text, stock].filter(Boolean).join('. '));
    }, 350);
  });

  /* ---------- run + observe ---------- */
  function runAll() {
    fixBoostCards(document);
    fixBoostFilters(document);
    fixRebuyDrawer();
    watchCartCount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runAll);
  else runAll();
  window.__pbA11yHub.on({ chars: true, attrs: ['class', 'aria-hidden'], run: runAll });
})();

/* ==========================================================================
   ADA Batch 2 (Dec 4, 2026), approved by Marcelo Dec 3.
   #6 Rebuy widget quantity boxes named "Quantity, <product>" (not the cart).
   #10 Boost price slider handles named "Minimum price" / "Maximum price".
   Mobile sticky "Add to cart" bar button named "Add to cart, <product>".
   Rollback: restore the previous pb-a11y.js (saved Dec 4 before this edit).
   ========================================================================== */
(function () {
  if (window.__pbAdaBatch2) return;
  window.__pbAdaBatch2 = true;

  function clean(t) { return (t || '').replace(/\s+/g, ' ').trim(); }
  function setOurs(el, label) {
    if (!el || !label) return;
    var cur = el.getAttribute('aria-label');
    if (cur && !el.hasAttribute('data-pb-name')) return; /* never override an app's own name */
    if (cur !== label) {
      el.setAttribute('aria-label', label);
      el.setAttribute('data-pb-name', '');
    }
  }

  function run() {
    /* #6 Rebuy widget quantity boxes */
    document.querySelectorAll('.rebuy-widget input[type="number"], .rebuy-widget input[class*="quantity"], .rebuy-widget select[class*="quantity"]').forEach(function (el) {
      if (el.closest('#rebuy-cart, .rebuy-cart')) return;
      if (el.id && document.querySelector('label[for="' + el.id + '"]')) return;
      var block = el.closest('.rebuy-product-block');
      var title = block && block.querySelector('.rebuy-product-title');
      setOurs(el, title ? 'Quantity, ' + clean(title.textContent) : 'Quantity');
    });

    /* #10 Boost price range slider handles */
    document.querySelectorAll('.noUi-handle[role="slider"]').forEach(function (h) {
      if (h.getAttribute('aria-labelledby')) return;
      if (h.classList.contains('noUi-handle-lower')) setOurs(h, 'Minimum price');
      else if (h.classList.contains('noUi-handle-upper')) setOurs(h, 'Maximum price');
    });

    /* Sticky "Add to cart" bar: the text is hidden on phones, so name it */
    document.querySelectorAll('.sticky-add-to-cart__button').forEach(function (btn) {
      var h1 = document.querySelector('main h1') || document.querySelector('h1');
      var product = clean(h1 && h1.textContent);
      var shown = clean(btn.innerText);
      var action = shown ? shown.charAt(0).toUpperCase() + shown.slice(1).toLowerCase() : (btn.disabled ? 'Sold out' : 'Add to cart');
      setOurs(btn, product ? action + ', ' + product : action);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
  window.__pbA11yHub.on({ lazy: true, attrs: ['disabled'], run: run });
})();
/* ==========================================================================
   ADA Batch 3 (Dec 8, 2026), approved by Marcelo Dec 4 ("Approved batch 3").
   #4 Boost pagination: nav landmark "Pagination", buttons named "Page N",
   aria-current on the current page, "Page N of M loaded" announced and focus
   moved to the top of the product grid after a page change.
   Rollback: restore the previous pb-a11y.js (saved Dec 8 before this edit).
   ========================================================================== */
(function () {
  if (window.__pbAdaBatch3) return;
  window.__pbAdaBatch3 = true;

  var status;
  function say(msg) {
    if (!status || !document.body.contains(status)) {
      status = window.__pbA11yHub.own(document.createElement('div'));
      status.id = 'pb-a11y-page-status';
      status.className = 'visually-hidden';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.setAttribute('aria-atomic', 'true');
      document.body.appendChild(status);
    }
    status.textContent = '';
    setTimeout(function () { status.textContent = msg; }, 150);
  }

  var lastPage = null;
  var pagerUsedAt = 0;

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.boost-sd__pagination')) pagerUsedAt = Date.now();
  }, true);
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('.boost-sd__pagination')) pagerUsedAt = Date.now();
  }, true);

  function set(el, attr, val) {
    if (el.getAttribute(attr) !== val) el.setAttribute(attr, val);
  }

  function run() {
    var pager = document.querySelector('.boost-sd__pagination');
    if (!pager) return;
    set(pager, 'role', 'navigation');
    set(pager, 'aria-label', 'Pagination');

    var current = null;
    var total = 0;
    pager.querySelectorAll('.boost-sd__pagination-number').forEach(function (btn) {
      var n = parseInt((btn.textContent || '').trim(), 10);
      if (isNaN(n)) {
        set(btn, 'aria-hidden', 'true');
        return;
      }
      if (n > total) total = n;
      if (btn.classList.contains('boost-sd__pagination-number--active')) {
        current = n;
        set(btn, 'aria-current', 'page');
        set(btn, 'aria-label', 'Page ' + n + ', current page');
      } else {
        if (btn.hasAttribute('aria-current')) btn.removeAttribute('aria-current');
        set(btn, 'aria-label', 'Page ' + n);
      }
    });
    if (current === null) return;

    if (lastPage !== null && current !== lastPage && Date.now() - pagerUsedAt < 15000) {
      pagerUsedAt = 0;
      say('Page ' + current + (total ? ' of ' + total : '') + ' loaded');
      var grid = document.querySelector('.boost-sd__product-list');
      if (grid) {
        set(grid, 'tabindex', '-1');
        set(grid, 'aria-label', 'Products, page ' + current);
        grid.focus();
      }
    }
    lastPage = current;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
  window.__pbA11yHub.on({ chars: true, attrs: ['class'], run: run });
})();
/* Batch 3 S2 (Dec 8): #6 slideshow dots/thumbnails use aria-current, #7 landmark labels + header list + PDP image scroller */
(function () {
  if (window.__pbAdaS2) return; window.__pbAdaS2 = true;
  function fixSelected(el) {
    if (!el.hasAttribute('aria-selected')) return;
    var on = el.getAttribute('aria-selected') === 'true';
    el.removeAttribute('aria-selected');
    if (on) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
  }
  function run() {
    document.querySelectorAll('slideshow-controls button[aria-selected], .dialog-thumbnails-list__thumbnail[aria-selected]').forEach(fixSelected); /* Step 4 (Dec 10): PDP zoom dialog thumbnails too */
    var bar = document.querySelector('aside.announcement-bar:not([aria-label])');
    if (bar) bar.setAttribute('aria-label', 'Announcements');
    document.querySelectorAll('.menu__details > nav.details-content:not([aria-label])').forEach(function (nav) {
      var sum = nav.parentElement.querySelector('summary');
      var name = sum ? sum.textContent.split('\n').map(function (s) { return s.trim(); }).filter(Boolean)[0] : '';
      if (name) nav.setAttribute('aria-label', name);
    });
    document.querySelectorAll('ul.overflow-menu > li[role="presentation"]').forEach(function (li) { li.removeAttribute('role'); });
    var slides = document.querySelector('media-gallery slideshow-slides[tabindex="-1"]');
    if (slides && slides.scrollWidth > slides.clientWidth + 2) {
      slides.setAttribute('tabindex', '0');
      if (!slides.hasAttribute('aria-label')) slides.setAttribute('aria-label', 'Product images');
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  window.__pbA11yHub.on({ lazy: true, attrs: ['aria-selected', 'role', 'tabindex'], run: run, sync: function (m) {
    if (m.type === 'attributes' && m.attributeName === 'aria-selected' && m.target.closest && (m.target.closest('slideshow-controls') || m.target.classList.contains('dialog-thumbnails-list__thumbnail'))) { fixSelected(m.target); return true; }
    return false;
  } });
})();
/* Batch 3 S3 (Dec 8): #8 desktop mega menu opens on Enter/Space/ArrowDown, not on Tab focus; Escape closes */
(function () {
  if (window.__pbAdaS3Menu) return; window.__pbAdaS3Menu = true;
  var TOP = 'header-menu a.menu-list__link[aria-haspopup="true"]';
  var opening = false;
  function topLink(t) { return t && t.matches && t.matches(TOP) && !t.closest('[slot="overflow"]') ? t : null; }
  function block(e) { if (!opening && topLink(e.target)) e.stopPropagation(); }
  window.addEventListener('focus', block, true);
  window.addEventListener('focusin', block, true);
  function setOpen(link, open) {
    var li = link.closest('.menu-list__list-item');
    if (!li) return;
    opening = true;
    li.dispatchEvent(new PointerEvent(open ? 'pointerenter' : 'pointerleave', { bubbles: false }));
    opening = false;
  }
  document.addEventListener('keydown', function (e) {
    var link = topLink(e.target);
    if (link) {
      var isOpen = link.getAttribute('aria-expanded') === 'true';
      if (e.key === ' ' || e.key === 'ArrowDown' || (e.key === 'Enter' && !isOpen)) { e.preventDefault(); if (!isOpen) setOpen(link, true); return; }
      if (e.key === 'Escape' && isOpen) { e.preventDefault(); setOpen(link, false); return; }
      return;
    }
    if (e.key === 'Escape' && e.target.closest) {
      var sub = e.target.closest('header-menu .menu-list__submenu');
      var li = sub && sub.closest('.menu-list__list-item');
      var top = li && li.querySelector(TOP);
      if (top) { e.preventDefault(); top.focus(); setOpen(top, false); }
    }
  }, true);
})();
/* Batch 3 S3 (Dec 8): #9 contact + login forms show field errors in the page (aria-invalid + message), focus the first one */
(function () {
  if (window.__pbAdaS3Forms) return; window.__pbAdaS3Forms = true;
  var FORMS = '#pbct-form, #customer_login';
  function msgFor(el) {
    var v = (el.value || '').trim();
    if (el.type === 'email') return !v ? 'Enter your email address.' : (el.validity && el.validity.typeMismatch ? 'Enter a valid email address, like name@example.com.' : '');
    if (el.type === 'password') return v ? '' : 'Enter your password.';
    return v ? '' : 'This field is required.';
  }
  function setErr(el, msg) {
    var id = 'pb-err-' + (el.id || el.name || '').replace(/[^\w-]/g, '_');
    var p = document.getElementById(id);
    if (!msg) {
      if (p) p.remove();
      el.removeAttribute('aria-invalid');
      var d = (el.getAttribute('aria-describedby') || '').split(' ').filter(function (x) { return x && x !== id; }).join(' ');
      if (d) el.setAttribute('aria-describedby', d); else el.removeAttribute('aria-describedby');
      return;
    }
    if (!p) {
      p = window.__pbA11yHub.own(document.createElement('p'));
      p.id = id; p.className = 'pb-field-error';
      p.style.cssText = 'color:#b3261e;font-size:14px;line-height:1.4;margin:6px 0 0;';
      el.insertAdjacentElement('afterend', p);
    }
    p.textContent = msg;
    el.setAttribute('aria-invalid', 'true');
    var ids = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean);
    if (ids.indexOf(id) < 0) { ids.push(id); el.setAttribute('aria-describedby', ids.join(' ')); }
  }
  window.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f.matches || !f.matches(FORMS)) return;
    var first = null;
    f.querySelectorAll('input[required], textarea[required], select[required]').forEach(function (el) {
      var m = msgFor(el); setErr(el, m); if (m && !first) first = el;
    });
    if (first) { e.preventDefault(); e.stopImmediatePropagation(); first.focus(); }
  }, true);
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el.getAttribute && el.getAttribute('aria-invalid') === 'true' && el.closest && el.closest(FORMS)) setErr(el, msgFor(el));
  }, true);
})();
/* Batch 3 S3 (Dec 8): #2 "You may also like" (cart) + "Your Kinda Vibe" (PDP) headings read as level 2 (they follow the H1) */
(function () {
  if (window.__pbAdaS3Head) return; window.__pbAdaS3Head = true;
  function run() {
    var all = null;
    document.querySelectorAll('[id*="__product_recommendations"] h3:not([aria-level]), [id*="__product_list"] h3:not([aria-level])').forEach(function (h) {
      if (!all) all = Array.prototype.filter.call(document.querySelectorAll('h1,h2,h3,h4,h5,h6'), function (x) { return x.offsetParent; });
      var i = all.indexOf(h);
      if (i > 0 && all[i - 1].tagName === 'H1') h.setAttribute('aria-level', '2');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  window.addEventListener('load', run);
  window.__pbA11yHub.on({ lazy: true, run: run });
})();

/* Batch 3 (Dec 8) #1b: when Rebuy Smart Cart is running, only Rebuy's cart message is spoken (theme "Added" + header cart status go quiet) */
(function () { if (window.__pbAdaCartQuiet) return; window.__pbAdaCartQuiet = true; function rebuyOn() { return !!(window.Rebuy && window.Rebuy.SmartCart && typeof window.Rebuy.SmartCart.show === 'function'); } function quiet() { if (!rebuyOn()) return; document.querySelectorAll('header-actions [data-testid="cart-count-live-region"], product-form-component [ref="liveRegion"]').forEach(function (el) { if (el.getAttribute('aria-live') === 'off') return; el.setAttribute('aria-live', 'off'); el.removeAttribute('role'); }); } document.addEventListener('rebuy:ready', quiet); window.addEventListener('load', quiet); window.__pbA11yHub.on({ run: quiet }); quiet(); })();

/* Batch 3 (Dec 9) #10: Attentive sign-up pop-up: a shopper already using the keyboard keeps their place; the unit opens from a labeled button instead. Mouse/touch visits unchanged. */
(function () { if (window.__pbAdaAttn) return; window.__pbAdaAttn = true; var KEYS = { Tab: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Enter: 1, ' ': 1 }; var kb = false, last = null, opening = false, handled = false, btn = null; window.addEventListener('keydown', function (e) { if (KEYS[e.key]) kb = true; }, true); ['pointerdown', 'touchstart'].forEach(function (t) { window.addEventListener(t, function (e) { if (e.isTrusted) kb = false; }, true); }); document.addEventListener('focusin', function (e) { var t = e.target; if (!t || t === document.body || t.id === 'attentive_creative' || (t.closest && (t.closest('#attentive_overlay') || t.closest('#pb-attn-open')))) return; last = t; }, true); function api() { return window.__attentive && typeof window.__attentive.hide === 'function' && typeof window.__attentive.trigger === 'function' ? window.__attentive : null; } function backToShopper() { var t = (last && document.contains(last) && last.offsetParent !== null) ? last : btn; if (t) { try { t.focus({ preventScroll: true }); } catch (e) {} } } function makeButton() { if (btn) return btn; btn = window.__pbA11yHub.own(document.createElement('button')); btn.type = 'button'; btn.id = 'pb-attn-open'; btn.className = 'pb-attn-open'; btn.textContent = 'Get 20% off – sign up for texts'; btn.addEventListener('click', function () { var a = api(); if (!a) return; opening = true; btn.setAttribute('aria-expanded', 'true'); a.trigger(); var tries = 0; (function focusUnit() { var f = document.getElementById('attentive_creative'); if (f) { try { f.focus(); } catch (e) {} return; } if (++tries < 40) setTimeout(focusUnit, 100); })(); }); btn.setAttribute('aria-expanded', 'false'); var skip = document.querySelector('a.skip-to-content-link, a[href="#MainContent"]'); if (skip && skip.parentNode) skip.parentNode.insertBefore(btn, skip.nextSibling); else document.body.insertBefore(btn, document.body.firstChild); return btn; } function onOverlay(o) { if (opening) return; if (handled || !kb) return; var a = api(); if (!a) return; handled = true; a.hide(); makeButton(); backToShopper(); setTimeout(backToShopper, 0); } window.__pbA11yHub.on({ childList: false, run: function () {}, sync: function (m) { var j; if (m.type !== 'childList') return false; for (j = 0; j < m.addedNodes.length; j++) { var n = m.addedNodes[j]; if (n.id === 'attentive_overlay') onOverlay(n); } for (j = 0; j < m.removedNodes.length; j++) { if (m.removedNodes[j].id === 'attentive_overlay' && opening) { opening = false; if (btn) { btn.setAttribute('aria-expanded', 'false'); btn.focus({ preventScroll: true }); btn.addEventListener('blur', function () { if (btn) { btn.remove(); btn = null; } }, { once: true }); } } } return false; } }); })();

/* Step 4 re-test (Dec 10): #19/#11 Tapcart app banner (phones) uses role=banner, so screen readers hear two page banners. Relabel it as a named region. Only runs if the banner is there. */
(function(){function fix(){var t=document.getElementById('tapcart-web-banner');if(t&&t.getAttribute('role')==='banner'){t.setAttribute('role','region');if(!t.getAttribute('aria-label'))t.setAttribute('aria-label','Get the Planet Beauty app');}}fix();var n=0;var sub=window.__pbA11yHub.on({lazy:true,attrs:['role'],run:function(){fix();if(document.getElementById('tapcart-web-banner')&&++n>20)sub.off=true;}});setTimeout(function(){sub.off=true;},30000);})();

/* Step 4 re-test (Dec 10): Judge.me review pop-up card "full review" link (role=button) has no name. Give it one. */
(function(){function fix(){document.querySelectorAll('.jdgm-popup-card__full-rev-link').forEach(function(a){if(!a.getAttribute('aria-label')&&!(a.textContent||'').trim())a.setAttribute('aria-label','Read full review');});}fix();window.__pbA11yHub.on({lazy:true,run:fix});})();
