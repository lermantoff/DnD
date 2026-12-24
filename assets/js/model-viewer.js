/* ============================================================
   Господин Дом — интерактивная 3D-модель объекта (three.js)
   Разметка: блок [data-model-viewer] с атрибутом data-model="путь/к/модели.glb".
   Скрипт ленивый: three.js и модель грузятся только при подходе к блоку.
   Если файла модели нет, открыто с диска (file://) или WebGL недоступен —
   показывается фолбэк с фото и причиной (в подписи и в консоли).

   Интерактив (появляется, если в модели найдены подходящие части):
   • [data-model-parts]      — кнопки «показать/скрыть часть» (крыша, обрешётка,
                              стропила, стены, окна, двери, перекрытия, фундамент…).
                              Каждый объект модели получает кнопку: по имени, а если
                              имя не распознано — по самому имени объекта.
   • [data-model-covers]     — переключатель вариантов кровли (металлочерепица / ондулин).
                              В модели должны быть оба варианта отдельными объектами
                              или материалами с «говорящими» именами.
   ============================================================ */
(function () {
  'use strict';

  var root = document.querySelector('[data-model-viewer]');
  if (!root) return;

  var stage = root.querySelector('[data-model-stage]');
  var canvas = root.querySelector('[data-model-canvas]');
  var loaderEl = root.querySelector('[data-model-loader]');
  var barEl = root.querySelector('[data-model-progress]');
  var fallbackEl = root.querySelector('[data-model-fallback]');
  var fallbackTitle = root.querySelector('[data-model-fallback-title]');
  var fallbackNote = root.querySelector('[data-model-fallback-note]');
  var toolsEl = root.querySelector('[data-model-tools]');
  var hintEl = root.querySelector('[data-model-hint]');
  var btnRotate = root.querySelector('[data-model-rotate]');
  var btnReset = root.querySelector('[data-model-reset]');
  var btnFs = root.querySelector('[data-model-fullscreen]');

  var panelEl = root.querySelector('[data-model-panel]');
  var partsGroupEl = root.querySelector('[data-model-parts-group]');
  var partsEl = root.querySelector('[data-model-parts]');
  var coversGroupEl = root.querySelector('[data-model-covers-group]');
  var coversEl = root.querySelector('[data-model-covers]');

  var modelUrl = root.getAttribute('data-model');
  var started = false;
  var settled = false;

  // ------------------------------------------------------------------
  // Настройка интерактива. Имена объектов и материалов разбиваются на
  // слова (по пробелам, «_», «-», точкам), и каждое слово проверяется
  // регуляркой. Кириллица и латиница (транслит) — обе поддерживаются.
  // ------------------------------------------------------------------

  // Части модели: порядок = порядок кнопок на панели.
  // «roof» — общий переключатель всего, что относится к крыше (покрытие,
  // обрешётка, стропила): отдельной кнопкой не выводится.
  var PART_RULES = [
    { id: 'roof',       label: 'Крыша',               master: true,
      re: /^(крыш|кровл|кров|череп|ондул|roof|krysh|krovl)/i },
    { id: 'battens',    label: 'Обрешётка',
      re: /^(обреш[её]т|obreshet|batten|lath)/i },
    { id: 'rafters',    label: 'Стропильная система',
      re: /^(стропил|stropil|rafter)/i },
    { id: 'windows',    label: 'Окна',
      re: /^(окн|окошк|window|glass|стекл|okn)/i },
    { id: 'doors',      label: 'Двери',
      re: /^(двер|door|dver)/i },
    { id: 'walls',      label: 'Стены',
      re: /^(стен|сруб|фасад|обшив|wall|sten|brus|srub|fasad)/i },
    { id: 'floor',      label: 'Перекрытия',
      re: /^(перекрыт|потолок|floor|ceiling|perekryt)|^пол(ы|а|у|ом|е)?$/i },
    { id: 'foundation', label: 'Фундамент',
      re: /^(фундамент|цокол|foundation|fundament|cokol)/i }
  ];

  // Варианты кровли. Первый найденный вариант выбирается по умолчанию
  // (металл важнее ондулина, если в модели есть оба).
  var COVER_RULES = [
    { id: 'metal',   label: 'Металлочерепица', re: /метал+о?\s*череп|metallocherep|metallo|metal.?tile|череп|cherep/i },
    { id: 'ondulin', label: 'Ондулин',         re: /ондул|ondul/i }
  ];

  // Части, которые прячет общий переключатель «Крыша».
  var ROOF_PARTS = ['roof', 'battens', 'rafters'];

  function absModelUrl() {
    try { return new URL(modelUrl, location.href).href; } catch (e) { return String(modelUrl); }
  }

  var MESSAGES = {
    default:   ['3D-модель скоро появится.', 'Пока посмотрите фотографии дома — они в галерее выше.'],
    file:      ['3D-модель не загрузилась', 'Страница открыта прямо с компьютера. Откройте сайт по адресу http://… или на хостинге — и модель появится.'],
    webgl:     ['3D-модель недоступна', 'Ваш браузер не поддерживает 3D-графику — посмотрите фотографии дома в галерее выше.'],
    modules:   ['3D-модель не загрузилась', 'Не удалось загрузить просмотрщик (папка assets/js/vendor/three/). Попробуйте обновить страницу.'],
    renderer:  ['3D-модель недоступна', 'Не удалось запустить 3D-графику — посмотрите фотографии дома в галерее выше.'],
    notfound:  ['3D-модель скоро появится.', 'Файл модели ещё не выложен на сайт (assets/models/sosnovy.glb).'],
    parse:     ['Не удалось показать 3D-модель', 'Файл модели не читается. Проверьте, что он экспортирован как glTF Binary (.glb) без сжатия.'],
    timeout:   ['3D-модель долго грузится', 'Попробуйте обновить страницу. Пока посмотрите фотографии дома в галерее выше.'],
    no_url:    ['3D-модель скоро появится.', 'Пока посмотрите фотографии дома — они в галерее выше.']
  };

  function showFallback(reason, detail) {
    if (settled) return;
    settled = true;
    var m = MESSAGES[reason] || MESSAGES.default;
    if (fallbackTitle) fallbackTitle.textContent = m[0];
    if (fallbackNote) fallbackNote.textContent = m[1];
    root.setAttribute('data-model-error', reason || 'unknown');
    if (loaderEl) loaderEl.hidden = true;
    if (toolsEl) toolsEl.hidden = true;
    if (hintEl) hintEl.hidden = true;
    if (panelEl) panelEl.hidden = true;
    if (fallbackEl) fallbackEl.hidden = false;
    if (canvas) canvas.hidden = true;
    root.classList.add('is-fallback');
    if (window.console && console.warn) {
      console.warn('[3D-модель] ' + (reason || 'error') + (detail ? ' — ' + detail : '') + ' | ' + absModelUrl());
    }
  }

  // three.js лежит рядом со скриптом: assets/js/vendor/three/
  function vendorBase() {
    var s = document.currentScript || document.querySelector('script[src*="model-viewer.js"]');
    if (s && s.src) return new URL('vendor/three/', s.src).href;
    return new URL('assets/js/vendor/three/', location.href).href;
  }

  function init() {
    if (started) return;
    started = true;

    if (!modelUrl) { showFallback('no_url'); return; }

    // ES-модули и fetch не работают при открытии файла напрямую (file://)
    if (location.protocol === 'file:') { showFallback('file'); return; }

    // есть ли WebGL
    try {
      var probe = document.createElement('canvas');
      var gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) { showFallback('webgl'); return; }
    } catch (e) { showFallback('webgl'); return; }

    if (loaderEl) loaderEl.hidden = false;

    var base = vendorBase();
    Promise.all([
      import(base + 'three.module.min.js'),
      import(base + 'OrbitControls.js'),
      import(base + 'GLTFLoader.js'),
      import(base + 'RoomEnvironment.js')
    ]).then(function (mods) {
      mount(mods[0], mods[1].OrbitControls, mods[2].GLTFLoader, mods[3].RoomEnvironment);
    }).catch(function (err) {
      showFallback('modules', (err && err.message) ? err.message : String(err));
    });
  }

  // ------------------------------------------------------------------
  // Интерактив: скрытие частей и смена вариантов кровли
  // ------------------------------------------------------------------

  function setupInteractivity(THREE, model) {
    var meshes = [];
    model.traverse(function (o) { if (o.isMesh) meshes.push(o); });
    if (!meshes.length) return;

    function materialsOf(m) {
      if (!m.material) return [];
      return Array.isArray(m.material) ? m.material : [m.material];
    }

    // слова из имён объекта, его родителей и материалов
    function tokensOf(o) {
      var out = [], p = o, guard = 0;
      function add(n) {
        if (!n) return;
        String(n).split(/[^0-9a-zа-яё]+/i).forEach(function (t) { if (t) out.push(t); });
      }
      while (p && p !== model.parent && guard++ < 32) {
        add(p.name);
        p = p.parent;
      }
      materialsOf(o).forEach(function (mat) { if (mat) add(mat.name); });
      return out;
    }

    function cleanName(n) {
      n = String(n || '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
      n = n.replace(/\.\d{3}$/, '').trim();                 // Blender-дубли: «Стена.001»
      if (!n || /^(cube|mesh|object|node|group|scene|empty|untitled)/i.test(n)) return '';
      return n.charAt(0).toUpperCase() + n.slice(1);
    }

    function objectName(o) {
      var p = o, guard = 0;
      while (p && p !== model.parent && guard++ < 32) {
        var nm = cleanName(p.name);
        if (nm) return nm;
        p = p.parent;
      }
      return '';
    }

    // --- разметка мешей по группам ---
    var items = meshes.map(function (m) {
      var toks = tokensOf(m);
      var it = { mesh: m, part: null, cover: null };
      for (var i = 0; i < COVER_RULES.length; i++) {
        for (var t = 0; t < toks.length; t++) {
          if (COVER_RULES[i].re.test(toks[t])) { it.cover = COVER_RULES[i].id; break; }
        }
        if (it.cover) break;
      }
      if (it.cover) {
        it.part = 'roof';                                    // покрытие — часть «крыши»
      } else {
        for (var j = 0; j < PART_RULES.length; j++) {
          for (var k = 0; k < toks.length; k++) {
            if (PART_RULES[j].re.test(toks[k])) { it.part = PART_RULES[j].id; break; }
          }
          if (it.part) break;
        }
      }
      return it;
    });

    // --- подписи и порядок частей ---
    var partLabels = {};          // id -> подпись (порядок ключей = порядок кнопок)
    PART_RULES.forEach(function (r) {
      if (r.master) return;
      for (var i = 0; i < items.length; i++) {
        if (items[i].part === r.id) { partLabels[r.id] = r.label; break; }
      }
    });

    // нераспознанные объекты — тоже кнопками, по их собственным именам
    var autoN = 0;
    items.forEach(function (it) {
      if (it.part) return;
      var label = objectName(it.mesh) || ('Часть ' + (++autoN));
      var id = 'obj:' + label;
      if (!partLabels[id]) partLabels[id] = label;
      it.part = id;
    });

    // есть ли что-то из «крыши» (покрытие / обрешётка / стропила)
    var hasRoof = items.some(function (it) { return ROOF_PARTS.indexOf(it.part) !== -1; });

    // --- обложки (варианты кровли) ---
    var coverIds = [];
    COVER_RULES.forEach(function (r) {
      for (var i = 0; i < items.length; i++) {
        if (items[i].cover === r.id) { coverIds.push(r.id); break; }
      }
    });
    function coverLabel(id) {
      for (var i = 0; i < COVER_RULES.length; i++) if (COVER_RULES[i].id === id) return COVER_RULES[i].label;
      return id;
    }

    var partVisible = {};
    Object.keys(partLabels).forEach(function (id) { partVisible[id] = true; });
    ROOF_PARTS.forEach(function (id) { partVisible[id] = true; });

    var coverVisible = {};
    coverIds.forEach(function (id) { coverVisible[id] = false; });
    if (coverIds.length) {
      coverVisible[coverIds.indexOf('metal') !== -1 ? 'metal' : coverIds[0]] = true;
    }

    function apply() {
      items.forEach(function (it) {
        var show = true;
        if (it.part && partVisible[it.part] === false) show = false;
        if (it.cover && coverVisible[it.cover] === false) show = false;
        it.mesh.visible = show;
      });
    }
    apply();

    function makeChip(label, extraClass) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'p-model-tool p-model-chip' + (extraClass ? ' ' + extraClass : '');
      b.textContent = label;
      return b;
    }

    // --- кнопка «Крыша»: прячет/показывает всё, что относится к крыше ---
    var masterBtn = null;
    if (hasRoof && partsEl) {
      masterBtn = makeChip('Крыша', 'p-model-chip--part');
      masterBtn.setAttribute('data-model-part', 'roof');
      masterBtn.setAttribute('data-model-master', '');
      masterBtn.addEventListener('click', function () {
        var anyOn = ROOF_PARTS.some(function (id) { return partVisible[id] !== false; });
        ROOF_PARTS.forEach(function (id) { partVisible[id] = !anyOn; });
        syncParts();
        apply();
      });
      partsEl.appendChild(masterBtn);
    }

    // --- кнопки остальных частей ---
    var partButtons = {};
    Object.keys(partLabels).forEach(function (id) {
      var b = makeChip(partLabels[id], 'p-model-chip--part');
      b.setAttribute('data-model-part', id);
      b.addEventListener('click', function () {
        partVisible[id] = !partVisible[id];
        syncParts();
        apply();
      });
      partsEl.appendChild(b);
      partButtons[id] = b;
    });

    function syncParts() {
      Object.keys(partButtons).forEach(function (id) {
        var on = partVisible[id] !== false;
        partButtons[id].setAttribute('aria-pressed', String(on));
        partButtons[id].title = on ? 'Скрыть часть' : 'Показать часть';
      });
      if (masterBtn) {
        var anyOn = ROOF_PARTS.some(function (id) { return partVisible[id] !== false; });
        masterBtn.setAttribute('aria-pressed', String(anyOn));
        masterBtn.title = anyOn ? 'Скрыть крышу целиком' : 'Показать крышу целиком';
      }
    }
    syncParts();

    if (partsEl && partsEl.children.length && partsGroupEl) {
      partsGroupEl.hidden = false;
      if (panelEl) panelEl.hidden = false;
    }

    // --- кнопки кровли (если в модели больше одного варианта) ---
    if (coverIds.length > 1 && coversEl) {
      var coverButtons = {};
      coverIds.forEach(function (id) {
        var b = makeChip(coverLabel(id));
        b.setAttribute('data-model-cover', id);
        b.addEventListener('click', function () {
          coverIds.forEach(function (cid) { coverVisible[cid] = (cid === id); });
          coverIds.forEach(function (cid) {
            if (coverButtons[cid]) coverButtons[cid].setAttribute('aria-pressed', String(coverVisible[cid]));
          });
          apply();
        });
        coversEl.appendChild(b);
        coverButtons[id] = b;
      });
      function syncCovers() {
        coverIds.forEach(function (cid) {
          coverButtons[cid].setAttribute('aria-pressed', String(!!coverVisible[cid]));
        });
      }
      syncCovers();
      if (coversGroupEl) coversGroupEl.hidden = false;
      if (panelEl) panelEl.hidden = false;
    }

    // --- диагностика в консоль (помогает настроить правила) ---
    if (window.console && console.info) {
      try {
        var names = {};
        meshes.forEach(function (m) { if (m.name) names[m.name] = 1; });
        console.info('[3D-модель] имена объектов: ' + Object.keys(names).join(', '));
        console.info('[3D-модель] части: ' + (Object.keys(partLabels).join(', ') || 'не распознаны') +
          '; крыша: ' + (hasRoof ? 'да' : 'нет') +
          '; варианты кровли: ' + (coverIds.join(', ') || 'не найдены'));
      } catch (e) { /* нет консоли — не беда */ }
    }

    window.__model3d = {
      items: items,
      partVisible: partVisible,
      coverVisible: coverVisible,
      coverIds: coverIds,
      apply: apply
    };
  }

  function mount(THREE, OrbitControls, GLTFLoader, RoomEnvironment) {
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance'
      });
    } catch (err) { showFallback('renderer', (err && err.message) ? err.message : String(err)); return; }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(34, 1, 0.01, 5000);

    var hemi = new THREE.HemisphereLight(0xffffff, 0x8b917f, 1.4);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xfff3df, 2.4);
    sun.castShadow = true;
    scene.add(sun);
    scene.add(sun.target);

    var fill = new THREE.DirectionalLight(0xd9e4ff, 0.6);
    scene.add(fill);

    // мягкое окружение, чтобы PBR-материалы модели не были тёмными
    try {
      var pmrem = new THREE.PMREMGenerator(renderer);
      var envScene = new RoomEnvironment();
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      if (envScene.dispose) envScene.dispose();
      pmrem.dispose();
    } catch (err) { /* без окружения тоже работает */ }

    var controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.85;
    controls.autoRotateSpeed = 1.2;

    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    controls.autoRotate = !reduceMotion;

    var home = { pos: new THREE.Vector3(0, 2, 6), target: new THREE.Vector3(0, 1, 0) };

    function setRotateLabel() {
      if (btnRotate) btnRotate.setAttribute('aria-pressed', String(!!controls.autoRotate));
    }
    setRotateLabel();

    if (btnRotate) btnRotate.addEventListener('click', function () {
      controls.autoRotate = !controls.autoRotate;
      setRotateLabel();
    });
    controls.addEventListener('start', function () {
      if (controls.autoRotate) {
        controls.autoRotate = false;
        setRotateLabel();
      }
    });
    if (btnReset) btnReset.addEventListener('click', function () {
      camera.position.copy(home.pos);
      controls.target.copy(home.target);
      controls.update();
    });
    if (btnFs) btnFs.addEventListener('click', function () {
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (stage && stage.requestFullscreen) stage.requestFullscreen().catch(function () {});
    });

    var loadTimer = setTimeout(function () {
      if (!settled) showFallback('timeout', 'модель не загрузилась за 25 с');
    }, 25000);

    function loadFailDetail(err) {
      if (!err) return 'unknown';
      if (err.target && err.target.status) return 'HTTP ' + err.target.status;
      if (err.status) return 'HTTP ' + err.status;
      if (err.message) return err.message;
      if (err.type) return err.type;
      return String(err);
    }

    var loader = new GLTFLoader();
    loader.load(
      absModelUrl(),
      function (gltf) {
        clearTimeout(loadTimer);
        onModel(gltf);
      },
      function (ev) {
        if (ev && ev.total && barEl) {
          barEl.style.width = Math.min(100, Math.round(ev.loaded / ev.total * 100)) + '%';
        }
      },
      function (err) {
        clearTimeout(loadTimer);
        var detail = loadFailDetail(err);
        var notFound = /HTTP 4\d\d/.test(detail) || /404|not found/i.test(detail);
        showFallback(notFound ? 'notfound' : 'parse', detail);
      }
    );

    function onModel(gltf) {
      if (settled) return;
      var model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!model) { showFallback('parse', 'в файле нет сцены'); return; }

      var pivot = new THREE.Group();
      pivot.add(model);
      scene.add(pivot);
      pivot.updateMatrixWorld(true);

      var box = new THREE.Box3().setFromObject(pivot);
      var size = box.getSize(new THREE.Vector3());
      var center = box.getCenter(new THREE.Vector3());
      var sphere = box.getBoundingSphere(new THREE.Sphere());
      var radius = Math.max(sphere.radius, 0.001);

      // центрируем по горизонтали, низ — на «пол»
      pivot.position.set(-center.x, -box.min.y, -center.z);
      pivot.updateMatrixWorld(true);

      model.traverse(function (o) {
        if (o.isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });

      // «пол» с мягкой тенью
      var ground = new THREE.Mesh(
        new THREE.PlaneGeometry(radius * 4, radius * 4),
        new THREE.ShadowMaterial({ opacity: 0.16 })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = 0.002;
      ground.receiveShadow = true;
      scene.add(ground);

      // свет и границы тени
      var r = radius;
      sun.position.set(r * 1.8, r * 3.4, r * 2.4);
      sun.target.position.set(0, 0, 0);
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = r * 0.02;
      var sc = sun.shadow.camera;
      sc.left = -r * 1.5; sc.right = r * 1.5;
      sc.top = r * 1.5; sc.bottom = -r * 1.5;
      sc.near = r * 0.1; sc.far = r * 12;
      sc.updateProjectionMatrix();

      fill.position.set(-r * 2.5, r * 1.5, -r * 2);
      hemi.position.set(0, r * 3, 0);

      // камера: вписываем модель по высоте и по ширине с запасом на вращение
      var fov = THREE.MathUtils.degToRad(camera.fov);
      var tan = Math.tan(fov / 2);
      var aspect = camera.aspect || 1;
      var halfW = Math.sqrt(size.x * size.x + size.z * size.z) / 2;
      var halfH = size.y / 2;
      var dist = Math.max(
        (halfH * 1.12) / tan,
        (halfW * 1.12) / (tan * aspect)
      );
      var elev = THREE.MathUtils.degToRad(18);
      var azim = THREE.MathUtils.degToRad(-32);

      home.target.set(0, size.y * 0.42, 0);
      home.pos.set(
        home.target.x + dist * Math.cos(elev) * Math.sin(azim),
        home.target.y + dist * Math.sin(elev),
        home.target.z + dist * Math.cos(elev) * Math.cos(azim)
      );

      camera.position.copy(home.pos);
      camera.near = Math.max(radius * 0.01, 0.001);
      camera.far = radius * 30;
      camera.updateProjectionMatrix();

      controls.target.copy(home.target);
      controls.minDistance = dist * 0.5;
      controls.maxDistance = dist * 2.4;
      controls.maxPolarAngle = Math.PI / 2 - 0.03;
      controls.update();

      // панель «части модели / кровля»
      try { setupInteractivity(THREE, model); } catch (err) {
        if (window.console && console.warn) console.warn('[3D-модель] интерактив не запустился:', err);
      }

      settled = true;
      if (loaderEl) loaderEl.hidden = true;
      if (toolsEl) toolsEl.hidden = false;
      if (hintEl) hintEl.hidden = false;
      root.setAttribute('data-model-error', '');
    }

    function resize() {
      var w = stage.clientWidth;
      var h = stage.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (window.ResizeObserver) {
      new ResizeObserver(resize).observe(stage);
    } else {
      window.addEventListener('resize', resize);
    }
    document.addEventListener('fullscreenchange', resize);
    resize();

    // рендерим, только когда блок на экране
    var inView = true;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        inView = entries[0].isIntersecting;
      }, { rootMargin: '80px 0px' }).observe(stage);
    }

    (function tick() {
      requestAnimationFrame(tick);
      if (!inView || document.hidden) return;
      controls.update();
      renderer.render(scene, camera);
    })();
  }

  // ленивая инициализация: three.js грузится при подходе к блоку
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) { io.disconnect(); init(); }
    }, { rootMargin: '400px 0px' });
    io.observe(root);
  } else {
    init();
  }
})();
