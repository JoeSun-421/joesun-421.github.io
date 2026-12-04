(function () {
  var root = document.documentElement;
  var colors = { paper: "#f6f4ee", ink: "#ffffff", blueprint: "#f1f5fa", nocturne: "#131210" };
  var themeBtns = Array.prototype.slice.call(document.querySelectorAll(".theme-switch button[data-theme-set]"));
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var switchTimer = null;

  var themeSwitch = document.querySelector(".theme-switch");
  var themeThumb = null;
  if (themeSwitch) {
    themeThumb = document.createElement("span");
    themeThumb.className = "theme-thumb";
    themeThumb.setAttribute("aria-hidden", "true");
    themeSwitch.insertBefore(themeThumb, themeSwitch.firstChild);
    themeSwitch.classList.add("has-thumb");
  }

  function positionThemeThumb() {
    if (!themeThumb || !themeSwitch) return;
    var active = themeSwitch.querySelector('button[aria-pressed="true"]');
    if (!active) return;
    themeThumb.style.width = active.offsetWidth + "px";
    themeThumb.style.transform = "translateX(" + active.offsetLeft + "px)";
    themeThumb.style.opacity = "1";
  }

  function syncThemeButtons(theme) {
    themeBtns.forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-theme-set") === theme ? "true" : "false");
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && colors[theme]) meta.setAttribute("content", colors[theme]);
    requestAnimationFrame(positionThemeThumb);
  }
  window.addEventListener("resize", positionThemeThumb, { passive: true });

  function commitTheme(theme) {
    root.setAttribute("data-theme", theme);
    syncThemeButtons(theme);
    try { localStorage.setItem("blog_theme", theme); } catch (_) {}
    window.dispatchEvent(new CustomEvent("site:themechange", { detail: { theme: theme } }));
  }

  function applyTheme(theme, originEl) {
    if (!colors[theme]) return;
    if (!reducedMotion && typeof document.startViewTransition === "function") {
      if (originEl && originEl.getBoundingClientRect) {
        var r = originEl.getBoundingClientRect();
        root.style.setProperty("--ripple-x", Math.round(r.left + r.width / 2) + "px");
        root.style.setProperty("--ripple-y", Math.round(r.top + r.height / 2) + "px");
      }
      document.startViewTransition(function () { commitTheme(theme); });
    } else {
      root.classList.add("is-theme-switching");
      clearTimeout(switchTimer);
      switchTimer = setTimeout(function () {
        root.classList.remove("is-theme-switching");
      }, 320);
      commitTheme(theme);
    }
  }

  syncThemeButtons(root.getAttribute("data-theme") || "nocturne");
  themeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyTheme(btn.getAttribute("data-theme-set"), btn);
    });
  });

  // Scroll progress bar & chapter rail scroll-spy
  var progressBar = document.querySelector(".scroll-progress-bar");
  var railLinks = Array.prototype.slice.call(document.querySelectorAll(".chapter-rail a[href^='#']"));
  var bands = railLinks.map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); }).filter(Boolean);
  var ticking = false;

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      var ratio = Math.min(1, Math.max(0, window.scrollY / max));
      if (progressBar) progressBar.style.transform = "scaleX(" + ratio.toFixed(4) + ")";

      if (bands.length && railLinks.length) {
        var activeId = bands[0].id;
        for (var i = 0; i < bands.length; i++) {
          if (bands[i].getBoundingClientRect().top <= 220) activeId = bands[i].id;
        }
        if ((window.innerHeight + window.scrollY) >= doc.scrollHeight - 24) {
          activeId = bands[bands.length - 1].id;
        }
        railLinks.forEach(function (a) {
          a.classList.toggle("is-active", a.getAttribute("href").slice(1) === activeId);
        });
      }
      ticking = false;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  onScroll();

  // Tactile cursor spotlight on cards
  if (!reducedMotion) {
    document.querySelectorAll(".spotlight-card").forEach(function (card) {
      card.addEventListener("pointermove", function (e) {
        var rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", (e.clientX - rect.left).toFixed(1) + "px");
        card.style.setProperty("--my", (e.clientY - rect.top).toFixed(1) + "px");
      }, { passive: true });
    });
  }

  // Progressive scroll reveal
  var revealNodes = Array.prototype.slice.call(
    document.querySelectorAll(".band, .writing-item, .collection-card, .subpage-entry, .callout-note")
  );
  function revealAll() {
    revealNodes.forEach(function (el) { el.classList.add("is-revealed"); });
  }
  if (revealNodes.length && root.classList.contains("has-reveal")) {
    var vh = window.innerHeight || 900;
    var stagger = 0;
    var pending = [];
    revealNodes.forEach(function (el) {
      el.classList.add("reveal-item");
      var rect = el.getBoundingClientRect();
      if (rect.top < vh + 24) {
        el.style.setProperty("--reveal-delay", Math.min(stagger * 40, 160) + "ms");
        stagger += 1;
        requestAnimationFrame(function () { el.classList.add("is-revealed"); });
      } else {
        pending.push(el);
      }
    });
    if (pending.length) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px 40px 0px", threshold: 0.01 });
      pending.forEach(function (el) { io.observe(el); });
      window.addEventListener("beforeprint", revealAll);
      window.addEventListener("hashchange", revealAll);
    }
  } else {
    revealAll();
  }

  // Interactive Embodied Trajectory Field Canvas (Homepage Hero)
  var canvas = document.getElementById("hero-field");
  if (canvas && !reducedMotion) {
    var ctx = canvas.getContext("2d");
    var stage = canvas.parentElement;
    var width = 0, height = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var nodes = [];
    var pointer = { x: -999, y: -999, active: false };
    var ripples = [];
    var visible = true;
    var accentRgb = "166, 65, 38";
    var nodeRgb = "23, 22, 20";

    function syncCanvasColors() {
      var cs = getComputedStyle(root);
      accentRgb = (cs.getPropertyValue("--accent-rgb") || "166, 65, 38").trim();
      var theme = root.getAttribute("data-theme") || "paper";
      nodeRgb = theme === "nocturne" ? "240, 237, 230" : (theme === "blueprint" ? "29, 78, 216" : "23, 22, 20");
    }

    function resize() {
      if (!stage) return;
      width = stage.clientWidth;
      height = stage.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.min(34, Math.max(16, Math.floor(width / 42)));
      nodes = [];
      for (var i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.34,
          vy: (Math.random() - 0.5) * 0.28,
          r: 1.3 + Math.random() * 1.5,
          phase: Math.random() * Math.PI * 2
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
      ripples.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, r: 0, alpha: 0.45 });
    });

    if (window.IntersectionObserver) {
      new IntersectionObserver(function (entries) {
        visible = entries[0] && entries[0].isIntersecting;
      }).observe(stage);
    }

    window.addEventListener("site:themechange", syncCanvasColors);
    window.addEventListener("resize", resize, { passive: true });
    syncCanvasColors();
    resize();

    function tick(ts) {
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
            var dx = n.x - m.x, dy = n.y - m.y;
            var dist = Math.hypot(dx, dy);
            if (dist < 145) {
              ctx.strokeStyle = "rgba(" + nodeRgb + "," + ((1 - dist / 145) * 0.13).toFixed(3) + ")";
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.moveTo(n.x, n.y);
              ctx.lineTo(m.x, m.y);
              ctx.stroke();
            }
          }

          if (pointer.active) {
            var pd = Math.hypot(n.x - pointer.x, n.y - pointer.y);
            if (pd < 195) {
              var alpha = (1 - pd / 195) * 0.46;
              ctx.strokeStyle = "rgba(" + accentRgb + "," + alpha.toFixed(3) + ")";
              ctx.lineWidth = 1.05;
              ctx.beginPath();
              ctx.moveTo(pointer.x, pointer.y);
              ctx.quadraticCurveTo((pointer.x + n.x) / 2, (pointer.y + n.y) / 2 - 14, n.x, n.y);
              ctx.stroke();
            }
          }

          var twinkle = 0.18 + 0.16 * (0.5 + 0.5 * Math.sin(t + n.phase));
          ctx.fillStyle = "rgba(" + nodeRgb + "," + twinkle.toFixed(3) + ")";
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fill();
        }

        for (var k = ripples.length - 1; k >= 0; k--) {
          var rp = ripples[k];
          rp.r += 4.2;
          rp.alpha *= 0.94;
          if (rp.alpha < 0.015) { ripples.splice(k, 1); continue; }
          ctx.strokeStyle = "rgba(" + accentRgb + "," + rp.alpha.toFixed(3) + ")";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // Command Palette (⌘K) quick jump & theme switch
  var cmdItems = [
    { label: "Home — Zhaoyuan Sun", tag: "Page", href: "index.html" },
    { label: "Blogs — Research Essays (EN)", tag: "Page", href: "blogs/index.html" },
    { label: "Blogs — 中文博客列表", tag: "Page", href: "blogs/zh/index.html" },
    { label: "Ideas — Research Notebook", tag: "Page", href: "ideas.html" },
    { label: "Favorite Works — Reading Shelf", tag: "Page", href: "favorite-works.html" },
    { label: "MMLab Intern Guide", tag: "Page", href: "mmlab-intern-guide.html" },
    /* AUTO:CMD_POSTS_START */
    { label: "Observations on Qwen3.8-27B's Chain of Thought in LIBERO Simulation", tag: "Audit", href: "blogs/cot-audit-zeroshot-to-pointing/en/index.html" },
    { label: "Think Where It Matters: Training Reasoning Budgets from Execution Outcomes", tag: "Proposal", href: "blogs/execution-grounded-reasoning-budget/en/index.html" },
    { label: "When Should a Robot Think One Step Further?", tag: "Proposal", href: "blogs/when-should-a-robot-think/en/index.html" },
    { label: "Adaptive Reasoning for Robot-Use LLMs: From Frontier Models to a Training Recipe", tag: "Review", href: "blogs/frontier-adaptive-reasoning-robot-use/en/index.html" },
    { label: "Towards Efficient Closed-Loop Agents via Hybrid Reasoning", tag: "Review", href: "blogs/dynamic-reasoning-robot-use/en/index.html" },
    /* AUTO:CMD_POSTS_END */
    { label: "Theme: Nocturne (Warm Dark)", tag: "Style", theme: "nocturne" },
    { label: "Theme: Paper (Warm Archival)", tag: "Style", theme: "paper" },
    { label: "Theme: Ink (Swiss Monochrome)", tag: "Style", theme: "ink" },
    { label: "Theme: Grid (Blueprint)", tag: "Style", theme: "blueprint" }
  ];

  var dialog = document.createElement("dialog");
  dialog.className = "cmd-dialog";
  dialog.setAttribute("aria-label", "Quick navigation");
  dialog.innerHTML =
    '<div class="cmd-head">' +
    '<input class="cmd-input" type="search" placeholder="Jump to essay, page, or visual theme…" autocomplete="off" aria-label="Search site">' +
    '<span class="cmd-esc">ESC</span>' +
    '</div><ul class="cmd-list" role="listbox"></ul>';
  document.body.appendChild(dialog);

  var input = dialog.querySelector(".cmd-input");
  var listEl = dialog.querySelector(".cmd-list");
  var filtered = cmdItems.slice();
  var selected = 0;

  function renderCmdList() {
    var q = (input.value || "").trim().toLowerCase();
    filtered = cmdItems.filter(function (it) {
      return !q || it.label.toLowerCase().indexOf(q) !== -1 || it.tag.toLowerCase().indexOf(q) !== -1;
    });
    selected = Math.min(selected, Math.max(0, filtered.length - 1));
    if (!filtered.length) {
      listEl.innerHTML = '<li class="cmd-empty">No matching pages or essays</li>';
      return;
    }
    listEl.innerHTML = filtered.map(function (it, idx) {
      return '<li><div class="cmd-item' + (idx === selected ? " is-selected" : "") + '" role="option" data-idx="' + idx + '">' +
        '<span>' + it.label + '</span><span class="cmd-item-tag">' + it.tag + '</span></div></li>';
    }).join("");
  }

  function runItem(it) {
    if (!it) return;
    dialog.close();
    if (it.theme) applyTheme(it.theme);
    else if (it.href) location.href = it.href;
  }

  function openCmd() {
    if (typeof dialog.showModal !== "function") return;
    input.value = "";
    selected = 0;
    renderCmdList();
    dialog.showModal();
    input.focus();
  }

  input.addEventListener("input", function () { selected = 0; renderCmdList(); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") { e.preventDefault(); selected = Math.min(filtered.length - 1, selected + 1); renderCmdList(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); selected = Math.max(0, selected - 1); renderCmdList(); }
    else if (e.key === "Enter") { e.preventDefault(); runItem(filtered[selected]); }
  });
  listEl.addEventListener("click", function (e) {
    var item = e.target.closest(".cmd-item");
    if (item) runItem(filtered[Number(item.getAttribute("data-idx"))]);
  });
  dialog.addEventListener("click", function (e) {
    if (e.target === dialog) dialog.close();
  });
  document.querySelectorAll(".cmd-trigger").forEach(function (btn) {
    btn.addEventListener("click", openCmd);
  });
  document.addEventListener("keydown", function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else openCmd();
    }
  });
})();
