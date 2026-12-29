(function () {
  var root = document.documentElement;
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;

  // 1. Progressive blur-to-sharp scroll reveal choreography
  var revealNodes = Array.prototype.slice.call(
    document.querySelectorAll(".band, .writing-item, .timeline-row, .chip, .connect-box, .subpage-entry, .callout-note")
  );

  function revealAll() {
    revealNodes.forEach(function (el) { el.classList.add("is-revealed"); });
  }

  if (revealNodes.length && root.classList.contains("has-reveal") && !reducedMotion) {
    var vh = window.innerHeight || 900;
    var stagger = 0;
    var pending = [];

    revealNodes.forEach(function (el) {
      el.classList.add("reveal-item");
      var rect = el.getBoundingClientRect();
      if (rect.top < vh + 30) {
        el.style.setProperty("--reveal-delay", Math.min(stagger * 55, 220) + "ms");
        stagger += 1;
        requestAnimationFrame(function () { el.classList.add("is-revealed"); });
      } else {
        pending.push(el);
      }
    });

    if (pending.length) {
      var io = new IntersectionObserver(function (entries) {
        var batch = 0;
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.style.setProperty("--reveal-delay", Math.min(batch * 38, 150) + "ms");
            batch += 1;
            entry.target.classList.add("is-revealed");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px 100px 0px", threshold: 0.01 });

      pending.forEach(function (el) { io.observe(el); });
      window.addEventListener("beforeprint", revealAll);
      window.addEventListener("hashchange", revealAll);
    }
  } else {
    revealAll();
  }

  // 2. Liquid Glass cursor specular sheen + subtle 3D micro-tilt
  if (!reducedMotion && finePointer) {
    document.querySelectorAll(".glass-card").forEach(function (card) {
      var canTilt = card.hasAttribute("data-tilt");
      card.addEventListener("pointermove", function (e) {
        if (e.pointerType && e.pointerType !== "mouse") return;
        var r = card.getBoundingClientRect();
        var px = e.clientX - r.left;
        var py = e.clientY - r.top;
        card.style.setProperty("--gx", px.toFixed(1) + "px");
        card.style.setProperty("--gy", py.toFixed(1) + "px");
        if (canTilt && r.width > 0 && r.height > 0) {
          var nx = (px / r.width - 0.5) * 2;
          var ny = (py / r.height - 0.5) * 2;
          var rx = (-ny * 3.2).toFixed(2);
          var ry = (nx * 3.6).toFixed(2);
          card.style.transform = "perspective(950px) rotateX(" + rx + "deg) rotateY(" + ry + "deg) translate3d(0, -4px, 0)";
        }
      }, { passive: true });

      card.addEventListener("pointerleave", function () {
        if (canTilt) card.style.transform = "";
      });
    });

    // 3. Magnetic pull on cobalt CTAs and topic chips
    document.querySelectorAll(".magnetic, .chip").forEach(function (el) {
      var strength = el.classList.contains("chip") ? 6 : 9;
      el.addEventListener("pointermove", function (e) {
        if (e.pointerType && e.pointerType !== "mouse") return;
        var r = el.getBoundingClientRect();
        var dx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * strength;
        var dy = ((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * strength;
        el.style.transform = "translate3d(" + dx.toFixed(1) + "px, " + (dy - 2).toFixed(1) + "px, 0)";
      }, { passive: true });
      el.addEventListener("pointerleave", function () {
        el.style.transform = "";
      });
    });
  }

  // 4. Scroll-driven cobalt timeline spine draw + node illumination + subtle hero parallax
  var timeline = document.querySelector(".timeline");
  var spineFill = document.querySelector(".timeline-spine-fill");
  var timelineItems = Array.prototype.slice.call(document.querySelectorAll(".timeline-row"));
  var heroOrbs = Array.prototype.slice.call(document.querySelectorAll(".sky-orb"));
  var scrollTick = false;

  function updateScrollChoreography() {
    scrollTick = false;
    var y = window.scrollY || 0;
    var vh = window.innerHeight || 900;

    if (!reducedMotion && heroOrbs.length && y < vh * 1.4) {
      heroOrbs.forEach(function (orb, idx) {
        var speed = (idx + 1) * 0.08;
        orb.style.marginTop = Math.round(y * speed) + "px";
      });
    }

    if (timeline && spineFill) {
      var rect = timeline.getBoundingClientRect();
      var start = vh * 0.82;
      var total = rect.height + vh * 0.28;
      var progress = Math.min(1, Math.max(0, (start - rect.top) / Math.max(1, total)));
      spineFill.style.transform = "scaleY(" + progress.toFixed(4) + ")";

      timelineItems.forEach(function (item) {
        var ir = item.getBoundingClientRect();
        item.classList.toggle("is-lit", ir.top < vh * 0.78);
      });
    }
  }

  function requestScrollFrame() {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(updateScrollChoreography);
  }

  window.addEventListener("scroll", requestScrollFrame, { passive: true });
  window.addEventListener("resize", requestScrollFrame, { passive: true });
  updateScrollChoreography();

  // 5. Interactive Sky-Blue & White Constellation Trajectory Field (Hero Canvas)
  var heroCanvas = document.getElementById("hero-field");
  if (heroCanvas && !reducedMotion) {
    var ctx = heroCanvas.getContext("2d");
    var stage = heroCanvas.parentElement;
    var width = 0, height = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var nodes = [];
    var pointer = { x: -999, y: -999, active: false };
    var ripples = [];
    var visible = true;

    function resizeHero() {
      if (!stage) return;
      width = stage.clientWidth;
      height = stage.clientHeight;
      heroCanvas.width = Math.max(1, Math.floor(width * dpr));
      heroCanvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.min(44, Math.max(20, Math.floor(width / 32)));
      nodes = [];
      for (var i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.42,
          vy: (Math.random() - 0.5) * 0.34,
          r: 1.4 + Math.random() * 2.1,
          phase: Math.random() * Math.PI * 2,
          isWhite: Math.random() > 0.65
        });
      }
    }

    stage.addEventListener("pointermove", function (e) {
      var rect = stage.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    }, { passive: true });

    stage.addEventListener("pointerleave", function () { pointer.active = false; });
    stage.addEventListener("click", function (e) {
      if (e.target.closest("a, button")) return;
      var rect = stage.getBoundingClientRect();
      ripples.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, r: 4, alpha: 0.48 });
      ripples.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, r: 16, alpha: 0.28 });
    });

    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        visible = entries[0] && entries[0].isIntersecting;
      }).observe(stage);
    }

    window.addEventListener("resize", resizeHero, { passive: true });
    resizeHero();

    function tickHero(ts) {
      if (visible && width > 0) {
        ctx.clearRect(0, 0, width, height);
        var t = (ts || 0) * 0.0014;

        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > width) n.vx *= -1;
          if (n.y < 0 || n.y > height) n.vy *= -1;

          for (var j = i + 1; j < nodes.length; j++) {
            var m = nodes[j];
            var dist = Math.hypot(n.x - m.x, n.y - m.y);
            if (dist < 155) {
              var lineAlpha = (1 - dist / 155) * 0.16;
              ctx.strokeStyle = "rgba(31, 83, 189," + lineAlpha.toFixed(3) + ")";
              ctx.lineWidth = 0.85;
              ctx.beginPath();
              ctx.moveTo(n.x, n.y);
              ctx.lineTo(m.x, m.y);
              ctx.stroke();
            }
          }

          if (pointer.active) {
            var pd = Math.hypot(n.x - pointer.x, n.y - pointer.y);
            if (pd < 220) {
              var pAlpha = (1 - pd / 220) * 0.44;
              ctx.strokeStyle = "rgba(31, 83, 189," + pAlpha.toFixed(3) + ")";
              ctx.lineWidth = 1.15;
              ctx.beginPath();
              ctx.moveTo(pointer.x, pointer.y);
              ctx.quadraticCurveTo((pointer.x + n.x) / 2, (pointer.y + n.y) / 2 - 18, n.x, n.y);
              ctx.stroke();
            }
          }

          var twinkle = 0.24 + 0.28 * (0.5 + 0.5 * Math.sin(t + n.phase));
          if (n.isWhite) {
            ctx.fillStyle = "rgba(255, 255, 255," + Math.min(0.9, twinkle + 0.3).toFixed(3) + ")";
          } else {
            ctx.fillStyle = "rgba(31, 83, 189," + twinkle.toFixed(3) + ")";
          }
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fill();
        }

        for (var k = ripples.length - 1; k >= 0; k--) {
          var rp = ripples[k];
          rp.r += 4.4;
          rp.alpha *= 0.945;
          if (rp.alpha < 0.014) { ripples.splice(k, 1); continue; }
          ctx.strokeStyle = "rgba(31, 83, 189," + rp.alpha.toFixed(3) + ")";
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      requestAnimationFrame(tickHero);
    }
    requestAnimationFrame(tickHero);
  }

  // 6. Subtle Full-Page Ambient Floating Particles (keeps lower sections gently alive)
  var ambCanvas = document.getElementById("ambient-field");
  if (ambCanvas && !reducedMotion) {
    var actx = ambCanvas.getContext("2d");
    var aw = 0, ah = 0, adpr = Math.min(window.devicePixelRatio || 1, 2);
    var motes = [];

    function resizeAmb() {
      aw = window.innerWidth;
      ah = window.innerHeight;
      ambCanvas.width = Math.max(1, Math.floor(aw * adpr));
      ambCanvas.height = Math.max(1, Math.floor(ah * adpr));
      actx.setTransform(adpr, 0, 0, adpr, 0, 0);
      var count = Math.min(24, Math.max(12, Math.floor(aw / 65)));
      motes = [];
      for (var i = 0; i < count; i++) {
        motes.push({
          x: Math.random() * aw,
          y: Math.random() * ah,
          vx: (Math.random() - 0.5) * 0.22,
          vy: -0.12 - Math.random() * 0.22,
          r: 1.5 + Math.random() * 2.4,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    window.addEventListener("resize", resizeAmb, { passive: true });
    resizeAmb();

    function tickAmb(ts) {
      if (!document.hidden && aw > 0) {
        actx.clearRect(0, 0, aw, ah);
        var t = (ts || 0) * 0.001;
        for (var i = 0; i < motes.length; i++) {
          var m = motes[i];
          m.x += m.vx + Math.sin(t + m.phase) * 0.14;
          m.y += m.vy;
          if (m.y < -10) { m.y = ah + 10; m.x = Math.random() * aw; }
          if (m.x < -10) m.x = aw + 10;
          if (m.x > aw + 10) m.x = -10;
          var a = 0.08 + 0.08 * (0.5 + 0.5 * Math.sin(t * 1.3 + m.phase));
          actx.fillStyle = "rgba(31, 83, 189," + a.toFixed(3) + ")";
          actx.beginPath();
          actx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          actx.fill();
        }
      }
      requestAnimationFrame(tickAmb);
    }
    requestAnimationFrame(tickAmb);
  }
})();
