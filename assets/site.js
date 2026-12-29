(function () {
  var rmMQ = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = Boolean(rmMQ && rmMQ.matches);

  var scenes = Array.prototype.slice.call(document.querySelectorAll(".deck-scene"));
  var deckViewport = document.getElementById("deckViewport");
  var announcer = document.getElementById("announcer");
  var N = scenes.length;
  var EDGE = 4;
  var activeFilter = "featured";
  var filterWords = Array.prototype.slice.call(document.querySelectorAll(".filter-word[data-filter]"));
  var blogItems = Array.prototype.slice.call(document.querySelectorAll(".writing-list .writing-item[data-category]"));

  function markLastVisibleRow() {
    var list = document.querySelector(".writing-list");
    if (!list) return;
    var items = Array.prototype.slice.call(list.querySelectorAll(".writing-item"));
    var visible = items.filter(function (el) { return !el.classList.contains("is-filtered-out"); });
    items.forEach(function (el) { el.classList.remove("is-last-row"); });
    if (!visible.length) return;
    var cols = window.innerWidth <= 820 ? 1 : 2;
    var lastRowCount = visible.length % cols || cols;
    visible.forEach(function (el, i) {
      if (i >= visible.length - lastRowCount) el.classList.add("is-last-row");
    });
  }

  function updateOverflowFades() {
    document.querySelectorAll(".torn-sheet-body").forEach(function (body) {
      var canScroll = body.scrollHeight > body.clientHeight + EDGE;
      var atBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - EDGE;
      body.classList.toggle("has-more-below", canScroll && !atBottom);
    });
  }

  function updateFilterScrollFades() {
    document.querySelectorAll(".filter-line").forEach(function (bar) {
      var track = bar.querySelector(".filter-track");
      if (!track) return;
      var overflows = track.scrollWidth > track.clientWidth + 2;
      bar.classList.toggle("has-fade-left", overflows && track.scrollLeft > 2);
      bar.classList.toggle("has-fade-right", overflows && track.scrollLeft + track.clientWidth < track.scrollWidth - 2);
    });
  }

  document.querySelectorAll(".torn-sheet-body").forEach(function (body) {
    body.addEventListener("scroll", updateOverflowFades, { passive: true });
  });

  document.querySelectorAll(".filter-line .filter-track").forEach(function (track) {
    track.addEventListener("scroll", updateFilterScrollFades, { passive: true });
  });

  function setBlogVisibility(cat) {
    var featuredCap = window.innerWidth <= 820 ? 4 : 6;
    var shownFeatured = 0;
    blogItems.forEach(function (item) {
      var match = false;
      if (cat === "featured") {
        if (item.getAttribute("data-featured") === "true" && shownFeatured < featuredCap) {
          match = true;
          shownFeatured += 1;
        }
      } else {
        match = item.getAttribute("data-category") === cat;
      }
      item.classList.toggle("is-filtered-out", !match);
    });
    markLastVisibleRow();
  }

  // Always equalize sheet height against canonical `featured` set so resizing while
  // on a smaller filter tab never introduces a height jump when returning to Recent.
  function syncEqualSheetHeight() {
    if (!scenes.length) return;
    var root = document.documentElement;
    var lockHeight = window.innerWidth > 640 && window.innerHeight > 460;

    if (!lockHeight) {
      root.style.removeProperty("--sheet-h");
      setBlogVisibility(activeFilter);
      requestAnimationFrame(function () {
        updateOverflowFades();
        updateFilterScrollFades();
        if (typeof window.__refreshTornSheets === "function") {
          window.__refreshTornSheets();
        }
      });
      return;
    }

    var savedFilter = activeFilter;
    if (blogItems.length) {
      setBlogVisibility("featured");
    }

    root.style.removeProperty("--sheet-h");
    var maxNatural = 0;
    scenes.forEach(function (sc) {
      var sheet = sc.querySelector(".torn-sheet");
      if (sheet) {
        var h = Math.ceil(sheet.getBoundingClientRect().height);
        if (h > maxNatural) maxNatural = h;
      }
    });

    if (maxNatural > 0) {
      var activeScene = scenes[0];
      var padTop = activeScene ? parseFloat(getComputedStyle(activeScene).paddingTop) || 36 : 36;
      var availH = Math.floor(window.innerHeight - 2 * padTop);
      var targetH = Math.min(maxNatural, availH);
      root.style.setProperty("--sheet-h", targetH + "px");
    }

    if (blogItems.length && savedFilter !== "featured") {
      setBlogVisibility(savedFilter);
    }

    requestAnimationFrame(function () {
      updateOverflowFades();
      updateFilterScrollFades();
      if (typeof window.__refreshTornSheets === "function") {
        window.__refreshTornSheets();
      }
    });
  }

  // 1. Full-Viewport 3D Torn-Paper Page-Turn Engine (Zero Dock · Zero Sidebar)
  if (N > 0) {
    document.documentElement.classList.add("is-deck-mode");
    var current = 0;
    var isAnimating = false;
    var postFlipTailActive = false;
    var deckUnlockAt = 0;
    var lastWheelT = 0;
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
        markLastVisibleRow();
        updateOverflowFades();
        updateFilterScrollFades();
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
        if (postFlipTailActive) {
          deckUnlockAt = performance.now();
        }
        if (moveFocus && nextEl) {
          if (announcer) announcer.textContent = nextEl.dataset.label || "";
          var h = nextEl.querySelector("h1[tabindex='-1'], h2[tabindex='-1']");
          if (h) h.focus({ preventScroll: true });
        }
        window.scrollTo(0, 0);
        if (deckViewport) deckViewport.scrollTop = 0;
        if (nextEl) {
          var finalBody = nextEl.querySelector(".torn-sheet-body");
          if (finalBody) finalBody.scrollTop = 0;
        }
        requestAnimationFrame(function () {
          markLastVisibleRow();
          updateOverflowFades();
          updateFilterScrollFades();
          if (typeof window.__refreshTornSheets === "function") {
            window.__refreshTornSheets();
          }
        });
      }

      window.scrollTo(0, 0);
      if (deckViewport) deckViewport.scrollTop = 0;
      if (prevEl) prevEl.scrollTop = 0;
      if (nextEl) {
        nextEl.scrollTop = 0;
        var innerScroll = nextEl.querySelector(".torn-sheet-body");
        if (innerScroll) innerScroll.scrollTop = 0;
      }
      syncUrl(current, updateUrl !== false);

      if (!instant && prevEl !== nextEl) {
        postFlipTailActive = true;
      }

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

    document.querySelectorAll("[data-goto-scene]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        goToScene(Number(el.dataset.gotoScene), false, true);
      });
    });

    document.addEventListener("click", function (e) {
      if (e.target.closest(".torn-sheet, a, button")) return;
      var xRatio = e.clientX / Math.max(1, window.innerWidth);
      if (xRatio > 0.62 && current < N - 1) {
        goToScene(current + 1, false, false);
      } else if (xRatio < 0.38 && current > 0) {
        goToScene(current - 1, false, false);
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.defaultPrevented) return;
      var tag = (document.activeElement && document.activeElement.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        if (e.repeat) return;
        e.preventDefault();
        goToScene(current + 1, false, true);
      } else if (e.key === "ArrowLeft") {
        if (e.repeat) return;
        e.preventDefault();
        goToScene(current - 1, false, true);
      } else if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "ArrowUp" || e.key === "PageUp") {
        var down = e.key === "ArrowDown" || e.key === "PageDown";
        var b = scenes[current] && scenes[current].querySelector(".torn-sheet-body");
        if (b && b.scrollHeight > b.clientHeight + EDGE) {
          var canMove = down
            ? (b.scrollTop + b.clientHeight < b.scrollHeight - EDGE)
            : (b.scrollTop > EDGE);
          if (canMove) {
            e.preventDefault();
            var step = (e.key === "PageDown" || e.key === "PageUp") ? Math.round(b.clientHeight * 0.8) : 72;
            b.scrollBy({ top: down ? step : -step, behavior: reduced ? "auto" : "smooth" });
            return;
          }
        }
        e.preventDefault();
        if (e.repeat) return;
        goToScene(current + (down ? 1 : -1), false, true);
      } else if (e.key === "Home") {
        e.preventDefault();
        goToScene(0, false, true);
      } else if (e.key === "End") {
        e.preventDefault();
        goToScene(N - 1, false, true);
      }
    });

    var wheelAcc = 0;
    var wheelArmed = true;
    var wheelTimer = 0;
    var bodyScrollLockUntil = 0;
    var WHEEL_THRESH = 84;

    window.addEventListener("wheel", function (e) {
      if (e.ctrlKey) return;

      var now = performance.now();
      var gap = now - lastWheelT;
      lastWheelT = now;

      if (isAnimating) {
        e.preventDefault();
        wheelAcc = 0;
        wheelArmed = false;
        clearTimeout(wheelTimer);
        return;
      }

      if (postFlipTailActive) {
        if (gap < 160 && now < deckUnlockAt + 4000) {
          e.preventDefault();
          wheelAcc = 0;
          wheelArmed = false;
          clearTimeout(wheelTimer);
          return;
        }
        postFlipTailActive = false;
        wheelArmed = true;
        wheelAcc = 0;
      }

      var filterTrack = e.target && e.target.closest ? e.target.closest(".filter-track") : null;
      if (filterTrack && filterTrack.scrollWidth > filterTrack.clientWidth + 2 && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        wheelAcc = 0;
        return;
      }

      var bodyScroll = e.target && e.target.closest ? e.target.closest(".torn-sheet-body") : null;
      if (bodyScroll && bodyScroll.scrollHeight > bodyScroll.clientHeight + EDGE) {
        var canUp = e.deltaY < 0 && bodyScroll.scrollTop > EDGE;
        var canDown = e.deltaY > 0 && (bodyScroll.scrollTop + bodyScroll.clientHeight < bodyScroll.scrollHeight - EDGE);
        if (canUp || canDown) {
          bodyScrollLockUntil = now + 260;
          wheelAcc = 0;
          return;
        }
      }

      if (now < bodyScrollLockUntil) {
        wheelAcc = 0;
        return;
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
        e.preventDefault();
        wheelArmed = false;
        wheelAcc = 0;
        goToScene(current + 1, false, false);
      } else if (wheelAcc <= -WHEEL_THRESH && current > 0) {
        e.preventDefault();
        wheelArmed = false;
        wheelAcc = 0;
        goToScene(current - 1, false, false);
      }
    }, { passive: false });

    var touchX = 0, touchY = 0, touchInFilter = false;
    window.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) return;
      var ft = e.target && e.target.closest ? e.target.closest(".filter-track") : null;
      touchInFilter = Boolean(ft && ft.scrollWidth > ft.clientWidth + 2);
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });

    window.addEventListener("touchend", function (e) {
      if (!e.changedTouches.length) return;
      if (touchInFilter) {
        touchInFilter = false;
        return;
      }
      var dx = e.changedTouches[0].clientX - touchX;
      var dy = e.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        goToScene(current + (dx < 0 ? 1 : -1), false, false);
      } else if (Math.abs(dy) > 74 && Math.abs(dy) > Math.abs(dx) * 1.6) {
        var scBody = scenes[current] && scenes[current].querySelector(".torn-sheet-body");
        var overflows = scBody && scBody.scrollHeight > scBody.clientHeight + EDGE;
        if (!overflows) {
          goToScene(current + (dy < 0 ? 1 : -1), false, false);
        }
      }
    }, { passive: true });

    function syncFromHash(instant) {
      var h = window.location.hash;
      if (h && hashToScene[h] !== undefined) {
        goToScene(hashToScene[h], instant, false, false);
      }
    }
    window.addEventListener("hashchange", function () { syncFromHash(false); });

    var initial = (window.location.hash && hashToScene[window.location.hash] !== undefined)
      ? hashToScene[window.location.hash] : 0;
    goToScene(initial, true, false, false);
    hashReady = true;
  }

  // 2. Underlined Text Category Filter on Blogs Sheet (6 on >820px, 4 on <=820px)
  if (filterWords.length && blogItems.length) {
    filterWords.forEach(function (btn) {
      btn.addEventListener("click", function () {
        activeFilter = btn.getAttribute("data-filter");
        filterWords.forEach(function (b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        setBlogVisibility(activeFilter);
        requestAnimationFrame(function () {
          updateOverflowFades();
          updateFilterScrollFades();
          if (typeof window.__refreshTornSheets === "function") {
            window.__refreshTornSheets();
          }
        });
      });
    });
  }

  syncEqualSheetHeight();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncEqualSheetHeight);
  }

  var resizeRaf = 0;
  window.addEventListener("resize", function () {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(syncEqualSheetHeight);
  }, { passive: true });
})();
