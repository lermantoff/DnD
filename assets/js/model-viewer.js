/* ============================================================
   Господин Дом — интерактивная 3D-модель объекта (three.js)
   Разметка: блок [data-model-viewer] с атрибутом data-model="путь/к/модели.glb".
   Скрипт ленивый: three.js и модель грузятся только при подходе к блоку.
   Если файла модели нет или WebGL недоступен — показывается фолбэк с фото.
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
  var toolsEl = root.querySelector('[data-model-tools]');
  var hintEl = root.querySelector('[data-model-hint]');
  var btnRotate = root.querySelector('[data-model-rotate]');
  var btnReset = root.querySelector('[data-model-reset]');
  var btnFs = root.querySelector('[data-model-fullscreen]');

  var modelUrl = root.getAttribute('data-model');
  var started = false;

  function showFallback() {
    if (loaderEl) loaderEl.hidden = true;
    if (toolsEl) toolsEl.hidden = true;
    if (hintEl) hintEl.hidden = true;
    if (fallbackEl) fallbackEl.hidden = false;
    if (canvas) canvas.hidden = true;
    root.classList.add('is-fallback');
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

    if (!modelUrl) { showFallback(); return; }

    // есть ли WebGL
    try {
      var probe = document.createElement('canvas');
      var gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) { showFallback(); return; }
    } catch (e) { showFallback(); return; }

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
      if (window.console && console.warn) console.warn('3D: не удалось загрузить three.js', err);
      showFallback();
    });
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
    } catch (err) { showFallback(); return; }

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

    var loader = new GLTFLoader();
    loader.load(
      new URL(modelUrl, location.href).href,
      function (gltf) { onModel(gltf); },
      function (ev) {
        if (ev && ev.total && barEl) {
          barEl.style.width = Math.min(100, Math.round(ev.loaded / ev.total * 100)) + '%';
        }
      },
      function (err) {
        if (window.console && console.warn) console.warn('3D: модель не загружена', err);
        showFallback();
      }
    );

    function onModel(gltf) {
      var model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
      if (!model) { showFallback(); return; }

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

      if (loaderEl) loaderEl.hidden = true;
      if (toolsEl) toolsEl.hidden = false;
      if (hintEl) hintEl.hidden = false;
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
