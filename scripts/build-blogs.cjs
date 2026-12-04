const fs = require("fs");
const path = require("path");
const { marked } = require("marked");
const katex = require("katex");

const root = path.resolve(__dirname, "..");
const site = "https://joesun-421.github.io";
const posts = JSON.parse(fs.readFileSync(path.join(root, "blogs/posts.json"), "utf8"));

const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const decodeEntities = value => String(value)
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&amp;/g, "&");

const UI = {
  zh: {
    htmlLang: "zh-CN",
    ogLocale: "zh_CN",
    ogLocaleAlt: "en_US",
    indexTitle: "Blogs — Zhaoyuan Sun",
    indexDesc: "关于模型、推理、学习与机器人执行的系统性研究笔记。",
    indexEyebrow: "Notes on models, learning, and robotics",
    indexLead: "关于模型、学习与机器人执行的系统性研究笔记。",
    postEyebrow: "Research notes · Adaptive reasoning",
    tocTitle: "目录",
    tocAria: "文章目录",
    backToTop: "返回顶部",
    allBlogs: "全部文章",
    readMore: "阅读全文",
    sections: n => n + " 节",
    minRead: n => "约 " + n + " 分钟阅读",
    figures: n => n + " 张图",
    equations: n => n + " 个公式",
    sourceLabel: "Markdown 源码 ↗",
    zoomLabel: "放大 2×",
    fitLabel: "适配",
    closeLabel: "关闭 ×",
    copyLabel: "复制",
    copiedLabel: "已复制 ✓",
    langAria: "切换语言",
    themeAria: "切换视觉风格",
    filterAria: "按文章类型筛选",
    filterAll: "全部",
    prevPost: "← 上一篇",
    nextPost: "下一篇 →"
  },
  en: {
    htmlLang: "en",
    ogLocale: "en_US",
    ogLocaleAlt: "zh_CN",
    indexTitle: "Blogs — Zhaoyuan Sun",
    indexDesc: "Technical notes on reasoning, learning, and robot agents.",
    indexEyebrow: "Notes on models, learning, and robotics",
    indexLead: "Technical notes on models, learning, and robotic execution.",
    postEyebrow: "Research notes · Adaptive reasoning",
    tocTitle: "Contents",
    tocAria: "Table of contents",
    backToTop: "Back to top",
    allBlogs: "All Blogs",
    readMore: "Read essay",
    sections: n => n + " sections",
    minRead: n => n + " min read",
    figures: n => n + (n === 1 ? " figure" : " figures"),
    equations: n => n + (n === 1 ? " equation" : " equations"),
    sourceLabel: "Markdown source ↗",
    zoomLabel: "Zoom 2×",
    fitLabel: "Fit",
    closeLabel: "Close ×",
    copyLabel: "Copy",
    copiedLabel: "Copied ✓",
    langAria: "Language switch",
    themeAria: "Switch visual style",
    filterAria: "Filter essays by category",
    filterAll: "All",
    prevPost: "← Newer essay",
    nextPost: "Older essay →"
  }
};

function readImageDimensions(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(24);
    const bytes = fs.readSync(fd, buf, 0, 24, 0);
    fs.closeSync(fd);
    if (bytes >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
    }
  } catch (_) {
    // Fallback gracefully if non-PNG or missing
  }
  return null;
}

const FAVICON = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
  '<rect width="64" height="64" fill="#131210"/>' +
  '<text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" ' +
  'fill="#e08762" font-family="Georgia,serif" font-size="30" font-style="italic">ZS.</text></svg>'
);

const HEAD_BOOT_SCRIPT = `(function(){
  var valid = { nocturne: 1, paper: 1, ink: 1, blueprint: 1 };
  var theme = "nocturne";
  try {
    var m = location.search.match(/[?&]theme=(nocturne|paper|ink|blueprint)\\b/);
    if (m && valid[m[1]]) {
      theme = m[1];
    } else {
      var saved = localStorage.getItem("blog_theme");
      if (saved && valid[saved]) theme = saved;
    }
  } catch (_) {}
  var root = document.documentElement;
  root.setAttribute("data-theme", theme);
  var colors = { nocturne: "#131210", paper: "#f6f4ee", ink: "#ffffff", blueprint: "#f1f5fa" };
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta && colors[theme]) meta.setAttribute("content", colors[theme]);
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (window.IntersectionObserver && !reduced) {
    root.classList.add("has-reveal");
  }
})();`;

const INDEX_PREF_REDIRECT_SCRIPT = `(function(){
  try {
    if (localStorage.getItem("blog_lang") === "zh" && !/[?&]lang=en\\b/.test(location.search)) {
      location.replace("zh/index.html" + location.search + location.hash);
    }
  } catch (_) {}
})();`;

function buildSharedUiScript(rootPrefix, lang) {
  const isEn = lang === "en";
  const navEntries = [
    { label: "Home — Zhaoyuan Sun", tag: "Page", href: rootPrefix + "index.html" },
    { label: isEn ? "Blogs — All Research Essays" : "全部博客文章", tag: "Page", href: rootPrefix + (isEn ? "blogs/index.html" : "blogs/zh/index.html") },
    { label: "Ideas — Research Notebook", tag: "Page", href: rootPrefix + "ideas.html" },
    { label: "Favorite Works", tag: "Page", href: rootPrefix + "favorite-works.html" },
    { label: "MMLab Intern Guide", tag: "Page", href: rootPrefix + "mmlab-intern-guide.html" }
  ].concat(posts.map(p => ({
    label: isEn ? (p.title_en || p.title) : p.title,
    tag: isEn ? (p.category_en || "Essay") : (p.category || "文章"),
    href: rootPrefix + "blogs/" + p.slug + (isEn ? "/en/index.html" : "/index.html")
  }))).concat([
    { label: "Theme: Nocturne (Warm Dark)", tag: "Style", theme: "nocturne" },
    { label: "Theme: Paper (Warm Archival)", tag: "Style", theme: "paper" },
    { label: "Theme: Ink (Swiss Monochrome)", tag: "Style", theme: "ink" },
    { label: "Theme: Grid (Blueprint)", tag: "Style", theme: "blueprint" }
  ]);

  return `(function(){
  var root = document.documentElement;
  var colors = { nocturne: "#131210", paper: "#f6f4ee", ink: "#ffffff", blueprint: "#f1f5fa" };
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
    themeBtns.forEach(function(btn) {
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
    window.dispatchEvent(new CustomEvent("blog:themechange", { detail: { theme: theme } }));
  }

  function applyTheme(theme, originEl) {
    if (!colors[theme]) return;
    if (!reducedMotion && typeof document.startViewTransition === "function") {
      if (originEl && originEl.getBoundingClientRect) {
        var r = originEl.getBoundingClientRect();
        root.style.setProperty("--ripple-x", Math.round(r.left + r.width / 2) + "px");
        root.style.setProperty("--ripple-y", Math.round(r.top + r.height / 2) + "px");
      }
      document.startViewTransition(function() { commitTheme(theme); });
    } else {
      root.classList.add("is-theme-switching");
      clearTimeout(switchTimer);
      switchTimer = setTimeout(function() {
        root.classList.remove("is-theme-switching");
      }, 320);
      commitTheme(theme);
    }
  }

  syncThemeButtons(root.getAttribute("data-theme") || "nocturne");
  themeBtns.forEach(function(btn) {
    btn.addEventListener("click", function() {
      applyTheme(btn.getAttribute("data-theme-set"), btn);
    });
  });

  // Interactive constellation starfield canvas inside blog hero stage
  var heroCanvas = document.getElementById("blog-hero-field");
  if (heroCanvas && !reducedMotion) {
    var hctx = heroCanvas.getContext("2d");
    var hstage = heroCanvas.parentElement;
    var hw = 0, hh = 0, hdpr = Math.min(window.devicePixelRatio || 1, 2);
    var stars = [];
    var hptr = { x: -999, y: -999, active: false };
    var hripples = [];
    var hvis = true;
    var hAccentRgb = "224, 135, 98";
    var hNodeRgb = "240, 237, 230";

    function syncStarColors() {
      var cs = getComputedStyle(root);
      hAccentRgb = (cs.getPropertyValue("--accent-rgb") || "224, 135, 98").trim();
      var th = root.getAttribute("data-theme") || "nocturne";
      hNodeRgb = th === "nocturne" ? "240, 237, 230" : (th === "blueprint" ? "29, 78, 216" : "23, 22, 20");
    }

    function resizeStars() {
      if (!hstage) return;
      hw = hstage.clientWidth;
      hh = hstage.clientHeight;
      heroCanvas.width = Math.max(1, Math.floor(hw * hdpr));
      heroCanvas.height = Math.max(1, Math.floor(hh * hdpr));
      hctx.setTransform(hdpr, 0, 0, hdpr, 0, 0);
      var count = Math.min(38, Math.max(18, Math.floor(hw / 38)));
      stars = [];
      for (var i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * hw,
          y: Math.random() * hh,
          vx: (Math.random() - 0.5) * 0.32,
          vy: (Math.random() - 0.5) * 0.26,
          r: 1.2 + Math.random() * 1.5,
          phase: Math.random() * Math.PI * 2
        });
      }
    }

    hstage.addEventListener("pointermove", function(e) {
      var rect = hstage.getBoundingClientRect();
      hptr.x = e.clientX - rect.left;
      hptr.y = e.clientY - rect.top;
      hptr.active = true;
    }, { passive: true });
    hstage.addEventListener("pointerleave", function() { hptr.active = false; });
    hstage.addEventListener("click", function(e) {
      if (e.target.closest("a, button")) return;
      var rect = hstage.getBoundingClientRect();
      hripples.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, r: 0, alpha: 0.45 });
    });

    if (window.IntersectionObserver) {
      new IntersectionObserver(function(entries) {
        hvis = entries[0] && entries[0].isIntersecting;
      }).observe(hstage);
    }

    window.addEventListener("blog:themechange", syncStarColors);
    window.addEventListener("resize", resizeStars, { passive: true });
    syncStarColors();
    resizeStars();

    function tickStars(ts) {
      if (hvis && hw > 0) {
        hctx.clearRect(0, 0, hw, hh);
        var t = (ts || 0) * 0.0014;
        for (var i = 0; i < stars.length; i++) {
          var s = stars[i];
          s.x += s.vx;
          s.y += s.vy;
          if (s.x < 0 || s.x > hw) s.vx *= -1;
          if (s.y < 0 || s.y > hh) s.vy *= -1;

          for (var j = i + 1; j < stars.length; j++) {
            var m = stars[j];
            var d = Math.hypot(s.x - m.x, s.y - m.y);
            if (d < 145) {
              hctx.strokeStyle = "rgba(" + hNodeRgb + "," + ((1 - d / 145) * 0.13).toFixed(3) + ")";
              hctx.lineWidth = 0.8;
              hctx.beginPath();
              hctx.moveTo(s.x, s.y);
              hctx.lineTo(m.x, m.y);
              hctx.stroke();
            }
          }

          if (hptr.active) {
            var pd = Math.hypot(s.x - hptr.x, s.y - hptr.y);
            if (pd < 195) {
              var alpha = (1 - pd / 195) * 0.46;
              hctx.strokeStyle = "rgba(" + hAccentRgb + "," + alpha.toFixed(3) + ")";
              hctx.lineWidth = 1.05;
              hctx.beginPath();
              hctx.moveTo(hptr.x, hptr.y);
              hctx.quadraticCurveTo((hptr.x + s.x) / 2, (hptr.y + s.y) / 2 - 14, s.x, s.y);
              hctx.stroke();
            }
          }

          var twinkle = 0.18 + 0.16 * (0.5 + 0.5 * Math.sin(t + s.phase));
          hctx.fillStyle = "rgba(" + hNodeRgb + "," + twinkle.toFixed(3) + ")";
          hctx.beginPath();
          hctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          hctx.fill();
        }

        for (var k = hripples.length - 1; k >= 0; k--) {
          var rp = hripples[k];
          rp.r += 4.2;
          rp.alpha *= 0.94;
          if (rp.alpha < 0.015) { hripples.splice(k, 1); continue; }
          hctx.strokeStyle = "rgba(" + hAccentRgb + "," + rp.alpha.toFixed(3) + ")";
          hctx.lineWidth = 1.2;
          hctx.beginPath();
          hctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          hctx.stroke();
        }
      }
      requestAnimationFrame(tickStars);
    }
    requestAnimationFrame(tickStars);
  }

  // Command Palette (⌘K) searching pages, essays, in-page headings, and visual themes
  var baseItems = ${JSON.stringify(navEntries)};
  var headingItems = Array.prototype.slice.call(document.querySelectorAll(".prose h2[id], .prose h3[id]")).map(function(h) {
    var clone = h.cloneNode(true);
    var anc = clone.querySelector(".heading-anchor");
    if (anc) anc.remove();
    var num = clone.querySelector(".sec-num");
    if (num) num.remove();
    return { label: (clone.textContent || "").trim(), tag: h.tagName, hash: "#" + h.id };
  });
  var cmdItems = headingItems.concat(baseItems);
  var cmdDialog = document.createElement("dialog");
  cmdDialog.className = "cmd-dialog";
  cmdDialog.setAttribute("aria-label", "Quick navigation");
  cmdDialog.innerHTML =
    '<div class="cmd-head"><input class="cmd-input" type="search" placeholder=${JSON.stringify(isEn ? "Jump to section, essay, or theme…" : "搜索章节、文章或切换视觉风格…")} autocomplete="off" aria-label="Search"><span class="cmd-esc">ESC</span></div>' +
    '<ul class="cmd-list" role="listbox"></ul>';
  document.body.appendChild(cmdDialog);
  var cmdInput = cmdDialog.querySelector(".cmd-input");
  var cmdList = cmdDialog.querySelector(".cmd-list");
  var cmdFiltered = cmdItems.slice();
  var cmdSel = 0;

  function renderCmd() {
    var q = (cmdInput.value || "").trim().toLowerCase();
    cmdFiltered = cmdItems.filter(function(it) {
      return !q || it.label.toLowerCase().indexOf(q) !== -1 || it.tag.toLowerCase().indexOf(q) !== -1;
    }).slice(0, 18);
    cmdSel = Math.min(cmdSel, Math.max(0, cmdFiltered.length - 1));
    if (!cmdFiltered.length) {
      cmdList.innerHTML = '<li class="cmd-empty">No matches</li>';
      return;
    }
    cmdList.innerHTML = cmdFiltered.map(function(it, i) {
      return '<li><div class="cmd-item' + (i === cmdSel ? " is-selected" : "") + '" role="option" data-idx="' + i + '"><span>' +
        it.label.replace(/&/g,"&amp;").replace(/</g,"&lt;") + '</span><span class="cmd-item-tag">' + it.tag + '</span></div></li>';
    }).join("");
  }

  function execCmd(it) {
    if (!it) return;
    cmdDialog.close();
    if (it.theme) applyTheme(it.theme);
    else if (it.hash) location.hash = it.hash;
    else if (it.href) location.href = it.href;
  }

  function openCmd() {
    if (typeof cmdDialog.showModal !== "function") return;
    cmdInput.value = "";
    cmdSel = 0;
    renderCmd();
    cmdDialog.showModal();
    cmdInput.focus();
  }

  cmdInput.addEventListener("input", function() { cmdSel = 0; renderCmd(); });
  cmdInput.addEventListener("keydown", function(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); cmdSel = Math.min(cmdFiltered.length - 1, cmdSel + 1); renderCmd(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); cmdSel = Math.max(0, cmdSel - 1); renderCmd(); }
    else if (e.key === "Enter") { e.preventDefault(); execCmd(cmdFiltered[cmdSel]); }
  });
  cmdList.addEventListener("click", function(e) {
    var item = e.target.closest(".cmd-item");
    if (item) execCmd(cmdFiltered[Number(item.getAttribute("data-idx"))]);
  });
  cmdDialog.addEventListener("click", function(e) { if (e.target === cmdDialog) cmdDialog.close(); });
  document.querySelectorAll(".cmd-trigger").forEach(function(b) { b.addEventListener("click", openCmd); });
  document.addEventListener("keydown", function(e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (cmdDialog.open) cmdDialog.close();
      else openCmd();
    }
  });

  document.querySelectorAll(".lang-switch a[data-lang]").forEach(function(link) {
    link.addEventListener("click", function() {
      try { localStorage.setItem("blog_lang", link.getAttribute("data-lang")); } catch (_) {}
    });
  });

  // Interactive category filter on blog index
  var filterBtns = Array.prototype.slice.call(document.querySelectorAll(".filter-btn[data-filter]"));
  var postItems = Array.prototype.slice.call(document.querySelectorAll(".post-list .post-item[data-category]"));
  if (filterBtns.length && postItems.length) {
    filterBtns.forEach(function(btn) {
      btn.addEventListener("click", function() {
        var cat = btn.getAttribute("data-filter");
        filterBtns.forEach(function(b) {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        postItems.forEach(function(item) {
          var match = cat === "all" || item.getAttribute("data-category") === cat;
          item.classList.toggle("is-filtered-out", !match);
          if (match) item.classList.add("is-revealed");
        });
      });
    });
  }

  // Progressive scroll reveal ("拉开渐进") with immediate viewport & hash safety
  var revealSelector = [
    ".post-list .post-item",
    ".prose > h2",
    ".prose .figure",
    ".prose .video-figure",
    ".prose .video-grid",
    ".prose .table-scroll",
    ".prose .math-block",
    ".prose blockquote",
    ".prose details"
  ].join(", ");
  var revealNodes = Array.prototype.slice.call(document.querySelectorAll(revealSelector));

  function revealAll() {
    revealNodes.forEach(function(el) { el.classList.add("is-revealed"); });
  }

  if (revealNodes.length && root.classList.contains("has-reveal")) {
    var vh = window.innerHeight || 900;
    var indexStagger = 0;
    var pending = [];

    revealNodes.forEach(function(el) {
      el.classList.add("reveal-item");
      var rect = el.getBoundingClientRect();
      if (rect.top < vh + 24) {
        if (el.classList.contains("post-item")) {
          el.style.setProperty("--reveal-delay", Math.min(indexStagger * 45, 180) + "ms");
          indexStagger += 1;
        }
        requestAnimationFrame(function() {
          el.classList.add("is-revealed");
        });
      } else {
        pending.push(el);
      }
    });

    if (pending.length) {
      var io = new IntersectionObserver(function(entries) {
        entries.forEach(function(entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px 40px 0px", threshold: 0.01 });

      pending.forEach(function(el) { io.observe(el); });

      window.addEventListener("hashchange", function() {
        var target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
        if (!target) return;
        var targetBottom = target.getBoundingClientRect().bottom + window.scrollY + 400;
        revealNodes.forEach(function(el) {
          if (el.getBoundingClientRect().top + window.scrollY <= targetBottom) {
            el.classList.add("is-revealed");
            io.unobserve(el);
          }
        });
      });

      window.addEventListener("beforeprint", revealAll);
    }
  } else {
    revealAll();
  }

  // Smooth accordion animation for <details> drawers (progressive disclosure)
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion && typeof Element.prototype.animate === "function") {
    document.querySelectorAll("details.toc-mobile, .prose details").forEach(function(details) {
      var summary = details.querySelector(":scope > summary");
      if (!summary) return;
      var anim = null;
      var isClosing = false;
      var isExpanding = false;

      summary.addEventListener("click", function(e) {
        e.preventDefault();
        details.style.overflow = "hidden";
        if (isClosing || !details.open) {
          details.style.height = details.offsetHeight + "px";
          details.open = true;
          requestAnimationFrame(function() {
            isExpanding = true;
            var startH = details.offsetHeight + "px";
            var endH = details.scrollHeight + "px";
            if (anim) anim.cancel();
            anim = details.animate({ height: [startH, endH] }, {
              duration: 280,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)"
            });
            anim.onfinish = function() {
              details.style.height = "";
              details.style.overflow = "";
              anim = null;
              isExpanding = false;
            };
          });
        } else if (isExpanding || details.open) {
          isClosing = true;
          var startH = details.offsetHeight + "px";
          var endH = summary.offsetHeight + "px";
          if (anim) anim.cancel();
          anim = details.animate({ height: [startH, endH] }, {
            duration: 230,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)"
          });
          anim.onfinish = function() {
            details.open = false;
            details.style.height = "";
            details.style.overflow = "";
            anim = null;
            isClosing = false;
          };
        }
      });
    });
  }
})();`;
}

function buildArticleScript(ui) {
  return `(function(){
  var bar = document.querySelector(".reading-progress-bar");
  var backBtn = document.querySelector(".floating-top");
  var lastY = window.scrollY;
  var ticking = false;

  var headings = Array.prototype.slice.call(document.querySelectorAll(".prose h2[id], .prose h3[id]"));
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".toc-rail a[href^='#']"));

  function updateSpy() {
    if (!headings.length || !tocLinks.length) return;
    var offset = 124;
    var current = headings[0].id;
    for (var i = 0; i < headings.length; i++) {
      if (headings[i].getBoundingClientRect().top <= offset) {
        current = headings[i].id;
      } else {
        break;
      }
    }
    if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 24) {
      current = headings[headings.length - 1].id;
    }
    tocLinks.forEach(function(a) {
      var active = a.getAttribute("href").slice(1) === current;
      a.classList.toggle("is-active", active);
      a.classList.remove("is-parent-active");
      if (active) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    });
    var activeLink = document.querySelector(".toc-rail a.is-active");
    if (activeLink && activeLink.closest(".toc-sublist")) {
      var parentLi = activeLink.closest(".toc-sublist").parentElement;
      var parentLink = parentLi && parentLi.querySelector(":scope > .toc-sec-link");
      if (parentLink) parentLink.classList.add("is-parent-active");
    }
  }

  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function() {
      var y = window.scrollY;
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      var ratio = Math.min(1, Math.max(0, y / max));
      if (bar) bar.style.transform = "scaleX(" + ratio.toFixed(4) + ")";
      var pctEl = document.querySelector(".toc-progress-pct");
      var remEl = document.querySelector(".toc-progress-rem");
      if (pctEl) pctEl.textContent = Math.round(ratio * 100) + "%";
      if (remEl) {
        var totalMin = Number(remEl.getAttribute("data-total-min")) || 1;
        var leftMin = Math.max(0, Math.ceil(totalMin * (1 - ratio)));
        remEl.textContent = leftMin === 0 ? (remEl.getAttribute("data-done") || "Done") : (remEl.getAttribute("data-tpl") || "{n}m").replace("{n}", leftMin);
      }
      if (backBtn) {
        var scrollingUp = y < lastY - 4;
        var nearBottom = (window.innerHeight + y) >= doc.scrollHeight - 180;
        if (y <= 720 || nearBottom) backBtn.classList.remove("is-visible");
        else if (scrollingUp) backBtn.classList.add("is-visible");
        else if (y > lastY + 12) backBtn.classList.remove("is-visible");
      }
      lastY = y;
      updateSpy();
      ticking = false;
    });
  }

  var mathBlocks = Array.prototype.slice.call(document.querySelectorAll(".math-block"));
  function updateMathScrollCues() {
    mathBlocks.forEach(function(block) {
      var sc = block.querySelector(".math-scroll");
      if (!sc) return;
      var overflow = sc.scrollWidth > sc.clientWidth + 2;
      var atStart = sc.scrollLeft <= 2;
      var atEnd = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 2;
      block.classList.toggle("is-scrollable", overflow);
      block.classList.toggle("is-scrolled-start", overflow && atStart);
      block.classList.toggle("is-scrolled-end", overflow && atEnd);
    });
  }
  mathBlocks.forEach(function(block) {
    var sc = block.querySelector(".math-scroll");
    if (sc) sc.addEventListener("scroll", updateMathScrollCues, { passive: true });
  });

  // Copy heading anchor link with toast feedback
  var toast = document.createElement("div");
  toast.className = "copy-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  document.body.appendChild(toast);
  var toastTimer = null;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function() { toast.classList.remove("is-visible"); }, 1700);
  }
  document.querySelectorAll(".heading-anchor").forEach(function(a) {
    a.addEventListener("click", function() {
      var fullUrl = location.origin + location.pathname + a.getAttribute("href");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fullUrl).then(function() {
          showToast(${JSON.stringify(ui.copiedLabel)});
        }).catch(function() {});
      }
    });
  });

  // Code block copy buttons
  var copyText = ${JSON.stringify(ui.copyLabel)};
  var copiedText = ${JSON.stringify(ui.copiedLabel)};
  document.querySelectorAll(".prose pre").forEach(function(pre) {
    if (pre.parentElement && pre.parentElement.classList.contains("code-block-wrap")) return;
    var wrap = document.createElement("div");
    wrap.className = "code-block-wrap";
    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(pre);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "code-copy-btn";
    btn.textContent = copyText;
    btn.setAttribute("aria-label", copyText);
    btn.addEventListener("click", function() {
      var text = pre.innerText || pre.textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function() {
          btn.textContent = copiedText;
          btn.classList.add("is-copied");
          setTimeout(function() {
            btn.textContent = copyText;
            btn.classList.remove("is-copied");
          }, 1600);
        }).catch(function() {});
      }
    });
    wrap.appendChild(btn);
  });

  var tocMobile = document.querySelector(".toc-mobile");
  if (tocMobile) {
    tocMobile.querySelectorAll("a[href^='#']").forEach(function(link) {
      link.addEventListener("click", function() {
        tocMobile.removeAttribute("open");
      });
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", function() {
    onScroll();
    updateMathScrollCues();
  }, { passive: true });
  window.addEventListener("beforeprint", function() {
    document.querySelectorAll('img[loading="lazy"]').forEach(function(img) {
      img.setAttribute("loading", "eager");
    });
  });
  onScroll();
  updateMathScrollCues();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(updateMathScrollCues);
  }

  var dialog = document.getElementById("figure-lightbox");
  if (dialog && typeof dialog.showModal === "function") {
    var lbStage = dialog.querySelector(".lightbox-stage");
    var lbNum = dialog.querySelector(".lightbox-num");
    var lbCap = dialog.querySelector(".lightbox-caption");
    var lbZoom = dialog.querySelector(".lightbox-zoom");
    var lbClose = dialog.querySelector(".lightbox-close");
    var zoomText = ${JSON.stringify(ui.zoomLabel)};
    var fitText = ${JSON.stringify(ui.fitLabel)};

    function setZoom(zoomed) {
      dialog.classList.toggle("is-zoomed", zoomed);
      if (lbZoom) {
        lbZoom.setAttribute("aria-pressed", zoomed ? "true" : "false");
        lbZoom.textContent = zoomed ? fitText : zoomText;
      }
      if (lbStage) {
        lbStage.scrollLeft = 0;
        lbStage.scrollTop = 0;
      }
    }

    function openFigure(frame) {
      var img = frame.querySelector("img");
      var fig = frame.closest("figure");
      if (!img || !lbStage) return;
      var lbImg = lbStage.querySelector("img");
      if (!lbImg) {
        lbImg = document.createElement("img");
        lbImg.addEventListener("click", function() {
          setZoom(!dialog.classList.contains("is-zoomed"));
        });
        lbStage.appendChild(lbImg);
      }
      lbImg.src = img.currentSrc || img.src;
      lbImg.alt = img.alt || "";
      var numEl = fig && fig.querySelector(".fig-num");
      var capEl = fig && fig.querySelector(".fig-caption");
      lbNum.textContent = numEl ? numEl.textContent : "";
      lbCap.textContent = capEl ? capEl.textContent : (img.alt || "");
      setZoom(false);
      dialog.showModal();
    }

    document.querySelectorAll(".figure-frame").forEach(function(frame) {
      frame.addEventListener("click", function() { openFigure(frame); });
      frame.addEventListener("keydown", function(e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openFigure(frame);
        }
      });
    });

    if (lbZoom) {
      lbZoom.addEventListener("click", function() {
        setZoom(!dialog.classList.contains("is-zoomed"));
      });
    }
    lbClose.addEventListener("click", function() { dialog.close(); });
    dialog.addEventListener("click", function(e) {
      if (e.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", function() {
      setZoom(false);
      if (lbStage) lbStage.textContent = "";
    });
  }
})();`;
}

function frame(title, description, canonical, body, opts) {
  const {
    isArticle,
    isIndex,
    lang = "zh",
    rootPrefix,
    blogsIndex,
    blogCss,
    zhHref,
    enHref,
    altZh,
    altEn,
    structured
  } = opts || {};
  const ui = UI[lang];
  const themeSwitchHtml =
    '<button type="button" class="cmd-trigger" aria-label="Open quick navigation"><span>⌘K</span><span class="cmd-label">' + (lang === "en" ? "Jump" : "速跳") + '</span></button>' +
    '<div class="theme-switch" role="group" aria-label="' + escape(ui.themeAria) + '">' +
      '<button type="button" data-theme-set="nocturne" aria-pressed="false" title="Nocturne (Dark)"><span class="swatch swatch-nocturne" aria-hidden="true"></span><span class="theme-name">Nocturne</span></button>' +
      '<button type="button" data-theme-set="paper" aria-pressed="false" title="Paper (Warm Light)"><span class="swatch swatch-paper" aria-hidden="true"></span><span class="theme-name">Paper</span></button>' +
      '<button type="button" data-theme-set="ink" aria-pressed="false" title="Ink (Monochrome)"><span class="swatch swatch-ink" aria-hidden="true"></span><span class="theme-name">Ink</span></button>' +
      '<button type="button" data-theme-set="blueprint" aria-pressed="false" title="Grid (Blueprint)"><span class="swatch swatch-blueprint" aria-hidden="true"></span><span class="theme-name">Grid</span></button>' +
    "</div>";
  const langSwitchHtml =
    '<div class="lang-switch" role="group" aria-label="' + escape(ui.langAria) + '">' +
      '<a href="' + enHref + '" data-lang="en"' + (lang === "en" ? ' class="is-active" aria-current="true"' : "") + '>EN</a>' +
      '<span class="lang-sep" aria-hidden="true">/</span>' +
      '<a href="' + zhHref + '" data-lang="zh"' + (lang === "zh" ? ' class="is-active" aria-current="true"' : "") + '>中文</a>' +
    "</div>";

  return [
    '<!doctype html><html lang="' + ui.htmlLang + '" data-theme="nocturne"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="theme-color" content="#131210">',
    '<meta name="description" content="' + escape(description) + '">',
    '<meta property="og:type" content="' + (isArticle ? "article" : "website") + '">',
    '<meta property="og:locale" content="' + ui.ogLocale + '">',
    '<meta property="og:locale:alternate" content="' + ui.ogLocaleAlt + '">',
    '<meta property="og:title" content="' + escape(title) + '">',
    '<meta property="og:description" content="' + escape(description) + '">',
    '<meta property="og:url" content="' + canonical + '">',
    '<title>' + escape(title) + '</title>',
    '<link rel="icon" type="image/svg+xml" href="' + FAVICON + '">',
    '<link rel="canonical" href="' + canonical + '">',
    altEn ? '<link rel="alternate" hreflang="en" href="' + altEn + '">' : "",
    altZh ? '<link rel="alternate" hreflang="zh-CN" href="' + altZh + '">' : "",
    altEn ? '<link rel="alternate" hreflang="x-default" href="' + altEn + '">' : "",
    "<script>" + HEAD_BOOT_SCRIPT + "</script>",
    isIndex && opts.isDefaultRootIndex ? "<script>" + INDEX_PREF_REDIRECT_SCRIPT + "</script>" : "",
    '<link rel="stylesheet" href="' + rootPrefix + 'assets/vendor/cormorant-garamond/font.css">',
    '<link rel="stylesheet" href="' + blogCss + '">',
    isArticle ? '<link rel="stylesheet" href="' + rootPrefix + 'assets/vendor/katex-0.19.1/katex.min.css">' : "",
    structured ? '<script type="application/ld+json">' +
      JSON.stringify(structured).replace(/</g, "\\u003c") + "</script>" : "",
    '</head><body class="' + (isArticle ? "page-post" : "page-index") + '">',
    isArticle ? '<div class="reading-progress" aria-hidden="true"><div class="reading-progress-bar"></div></div>' : "",
    '<div class="wrap">',
    '<header class="topbar" id="top">' +
      '<div class="topbar-left">' +
        '<a class="brand" href="' + rootPrefix + 'index.html" aria-label="Zhaoyuan Sun, home">ZS.</a>' +
        '<nav class="nav" aria-label="Main navigation">' +
          '<a href="' + rootPrefix + 'index.html">Home</a>' +
          '<a href="' + blogsIndex + '"' + (isIndex ? ' aria-current="page"' : (isArticle ? ' class="is-section"' : "")) + '>Blogs</a>' +
          '<a href="' + rootPrefix + 'ideas.html">Ideas</a>' +
          '<a href="' + rootPrefix + 'favorite-works.html">Works</a>' +
          '<a href="' + rootPrefix + 'mmlab-intern-guide.html">Guide</a>' +
        "</nav>" +
      "</div>" +
      '<div class="topbar-controls">' + themeSwitchHtml + langSwitchHtml + "</div>" +
    "</header>",
    body,
    '<footer class="site-footer">' +
      '<span class="footer-copy">© 2026 Zhaoyuan Sun</span>' +
      '<div class="footer-links">' +
        (isIndex
          ? '<a href="' + rootPrefix + 'index.html">Home</a><a href="' + rootPrefix + 'ideas.html">Ideas</a><a href="#top">' + escape(ui.backToTop) + ' ↑</a>'
          : '<a href="' + blogsIndex + '">' + escape(ui.allBlogs) + '</a><a href="' + rootPrefix + 'index.html">Home</a><a href="#top">' + escape(ui.backToTop) + ' ↑</a>') +
      "</div>" +
    "</footer>",
    "</div>",
    isArticle ? [
      '<a class="floating-top" href="#top" aria-label="' + escape(ui.backToTop) + '">↑</a>',
      '<dialog id="figure-lightbox" class="lightbox" aria-label="Figure viewer">',
      '<div class="lightbox-inner">',
      '<div class="lightbox-bar"><div class="lightbox-top"><span class="lightbox-num"></span>' +
        '<div class="lightbox-actions">' +
        '<button type="button" class="lightbox-zoom" aria-pressed="false" aria-label="Toggle figure zoom">' + escape(ui.zoomLabel) + '</button>' +
        '<button type="button" class="lightbox-close" aria-label="Close figure viewer">' + escape(ui.closeLabel) + '</button>' +
        '</div></div><div class="lightbox-caption"></div></div>',
      '<div class="lightbox-stage"></div>',
      '</div></dialog>',
      "<script>" + buildArticleScript(ui) + "</script>"
    ].join("\n") : "",
    "<script>" + buildSharedUiScript(rootPrefix, lang) + "</script>",
    "</body></html>"
  ].filter(Boolean).join("\n");
}

function estimateReadingMinutes(markdown) {
  const clean = markdown
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$[^\$\n]+?\$/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  const cjk = (clean.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (clean.replace(/[\u4e00-\u9fff]/g, " ").match(/[A-Za-z0-9][A-Za-z0-9._-]*/g) || []).length;
  return Math.max(1, Math.round(cjk / 320 + latin / 200));
}

function rewriteAssetUrl(url, assetPrefix) {
  if (!assetPrefix) return url;
  if (/^(?:[a-z]+:|\/\/|#|\/)/i.test(url)) return url;
  return assetPrefix + url;
}

function compileMarkdown(source, postDir, assetPrefix) {
  const readingMinutes = estimateReadingMinutes(source);
  let text = source.replace(/^---\n[\s\S]*?\n---\n/, "").trimStart().replace(/^# [^\n]+\n/, "");
  const formulae = [];

  function protect(tex, display) {
    const i = formulae.length;
    const html = katex.renderToString(tex, {
      displayMode: display, throwOnError: true, strict: "error",
      output: "htmlAndMathml", trust: false
    });
    formulae.push({ display, html });
    return "BLOGMATHPLACEHOLDER" + i + "END";
  }

  text = text.replace(/^[ \t]*\$\$[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*\$\$[ \t]*$/gm,
    (_, tex) => "\n\n" + protect(tex.trim(), true) + "\n\n");
  text = text.replace(/^[ \t]*\$\$[ \t]*((?:[^$\n]|\\\$)+?)[ \t]*\$\$[ \t]*$/gm,
    (_, tex) => "\n\n" + protect(tex.trim(), true) + "\n\n");
  text = text.replace(/(?<!\\)\$([^\$\n]+?)(?<!\\)\$/g,
    (_, tex) => protect(tex, false));

  let html = marked.parse(text, { gfm: true });

  let displayIdx = 0;
  formulae.forEach((f, i) => {
    const key = "BLOGMATHPLACEHOLDER" + i + "END";
    if (f.display) {
      displayIdx += 1;
      const blockHtml =
        '<div class="math-block" data-eq="' + displayIdx + '">' +
        '<div class="math-viewport"><div class="math-scroll">' + f.html + '</div></div>' +
        '<span class="math-num" aria-hidden="true">(' + displayIdx + ')</span></div>';
      if (html.includes("<p>" + key + "</p>")) {
        html = html.replace("<p>" + key + "</p>", blockHtml);
      } else {
        html = html.replace(key, blockHtml);
      }
    } else {
      html = html.replaceAll(key, '<span class="math-inline">' + f.html + "</span>");
    }
  });
  if (html.includes("BLOGMATHPLACEHOLDER")) throw new Error("Unrendered formula");

  // Wrap rendered tables in scroll container so tables never cause horizontal overflow on mobile
  html = html.replace(/<table(\b[^>]*)>([\s\S]*?)<\/table>/g, '<div class="table-scroll"><table$1>$2</table></div>');

  // Transform standalone images into numbered exhibition-framed figures with intrinsic dimensions (zero CLS)
  let figureCount = 0;
  html = html.replace(/<p><img src="([^"]+)" alt="([^"]*)"><\/p>/g, (_, src, alt) => {
    figureCount += 1;
    const num = String(figureCount).padStart(2, "0");
    const dims = !/^https?:\/\//.test(src) ? readImageDimensions(path.resolve(postDir, src)) : null;
    const dimAttrs = dims ? ' width="' + dims.width + '" height="' + dims.height + '"' : "";
    const resolvedSrc = rewriteAssetUrl(src, assetPrefix);
    return [
      '<figure class="figure" id="fig-' + figureCount + '">',
      '<div class="figure-frame" tabindex="0" role="button" aria-label="Zoom Figure ' + num + (alt ? ": " + alt : "") + '">',
      '<img src="' + resolvedSrc + '" alt="' + alt + '"' + dimAttrs + ' loading="lazy" decoding="async">',
      "</div>",
      alt ? '<figcaption><span class="fig-num">Fig. ' + num + '</span><span class="fig-caption">' + alt + "</span></figcaption>" : "",
      "</figure>"
    ].filter(Boolean).join("");
  });

  // Rewrite any remaining relative asset hrefs / video src & poster attrs for nested language subpaths
  if (assetPrefix) {
    html = html.replace(/(<a\b[^>]*\bhref=")([^"]+)(")/g, (_, pre, href, post) =>
      pre + rewriteAssetUrl(href, assetPrefix) + post
    );
    html = html.replace(/(<(?:video|source)\b[^>]*\bsrc=")([^"]+)(")/g, (_, pre, src, post) =>
      pre + rewriteAssetUrl(src, assetPrefix) + post
    );
    html = html.replace(/(<video\b[^>]*\bposter=")([^"]+)(")/g, (_, pre, poster, post) =>
      pre + rewriteAssetUrl(poster, assetPrefix) + post
    );
  }

  // Style standalone bold sub-topic lead-in paragraphs
  html = html.replace(/<p><strong>([^<]+)<\/strong><\/p>/g, '<p class="subtopic-lead"><strong>$1</strong></p>');

  // Process H2 / H3 headings: preserve exact slug IDs, add section numbers, split H3 paper titles, build nested TOC
  const outline = [];
  const seen = new Map();
  let h2Count = 0;
  let paperCount = 0;

  html = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_, level, label) => {
    const plain = decodeEntities(label.replace(/<[^>]+>/g, ""));
    const base = plain.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").trim().replace(/\s+/g, "-");
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    const id = base + (n ? "-" + n : "");

    if (level === "2") {
      h2Count += 1;
      const num = String(h2Count).padStart(2, "0");
      const h2DashIdx = plain.indexOf(" — ");
      const shortLabel = h2DashIdx > 0 ? plain.slice(0, h2DashIdx).trim() : plain;
      outline.push({ id, label: plain, shortLabel, num, children: [] });
      return (
        '<h2 id="' + id + '">' +
        '<span class="sec-num" aria-hidden="true">' + num + "</span>" +
        '<span class="heading-text">' + label +
        '<a class="heading-anchor" href="#' + id + '" aria-label="Link to section: ' + escape(plain) + '">#</a>' +
        "</span></h2>"
      );
    }

    paperCount += 1;
    const dashIdx = plain.indexOf(" — ");
    const shortLabel = dashIdx > 0 ? plain.slice(0, dashIdx).trim() : plain;
    if (outline.length) {
      outline[outline.length - 1].children.push({ id, label: plain, shortLabel });
    }
    let formatted = label;
    const rawDashIdx = label.indexOf(" — ");
    if (rawDashIdx > 0) {
      const mainPart = label.slice(0, rawDashIdx);
      const subPart = label.slice(rawDashIdx + 3);
      formatted = '<span class="h3-main">' + mainPart + '</span><span class="h3-sep" aria-hidden="true"> — </span><span class="h3-sub">' + subPart + "</span>";
    }
    return (
      '<h3 id="' + id + '">' +
      '<span class="heading-text">' + formatted +
      '<a class="heading-anchor" href="#' + id + '" aria-label="Link to subsection: ' + escape(plain) + '">#</a>' +
      "</span></h3>"
    );
  });

  // Style paper metadata lines immediately following H3 paper headings
  html = html.replace(/(<h3\b[^>]*>[\s\S]*?<\/h3>\s*)<p><em>((?:(?!<\/em><\/p>)[\s\S])*)<\/em><\/p>/g, '$1<p class="paper-meta">$2</p>');

  // Wrap References block cleanly for dedicated academic citation typography
  const refMatch = html.match(/<h2 id="(references|参考文献)">/);
  if (refMatch) {
    const refIndex = refMatch.index;
    const refId = refMatch[1];
    html =
      html.slice(0, refIndex) +
      '<section class="references-section" aria-labelledby="' + refId + '">' +
      html.slice(refIndex) +
      "</section>";
  }

  return {
    html,
    outline,
    math: formulae.length,
    displayMath: displayIdx,
    figureCount,
    paperCount,
    readingMinutes
  };
}

function renderTocList(outline) {
  return '<ol class="toc-list">' + outline.map(sec => {
    const sub = sec.children.length
      ? '<ul class="toc-sublist">' + sec.children.map(c =>
          '<li><a href="#' + c.id + '">' + escape(c.shortLabel) + "</a></li>"
        ).join("") + "</ul>"
      : "";
    return (
      '<li><a class="toc-sec-link" href="#' + sec.id + '" title="' + escape(sec.label) + '">' +
      '<span class="toc-num">' + sec.num + '</span>' +
      '<span class="toc-label">' + escape(sec.shortLabel || sec.label) + "</span></a>" + sub + "</li>"
    );
  }).join("") + "</ol>";
}

function buildArticlePage(post, postIndex, lang, dir, sourceFilename) {
  const ui = UI[lang];
  const isEn = lang === "en";
  const source = fs.readFileSync(path.join(dir, sourceFilename), "utf8");
  const assetPrefix = isEn ? "../" : "";
  const compiled = compileMarkdown(source, dir, assetPrefix);

  const title = isEn ? (post.title_en || post.title) : post.title;
  const summary = isEn ? (post.summary_en || post.summary) : post.summary;
  const categoryLabel = isEn ? (post.category_en || ui.postEyebrow) : (post.category || ui.postEyebrow);
  const altZh = site + "/blogs/" + post.slug + "/";
  const altEn = site + "/blogs/" + post.slug + "/en/";
  const canonical = isEn ? altEn : altZh;
  const tocMarkup = renderTocList(compiled.outline);

  const prevPost = postIndex > 0 ? posts[postIndex - 1] : null;
  const nextPost = postIndex < posts.length - 1 ? posts[postIndex + 1] : null;
  const pagerLinks = [];
  if (prevPost) {
    const pTitle = isEn ? (prevPost.title_en || prevPost.title) : prevPost.title;
    const pHref = isEn ? "../../" + prevPost.slug + "/en/index.html" : "../" + prevPost.slug + "/index.html";
    pagerLinks.push(
      '<a class="pager-link is-prev" href="' + pHref + '">' +
      '<span class="pager-dir">' + escape(ui.prevPost) + "</span>" +
      '<span class="pager-title">' + escape(pTitle) + "</span></a>"
    );
  }
  if (nextPost) {
    const nTitle = isEn ? (nextPost.title_en || nextPost.title) : nextPost.title;
    const nHref = isEn ? "../../" + nextPost.slug + "/en/index.html" : "../" + nextPost.slug + "/index.html";
    pagerLinks.push(
      '<a class="pager-link is-next" href="' + nHref + '">' +
      '<span class="pager-dir">' + escape(ui.nextPost) + "</span>" +
      '<span class="pager-title">' + escape(nTitle) + "</span></a>"
    );
  }
  const pagerHtml = pagerLinks.length
    ? '<nav class="post-pager" aria-label="Adjacent essays">' + pagerLinks.join("") + "</nav>"
    : "";

  const metaParts = [
    '<span class="meta-group"><time datetime="' + post.date + '">' + post.date + "</time></span>",
    '<span class="meta-group">' + escape(ui.minRead(compiled.readingMinutes)) + "</span>"
  ];
  if (compiled.figureCount > 0) {
    metaParts.push('<span class="meta-group">' + escape(ui.figures(compiled.figureCount)) + "</span>");
  }
  if (compiled.displayMath > 0) {
    metaParts.push('<span class="meta-group">' + escape(ui.equations(compiled.displayMath)) + "</span>");
  }
  const sourceHref = isEn ? "../" + sourceFilename : sourceFilename;
  metaParts.push('<span class="meta-group"><a href="' + sourceHref + '">' + escape(ui.sourceLabel) + "</a></span>");
  const metaGroups = metaParts.join('<span class="meta-dot" aria-hidden="true">·</span>');

  const body = [
    '<main class="post-shell">',
    '<div class="hero-stage"><canvas id="blog-hero-field" class="hero-canvas" aria-hidden="true"></canvas>',
    '<header class="post-header">',
    '<div class="eyebrow hero-stagger hero-stagger-1"><span class="eyebrow-mark" aria-hidden="true"></span>' + escape(categoryLabel) + " · " + escape(ui.postEyebrow) + "</div>",
    '<h1 class="hero-title-curtain">' + escape(title) + "</h1>",
    '<div class="post-meta hero-stagger hero-stagger-3">' + metaGroups + "</div>",
    "</header></div>",
    '<div class="article-layout">',
    '<aside class="toc-rail" aria-label="' + escape(ui.tocAria) + '">',
    '<div class="toc-rail-inner">',
    '<div class="toc-title">' + escape(ui.tocTitle) + "</div>",
    '<div class="toc-progress-meta"><span class="toc-progress-pct">0%</span><span class="toc-progress-rem" data-total-min="' + compiled.readingMinutes + '" data-tpl="' + (isEn ? '{n} min left' : '约剩 {n} 分钟') + '" data-done="' + (isEn ? 'Finished' : '已读完') + '">' + escape(isEn ? compiled.readingMinutes + ' min left' : '约剩 ' + compiled.readingMinutes + ' 分钟') + '</span></div>',
    '<nav class="toc-nav">' + tocMarkup + "</nav>",
    '<a class="toc-top" href="#top">↑ ' + escape(ui.backToTop) + "</a>",
    "</div></aside>",
    '<div class="article-main">',
    '<details class="toc-mobile">',
    "<summary><span>" + escape(ui.tocTitle) + '</span><span class="toc-summary-meta">' + escape(ui.sections(compiled.outline.length)) + "</span></summary>",
    '<nav class="toc-nav">' + tocMarkup + "</nav>",
    "</details>",
    '<article class="prose">' + compiled.html + "</article>",
    pagerHtml,
    "</div></div></main>"
  ].filter(Boolean).join("\n");

  const outDir = isEn ? path.join(dir, "en") : dir;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "index.html"), frame(
    title + " — Zhaoyuan Sun",
    summary,
    canonical,
    body,
    {
      isArticle: true,
      isIndex: false,
      lang,
      rootPrefix: isEn ? "../../../" : "../../",
      blogsIndex: isEn ? "../../index.html" : "../zh/index.html",
      blogCss: isEn ? "../../blog.css" : "../blog.css",
      zhHref: isEn ? "../index.html" : "index.html",
      enHref: isEn ? "index.html" : "en/index.html",
      altZh,
      altEn,
      structured: {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        headline: title,
        datePublished: post.published,
        dateModified: post.updated,
        inLanguage: ui.htmlLang,
        author: { "@type": "Person", name: "Zhaoyuan Sun", url: site },
        mainEntityOfPage: canonical
      }
    }
  ));

  return compiled;
}

function buildIndexPage(lang, statsByLang, opts) {
  const { outSubdir = "", isDefaultRootIndex = false } = opts || {};
  const ui = UI[lang];
  const isEn = lang === "en";
  const isNested = Boolean(outSubdir);
  const seenCats = new Map();
  posts.forEach(p => {
    if (p.category_key && !seenCats.has(p.category_key)) {
      seenCats.set(p.category_key, isEn ? (p.category_en || p.category_key) : (p.category || p.category_key));
    }
  });
  const filterBar = seenCats.size > 1
    ? '<div class="filter-bar hero-stagger hero-stagger-3" role="group" aria-label="' + escape(ui.filterAria) + '">' +
        '<button type="button" class="filter-btn" data-filter="all" aria-pressed="true">' + escape(ui.filterAll) + ' (' + posts.length + ')</button>' +
        Array.from(seenCats.entries()).map(([key, label]) =>
          '<button type="button" class="filter-btn" data-filter="' + escape(key) + '" aria-pressed="false">' + escape(label) + "</button>"
        ).join("") +
      "</div>"
    : "";

  const entries = posts.map(post => {
    const title = isEn ? (post.title_en || post.title) : post.title;
    const summary = isEn ? (post.summary_en || post.summary) : post.summary;
    const catLabel = isEn ? (post.category_en || "") : (post.category || "");
    const catKey = post.category_key || "other";
    const relPrefix = isNested ? "../" : "";
    const href = isEn ? relPrefix + post.slug + "/en/index.html" : relPrefix + post.slug + "/index.html";
    const st = statsByLang && statsByLang.get(post.slug);
    const statBits = [];
    if (st) {
      statBits.push(ui.minRead(st.readingMinutes));
      if (st.figureCount > 0) statBits.push(ui.figures(st.figureCount));
    }
    const statLine = statBits.length
      ? '<span class="post-item-stats">' + escape(statBits.join(" · ")) + "</span>"
      : "";
    const badgeLine = catLabel ? '<span class="post-badge">' + escape(catLabel) + "</span>" : "";
    return [
      '<li class="post-item" data-category="' + escape(catKey) + '">',
      '<a class="post-card" href="' + href + '">',
      '<div class="post-item-aside"><time datetime="' + post.date + '">' + post.date + "</time>" + statLine + badgeLine + "</div>",
      '<div class="post-item-body">',
      "<h2>" + escape(title) + "</h2>",
      "<p>" + escape(summary) + "</p>",
      '<span class="post-read-more">' + escape(ui.readMore) + ' <span class="arrow" aria-hidden="true">→</span></span>',
      "</div></a></li>"
    ].join("\n");
  }).join("\n");

  const outDir = isNested ? path.join(root, "blogs", outSubdir) : path.join(root, "blogs");
  fs.mkdirSync(outDir, { recursive: true });
  const altEn = site + "/blogs/";
  const altZh = site + "/blogs/zh/";
  const zhHref = isNested ? (outSubdir === "zh" ? "index.html" : "../zh/index.html") : "zh/index.html";
  const enHref = isNested ? "../index.html" : "index.html";

  fs.writeFileSync(path.join(outDir, "index.html"), frame(
    ui.indexTitle,
    ui.indexDesc,
    isEn ? altEn : altZh,
    '<main class="index-shell"><div class="hero-stage"><canvas id="blog-hero-field" class="hero-canvas" aria-hidden="true"></canvas><header class="index-header">' +
    '<div class="eyebrow hero-stagger hero-stagger-1"><span class="eyebrow-mark" aria-hidden="true"></span>' + escape(ui.indexEyebrow) + "</div>" +
    '<h1 class="hero-title-curtain">Blogs</h1>' +
    '<p class="hero-stagger hero-stagger-3">' + escape(ui.indexLead) + "</p>" +
    filterBar + "</header></div>" +
    '<ol class="post-list">' + entries + "</ol></main>",
    {
      isArticle: false,
      isIndex: true,
      isDefaultRootIndex,
      lang,
      rootPrefix: isNested ? "../../" : "../",
      blogsIndex: "index.html",
      blogCss: isNested ? "../blog.css" : "blog.css",
      zhHref,
      enHref,
      altZh,
      altEn
    }
  ));
}

const reports = [];
const zhStats = new Map();
const enStats = new Map();

posts.forEach((post, postIndex) => {
  const dir = path.join(root, "blogs", post.slug);
  const zhCompiled = buildArticlePage(post, postIndex, "zh", dir, "source.md");
  zhStats.set(post.slug, zhCompiled);

  const enSourcePath = path.join(dir, "source.en.md");
  let enCompiled = null;
  if (fs.existsSync(enSourcePath)) {
    enCompiled = buildArticlePage(post, postIndex, "en", dir, "source.en.md");
    enStats.set(post.slug, enCompiled);
  }

  reports.push({
    slug: post.slug,
    zh: {
      math: zhCompiled.math,
      displayMath: zhCompiled.displayMath,
      figures: zhCompiled.figureCount,
      papers: zhCompiled.paperCount,
      readingMinutes: zhCompiled.readingMinutes
    },
    en: enCompiled ? {
      math: enCompiled.math,
      displayMath: enCompiled.displayMath,
      figures: enCompiled.figureCount,
      papers: enCompiled.paperCount,
      readingMinutes: enCompiled.readingMinutes
    } : null
  });
});

// Default /blogs/ index is English; /blogs/zh/ is Chinese; /blogs/en/ preserved for backwards compatibility
buildIndexPage("en", enStats, { outSubdir: "", isDefaultRootIndex: true });
buildIndexPage("zh", zhStats, { outSubdir: "zh" });
buildIndexPage("en", enStats, { outSubdir: "en" });

function syncHomepageAndPalette() {
  const shortTag = { audit: "Audit", proposal: "Proposal", review: "Review" };

  // 1. Sync homepage Latest Writing block (top 3 essays from blogs/posts.json)
  const indexPath = path.join(root, "index.html");
  if (fs.existsSync(indexPath)) {
    const html = fs.readFileSync(indexPath, "utf8");
    const startTag = "<!-- AUTO:LATEST_WRITING_START -->";
    const endTag = "<!-- AUTO:LATEST_WRITING_END -->";
    const sIdx = html.indexOf(startTag);
    const eIdx = html.indexOf(endTag);
    if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
      const topPosts = posts.slice(0, 3);
      const listItems = topPosts.map(p => {
        const title = escape(p.title_en || p.title);
        const summary = escape(p.summary_en || p.summary || "");
        const badge = escape(p.category_en || p.category || "Essay");
        const href = "blogs/" + p.slug + (enStats.has(p.slug) ? "/en/index.html" : "/index.html");
        return [
          '            <li class="writing-item">',
          '              <a class="writing-link" href="' + href + '">',
          '                <div class="writing-meta"><time datetime="' + escape(p.date) + '">' + escape(p.date) + '</time><span class="badge">' + badge + '</span></div>',
          '                <h3>' + title + '</h3>',
          '                <p>' + summary + '</p>',
          '              </a>',
          '            </li>'
        ].join("\n");
      }).join("\n");
      const countLabel = posts.length === 1 ? "1 essay" : posts.length + " essays";
      const replacement = [
        startTag,
        '          <ol class="writing-list">',
        listItems,
        '          </ol>',
        '          <a class="band-more" href="blogs/">Browse all ' + countLabel + ' <span aria-hidden="true">→</span></a>',
        '          ' + endTag
      ].join("\n");
      const nextHtml = html.slice(0, sIdx) + replacement + html.slice(eIdx + endTag.length);
      if (nextHtml !== html) {
        fs.writeFileSync(indexPath, nextHtml, "utf8");
      }
    }
  }

  // 2. Sync ⌘K Command Palette essay entries in assets/site.js
  const siteJsPath = path.join(root, "assets/site.js");
  if (fs.existsSync(siteJsPath)) {
    const js = fs.readFileSync(siteJsPath, "utf8");
    const startTag = "/* AUTO:CMD_POSTS_START */";
    const endTag = "/* AUTO:CMD_POSTS_END */";
    const sIdx = js.indexOf(startTag);
    const eIdx = js.indexOf(endTag);
    if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
      const entries = posts.map(p => {
        const label = p.title_en || p.title;
        const tag = shortTag[p.category_key] || p.category_en || "Essay";
        const href = "blogs/" + p.slug + (enStats.has(p.slug) ? "/en/index.html" : "/index.html");
        return "    { label: " + JSON.stringify(label) + ", tag: " + JSON.stringify(tag) + ", href: " + JSON.stringify(href) + " },";
      }).join("\n");
      const replacement = [startTag, entries, "    " + endTag].join("\n");
      const nextJs = js.slice(0, sIdx) + replacement + js.slice(eIdx + endTag.length);
      if (nextJs !== js) {
        fs.writeFileSync(siteJsPath, nextJs, "utf8");
      }
    }
  }
}

syncHomepageAndPalette();

console.log(JSON.stringify(reports, null, 2));
