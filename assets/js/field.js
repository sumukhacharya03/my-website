/* =========================================================================
   Particle field: one fixed WebGL canvas behind the whole site.

   The same set of points is laid out three ways — the portrait in the hero,
   a starfield, and a race car in the closing section — and scrolling blends
   from one to the next. Pages without those two boxes just get the stars.

   At rest at the top of the page, the crisp HTML portrait stays visible and
   portrait particles sit hidden behind it. As scrolling begins, the real-
   coloured particles materialize underneath, the photo cross-fades away, and
   the portrait breaks apart into warm starlight.

   Progressive enhancement: with no WebGL, or under prefers-reduced-motion,
   this file does nothing and the ordinary <img> / <svg> in the page stay
   visible.
   ========================================================================= */
(function () {
  "use strict";

  var canvas = document.getElementById("field");
  if (!canvas) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var gl = canvas.getContext("webgl", { antialias: false });
  if (!gl) return;

  var portraitEl = document.querySelector('[data-field="portrait"]');
  var portraitFrameEl = portraitEl ? portraitEl.querySelector("[data-portrait-frame]") : null;
  var carEl = document.querySelector('[data-field="car"]');
  var shaped = !!(portraitEl || carEl);

  /* About one point in STAR_EVERY is a star, and stays a star from the top
     of the page to the bottom. The rest exist to give the portrait and the
     car their density and fade out in between, so pages with no shapes skip
     them entirely. */
  var STAR_EVERY = 16;
  var COUNT = window.matchMedia("(max-width: 800px)").matches ? 12000 : 40000;
  if (!shaped) COUNT = COUNT / STAR_EVERY;

  /* Per point: x, y (0..1 inside its box, or the viewport for stars) and a
     tone/presence (0..1). Portrait points also carry their real RGB colour
     so the dissolve starts straight from the photograph. */
  var portrait = new Float32Array(COUNT * 3);
  var portraitCol = new Float32Array(COUNT * 3);
  var stars = new Float32Array(COUNT * 3);
  var car = new Float32Array(COUNT * 3);
  var seeds = new Float32Array(COUNT);
  var hasPortrait = false;
  var hasCar = false;
  var cellA = 0; /* portrait point size, as a fraction of its box width */
  var CAR_W = 300;
  var CAR_H = 100;

  for (var i = 0; i < COUNT; i++) {
    stars[i * 3] = Math.random();
    stars[i * 3 + 1] = Math.random();
    stars[i * 3 + 2] =
      !shaped || Math.random() * STAR_EVERY < 1 ? 0.15 + 0.85 * Math.pow(Math.random(), 3) : 0;
    seeds[i] = Math.random();
  }

  function read(img, w, h) {
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  }

  /* One point per pixel of a downscaled copy of the cropped portrait, keeping
     its real RGB colour and matching the CSS frame's rounded corners and dark
     edge vignette so the cross-fade from photo to particles is seamless. */
  function buildPortrait(img) {
    var cols = Math.round(Math.sqrt((COUNT * img.naturalWidth) / img.naturalHeight));
    var rows = Math.floor(COUNT / cols);
    var px = read(img, cols, rows);
    var n = cols * rows;
    var i;

    for (i = 0; i < n; i++) {
      /* A tiny jitter so particles don't break apart in rigid scanlines. */
      var x = ((i % cols) + 0.5 + (Math.random() - 0.5) * 0.45) / cols;
      var y = (Math.floor(i / cols) + 0.5 + (Math.random() - 0.5) * 0.45) / rows;

      /* Rounded-rectangle mask matching .hero__portrait-frame's radius. */
      var cdx = Math.max(0, Math.abs(x - 0.5) - 0.458) / 0.042;
      var cdy = Math.max(0, Math.abs(y - 0.5) - 0.468) / 0.032;
      var corner = cdx * cdx + cdy * cdy > 1 ? 0 : 1;

      var r = px[i * 4] / 255;
      var g = px[i * 4 + 1] / 255;
      var b = px[i * 4 + 2] / 255;
      var lum = 0.299 * r + 0.587 * g + 0.114 * b;

      /* Match the CSS vignette centred on the face (50%, 42%). */
      var vx = (x - 0.5) / 0.68;
      var vy = (y - 0.42) / 0.64;
      var vd = Math.sqrt(vx * vx + vy * vy);
      var vig = 1 - 0.65 * clamp((vd - 0.46) / 0.54);
      var bot = 1 - 0.5 * clamp((y - 0.66) / 0.34);
      var shade = vig * bot;

      /* Soft feather right at the outer 4% border. */
      var edge = Math.min(x, 1 - x, y, 1 - y) / 0.04;
      var mask = corner * clamp(edge);

      portrait[i * 3] = x;
      portrait[i * 3 + 1] = y;
      portrait[i * 3 + 2] = mask * (0.72 + 0.28 * lum);

      portraitCol[i * 3] = r * shade;
      portraitCol[i * 3 + 1] = g * shade;
      portraitCol[i * 3 + 2] = b * shade;
    }

    cellA = 1.35 / cols;
    hasPortrait = true;
  }

  /* Points scattered at random over the filled pixels of the car drawing. */
  function buildCar(img) {
    var px = read(img, CAR_W, CAR_H);
    var filled = [];
    var i;

    for (i = 0; i < CAR_W * CAR_H; i++) {
      if (px[i * 4 + 3] > 60) filled.push(i);
    }
    if (!filled.length) return;

    for (i = 0; i < COUNT; i++) {
      var p = filled[(Math.random() * filled.length) | 0];
      car[i * 3] = ((p % CAR_W) + Math.random()) / CAR_W;
      car[i * 3 + 1] = (Math.floor(p / CAR_W) + Math.random()) / CAR_H;
      /* Several points land on each pixel, so each one is kept faint. */
      car[i * 3 + 2] = (px[p * 4] / 255) * 0.35;
    }
    hasCar = true;
  }

  var VERT = [
    "attribute vec3 aPortrait;",
    "attribute vec3 aPortraitCol;",
    "attribute vec3 aStar;",
    "attribute vec3 aCar;",
    "attribute float aSeed;",
    "uniform vec2 uRes;",
    "uniform vec4 uRectA;",
    "uniform vec4 uRectB;",
    "uniform float uCellA;",
    "uniform float uCellB;",
    "uniform float uToStars;",
    "uniform float uToCar;",
    "uniform float uPortraitVis;",
    "uniform float uScroll;",
    "uniform float uTime;",
    "uniform float uDpr;",
    "uniform float uFade;",
    "varying float vAlpha;",
    "varying float vTone;",
    "varying vec3 vPortraitCol;",
    "varying float vColorMix;",
    "void main() {",
    /* Each point leaves at its own moment, so a shape crumbles rather than
       sliding away in one piece. Stars take no part in either shape. */
    "  float isStar = step(0.001, aStar.z);",
    "  float a = max(isStar, smoothstep(aSeed * 0.5, aSeed * 0.5 + 0.5, uToStars));",
    "  float b = (1.0 - isStar) * smoothstep(aSeed * 0.5, aSeed * 0.5 + 0.5, uToCar);",
    "  float r = fract(aSeed * 91.7);",
    /* Stars drift up slowly with the scroll, nearer ones faster. */
    "  vec2 star = vec2(aStar.x, fract(aStar.y - uScroll * 0.00006 * (0.4 + r))) * uRes;",
    "  vec2 portrait = uRectA.xy + aPortrait.xy * uRectA.zw;",
    "  vec2 car = uRectB.xy + aCar.xy * uRectB.zw;",
    "  vec2 pos = mix(mix(portrait, star, a), car, b);",
    /* Thrown outwards in mid-flight, back in line at either end. */
    "  float burst = sin(3.14159 * a) + sin(3.14159 * b);",
    "  pos += vec2(cos(aSeed * 44.0), sin(aSeed * 44.0)) * burst * (40.0 + 160.0 * r);",
    "  float tone = mix(mix(aPortrait.z, aStar.z, a), aCar.z, b);",
    "  float motion = max(isStar, max(a, b));",
    "  float twinkle = mix(1.0, 0.8 + 0.2 * sin(uTime * (0.6 + r * 1.4) + aSeed * 40.0), motion);",
    /* Portrait points stay invisible while the crisp photo is at rest, then
       emerge cleanly underneath it as scrolling starts. */
    "  float vis = mix(max(uPortraitVis, b), 1.0, isStar);",
    /* Stars sit back while there is page content in front of them. */
    "  float dim = mix(mix(1.0, 0.55, uToStars), 1.0, uToCar);",
    "  vAlpha = tone * twinkle * dim * uFade * vis;",
    "  vTone = tone;",
    "  vPortraitCol = aPortraitCol;",
    "  vColorMix = clamp(max(isStar, max(smoothstep(0.08, 0.65, a), b)), 0.0, 1.0);",
    "  float size = mix(mix(uRectA.z * uCellA, 1.0 + aStar.z * 2.0, a), uRectB.z * uCellB, b);",
    "  gl_PointSize = max(size, 1.0) * uDpr;",
    "  vec2 clip = pos / uRes * 2.0 - 1.0;",
    "  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);",
    "}"
  ].join("\n");

  /* Soft round points: portrait particles start in the photo's real colours
     and warm into orange/cream starlight as they scatter into the sky. */
  var FRAG = [
    "precision mediump float;",
    "varying float vAlpha;",
    "varying float vTone;",
    "varying vec3 vPortraitCol;",
    "varying float vColorMix;",
    "void main() {",
    "  float d = length(gl_PointCoord - 0.5);",
    "  vec3 warm = mix(vec3(0.98, 0.57, 0.24), vec3(1.0, 0.95, 0.88), vTone);",
    "  vec3 col = mix(vPortraitCol, warm, vColorMix);",
    "  gl_FragColor = vec4(col, vAlpha * smoothstep(0.5, 0.18, d));",
    "}"
  ].join("\n");

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  function attribute(prog, name, data, size) {
    var loc = gl.getAttribLocation(prog, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  function clamp(v) {
    return Math.min(Math.max(v, 0), 1);
  }

  function smooth(lo, hi, x) {
    var t = clamp((x - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
  }

  function start() {
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    attribute(prog, "aPortrait", portrait, 3);
    attribute(prog, "aPortraitCol", portraitCol, 3);
    attribute(prog, "aStar", stars, 3);
    attribute(prog, "aCar", car, 3);
    attribute(prog, "aSeed", seeds, 1);

    var u = {};
    [
      "uRes", "uRectA", "uRectB", "uCellA", "uCellB", "uToStars", "uToCar",
      "uPortraitVis", "uScroll", "uTime", "uDpr", "uFade"
    ].forEach(function (name) {
      u[name] = gl.getUniformLocation(prog, name);
    });

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.uniform1f(u.uCellA, cellA);
    gl.uniform1f(u.uCellB, 1.2 / CAR_W);

    var width = 0;
    var height = 0;

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.uRes, width, height);
      gl.uniform1f(u.uDpr, dpr);
    }
    window.addEventListener("resize", resize);
    resize();

    /* Eased towards the scroll position each frame, so a flick of the wheel
       still reads as motion rather than a jump. Initialise from current
       scroll so restored/anchor-jumped loads don't flash the portrait. */
    var toStars = hasPortrait && height > 0 ? clamp(window.pageYOffset / (height * 0.6)) : 1;
    var toCar = 0;
    var lastPhotoOpacity = -1;
    var lastDissolving = false;
    var began = 0;
    var raf = 0;

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!began) began = now;

      var y = window.pageYOffset;
      var a = 1;
      var b = 0;
      var box;

      /* The portrait breaks up over the first 60% of a screen of scrolling. */
      if (hasPortrait) {
        box = portraitEl.getBoundingClientRect();
        gl.uniform4f(u.uRectA, box.left, box.top, box.width, box.height);
        a = clamp(y / (height * 0.6));
      }

      /* The car assembles over the last 60% of a screen before the bottom. */
      if (hasCar) {
        box = carEl.getBoundingClientRect();
        gl.uniform4f(u.uRectB, box.left, box.top, box.width, box.height);
        b = clamp(1 - (document.documentElement.scrollHeight - height - y) / (height * 0.6));
      }

      toStars += (a - toStars) * 0.12;
      toCar += (b - toCar) * 0.12;
      if (Math.abs(a - toStars) < 0.0005) toStars = a;
      if (Math.abs(b - toCar) < 0.0005) toCar = b;

      var portraitVis = 1;
      if (hasPortrait) {
        /* Prime real-coloured particles underneath first, then cross-fade
           the crisp photograph away so there is no gap or flash. */
        portraitVis = smooth(0.0, 0.04, toStars);
        if (portraitFrameEl) {
          var photoOpacity = 1 - smooth(0.02, 0.22, toStars);
          if (Math.abs(photoOpacity - lastPhotoOpacity) > 0.001) {
            portraitFrameEl.style.opacity = photoOpacity.toFixed(3);
            lastPhotoOpacity = photoOpacity;
          }
          var dissolving = toStars > 0.005;
          if (dissolving !== lastDissolving) {
            portraitFrameEl.classList.toggle("is-dissolving", dissolving);
            lastDissolving = dissolving;
          }
        }
      }

      gl.uniform1f(u.uToStars, toStars);
      gl.uniform1f(u.uToCar, toCar);
      gl.uniform1f(u.uPortraitVis, portraitVis);
      gl.uniform1f(u.uScroll, y);
      gl.uniform1f(u.uTime, now / 1000);
      gl.uniform1f(u.uFade, clamp((now - began) / 600));

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, COUNT);
    }

    /* No drawing while the tab is in the background. */
    document.addEventListener("visibilitychange", function () {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(frame);
    });

    raf = requestAnimationFrame(frame);
    document.documentElement.classList.add("field-on");
  }

  /* Both shapes are optional and load independently; drawing starts once
     whichever of them this page has are ready (or have failed). */
  var waiting = 0;

  function done() {
    if (--waiting === 0) start();
  }

  function load(src, build) {
    waiting++;
    var img = new Image();
    img.onload = function () {
      build(img);
      done();
    };
    img.onerror = done;
    img.src = src;
  }

  if (portraitEl) load(portraitEl.getAttribute("data-field-src"), buildPortrait);
  if (carEl) {
    load(
      "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(new XMLSerializer().serializeToString(carEl.querySelector("svg"))),
      buildCar
    );
  }
  if (!waiting) start();
})();
