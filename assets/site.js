(function () {
  var rmMQ = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = Boolean(rmMQ && rmMQ.matches);

  var scenes = Array.prototype.slice.call(document.querySelectorAll(".deck-scene"));
  var announcer = document.getElementById("announcer");
  var N = scenes.length;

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

  // 1. Full-Viewport 3D Torn-Paper Page-Turn Engine (Zero Dock · Zero Sidebar)
  if (N > 0) {
    document.documentElement.classList.add("is-deck-mode");
    var current = 0;
    var isAnimating = false;
    var hashReady = false;
    var hashToScene = {};

    scenes.forEach(function (sc, i) {
      if (sc.id) hashToScene["#" + sc.id] = i;
    });

    function syncUrl(idx, updateUrl) {
      var sc = scenes[idx];
      if (!sc) return;
      if (updateUrl && hashReady && sc.id && window.history && window.history.replaceState) {
        var nextHash = "#" + sc.id;
        if (window.location.hash !== nextHash) {
          window.history.replaceState(null, "", nextHash);
        }
      }
      requestAnimationFrame(function () {
        updateScrollFades();
        if (typeof window.__refreshTornSheets === "function") {
          window.__refreshTornSheets();
        }
      });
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
        requestAnimationFrame(function () {
          updateScrollFades();
          if (typeof window.__refreshTornSheets === "function") {
            window.__refreshTornSheets();
          }
        });
      }

      if (nextEl) nextEl.scrollTop = 0;
      syncUrl(current, updateUrl !== false);

      if (instant || reduced || prevEl === nextEl) {
        finalize();
        return;
      }

      if (typeof window.__pulseBlueLights === "function") {
        window.__pulseBlueLights(dir);
      }

      isAnimating = true;
      var outCls = dir > 0 ? "slide-out-next" : "slide-out-prev";
      var inCls = dir > 0 ? "slide-in-next" : "slide-in-prev";
      prevEl.classList.remove("is-active", "is-entered");
      prevEl.classList.add(outCls);
      nextEl.classList.add("is-active", "is-entered", inCls);
      nextEl.setAttribute("aria-hidden", "false");
      nextEl.inert = false;
      if (typeof window.__refreshTornSheets === "function") {
        requestAnimationFrame(window.__refreshTornSheets);
      }
      setTimeout(finalize, 630);
    }

    // Inline editorial scene triggers (no dock buttons)
    document.querySelectorAll("[data-goto-scene]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        goToScene(Number(el.dataset.gotoScene), false, true);
      });
    });

    // Invisible outer sky-margin click-to-turn (zero chrome)
    document.addEventListener("click", function (e) {
      if (e.target.closest(".torn-sheet, a, button")) return;
      var xRatio = e.clientX / Math.max(1, window.innerWidth);
      if (xRatio > 0.62 && current < N - 1) {
        goToScene(current + 1, false, false);
      } else if (xRatio < 0.38 && current > 0) {
        goToScene(current - 1, false, false);
      }
    });

    // Keyboard navigation
    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented) return;
      var tag = (document.activeElement && document.activeElement.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === "ArrowDown" && !document.activeElement.closest(".blogs-pane, .profile-sheet-body"))) {
        e.preventDefault();
        goToScene(current + 1, false, true);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === "ArrowUp" && !document.activeElement.closest(".blogs-pane, .profile-sheet-body"))) {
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

    // Smooth wheel / trackpad accumulator
    var wheelAcc = 0;
    var wheelArmed = true;
    var wheelTimer = 0;
    var WHEEL_THRESH = 88;

    window.addEventListener("wheel", function (e) {
      var pane = e.target && e.target.closest ? e.target.closest(".blogs-pane, .profile-sheet-body") : null;
      if (pane && pane.scrollHeight > pane.clientHeight + 4) {
        var canUp = e.deltaY < 0 && pane.scrollTop > 1;
        var canDown = e.deltaY > 0 && (pane.scrollTop + pane.clientHeight < pane.scrollHeight - 1);
        if (canUp || canDown) {
          wheelAcc = 0;
          return;
        }
      }
      var sc = scenes[current];
      if (sc && sc.scrollHeight > sc.clientHeight + 6) {
        var scUp = e.deltaY < 0 && sc.scrollTop > 2;
        var scDown = e.deltaY > 0 && (sc.scrollTop + sc.clientHeight < sc.scrollHeight - 2);
        if (scUp || scDown) {
          wheelAcc = 0;
          return;
        }
      }

      var primary = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      var delta = e.deltaMode === 1 ? primary * 32 : (e.deltaMode === 2 ? primary * 400 : primary);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () {
        wheelArmed = true;
        wheelAcc = 0;
      }, 150);
      if (!wheelArmed) return;

      wheelAcc += delta;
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

    // Touch swipe (horizontal or vertical outside scrollable pane)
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
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        goToScene(current + (dx < 0 ? 1 : -1), false, false);
      } else if (Math.abs(dy) > 74 && Math.abs(dy) > Math.abs(dx) * 1.6 && !e.target.closest(".blogs-pane")) {
        goToScene(current + (dy < 0 ? 1 : -1), false, false);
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

    var initial = (window.location.hash && hashToScene[window.location.hash] !== undefined)
      ? hashToScene[window.location.hash] : 0;
    goToScene(initial, true, false, false);
    hashReady = true;
  }

  // 2. Underlined Text Category Filter on Blogs Sheet
  var filterWords = Array.prototype.slice.call(document.querySelectorAll(".filter-word[data-filter]"));
  var blogItems = Array.prototype.slice.call(document.querySelectorAll(".writing-list .writing-item[data-category]"));
  if (filterWords.length && blogItems.length) {
    filterWords.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var cat = btn.getAttribute("data-filter");
        filterWords.forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        blogItems.forEach(function (item) {
          var match = cat === "all" || item.getAttribute("data-category") === cat;
          item.classList.toggle("is-filtered-out", !match);
        });
        requestAnimationFrame(function () {
          updateScrollFades();
          if (typeof window.__refreshTornSheets === "function") {
            window.__refreshTornSheets();
          }
        });
      });
    });
  }
})();
