(function () {
  var root = document.documentElement;
  var colors = { paper: "#f6f4ee", ink: "#ffffff", nocturne: "#131210" };
  var themeBtns = Array.prototype.slice.call(document.querySelectorAll(".theme-switch button[data-theme-set]"));
  var switchTimer = null;

  function syncThemeButtons(theme) {
    themeBtns.forEach(function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-theme-set") === theme ? "true" : "false");
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && colors[theme]) meta.setAttribute("content", colors[theme]);
  }

  function applyTheme(theme, animate) {
    if (!colors[theme]) return;
    if (animate) {
      root.classList.add("is-theme-switching");
      clearTimeout(switchTimer);
      switchTimer = setTimeout(function () {
        root.classList.remove("is-theme-switching");
      }, 320);
    }
    root.setAttribute("data-theme", theme);
    syncThemeButtons(theme);
    try { localStorage.setItem("blog_theme", theme); } catch (_) {}
  }

  syncThemeButtons(root.getAttribute("data-theme") || "paper");
  themeBtns.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyTheme(btn.getAttribute("data-theme-set"), true);
    });
  });

  // Progressive scroll reveal ("拉开渐进")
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
        requestAnimationFrame(function () {
          el.classList.add("is-revealed");
        });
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
})();
