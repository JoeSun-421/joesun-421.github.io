(function () {
  var rmMQ = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = Boolean(rmMQ && rmMQ.matches);

  var scenes = Array.prototype.slice.call(document.querySelectorAll(".deck-scene"));
  var bgLayers = new Map(
    Array.prototype.slice.call(document.querySelectorAll(".deck-bg-layer")).map(function (el) {
      return [el.dataset.bg, el];
    })
  );
  var dockTabs = Array.prototype.slice.call(document.querySelectorAll(".dock-tab[data-goto-scene]"));
  var dockPrev = document.getElementById("dockPrev");
  var dockNext = document.getElementById("dockNext");
  var dockCount = document.getElementById("dockCount");
  var announcer = document.getElementById("announcer");

  var N = scenes.length;
  var pad2 = function (n) { return String(n).padStart(2, "0"); };

  // Dynamic bounded scroll fade inside torn-paper panes
  function updateScrollFades() {
    document.querySelectorAll(".blogs-pane").forEach(function (el) {
      var canScroll = el.scrollHeight > el.clientHeight + 4;
      var atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
      el.classList.toggle("has-more-below", canScroll && !atBottom);
    });
  }
  document.querySelectorAll(".blogs-pane").forEach(function (el) {
    el.addEventListener("scroll", updateScrollFades, { passive: true });
  });

  // 1. 3D Torn-Paper Single-Slide Page-Turn Engine (if on deck homepage)
  if (N > 0) {
    document.documentElement.classList.add("is-deck-mode");
    var current = 0;
    var isAnimating = false;
    var hashReady = false;
    var hashToScene = {};
    scenes.forEach(function (sc, i) {
      if (sc.id) hashToScene["#" + sc.id] = i;
    });

    function syncChrome(idx, updateUrl) {
      var sc = scenes[idx];
      if (!sc) return;
      var bgKey = sc.dataset.bgKey || "skyblue";
      bgLayers.forEach(function (el, key) {
        el.classList.toggle("is-active", key === bgKey);
      });
      dockTabs.forEach(function (btn) {
        var on = Number(btn.dataset.gotoScene) === idx;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
      if (dockPrev) dockPrev.disabled = idx === 0;
      if (dockNext) dockNext.disabled = idx === N - 1;
      if (dockCount) dockCount.textContent = pad2(idx + 1) + "/" + pad2(N);

      if (updateUrl && hashReady && sc.id && window.history && window.history.replaceState) {
        var nextHash = "#" + sc.id;
        if (window.location.hash !== nextHash) {
          window.history.replaceState(null, "", nextHash);
        }
      }
      requestAnimationFrame(updateScrollFades);
    }

    function goToScene(idx, instant, moveFocus, updateUrl) {
      var target = Math.max(0, Math.min(N - 1, idx));
      if (target === current && !instant) return;
      if (isAnimating && !instant) return;

      var prevIdx = current;
      var prevEl = scenes[prevIdx];
      var nextEl = scenes[target];
      var dir = target >= prevIdx ? 1 : -1;
      current = target;

      function finalize() {
        scenes.forEach(function (s, i) {
          s.classList.remove("slide-out-next", "slide-in-next", "slide-out-prev", "slide-in-prev");
          s.classList.toggle("is-active", i === current);
          s.classList.toggle("is-entered", i === current);
          s.setAttribute("aria-hidden", String(i !== current));
          s.inert = i !== current;
        });
        isAnimating = false;
        if (moveFocus && nextEl) {
          if (announcer) announcer.textContent = nextEl.dataset.label || "";
          var h = nextEl.querySelector("h1[tabindex='-1'], h2[tabindex='-1']");
          if (h) h.focus({ preventScroll: true });
        }
        requestAnimationFrame(updateScrollFades);
      }

      if (nextEl) nextEl.scrollTop = 0;
      syncChrome(current, updateUrl !== false);

      if (instant || reduced || prevEl === nextEl) {
        finalize();
        return;
      }

      isAnimating = true;
      var outCls = dir > 0 ? "slide-out-next" : "slide-out-prev";
      var inCls = dir > 0 ? "slide-in-next" : "slide-in-prev";
      prevEl.classList.remove("is-active", "is-entered");
      prevEl.classList.add(outCls);
      nextEl.classList.add("is-active", "is-entered", inCls);
      nextEl.setAttribute("aria-hidden", "false");
      nextEl.inert = false;
      setTimeout(finalize, 610);
    }

    // Bind dock & jump buttons
    if (dockPrev) dockPrev.addEventListener("click", function () { goToScene(current - 1, false, true); });
    if (dockNext) dockNext.addEventListener("click", function () { goToScene(current + 1, false, true); });

    document.querySelectorAll("[data-goto-scene]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        goToScene(Number(el.dataset.gotoScene), false, true);
      });
    });

    // Keyboard navigation
    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented) return;
      var tag = (document.activeElement && document.activeElement.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === "ArrowDown" && !document.activeElement.closest(".blogs-pane"))) {
        e.preventDefault();
        goToScene(current + 1, false, true);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === "ArrowUp" && !document.activeElement.closest(".blogs-pane"))) {
        e.preventDefault();
        goToScene(current - 1, false, true);
      } else if (e.key === "Home") {
        e.preventDefault();
        goToScene(0, false, true);
      } else if (e.key === "End") {
        e.preventDefault();
        goToScene(N - 1, false, true);
      }
    });

    // Trackpad / wheel page-turn accumulator with silence re-arm (matches deck.js)
    var wheelAcc = 0;
    var wheelArmed = true;
    var wheelTimer = 0;
    var WHEEL_THRESH = 105;

    window.addEventListener("wheel", function (e) {
      var pane = e.target && e.target.closest ? e.target.closest(".blogs-pane") : null;
      if (pane && pane.scrollHeight > pane.clientHeight + 4) {
        var canUp = e.deltaY < 0 && pane.scrollTop > 1;
        var canDown = e.deltaY > 0 && (pane.scrollTop + pane.clientHeight < pane.scrollHeight - 1);
        if (canUp || canDown) { wheelAcc = 0; return; }
      }
      var sc = scenes[current];
      if (sc && sc.scrollHeight > sc.clientHeight + 6) {
        var scUp = e.deltaY < 0 && sc.scrollTop > 2;
        var scDown = e.deltaY > 0 && (sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2);
        if (scUp || scDown) { wheelAcc = 0; return; }
      }
      var dy = e.deltaMode === 1 ? e.deltaY * 32 : (e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () {
        wheelArmed = true;
        wheelAcc = 0;
      }, 160);
      if (!wheelArmed) return;
      wheelAcc += dy;
      if (wheelAcc >= WHEEL_THRESH && current < N - 1) {
        wheelArmed = false;
        wheelAcc = 0;
        goToScene(current + 1, false, false);
      } else if (wheelAcc <= -WHEEL_THRESH && current > 0) {
        wheelArmed = false;
        wheelAcc = 0;
        goToScene(current - 1, false, false);
      }
    }, { passive: true });

    // Horizontal touch swipe
    var touchX = 0, touchY = 0;
    window.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });
    window.addEventListener("touchend", function (e) {
      if (!e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - touchX;
      var dy = e.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        goToScene(current + (dx < 0 ? 1 : -1), false, false);
      }
    }, { passive: true });

    function syncFromHash(instant) {
      var h = window.location.hash;
      if (h && hashToScene[h] !== undefined) {
        goToScene(hashToScene[h], instant, false, false);
      }
    }
    window.addEventListener("hashchange", function () { syncFromHash(false); });
    window.addEventListener("resize", function () { requestAnimationFrame(updateScrollFades); }, { passive: true });

    // Boot
    var initial = (window.location.hash && hashToScene[window.location.hash] !== undefined)
      ? hashToScene[window.location.hash] : 0;
    goToScene(initial, true, false, false);
    hashReady = true;
  }

  // 2. Interactive Category Filter inside Blogs Torn-Paper Sheet
  var filterBtns = Array.prototype.slice.call(document.querySelectorAll(".case-tab[data-filter]"));
  var blogItems = Array.prototype.slice.call(document.querySelectorAll(".writing-list .writing-item[data-category]"));
  if (filterBtns.length && blogItems.length) {
    filterBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var cat = btn.getAttribute("data-filter");
        filterBtns.forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        blogItems.forEach(function (item) {
          var match = cat === "all" || item.getAttribute("data-category") === cat;
          item.classList.toggle("is-filtered-out", !match);
        });
        requestAnimationFrame(updateScrollFades);
      });
    });
  }

  // 3. Subtle Cursor Specular Sheen on Torn-Paper Sheets
  if (!reduced) {
    document.querySelectorAll(".bp-sheet-inner").forEach(function (sheet) {
      sheet.addEventListener("pointermove", function (e) {
        if (e.pointerType && e.pointerType !== "mouse") return;
        var r = sheet.getBoundingClientRect();
        sheet.style.setProperty("--gx", (e.clientX - r.left).toFixed(0) + "px");
        sheet.style.setProperty("--gy", (e.clientY - r.top).toFixed(0) + "px");
      }, { passive: true });
    });
  }

  // 4. Interactive Sky-Blue Constellation Canvas behind Torn-Paper Sheets
  var canvas = document.getElementById("sky-field");
  if (canvas && !reduced) {
    var ctx = canvas.getContext("2d");
    var w = 0, h = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var nodes = [];
    var ptr = { x: -999, y: -999, active: false };
    var ripples = [];

    function resizeSky() {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.min(38, Math.max(18, Math.floor(w / 38)));
      nodes = [];
      for (var i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.36,
          vy: (Math.random() - 0.5) * 0.28,
          r: 1.5 + Math.random() * 2.1,
          phase: Math.random() * Math.PI * 2,
          isWhite: Math.random() > 0.45
        });
      }
    }

    window.addEventListener("pointermove", function (e) {
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.active = true;
    }, { passive: true });
    window.addEventListener("pointerleave", function () { ptr.active = false; });
    window.addEventListener("click", function (e) {
      if (e.target.closest("a, button")) return;
      ripples.push({ x: e.clientX, y: e.clientY, r: 4, alpha: 0.42 });
    });
    window.addEventListener("resize", resizeSky, { passive: true });
    resizeSky();

    function tickSky(ts) {
      if (!document.hidden && w > 0) {
        ctx.clearRect(0, 0, w, h);
        var t = (ts || 0) * 0.0014;
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > w) n.vx *= -1;
          if (n.y < 0 || n.y > h) n.vy *= -1;

          for (var j = i + 1; j < nodes.length; j++) {
            var m = nodes[j];
            var d = Math.hypot(n.x - m.x, n.y - m.y);
            if (d < 155) {
              ctx.strokeStyle = "rgba(31, 83, 189," + ((1 - d / 155) * 0.14).toFixed(3) + ")";
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(n.x, n.y);
              ctx.lineTo(m.x, m.y);
              ctx.stroke();
            }
          }

          if (ptr.active) {
            var pd = Math.hypot(n.x - ptr.x, n.y - ptr.y);
            if (pd < 210) {
              ctx.strokeStyle = "rgba(255, 255, 255," + ((1 - pd / 210) * 0.55).toFixed(3) + ")";
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(ptr.x, ptr.y);
              ctx.quadraticCurveTo((ptr.x + n.x) / 2, (ptr.y + n.y) / 2 - 14, n.x, n.y);
              ctx.stroke();
            }
          }

          var tw = 0.25 + 0.30 * (0.5 + 0.5 * Math.sin(t + n.phase));
          ctx.fillStyle = n.isWhite
            ? "rgba(255, 255, 255," + Math.min(0.92, tw + 0.32).toFixed(3) + ")"
            : "rgba(31, 83, 189," + tw.toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fill();
        }

        for (var k = ripples.length - 1; k >= 0; k--) {
          var rp = ripples[k];
          rp.r += 4.2;
          rp.alpha *= 0.945;
          if (rp.alpha < 0.015) { ripples.splice(k, 1); continue; }
          ctx.strokeStyle = "rgba(255, 255, 255," + rp.alpha.toFixed(3) + ")";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      requestAnimationFrame(tickSky);
    }
    requestAnimationFrame(tickSky);
  }
})();
