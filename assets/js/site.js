/* ============================================================
   Господин Дом — подстановка данных из site-data.js
   Контакты, мессенджеры, цены, допы и расчёт итоговой суммы.
   ============================================================ */
(function () {
  'use strict';

  var D = window.SITE_DATA || {};
  var C = D.contacts || {};
  var L = D.links || {};

  function fmt(n) {
    return Number(n).toLocaleString('ru-RU').replace(/\u00A0/g, ' ') + ' ₽';
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* --- 1. Контакты и мессенджеры --- */
  function initContacts() {
    // <a data-site-phone="Позвонить: "> — ссылка tel: + текст с префиксом
    document.querySelectorAll('[data-site-phone]').forEach(function (el) {
      if (C.phoneHref) el.setAttribute('href', C.phoneHref);
      if (C.phone) el.textContent = (el.getAttribute('data-site-phone') || '') + C.phone;
    });
    // <a data-site-call> — только ссылка tel:, текст остаётся свой
    document.querySelectorAll('[data-site-call]').forEach(function (el) {
      if (C.phoneHref) el.setAttribute('href', C.phoneHref);
    });
    // <a data-site-email> — ссылка mailto: + текст почты
    document.querySelectorAll('[data-site-email]').forEach(function (el) {
      if (!C.email) return;
      el.setAttribute('href', 'mailto:' + C.email);
      el.textContent = C.email;
    });
    // <a data-site-link="whatsapp|telegram|max|vk"> — ссылки на мессенджеры
    document.querySelectorAll('[data-site-link]').forEach(function (el) {
      var key = el.getAttribute('data-site-link');
      if (L[key]) el.setAttribute('href', L[key]);
    });
  }

  /* --- 2. Проект: цены, допы, итог --- */
  function initProject() {
    var root = document.querySelector('[data-project]');
    if (!root) return;
    var p = (D.projects || {})[root.getAttribute('data-project')];
    if (!p) return;

    function price(key) { return p.prices && p.prices[key]; }

    // Цены в любом месте страницы: <span data-project-price="base|turnkey">
    document.querySelectorAll('[data-project-price]').forEach(function (el) {
      var v = price(el.getAttribute('data-project-price'));
      if (v != null) el.textContent = fmt(v);
    });

    // Вкладки комплектаций: <button data-price-key="base|turnkey">
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-price-key]'));
    tabs.forEach(function (tab) {
      var v = price(tab.getAttribute('data-price-key'));
      if (v == null) return;
      tab.dataset.base = v;
      var span = tab.querySelector('[data-project-price]');
      if (span) span.textContent = fmt(v);
    });

    // Список допов из данных: <ul class="addons" id="addons-list"></ul>
    var list = document.getElementById('addons-list');
    if (list) {
      list.innerHTML = (p.addons || []).map(function (a) {
        return '<li class="addon">' +
          '<label>' +
            '<input type="checkbox" name="addon" value="' + esc(a.title) + '" data-price="' + Number(a.price) + '">' +
            '<span class="addon-box" aria-hidden="true"></span>' +
            '<span class="addon-text"><strong>' + esc(a.title) + '</strong><em>' + esc(a.desc || '') + '</em></span>' +
            '<span class="addon-price"><strong>+ ' + fmt(a.price) + '</strong></span>' +
          '</label>' +
        '</li>';
      }).join('');
    }

    var active = document.querySelector('#prices .pkg-tab.is-active');
    var base = active && active.dataset.base ? Number(active.dataset.base) : Number((p.prices || {}).base || 0);

    function setText(id, v) { var el = document.getElementById(id); if (el) el.textContent = fmt(v); }

    function recalc() {
      var sum = 0;
      if (list) list.querySelectorAll('input:checked').forEach(function (i) { sum += Number(i.dataset.price) || 0; });
      setText('sum-base', base);
      setText('sum-addons', sum);
      setText('sum-total', base + sum);
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) {
          var on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
          t.tabIndex = on ? 0 : -1;
        });
        base = Number(tab.dataset.base) || 0;
        recalc();
      });
    });

    if (list) list.addEventListener('change', recalc);
    recalc();
  }

  /* --- 3. Карточки проектов в списках: <article data-project-card="sosnovy"> ---
     Название, характеристики, фото и цена берутся из SITE_DATA.projects.
     HTML внутри карточки — запасной вариант, если JS не выполнился. */
  function initProjectCards() {
    document.querySelectorAll('[data-project-card]').forEach(function (card) {
      var p = (D.projects || {})[card.getAttribute('data-project-card')];
      if (!p) return;

      var titleEl = card.querySelector('h3');
      if (titleEl && p.title) {
        var link = titleEl.querySelector('a');
        (link || titleEl).textContent = p.title;
      }

      var specs = card.querySelector('.project-specs');
      if (specs && p.specs) specs.textContent = p.specs;

      var priceEl = card.querySelector('.project-price');
      var base = p.prices && p.prices.base;
      if (priceEl && base != null) priceEl.textContent = 'от ' + fmt(base);

      var img = card.querySelector('img');
      if (img && p.image) {
        img.src = p.image;
        img.alt = (p.title || '') + (p.area ? ', ' + p.area + ' м²' : '');
      }
    });
  }

  function init() { initContacts(); initProject(); initProjectCards(); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
