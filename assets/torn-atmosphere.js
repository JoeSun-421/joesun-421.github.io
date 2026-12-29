/*
 * Torn-Paper Collage & Irregular Blue Light-Spot Atmosphere Engine
 * Shared across Home and Blogs:
 *   1. Procedural 4-sided randomized hand-torn cotton paper + layered torn under-scraps
 *   2. Silky multi-depth irregular luminous blue light spots (不规则蓝色光点) — zero banding, zero rings
 */
(function () {
  var rmMQ = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = Boolean(rmMQ && rmMQ.matches);

  /* =========================================================
     1. PROCEDURAL RANDOM 4-SIDED TORN-PAPER SHEET ENGINE
     ========================================================= */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildTornEdgePoints(x0, y0, x1, y1, nx, ny, rng, opts) {
    var dx = x1 - x0;
    var dy = y1 - y0;
    var len = Math.hypot(dx, dy);
    if (len < 8) return [[x1, y1]];

    var ux = dx / len;
    var uy = dy / len;
    var maxIn = opts.maxIn || 13;
    var maxOut = opts.maxOut || 14;
    var rough = opts.roughness || 1;

    // 2–4 irregular hand-rip notches & protruding fiber shelves along each edge
    var featCount = len > 560 ? (2 + Math.floor(rng() * 3)) : (len > 200 ? (1 + Math.floor(rng() * 2)) : 0);
    var features = [];
    for (var k = 0; k < featCount; k++) {
      var inward = rng() < 0.62;
      features.push({
        pos: 0.10 + rng() * 0.80,
        width: (18 + rng() * 54) / len,
        depth: (inward ? -(6 + rng() * 10.5) : (4 + rng() * 7.5)) * rough,
        skew: 0.7 + rng() * 0.9
      });
    }

    // Random multi-harmonic paper deckle wander (avoids any straight-line look)
    var f1 = 1.1 + rng() * 2.1;
    var p1 = rng() * Math.PI * 2;
    var a1 = (2.8 + rng() * 4.2) * rough;
    var f2 = 2.8 + rng() * 4.8;
    var p2 = rng() * Math.PI * 2;
    var a2 = (1.6 + rng() * 2.8) * rough;

    // Two random sharp-tear burst zones per edge
    var burstA = 0.15 + rng() * 0.35;
    var burstB = 0.55 + rng() * 0.32;

    var pts = [];
    var s = 0;
    var minStep = len > 2400 ? 16 : 5;
    var maxStep = len > 2400 ? 48 : 30;

    while (s < len) {
      var t = s / len;
      var inBurst = Math.abs(t - burstA) < 0.11 || Math.abs(t - burstB) < 0.10;
      var step = inBurst
        ? (minStep * 0.65 + rng() * (minStep * 1.55))
        : (minStep + rng() * (maxStep - minStep));
      s += step;
      if (s >= len - minStep * 0.75) break;
      t = s / len;

      var edgeFade = Math.min(1, Math.min(t, 1 - t) * 12);
      var wave = Math.sin(t * Math.PI * 2 * f1 + p1) * a1 + Math.cos(t * Math.PI * 2 * f2 + p2) * a2;

      var feat = 0;
      for (var fi = 0; fi < features.length; fi++) {
        var f = features[fi];
        var nd = Math.abs(t - f.pos) / f.width;
        if (nd < 1) {
          feat += f.depth * Math.pow(1 - nd, f.skew);
        }
      }

      var toothAmp = (inBurst ? 7.2 : 4.2) * rough;
      var tooth = (rng() - 0.5) * 2 * toothAmp;
      if (rng() < 0.17) {
        tooth += (rng() > 0.42 ? 1 : -1) * (3.0 + rng() * 5.2) * rough;
      }

      var disp = (wave + feat + tooth) * edgeFade;
      if (disp < -maxIn) disp = -maxIn;
      if (disp > maxOut) disp = maxOut;

      pts.push([
        x0 + ux * s + nx * disp,
        y0 + uy * s + ny * disp
      ]);
    }

    pts.push([x1, y1]);
    return pts;
  }

  function buildTornSheetPath(w, h, pad, rng, roughness) {
    var xL = pad;
    var xR = w - pad;
    var yT = pad;
    var yB = h - pad;

    // Asymmetric hand-torn corners: mix of sharp rips, bold diagonal tear-offs, and rough deckle edges
    function cornerCut(bigChance) {
      var roll = rng();
      if (roll < bigChance) return [18 + rng() * 28, 14 + rng() * 26];
      if (roll < bigChance + 0.30) return [8 + rng() * 14, 7 + rng() * 13];
      return [2 + rng() * 6, 2 + rng() * 6];
    }
    var cTL = cornerCut(0.42);
    var cTR = cornerCut(0.50);
    var cBR = cornerCut(0.46);
    var cBL = cornerCut(0.38);

    var opts = {
      maxIn: Math.max(8, pad * 0.46),
      maxOut: Math.max(10, pad * 0.62),
      roughness: roughness || 1
    };

    var all = [];
    var start = [xL + cTL[0], yT + (rng() - 0.5) * 6];
    all.push(start);

    all = all.concat(buildTornEdgePoints(start[0], start[1], xR - cTR[0], yT + (rng() - 0.5) * 6, 0, -1, rng, opts));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], xR + (rng() - 0.5) * 6, yT + cTR[1], 0.7, -0.7, rng, { maxIn: 6, maxOut: 7, roughness: 0.95 }));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], xR + (rng() - 0.5) * 6, yB - cBR[1], 1, 0, rng, opts));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], xR - cBR[0], yB + (rng() - 0.5) * 6, 0.7, 0.7, rng, { maxIn: 6, maxOut: 7, roughness: 0.95 }));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], xL + cBL[0], yB + (rng() - 0.5) * 6, 0, 1, rng, opts));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], xL + (rng() - 0.5) * 6, yB - cBL[1], -0.7, 0.7, rng, { maxIn: 6, maxOut: 7, roughness: 0.95 }));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], xL + (rng() - 0.5) * 6, yT + cTL[1], -1, 0, rng, opts));
    all = all.concat(buildTornEdgePoints(all[all.length - 1][0], all[all.length - 1][1], start[0], start[1], -0.7, -0.7, rng, { maxIn: 6, maxOut: 7, roughness: 0.95 }));

    var d = "M" + all[0][0].toFixed(1) + "," + all[0][1].toFixed(1);
    for (var i = 1; i < all.length; i++) {
      d += " L" + all[i][0].toFixed(1) + "," + all[i][1].toFixed(1);
    }
    return d + " Z";
  }

  function renderTornSheet(sheet, idx) {
    // Use unscaled layout box (offsetWidth/offsetHeight) so entry scale/3D peel transforms
    // never shrink the SVG viewBox relative to the sheet's true layout dimensions.
    var bw = Math.round(sheet.offsetWidth);
    var bh = Math.round(sheet.offsetHeight);
    if (bw < 60 || bh < 60) return;

    var isCompact = window.innerWidth <= 640;
    if (sheet._lastW === bw && sheet._lastH === bh && sheet._lastCompact === isCompact) return;
    sheet._lastW = bw;
    sheet._lastH = bh;
    sheet._lastCompact = isCompact;

    if (!sheet._tornSeed) {
      sheet._tornSeed = ((Date.now() & 0xfffffff) ^ Math.imul(idx + 1, 2654435761) ^ Math.floor(Math.random() * 1e9)) >>> 0;
    }

    var pad = isCompact ? 18 : 28;
    var svgW = bw + pad * 2;
    var svgH = bh + pad * 2;
    var isTall = bh > 2200;

    var rngMain = mulberry32(sheet._tornSeed);
    var rngBack1 = mulberry32(sheet._tornSeed ^ 0x9E3779B9);
    var rngBack2 = mulberry32(sheet._tornSeed ^ 0x85EBCA6B);

    // Keep the front main white paper strictly level (0deg) so horizontal rules & typography
    // align dead-parallel; organic paper collage angles belong to the two layered torn backing scraps!
    var back1Rot = (rngBack1() > 0.5 ? 1 : -1) * (isCompact ? (0.75 + rngBack1() * 0.85) : (1.15 + rngBack1() * 1.35));
    var back1Dx = (rngBack1() - 0.5) * (isCompact ? 12 : 22);
    var back1Dy = (isCompact ? 4 : 6) + rngBack1() * (isCompact ? 7 : 11);
    var back2Rot = -Math.sign(back1Rot) * (isCompact ? (0.55 + rngBack2() * 0.7) : (0.75 + rngBack2() * 1.05));
    var back2Dx = (rngBack2() - 0.5) * (isCompact ? 10 : 18);
    var back2Dy = -((isCompact ? 3 : 4) + rngBack2() * (isCompact ? 5 : 8));

    if (isTall) {
      back1Rot *= 0.2;
      back2Rot *= 0.2;
    }

    var roughScale = isCompact ? 0.78 : 1.0;
    var pathBack1 = buildTornSheetPath(svgW, svgH, pad - (isCompact ? 2 : 3), rngBack1, 1.32 * roughScale);
    var pathBack2 = buildTornSheetPath(svgW, svgH, pad - 1, rngBack2, 1.22 * roughScale);
    var pathMain = buildTornSheetPath(svgW, svgH, pad, rngMain, 1.12 * roughScale);

    var svg = sheet.querySelector(":scope > .torn-paper-backdrop");
    if (!svg) {
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "torn-paper-backdrop");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      sheet.insertBefore(svg, sheet.firstChild);
    }

    svg.setAttribute("viewBox", "0 0 " + svgW + " " + svgH);
    svg.setAttribute("width", String(svgW));
    svg.setAttribute("height", String(svgH));
    svg.classList.toggle("is-tall", isTall);

    var cx = (svgW / 2).toFixed(1);
    var cy = (svgH / 2).toFixed(1);

    svg.innerHTML =
      '<g class="torn-scrap torn-scrap--far" transform="translate(' + back1Dx.toFixed(1) + ',' + back1Dy.toFixed(1) + ') rotate(' + back1Rot.toFixed(2) + ' ' + cx + ' ' + cy + ')">' +
        '<path d="' + pathBack1 + '" fill="rgba(218, 237, 255, 0.72)" stroke="rgba(147, 197, 253, 0.42)" stroke-width="1"/>' +
      "</g>" +
      '<g class="torn-scrap torn-scrap--mid" transform="translate(' + back2Dx.toFixed(1) + ',' + back2Dy.toFixed(1) + ') rotate(' + back2Rot.toFixed(2) + ' ' + cx + ' ' + cy + ')">' +
        '<path d="' + pathBack2 + '" fill="rgba(246, 251, 255, 0.90)" stroke="rgba(191, 219, 254, 0.56)" stroke-width="1"/>' +
      "</g>" +
      '<g class="torn-scrap torn-scrap--main">' +
        '<path d="' + pathMain + '" fill="#FFFFFF" stroke="rgba(214, 232, 252, 0.92)" stroke-width="1"/>' +
      "</g>";

    sheet.classList.add("has-torn-svg");
  }

  function initTornSheets() {
    var sheets = Array.prototype.slice.call(document.querySelectorAll(".torn-sheet"));
    if (!sheets.length) return;

    function refreshAll() {
      sheets.forEach(function (sheet, i) {
        renderTornSheet(sheet, i);
      });
    }

    refreshAll();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(refreshAll);
    }

    if (typeof ResizeObserver === "function") {
      var ro = new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
          var idx = sheets.indexOf(entry.target);
          if (idx >= 0) renderTornSheet(entry.target, idx);
        });
      });
      sheets.forEach(function (sheet) { ro.observe(sheet); });
    } else {
      window.addEventListener("resize", refreshAll, { passive: true });
    }

    window.__refreshTornSheets = refreshAll;
  }

  /* =========================================================
     2. IRREGULAR LUMINOUS BLUE LIGHT SPOTS (不规则蓝色光点)
        True Gaussian-blurred organic shapes via offscreen sprites
        — zero concentric banding, zero dark-ring pupils
     ========================================================= */
  function createIrregularLightSprite(kind, seed) {
    var rng = mulberry32(seed);
    var size = kind === "pool" ? 320 : (kind === "dapple" ? 136 : 56);
    var c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    var g = c.getContext("2d");
    var cx = size / 2;
    var cy = size / 2;

    // Pure blue spectrum: deep cobalt, vivid royal, azure, luminous sky-cyan
    var colors = {
      pool: [
        { core: "rgba(37, 99, 235, 0.24)", glow: "rgba(59, 130, 246, 0.22)" },
        { core: "rgba(59, 130, 246, 0.22)", glow: "rgba(96, 165, 250, 0.20)" },
        { core: "rgba(14, 165, 233, 0.20)", glow: "rgba(56, 189, 248, 0.18)" },
        { core: "rgba(29, 78, 216, 0.20)", glow: "rgba(59, 130, 246, 0.18)" }
      ],
      dapple: [
        { core: "rgba(37, 99, 235, 0.44)", glow: "rgba(59, 130, 246, 0.42)" },
        { core: "rgba(59, 130, 246, 0.46)", glow: "rgba(96, 165, 250, 0.44)" },
        { core: "rgba(14, 165, 233, 0.42)", glow: "rgba(56, 189, 248, 0.40)" },
        { core: "rgba(29, 78, 216, 0.40)", glow: "rgba(96, 165, 250, 0.36)" },
        { core: "rgba(56, 189, 248, 0.48)", glow: "rgba(125, 211, 252, 0.42)" }
      ],
      mote: [
        { core: "rgba(37, 99, 235, 0.82)", glow: "rgba(59, 130, 246, 0.72)" },
        { core: "rgba(14, 165, 233, 0.80)", glow: "rgba(56, 189, 248, 0.72)" },
        { core: "rgba(59, 130, 246, 0.84)", glow: "rgba(96, 165, 250, 0.76)" },
        { core: "rgba(29, 78, 216, 0.76)", glow: "rgba(59, 130, 246, 0.68)" }
      ]
    };
    var palList = colors[kind];
    var pal = palList[Math.floor(rng() * palList.length)];

    // Irregular asymmetric organic blob (elongated caustic pools, organic dapples, soft shimmering specks)
    var lobes = kind === "pool" ? (5 + Math.floor(rng() * 3)) : (4 + Math.floor(rng() * 4));
    var baseRot = rng() * Math.PI * 2;
    var stretchX = kind === "mote" ? (0.55 + rng() * 0.95) : (0.62 + rng() * 0.82);
    var stretchY = kind === "mote" ? (0.50 + rng() * 0.65) : (0.60 + rng() * 0.60);
    var baseRadius = kind === "pool" ? size * 0.24 : (kind === "dapple" ? size * 0.21 : size * 0.15);
    var radii = [];
    var angles = [];
    for (var i = 0; i < lobes; i++) {
      angles.push((i / lobes) * Math.PI * 2 + (rng() - 0.5) * (0.42 / lobes) * Math.PI);
      radii.push(0.55 + rng() * 0.78);
    }

    function traceBlob(scale) {
      var pts = [];
      for (var i = 0; i < lobes; i++) {
        var r = baseRadius * scale * radii[i];
        var a = angles[i] + baseRot;
        pts.push([
          cx + Math.cos(a) * r * stretchX,
          cy + Math.sin(a) * r * stretchY
        ]);
      }
      g.beginPath();
      var prev = pts[pts.length - 1];
      g.moveTo((prev[0] + pts[0][0]) / 2, (prev[1] + pts[0][1]) / 2);
      for (var j = 0; j < pts.length; j++) {
        var curr = pts[j];
        var next = pts[(j + 1) % pts.length];
        g.quadraticCurveTo(curr[0], curr[1], (curr[0] + next[0]) / 2, (curr[1] + next[1]) / 2);
      }
      g.closePath();
    }

    // Use true Gaussian shadowBlur + CSS canvas blur once at sprite bake time
    // (100% silky optical diffusion on all browsers, zero contour steps)
    var blurPx = kind === "pool" ? 36 : (kind === "dapple" ? 13 : 4.5);
    g.save();
    if (typeof g.filter === "string") {
      g.filter = "blur(" + blurPx + "px)";
    }
    g.shadowColor = pal.glow;
    g.shadowBlur = blurPx * 1.15;
    g.fillStyle = pal.core;
    traceBlob(1.0);
    g.fill();

    // Soft brighter inner luminous heart (still blue — NO white eyeball dot!)
    if (kind !== "pool") {
      g.shadowBlur = blurPx * 0.6;
      g.globalAlpha = kind === "mote" ? 0.85 : 0.45;
      g.fillStyle = kind === "mote" ? "rgba(186, 230, 253, 0.92)" : "rgba(147, 197, 253, 0.72)";
      traceBlob(0.46);
      g.fill();
    }
    g.restore();

    return c;
  }

  function initBlueLightField() {
    var canvas = document.getElementById("blue-lights");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var w = 0, h = 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var ptr = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    var sceneBoost = 0;
    var bursts = [];

    // Pre-generate 24 distinct irregular organic blue light-spot sprites
    var baseSeed = (Date.now() & 0xfffffff) ^ 0x51A7BEEF;
    var sprites = { pool: [], dapple: [], mote: [] };
    for (var s = 0; s < 8; s++) {
      sprites.pool.push(createIrregularLightSprite("pool", baseSeed + s * 97));
      sprites.dapple.push(createIrregularLightSprite("dapple", baseSeed + 1000 + s * 131));
      sprites.mote.push(createIrregularLightSprite("mote", baseSeed + 2000 + s * 173));
    }

    var spots = [];

    function spawnSpots() {
      var areaFactor = Math.min(1.4, Math.max(0.65, (w * h) / (1440 * 900)));
      var poolN = Math.round(10 * areaFactor);
      var dappleN = Math.round(30 * areaFactor);
      var moteN = Math.round(46 * areaFactor);
      spots = [];

      function pushGroup(kind, count) {
        var list = sprites[kind];
        for (var i = 0; i < count; i++) {
          var x = Math.random() * (w + 180) - 90;
          var y = Math.random() * (h + 180) - 90;
          var scale = kind === "pool"
            ? (0.9 + Math.random() * 1.25)
            : kind === "dapple"
              ? (0.45 + Math.random() * 1.05)
              : (0.34 + Math.random() * 0.88);
          var depth = kind === "pool" ? 0.30 : (kind === "dapple" ? 0.66 : 1.0);
          var speed = kind === "pool" ? 0.16 : (kind === "dapple" ? 0.28 : 0.44);
          var angle = Math.random() * Math.PI * 2;
          spots.push({
            kind: kind,
            sprite: list[i % list.length],
            x: x,
            y: y,
            vx: Math.cos(angle) * speed * (0.45 + Math.random()),
            vy: Math.sin(angle) * speed * (0.45 + Math.random()) - (kind === "mote" ? 0.08 : 0),
            scale: scale,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * (kind === "pool" ? 0.0014 : 0.0036),
            phase: Math.random() * Math.PI * 2,
            twSpeed: 0.6 + Math.random() * 1.45,
            baseAlpha: kind === "pool"
              ? (0.62 + Math.random() * 0.34)
              : kind === "dapple"
                ? (0.42 + Math.random() * 0.46)
                : (0.48 + Math.random() * 0.50),
            depth: depth
          });
        }
      }

      pushGroup("pool", poolN);
      pushGroup("dapple", dappleN);
      pushGroup("mote", moteN);
    }

    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      spawnSpots();
      if (reduced) drawFrame(0);
    }

    window.addEventListener("pointermove", function (e) {
      if (w > 0 && h > 0) {
        ptr.tx = e.clientX / w;
        ptr.ty = e.clientY / h;
      }
    }, { passive: true });

    window.addEventListener("click", function (e) {
      if (e.target.closest("a, button, summary, input, textarea")) return;
      bursts.push({
        x: e.clientX,
        y: e.clientY,
        sprite: sprites.dapple[Math.floor(Math.random() * sprites.dapple.length)],
        rot: Math.random() * Math.PI * 2,
        scale: 0.25,
        alpha: 0.72
      });
    }, { passive: true });

    window.__pulseBlueLights = function (dir) {
      sceneBoost = (dir || 1) * 1.0;
    };

    window.addEventListener("resize", resize, { passive: true });
    resize();

    function drawFrame(ts) {
      var t = (ts || 0) * 0.001;
      ctx.clearRect(0, 0, w, h);

      ptr.x += (ptr.tx - ptr.x) * 0.045;
      ptr.y += (ptr.ty - ptr.y) * 0.045;
      var pxOff = (ptr.x - 0.5) * -32;
      var pyOff = (ptr.y - 0.5) * -22;

      sceneBoost *= 0.92;
      var sweepX = sceneBoost * -4.8;

      for (var i = 0; i < spots.length; i++) {
        var sp = spots[i];
        if (!reduced) {
          sp.x += sp.vx + sweepX * sp.depth;
          sp.y += sp.vy;
          sp.rot += sp.vrot;

          var margin = sp.sprite.width * sp.scale * 0.65;
          if (sp.x < -margin) sp.x = w + margin;
          if (sp.x > w + margin) sp.x = -margin;
          if (sp.y < -margin) sp.y = h + margin;
          if (sp.y > h + margin) sp.y = -margin;
        }

        var wave = 0.5 + 0.5 * Math.sin(t * sp.twSpeed + sp.phase);
        var breath = 0.90 + 0.20 * wave;
        var alpha = sp.baseAlpha * (0.58 + 0.42 * wave);
        var drawW = sp.sprite.width * sp.scale * breath;
        var drawH = sp.sprite.height * sp.scale * breath;
        var dx = sp.x + pxOff * sp.depth;
        var dy = sp.y + pyOff * sp.depth;

        ctx.save();
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.translate(dx, dy);
        ctx.rotate(sp.rot);
        ctx.drawImage(sp.sprite, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      for (var b = bursts.length - 1; b >= 0; b--) {
        var br = bursts[b];
        br.scale += 0.06;
        br.alpha *= 0.935;
        br.rot += 0.012;
        if (br.alpha < 0.02) {
          bursts.splice(b, 1);
          continue;
        }
        var bw = br.sprite.width * br.scale;
        var bh = br.sprite.height * br.scale;
        ctx.save();
        ctx.globalAlpha = br.alpha;
        ctx.translate(br.x, br.y);
        ctx.rotate(br.rot);
        ctx.drawImage(br.sprite, -bw / 2, -bh / 2, bw, bh);
        ctx.restore();
      }
    }

    if (!reduced) {
      function tick(ts) {
        if (!document.hidden && w > 0) drawFrame(ts);
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }
  }

  function boot() {
    initTornSheets();
    initBlueLightField();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
