/* ============================================================
   Господин Дом — калькулятор доставки с картой (articles/dostavka.html)

   Маршрут:  Пестово (Новгородская обл.) → адрес заказчика по дорогам.
   Тариф:    в радиусе 500 км — бесплатно, дальше 190 ₽ за км
             (значения задаются в data-free / data-tariff у секции #delivery-calc).
   Карта:    Яндекс.Карты JavaScript API 2.1 — карта, маршрут и расстояние
             (Маршрутизация), геокодирование и подсказки адресов.
             Ключи — data-yandex-key (JavaScript API) и
             data-yandex-suggest-key (Геосаджест, необязателен) у секции #delivery-calc.
   ============================================================ */
(function () {
  'use strict';

  var section = document.getElementById('delivery-calc');
  if (!section) return;

  var input     = document.getElementById('dcalc-address');
  var field     = document.getElementById('dcalc-field');
  var suggestEl = document.getElementById('dcalc-suggest');
  var clearBtn  = document.getElementById('dcalc-clear');
  var btn       = document.getElementById('dcalc-btn');
  var errorEl   = document.getElementById('dcalc-error');
  var distEl    = document.getElementById('dcalc-distance');
  var costEl    = document.getElementById('dcalc-cost');
  var breakEl   = document.getElementById('dcalc-breakdown');
  var mapEl     = document.getElementById('dcalc-map');

  if (!input || !btn) return;

  /* ---------- Настройки из data-атрибутов ---------- */

  var ORIGIN = {
    lat: parseFloat(section.getAttribute('data-origin-lat')) || 58.5995,
    lon: parseFloat(section.getAttribute('data-origin-lon')) || 35.7981
  };
  var FREE_KM = parseFloat(section.getAttribute('data-free'));
  if (isNaN(FREE_KM)) FREE_KM = 500;
  var TARIFF = parseFloat(section.getAttribute('data-tariff'));
  if (isNaN(TARIFF)) TARIFF = 190;

  var YANDEX_KEY = (section.getAttribute('data-yandex-key') || '').trim();
  var YANDEX_SUGGEST_KEY = (section.getAttribute('data-yandex-suggest-key') || '').trim();
  var YANDEX_API = 'https://api-maps.yandex.ru/2.1/?lang=ru_RU';

  /* ---------- Состояние ---------- */

  var map = null;
  var multiRoute = null;
  var destPlacemark = null;
  var freeCircle = null;

  var picked = null;          // адрес из подсказок: { lat, lon, label }
  var suggestions = [];
  var activeIndex = -1;
  var requestSeq = 0;         // защита от гонок запросов
  var routeSeq = 0;           // какому расчёту принадлежит ответ маршрутизатора
  var suggestSeq = 0;
  var searchTimer = null;

  /* ---------- Форматирование ---------- */

  function num(n) {
    return Math.round(n).toLocaleString('ru-RU').replace(/\u00A0/g, ' ');
  }
  function kmText(km) { return num(km) + ' км'; }
  function money(n) { return num(n) + ' ₽'; }

  /* Подпись зоны в легенде берём из data-free, чтобы не расходилась с расчётом */
  var zoneLabel = document.getElementById('dcalc-zone-label');
  if (zoneLabel) zoneLabel.textContent = num(FREE_KM) + ' км — бесплатно';

  /* ---------- Сообщения и состояния ---------- */

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }
  function clearError() {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
  function setLoading(on) {
    btn.disabled = on;
    btn.textContent = on ? 'Считаем…' : 'Рассчитать';
  }
  function syncClearBtn() {
    if (field) field.classList.toggle('has-value', input.value.trim() !== '');
  }

  function resetResult() {
    distEl.textContent = '—';
    costEl.textContent = '—';
    costEl.classList.remove('is-free');
    breakEl.hidden = true;
    breakEl.textContent = '';
  }

  function showResult(km) {
    var chargeable = Math.max(0, km - FREE_KM);
    var cost = Math.round(chargeable * TARIFF);

    distEl.textContent = kmText(km);

    if (cost <= 0) {
      costEl.textContent = 'Бесплатно';
      costEl.classList.add('is-free');
      breakEl.textContent = 'Расстояние в радиусе ' + num(FREE_KM) + ' км от Пестово — доставка бесплатная.';
    } else {
      costEl.textContent = money(cost);
      costEl.classList.remove('is-free');
      breakEl.textContent = 'Первые ' + num(FREE_KM) + ' км — бесплатно, далее ' +
        num(chargeable) + ' км × ' + num(TARIFF) + ' ₽ = ' + money(cost) + '.';
    }
    breakEl.hidden = false;
  }

  /* ---------- Геокодер и подсказки (Яндекс.Карты) ---------- */

  function countryCode(obj) {
    try {
      var meta = obj.properties.get('metaDataProperty.GeocoderMetaData');
      return (meta && meta.Address && meta.Address.country_code) || '';
    } catch (e) { return ''; }
  }

  function geocodeSearch(q, limit) {
    if (typeof ymaps === 'undefined') return Promise.resolve([]);
    return ymaps.geocode(q, { results: limit || 8 }).then(function (res) {
      var out = [];
      res.geoObjects.each(function (obj) {
        var code = countryCode(obj);
        if (code && code !== 'RU') return;

        var label = obj.getAddressLine();
        var c = obj.geometry.getCoordinates();
        if (!label || !c) return;
        out.push({ lat: c[0], lon: c[1], label: label });
      });
      return out;
    });
  }

  function reverseGeocode(lat, lon) {
    if (typeof ymaps === 'undefined') return Promise.resolve('');
    return ymaps.geocode([lat, lon], { results: 1 }).then(function (res) {
      var obj = res.geoObjects.get(0);
      return obj ? (obj.getAddressLine() || '') : '';
    }, function () { return ''; });
  }

  /* Подсказки: если подключён Геосаджест (suggest_apikey) — берём его,
     иначе подсказываем через Геокодер. */
  function suggestSearch(q) {
    if (typeof ymaps === 'undefined') return Promise.resolve([]);

    if (YANDEX_SUGGEST_KEY && typeof ymaps.suggest === 'function') {
      return ymaps.suggest(q, { results: 7 }).then(function (items) {
        return (items || []).map(function (it) {
          return { label: it.displayName, value: it.value };
        });
      }, function () {
        return geocodeSearch(q, 6);
      });
    }

    return geocodeSearch(q, 6);
  }

  /* ---------- Подсказки адресов (список) ---------- */

  function closeSuggest() {
    suggestEl.hidden = true;
    suggestEl.innerHTML = '';
    suggestions = [];
    activeIndex = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function highlightSuggest() {
    var items = suggestEl.children;
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('is-active', i === activeIndex);
    }
    if (activeIndex >= 0 && items[activeIndex]) {
      input.setAttribute('aria-activedescendant', items[activeIndex].id);
      items[activeIndex].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function openSuggest(list) {
    suggestions = list;
    activeIndex = -1;
    suggestEl.innerHTML = '';

    if (!list.length) {
      closeSuggest();
      return;
    }

    list.forEach(function (item, i) {
      var li = document.createElement('li');
      li.id = 'dcalc-suggest-' + i;
      li.setAttribute('role', 'option');
      li.textContent = item.label;
      li.addEventListener('mouseenter', function () { activeIndex = i; highlightSuggest(); });
      li.addEventListener('mousedown', function (e) {
        e.preventDefault();
        chooseSuggestion(i);
      });
      suggestEl.appendChild(li);
    });

    suggestEl.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }

  function chooseSuggestion(i) {
    var item = suggestions[i];
    if (!item) return;

    input.value = item.label;
    closeSuggest();
    clearError();
    syncClearBtn();

    if (typeof item.lat === 'number') {
      picked = { lat: item.lat, lon: item.lon, label: item.label };
      calculate(item.lat, item.lon);
      return;
    }

    /* Подсказка Геосаджеста без координат — уточняем адрес через Геокодер */
    var seq = ++requestSeq;
    setLoading(true);

    geocodeSearch(item.value || item.label, 1).then(function (list) {
      if (seq !== requestSeq) return;

      if (!list.length) {
        setLoading(false);
        showError('Адрес не найден. Укажите город и улицу в России или отметьте точку на карте.');
        return;
      }

      var first = list[0];
      picked = { lat: first.lat, lon: first.lon, label: item.label };
      calculate(first.lat, first.lon);
    }, function () {
      if (seq !== requestSeq) return;
      setLoading(false);
      showError('Не удалось проверить адрес. Попробуйте ещё раз чуть позже.');
    });
  }

  /* ---------- Карта (Яндекс.Карты) ---------- */

  function pinIconUrl(kind) {
    var fill = kind === 'dest' ? '#c9d84a' : '#314b3b';
    var stroke = kind === 'dest' ? '#8d9b25' : '#ffffff';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">' +
              '<circle cx="13" cy="13" r="8.5" fill="' + fill + '" stroke="' + stroke + '" stroke-width="3"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function placeDestMarker(lat, lon) {
    if (!map) return;

    if (!destPlacemark) {
      destPlacemark = new ymaps.Placemark([lat, lon], {
        hintContent: 'Ваш участок'
      }, {
        iconLayout: 'default#image',
        iconImageHref: pinIconUrl('dest'),
        iconImageSize: [26, 26],
        iconImageOffset: [-13, -13]
      });
      map.geoObjects.add(destPlacemark);
    } else {
      destPlacemark.geometry.setCoordinates([lat, lon]);
    }
  }

  function resetRoute() {
    routeSeq = 0;
    if (!map || !multiRoute) { multiRoute = null; return; }
    map.geoObjects.remove(multiRoute);
    multiRoute = null;
  }

  function createRoute(lat, lon, seq) {
    var mr = new ymaps.multiRouter.MultiRoute({
      referencePoints: [[ORIGIN.lat, ORIGIN.lon], [lat, lon]],
      params: { routingMode: 'auto', results: 1 }
    }, {
      boundsAutoApply: true,
      zoomMargin: 30,
      wayPointVisible: false,
      viaPointVisible: false,
      pinVisible: false,
      routeStrokeWidth: 9,
      routeStrokeColor: '#ffffff',
      routeActiveStrokeWidth: 4,
      routeActiveStrokeColor: '#314b3b'
    });

    mr.model.events.add('requestsuccess', function () {
      if (mr !== multiRoute || routeSeq !== seq || requestSeq !== seq) return;

      var route = mr.getActiveRoute();
      var distance = route && route.properties.get('distance');
      if (!distance || !distance.value) return;

      showResult(Math.ceil(distance.value / 1000));
      setLoading(false);
    });

    mr.model.events.add('requestfail', function () {
      if (mr !== multiRoute || routeSeq !== seq || requestSeq !== seq) return;

      resetRoute();
      resetResult();
      setLoading(false);
      showError('Не удалось построить маршрут по этому адресу. Укажите ближайший город или отметьте точку на карте.');
    });

    multiRoute = mr;
    map.geoObjects.add(mr);
  }

  function resetView() {
    if (!map || !freeCircle) return;

    var bounds = null;
    try { bounds = freeCircle.geometry.getBounds(); } catch (e) { bounds = null; }

    if (bounds) {
      map.setBounds(bounds, { checkZoomRange: true, zoomMargin: 20 });
    } else {
      map.setCenter([ORIGIN.lat, ORIGIN.lon], 5);
    }
  }

  function showMapFallback() {
    if (!mapEl) return;
    mapEl.innerHTML = '<p class="dcalc-map-fallback">Карта временно недоступна — попробуйте обновить страницу чуть позже.</p>';
  }

  function initMap() {
    if (!mapEl || typeof ymaps === 'undefined') { showMapFallback(); return; }

    try {
      map = new ymaps.Map(mapEl, {
        center: [ORIGIN.lat, ORIGIN.lon],
        zoom: 5,
        controls: ['zoomControl', 'typeSelector', 'fullscreenControl']
      });
    } catch (e) {
      map = null;
      showMapFallback();
      return;
    }

    map.behaviors.disable(['scrollZoom', 'ruler']);

    freeCircle = new ymaps.Circle([[ORIGIN.lat, ORIGIN.lon], FREE_KM * 1000], {
      strokeColor: '#788438',
      strokeOpacity: 0.9,
      strokeWidth: 1.5,
      strokeStyle: 'dash',
      fillColor: '#788438',
      fillOpacity: 0.05
    }, { interactive: false });
    map.geoObjects.add(freeCircle);

    var originPlacemark = new ymaps.Placemark([ORIGIN.lat, ORIGIN.lon], {
      hintContent: 'Пестово — точка отправления'
    }, {
      iconLayout: 'default#image',
      iconImageHref: pinIconUrl('origin'),
      iconImageSize: [26, 26],
      iconImageOffset: [-13, -13]
    });
    map.geoObjects.add(originPlacemark);

    map.events.add('click', function (e) {
      var coords = e.get('coords');
      var lat = coords[0];
      var lon = coords[1];

      picked = null;
      clearError();
      closeSuggest();
      placeDestMarker(lat, lon);

      var seq = calculate(lat, lon);

      // Адрес подтянем после расчёта маршрута, чтобы не сбить его при быстрых кликах
      reverseGeocode(lat, lon).then(function (label) {
        if (seq !== requestSeq) return;
        input.value = label || ('Точка на карте: ' + lat.toFixed(4) + ', ' + lon.toFixed(4));
        syncClearBtn();
      });
    });

    resetView();
  }

  /* ---------- Расчёт ---------- */

  function calculate(lat, lon) {
    var seq = ++requestSeq;
    clearError();
    placeDestMarker(lat, lon);

    if (!map || typeof ymaps === 'undefined') {
      setLoading(false);
      showError('Сервис расчёта временно недоступен. Попробуйте ещё раз чуть позже.');
      return seq;
    }

    setLoading(true);
    resetRoute();
    routeSeq = seq;
    createRoute(lat, lon, seq);

    return seq;
  }

  function submit() {
    closeSuggest();
    clearError();

    var q = input.value.trim();
    if (q.length < 3) {
      showError('Укажите адрес: город, улицу и дом — или отметьте точку на карте.');
      return;
    }

    if (picked) {
      calculate(picked.lat, picked.lon);
      return;
    }

    if (typeof ymaps === 'undefined') {
      showError('Сервис расчёта временно недоступен. Попробуйте ещё раз чуть позже.');
      return;
    }

    var seq = ++requestSeq;
    setLoading(true);

    geocodeSearch(q, 5).then(function (list) {
      if (seq !== requestSeq) return;

      if (!list.length) {
        setLoading(false);
        resetRoute();
        resetResult();
        showError('Адрес не найден. Укажите город и улицу в России или отметьте точку на карте.');
        return;
      }

      var first = list[0];
      input.value = first.label;
      picked = { lat: first.lat, lon: first.lon, label: first.label };
      syncClearBtn();
      calculate(first.lat, first.lon);
    }, function () {
      if (seq !== requestSeq) return;
      setLoading(false);
      showError('Не удалось проверить адрес. Попробуйте ещё раз чуть позже.');
    });
  }

  function resetAll() {
    requestSeq++;
    input.value = '';
    picked = null;
    clearError();
    closeSuggest();
    syncClearBtn();
    resetResult();
    resetRoute();
    resetView();
    setLoading(false);
    input.focus();
  }

  /* ---------- Слушатели ---------- */

  input.addEventListener('input', function () {
    picked = null;
    clearError();
    syncClearBtn();

    var q = input.value.trim();
    clearTimeout(searchTimer);

    if (q.length < 3) {
      suggestSeq++;
      closeSuggest();
      return;
    }

    searchTimer = setTimeout(function () {
      var mySeq = ++suggestSeq;
      suggestSearch(q).then(function (list) {
        if (mySeq !== suggestSeq) return;
        if (document.activeElement !== input) return;

        // убираем дубли по подписи
        var seen = {};
        var unique = list.filter(function (item) {
          if (!item.label || seen[item.label]) return false;
          seen[item.label] = true;
          return true;
        }).slice(0, 6);

        openSuggest(unique);
      }, function () { /* тихо: подсказки не критичны */ });
    }, 350);
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' && !suggestEl.hidden) {
      e.preventDefault();
      activeIndex = Math.min(activeIndex + 1, suggestions.length - 1);
      highlightSuggest();
    } else if (e.key === 'ArrowUp' && !suggestEl.hidden) {
      e.preventDefault();
      activeIndex = Math.max(activeIndex - 1, 0);
      highlightSuggest();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!suggestEl.hidden && activeIndex >= 0) {
        chooseSuggestion(activeIndex);
      } else {
        submit();
      }
    } else if (e.key === 'Escape') {
      closeSuggest();
    }
  });

  input.addEventListener('blur', function () {
    // даём сработать mousedown на пункте подсказки
    setTimeout(closeSuggest, 120);
  });

  btn.addEventListener('click', submit);

  if (clearBtn) clearBtn.addEventListener('click', resetAll);

  /* ---------- Старт ---------- */

  function loadYandexMaps() {
    if (!YANDEX_KEY) {
      console.warn('[Калькулятор доставки] Не задан ключ Яндекс.Карт: укажите его в data-yandex-key у секции #delivery-calc');
      showMapFallback();
      return;
    }

    var url = YANDEX_API + '&apikey=' + encodeURIComponent(YANDEX_KEY);
    if (YANDEX_SUGGEST_KEY) {
      url += '&suggest_apikey=' + encodeURIComponent(YANDEX_SUGGEST_KEY);
    }

    var s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.onload = function () {
      if (typeof ymaps === 'undefined') { showMapFallback(); return; }
      ymaps.ready(initMap);
    };
    s.onerror = function () { showMapFallback(); };
    document.head.appendChild(s);
  }

  loadYandexMaps();
})();
