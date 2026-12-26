/* ============================================================
   Господin Дом — «Печать проекта»
   Кнопка [data-print-project] на странице проекта собирает
   основную информацию со страницы (заголовок, фото, цены,
   характеристики, планировка, комплектации, допы, этапы,
   материалы, доставка, контакты), открывает отдельное окно
   с версией для печати и вызывает диалог печати — оттуда
   документ сохраняется в PDF или печатается.
   ============================================================ */
(function () {
  'use strict';

  var btn = document.querySelector('[data-print-project]');
  if (!btn) return;

  // ---------- маленькие помощники ----------
  function abs(u) {
    try { return new URL(u, location.href).href; } catch (e) { return u; }
  }
  function txt(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function each(sel, fn, root) {
    Array.prototype.forEach.call((root || document).querySelectorAll(sel), fn);
  }
  function byHeading(re) {
    var secs = document.querySelectorAll('main section');
    for (var i = 0; i < secs.length; i++) {
      var h = secs[i].querySelector('h2');
      if (h && re.test(txt(h))) return secs[i];
    }
    return null;
  }

  // ---------- сбор данных со страницы ----------
  function collect() {
    var hero = document.querySelector('.p-hero-info') || document.querySelector('.p-hero');
    var d = {};

    d.title = txt(document.querySelector('.p-hero h1')) || document.title.replace(/\s*\|.*$/, '');
    d.overline = hero ? txt(hero.querySelector('small')) : '';
    d.lead = hero ? txt(hero.querySelector('.p-lead')) : '';
    d.noteHtml = hero && hero.querySelector('.p-note') ? hero.querySelector('.p-note').innerHTML : '';

    d.prices = [];
    each('.p-hero .p-price', function (p) {
      var v = txt(p.querySelector('strong'));
      if (v) d.prices.push({ label: txt(p.querySelector('span')), value: v });
    });

    d.chips = [];
    each('.p-chips li', function (li) { d.chips.push(li.innerHTML.trim()); });

    var mainImgEl = document.querySelector('.p-gallery-main img');
    d.mainImg = mainImgEl ? abs(mainImgEl.currentSrc || mainImgEl.src) : '';
    d.photos = [];
    each('.p-gallery-thumbs button[data-type="image"] img', function (im) {
      var u = abs(im.currentSrc || im.src);
      if (u && u !== d.mainImg && d.photos.indexOf(u) === -1) d.photos.push(u);
    });

    // О проекте
    var aboutSec = byHeading(/удобно жить|о проекте/i);
    d.about = { h: '', p: [] };
    if (aboutSec) {
      d.about.h = txt(aboutSec.querySelector('h2'));
      each('.p-text p', function (p) {
        if (p.querySelector('a')) return;
        var t = txt(p);
        if (t) d.about.p.push(t);
      }, aboutSec);
    }

    // Планировка (комнаты группируются по этажам)
    var planSec = byHeading(/планировк/i);
    d.plan = { img: '', imgs: [], floors: [] };
    if (planSec) {
      each('figure img', function (im) {
        var u = abs(im.currentSrc || im.src);
        if (u) d.plan.imgs.push(u);
      }, planSec);
      d.plan.img = d.plan.imgs[0] || '';
      each('.p-plan-card, .p-floor', function (f) {
        var rooms = [];
        each('.rooms li', function (li) {
          rooms.push([txt(li.querySelector('b')), txt(li.querySelector('span'))]);
        }, f);
        if (rooms.length) d.plan.floors.push({ title: txt(f.querySelector('h3')), rooms: rooms });
      }, planSec);
      if (!d.plan.floors.length) {
        var rooms = [];
        each('.rooms li', function (li) {
          rooms.push([txt(li.querySelector('b')), txt(li.querySelector('span'))]);
        }, planSec);
        if (rooms.length) d.plan.floors.push({ title: '', rooms: rooms });
      }
    }

    // Комплектации (все панели, независимо от активной вкладки)
    d.specs = [];
    each('.spec-panel', function (panel) {
      var tab = panel.id ? document.querySelector('.spec-tab[aria-controls="' + panel.id + '"]') : null;
      var label = tab ? txt(tab).replace(/\s*[-–—]?\s*\d[\d\s\u00A0]*₽\s*$/, '').trim() : '';
      var rows = [];
      each('.spec-list > div', function (r) {
        var dt = r.querySelector('dt'), dd = r.querySelector('dd');
        if (dt && dd) rows.push([txt(dt), dd.innerHTML.trim()]);
      }, panel);
      if (rows.length) d.specs.push({ label: label, rows: rows });
    });

    // Допы
    d.addons = [];
    each('#addons-list .addon', function (li) {
      d.addons.push([
        txt(li.querySelector('.addon-text strong')),
        txt(li.querySelector('.addon-text em')),
        txt(li.querySelector('.addon-price strong'))
      ]);
    });
    var priceSec = document.getElementById('prices');
    d.priceNote = priceSec ? txt(priceSec.querySelector('.p-note')) : '';

    // Этапы
    var stSec = byHeading(/этапы работы/i);
    d.stages = [];
    if (stSec) each('.steps-grid article', function (a) {
      d.stages.push([txt(a.querySelector('b')), txt(a.querySelector('h3')), txt(a.querySelector('p'))]);
    }, stSec);

    // Материалы
    var matSec = byHeading(/из чего построен/i);
    d.mats = [];
    d.matNote = matSec ? txt(matSec.querySelector('.p-note')) : '';
    if (matSec) each('.cards article', function (a) {
      d.mats.push([txt(a.querySelector('h3')), txt(a.querySelector('p'))]);
    }, matSec);

    // Доставка и оплата
    var dlSec = byHeading(/доставка и оплата/i);
    d.delivery = [];
    if (dlSec) each('.p-includes article', function (a) {
      var items = [];
      each('li', function (li) { items.push(txt(li)); }, a);
      d.delivery.push({ h: txt(a.querySelector('h3')), items: items });
    }, dlSec);

    // Контакты и реквизиты
    var sd = window.SITE_DATA || {};
    var c = sd.contacts || {};
    d.company = c.company || 'Господин Дом';
    d.phone = c.phone || txt(document.querySelector('[data-site-phone]'));
    d.email = c.email || '';
    d.tagline = txt(document.querySelector('.footer-tagline'));
    var logoEl = document.querySelector('.footer-logo img');
    d.logo = logoEl ? abs(logoEl.getAttribute('src')) : '';
    d.url = location.origin + location.pathname;
    d.host = location.host;
    d.date = new Date().toLocaleString('ru-RU', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    }).replace(',', '');
    return d;
  }

  // ---------- подготовка картинок: уменьшаем и сжимаем ----------
  // Исходные фото на странице могут быть очень тяжёлыми (по несколько МБ) —
  // если вставить их в печать как есть, PDF получается на десятки мегабайт.
  // Поэтому перед печатью перерисовываем каждую картинку в уменьшенный JPEG.
  function compressImage(url, maxW, quality) {
    return new Promise(function (resolve) {
      if (!url || url.indexOf('data:') === 0) return resolve(url);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
          if (!w || !h) return resolve(url);
          var cw = Math.min(maxW, w), ch = Math.max(1, Math.round(h * (cw / w)));
          var c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          var ctx = c.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          var out = c.toDataURL('image/jpeg', quality);
          resolve(out && out.indexOf('data:image/jpeg') === 0 ? out : url);
        } catch (e) { resolve(url); }
      };
      img.onerror = function () { resolve(url); };
      img.src = url;
    });
  }

  function optimizeImages(d) {
    var jobs = [];
    if (d.mainImg) jobs.push(compressImage(d.mainImg, 1200, 0.70).then(function (u) { d.mainImg = u; }));
    if (d.plan && d.plan.imgs) d.plan.imgs.forEach(function (p, i) {
      jobs.push(compressImage(p, 900, 0.72).then(function (u) { d.plan.imgs[i] = u; }));
    });
    (d.photos || []).forEach(function (p, i) {
      jobs.push(compressImage(p, 640, 0.65).then(function (u) { d.photos[i] = u; }));
    });
    return Promise.all(jobs).then(function () { return d; });
  }

  // ---------- сборка печатного документа ----------
  function build(d) {
    var h = [];
    h.push('<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">');
    h.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
    h.push('<meta name="robots" content="noindex">');
    h.push('<title>Печать — ' + esc(d.title) + '</title>');
    h.push('<link href="https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;500;600;700&display=swap" rel="stylesheet">');
    h.push('<style>' + STYLE + '</style></head><body>');

    h.push('<div class="print-bar"><button type="button" onclick="window.print()">Печать / Сохранить в PDF</button>' +
      '<small>Откроется диалог печати: выберите принтер или «Сохранить как PDF». Это окно можно закрыть.</small></div>');

    h.push('<main class="doc">');

    // шапка
    h.push('<div class="doc-top"><div class="doc-brand">' +
      (d.logo ? '<img src="' + esc(d.logo) + '" alt="">' : '') +
      '<span>' + esc(d.company) + '</span></div>' +
      '<div class="doc-meta">Подготовлено: ' + esc(d.date) + '</div></div>');

    if (d.overline) h.push('<p class="overline">' + esc(d.overline) + '</p>');
    h.push('<h1>' + esc(d.title) + '</h1>');
    if (d.lead) h.push('<p class="lead">' + esc(d.lead) + '</p>');
    if (d.mainImg) h.push('<img class="hero-photo" src="' + esc(d.mainImg) + '" alt="' + esc(d.title) + '">');

    // цены
    if (d.prices.length) {
      h.push('<section class="sec"><h2>Цены</h2><table class="price-table">');
      d.prices.forEach(function (p) {
        h.push('<tr><td>' + esc(p.label) + '</td><td class="num">' + esc(p.value) + '</td></tr>');
      });
      h.push('</table></section>');
    }

    // характеристики (чипы)
    if (d.chips.length) {
      h.push('<section class="sec"><h2>Характеристики</h2><ul class="chips">');
      d.chips.forEach(function (c) { h.push('<li>' + c + '</li>'); });
      h.push('</ul></section>');
    }

    // что входит в стоимость
    if (d.noteHtml) {
      h.push('<section class="sec"><h2>В стоимость входит</h2><div class="note">' + d.noteHtml + '</div></section>');
    }

    // о проекте
    if (d.about.p.length) {
      h.push('<section class="sec"><h2>' + esc(d.about.h || 'О проекте') + '</h2>');
      d.about.p.forEach(function (p) { h.push('<p>' + esc(p) + '</p>'); });
      h.push('</section>');
    }

    // планировка
    if (d.plan && (d.plan.img || (d.plan.floors && d.plan.floors.length))) {
      h.push('<section class="sec page-break"><h2>Планировка дома</h2><div class="plan">');
      if (d.plan.imgs && d.plan.imgs.length) {
        h.push('<div class="plan-imgs">');
        d.plan.imgs.forEach(function (u, i) { h.push('<img src="' + esc(u) + '" alt="План этажа ' + (i + 1) + '">'); });
        h.push('</div>');
      } else if (d.plan.img) h.push('<img src="' + esc(d.plan.img) + '" alt="Планировка дома">');
      if (d.plan.floors && d.plan.floors.length) {
        h.push('<div class="plan-rooms">');
        d.plan.floors.forEach(function (f) {
          if (f.title) h.push('<h4>' + esc(f.title) + '</h4>');
          h.push('<ul class="rooms">');
          f.rooms.forEach(function (r) {
            h.push('<li><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></li>');
          });
          h.push('</ul>');
        });
        h.push('</div>');
      }
      h.push('</div></section>');
    }

    // фотографии
    if (d.photos.length) {
      h.push('<section class="sec"><h2>Фотографии проекта</h2><div class="photos">');
      d.photos.forEach(function (u) { h.push('<img src="' + esc(u) + '" alt="">'); });
      h.push('</div></section>');
    }

    // комплектации
    if (d.specs.length) {
      h.push('<section class="sec page-break"><h2>Комплектации проекта</h2>');
      d.specs.forEach(function (s) {
        if (s.label) h.push('<h3>' + esc(s.label) + '</h3>');
        h.push('<dl class="spec">');
        s.rows.forEach(function (r) {
          h.push('<div><dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd></div>');
        });
        h.push('</dl>');
      });
      h.push('</section>');
    }

    // допы
    if (d.addons.length) {
      h.push('<section class="sec"><h2>Допы и итоговая стоимость</h2><div class="addons">');
      d.addons.forEach(function (a) {
        h.push('<div class="addon"><div><b>' + esc(a[0]) + '</b>' +
          (a[1] ? '<span class="addon-desc">' + esc(a[1]) + '</span>' : '') +
          '</div><div class="price">' + esc(a[2]) + '</div></div>');
      });
      h.push('</div>');
      if (d.priceNote) h.push('<p class="small-note">' + esc(d.priceNote) + '</p>');
      h.push('</section>');
    }

    // этапы
    if (d.stages.length) {
      h.push('<section class="sec"><h2>Этапы работы</h2><div class="steps">');
      d.stages.forEach(function (s) {
        h.push('<div class="step"><div class="n">' + esc(s[0]) + '</div><h4>' + esc(s[1]) + '</h4><p>' + esc(s[2]) + '</p></div>');
      });
      h.push('</div></section>');
    }

    // материалы
    if (d.mats.length) {
      h.push('<section class="sec"><h2>Из чего построен дом</h2>');
      if (d.matNote) h.push('<p class="small-note">' + esc(d.matNote) + '</p>');
      h.push('<div class="mats">');
      d.mats.forEach(function (m) {
        h.push('<div><h4>' + esc(m[0]) + '</h4><p>' + esc(m[1]) + '</p></div>');
      });
      h.push('</div></section>');
    }

    // доставка и оплата
    if (d.delivery.length) {
      h.push('<section class="sec"><h2>Доставка и оплата</h2><div class="two">');
      d.delivery.forEach(function (b) {
        h.push('<div><h4>' + esc(b.h) + '</h4><ul>');
        b.items.forEach(function (i) { h.push('<li>' + esc(i) + '</li>'); });
        h.push('</ul></div>');
      });
      h.push('</div></section>');
    }

    // подвал
    h.push('<footer class="doc-foot">');
    h.push('<div class="foot-cta">Есть вопросы? — Звоните. Мы работаем по всей России.</div>');
    h.push('<div class="foot-grid">');
    h.push('<div><span>Телефон</span><b>' + esc(d.phone) + '</b></div>');
    if (d.email) h.push('<div><span>Email</span><b>' + esc(d.email) + '</b></div>');
    h.push('<div><span>Сайт</span><b>' + esc(d.host) + '</b></div>');
    h.push('</div>');
    h.push('<div class="foot-meta">' + esc(d.company) + (d.tagline ? ' · ' + esc(d.tagline) : '') +
      ' · Документ сформирован ' + esc(d.date) + ' · ' + esc(d.url) + '</div>');
    h.push('</footer>');

    h.push('</main>');
    h.push('<script>window.addEventListener("load",function(){setTimeout(function(){try{window.focus();window.print();}catch(e){}},450);});<\/script>');
    h.push('</body></html>');
    return h.join('');
  }

  // ---------- стили печатного документа ----------
  var STYLE = [
    ':root{--g:#314b3b;--ink:#1d231d;--mut:#4a524a;--line:#d9ddd4}',
    '@page{size:A4;margin:13mm 11mm 14mm}',
    '*{box-sizing:border-box}',
    'html,body{margin:0;padding:0}',
    'body{background:#e6e8df;color:var(--ink);font-family:"Golos Text",Arial,Helvetica,sans-serif;font-size:10pt;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.print-bar{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;padding:10px 16px;background:var(--g);color:#fff;font-size:14px}',
    '.print-bar button{border:0;border-radius:999px;padding:9px 18px;font:inherit;font-weight:600;background:#fff;color:var(--g);cursor:pointer}',
    '.print-bar small{opacity:.85}',
    '.doc{width:210mm;max-width:100%;margin:18px auto 40px;padding:14mm 13mm 12mm;background:#fff;box-shadow:0 6px 30px rgba(0,0,0,.12)}',
    '.doc-top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:3mm;margin-bottom:4mm;border-bottom:2px solid var(--g)}',
    '.doc-brand{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--g);font-size:12pt}',
    '.doc-brand img{height:11mm;width:auto}',
    '.doc-meta{font-size:9pt;color:var(--mut);text-align:right}',
    '.overline{margin:0 0 1mm;font-size:8.5pt;font-weight:700;letter-spacing:.12em;color:#5d6a2e;text-transform:uppercase}',
    'h1{margin:0 0 2.5mm;font-size:21pt;line-height:1.12;letter-spacing:-.01em}',
    '.lead{margin:0 0 3.5mm;font-size:10pt;color:var(--mut)}',
    '.hero-photo{display:block;width:100%;height:74mm;object-fit:cover;border-radius:2mm;margin:0 0 4mm}',
    'h2{margin:4.5mm 0 2mm;padding-bottom:1mm;border-bottom:1px solid var(--line);font-size:13pt;line-height:1.2;break-after:avoid;page-break-after:avoid}',
    'h3{margin:4mm 0 1.5mm;font-size:11.5pt;break-after:avoid;page-break-after:avoid}',
    'h4{margin:0 0 1.5mm;font-size:11pt}',
    'section.sec>p{margin:0 0 2.5mm}',
    '.price-table{width:100%;border-collapse:collapse}',
    '.price-table td{padding:2.4mm 0;border-bottom:1px solid var(--line);vertical-align:baseline}',
    '.price-table td.num{text-align:right;font-weight:700;white-space:nowrap;padding-left:6mm}',
    '.chips{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:0 8mm}',
    '.chips li{margin:0 0 1.3mm;font-size:10.5pt}',
    '.chips li::before{content:"\\2022";color:var(--g);margin-right:2mm}',
    '.note{break-inside:avoid;page-break-inside:avoid;padding:2.6mm 4mm;background:#f3f4ee;border-left:3px solid var(--g);border-radius:0 2mm 2mm 0;font-size:10pt}',
    '.plan{display:grid;grid-template-columns:1.5fr 1fr;gap:6mm;align-items:start}',
    '.plan img{width:100%;border-radius:2mm;display:block}',
    '.plan-imgs{display:grid;gap:4mm}',
    '.rooms{list-style:none;margin:0;padding:0}',
    '.rooms li{display:flex;justify-content:space-between;gap:4mm;padding:1.8mm 0;border-bottom:1px solid var(--line);font-size:10.5pt}',
    '.rooms li b{white-space:nowrap}',
    '.plan-rooms h4{margin:2.4mm 0 0.6mm;font-size:10.5pt;color:var(--g)}',
    '.photos{display:grid;grid-template-columns:repeat(3,1fr);gap:2.5mm}',
    '.photos img{width:100%;height:38mm;object-fit:cover;border-radius:2mm;display:block}',
    '.spec{margin:0}',
    '.spec>div{display:grid;grid-template-columns:34mm 1fr;gap:3mm;padding:1.2mm 0;border-bottom:1px solid #eceee8;break-inside:avoid;page-break-inside:avoid}',
    '.spec dt{font-weight:600}',
    '.spec dd{margin:0}.spec dt,.spec dd{font-size:8.5pt;line-height:1.3}',
    '.addon{display:grid;grid-template-columns:1fr auto;gap:5mm;padding:1.2mm 0;font-size:9pt;border-bottom:1px solid #eceee8;break-inside:avoid;page-break-inside:avoid}',
    '.addon b{font-weight:600}',
    '.addon-desc{display:block;color:var(--mut);font-size:8pt;line-height:1.28}',
    '.addon .price{white-space:nowrap;font-weight:700}',
    '.small-note{margin:3mm 0 0;color:var(--mut);font-size:9.5pt}',
    '.steps{display:grid;grid-template-columns:1fr 1fr;gap:3mm 6mm}',
    '.step{display:grid;grid-template-columns:10mm 1fr;column-gap:2mm;padding:1.4mm 0;break-inside:avoid;page-break-inside:avoid}',
    '.step .n{grid-row:span 2;font-weight:700;color:var(--g);font-size:13pt}',
    '.step h4{margin:0;font-size:11pt}',
    '.step p{margin:0.8mm 0 0;font-size:9pt;color:var(--mut)}',
    '.mats{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm}',
    '.mats>div{padding:2.5mm;background:#f3f4ee;border-radius:2mm;break-inside:avoid}',
    '.mats h4{margin:0 0 1.5mm}',
    '.mats p{margin:0;font-size:9.5pt;color:var(--mut)}',
    '.two{display:grid;grid-template-columns:1fr 1fr;gap:6mm}',
    '.two ul{margin:0;padding-left:4.5mm;font-size:9.5pt}',
    '.two li{margin-bottom:1mm}',
    '.doc-foot{margin-top:5mm;padding-top:3mm;break-inside:avoid;page-break-inside:avoid;border-top:2px solid var(--g)}',
    '.foot-cta{font-size:12pt;font-weight:600;margin-bottom:3mm}',
    '.foot-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;margin-bottom:3mm}',
    '.foot-grid span{display:block;font-size:8pt;letter-spacing:.08em;text-transform:uppercase;color:var(--mut)}',
    '.foot-grid b{font-size:12pt}',
    '.foot-meta{font-size:8.5pt;color:var(--mut);border-top:1px solid var(--line);padding-top:2mm;word-break:break-word}',
    '.page-break{break-before:page;page-break-before:always}',
    '@media print{body{background:#fff}.print-bar{display:none}.doc{width:auto;max-width:none;margin:0;padding:0;box-shadow:none}}',
    '@media (max-width:700px){.doc{width:auto;padding:18px 16px}.hero-photo{height:56vw}.plan,.photos,.steps,.mats,.two{grid-template-columns:1fr}.photos img{height:56vw}.spec>div{grid-template-columns:1fr;gap:0}}'
  ].join('');

  // ---------- открытие окна печати ----------
  btn.addEventListener('click', function () {
    var d;
    try { d = collect(); } catch (e) {
      if (window.console && console.warn) console.warn('[Печать] не удалось собрать данные:', e);
      alert('Не удалось подготовить проект к печати. Обновите страницу и попробуйте ещё раз.');
      return;
    }
    var w = window.open('', '_blank');
    if (!w) {
      alert('Браузер заблокировал окно печати. Разрешите всплывающие окна для сайта и нажмите «Печать проекта» ещё раз.');
      return;
    }
    // пока сжимаем картинки, показываем в окне заглушку
    try {
      w.document.open();
      w.document.write('<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Печать проекта</title></head>' +
        '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#e6e8df;color:#314b3b;font-family:Arial,Helvetica,sans-serif;font-size:16px">Формируем документ для печати…</body></html>');
      w.document.close();
    } catch (e) {}

    optimizeImages(d).then(function (dd) {
      if (w.closed) return;
      w.document.open();
      w.document.write(build(dd));
      w.document.close();
    }, function () {
      if (w.closed) return;
      w.document.open();
      w.document.write(build(d));
      w.document.close();
    });
  });
})();
