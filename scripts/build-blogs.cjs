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

const TORN_TOP_SVG = '<svg class="torn-edge torn-edge--top" viewBox="0 0 1200 18" preserveAspectRatio="none" aria-hidden="true"><path fill="#FFFFFF" d="M0,18 L0,11 L26,6 L58,12 L94,4 L132,10 L176,5 L218,13 L264,7 L312,3 L356,11 L402,6 L448,12 L496,4 L544,9 L592,5 L638,13 L686,6 L734,11 L782,3 L828,9 L874,5 L922,12 L968,6 L1016,11 L1062,4 L1110,10 L1156,5 L1200,11 L1200,18 Z"/></svg>';
const TORN_BOT_SVG = '<svg class="torn-edge torn-edge--bot" viewBox="0 0 1200 18" preserveAspectRatio="none" aria-hidden="true"><path fill="#FFFFFF" d="M0,0 L1200,0 L1200,7 L1164,13 L1120,6 L1076,14 L1030,8 L982,13 L936,5 L888,12 L840,7 L792,15 L744,8 L698,13 L650,5 L604,12 L556,7 L508,14 L462,6 L414,13 L366,8 L318,14 L272,6 L224,12 L178,7 L130,14 L84,6 L38,12 L0,7 Z"/></svg>';

const UI = {
  zh: {
    htmlLang: "zh-CN",
    ogLocale: "zh_CN",
    ogLocaleAlt: "en_US",
    indexTitle: "Blogs — Zhaoyuan Sun",
    indexDesc: "关于模型、推理与具身执行的交互式报告与研究笔记。",
    indexEyebrow: "BLOGS & INTERACTIVE DECKS",
    indexLead: "交互式视觉报告、实证审计与技术长文。",
    postEyebrow: "Technical Essay",
    homeLabel: "← Home",
    blogsLabel: "Blogs",
    tocTitle: "目录",
    tocAria: "文章目录",
    backToTop: "返回顶部",
    allBlogs: "全部文章",
    readMore: "阅读全文",
    openInteractive: "打开交互报告",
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
    indexDesc: "Interactive visual guides, empirical audits, and technical essays.",
    indexEyebrow: "BLOGS & INTERACTIVE DECKS",
    indexLead: "Interactive visual guides, empirical audits, and technical essays.",
    postEyebrow: "Technical Essay",
    homeLabel: "← Home",
    blogsLabel: "Blogs",
    tocTitle: "Contents",
    tocAria: "Table of contents",
    backToTop: "Back to top",
    allBlogs: "All Blogs",
    readMore: "Read essay",
    openInteractive: "Open interactive deck",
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
  } catch (_) {}
  return null;
}

const FAVICON = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
  '<rect width="64" height="64" rx="14" fill="#1F53BD"/>' +
  '<text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" ' +
  'fill="#FFFFFF" font-family="Georgia,serif" font-size="28" font-style="italic">ZS.</text></svg>'
);

const HEAD_BOOT_SCRIPT = `(function(){
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (window.IntersectionObserver && !reduced) {
    document.documentElement.classList.add("has-reveal");
  }
})();`;

const INDEX_PREF_REDIRECT_SCRIPT = `(function(){
  try {
    if (localStorage.getItem("blog_lang") === "zh" && !/[?&]lang=en\\b/.test(location.search)) {
      location.replace("zh/index.html" + location.search + location.hash);
    }
  } catch (_) {}
})();`;

function buildSharedUiScript() {
  return `(function(){
  var root = document.documentElement;
  var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

  // Interactive sky constellation canvas behind torn-paper sheet
  var canvas = document.getElementById("sky-field");
  if (canvas && !reducedMotion) {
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
      var count = Math.min(34, Math.max(14, Math.floor(w / 44)));
      nodes = [];
      for (var i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.34,
          vy: (Math.random() - 0.5) * 0.26,
          r: 1.4 + Math.random() * 1.9,
          phase: Math.random() * Math.PI * 2,
          isWhite: Math.random() > 0.45
        });
      }
    }

    window.addEventListener("pointermove", function(e) {
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.active = true;
    }, { passive: true });
    window.addEventListener("pointerleave", function() { ptr.active = false; });
    window.addEventListener("click", function(e) {
      if (e.target.closest("a, button")) return;
      ripples.push({ x: e.clientX, y: e.clientY, r: 4, alpha: 0.40 });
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
            if (d < 150) {
              ctx.strokeStyle = "rgba(31, 83, 189," + ((1 - d / 150) * 0.13).toFixed(3) + ")";
              ctx.lineWidth = 0.85;
              ctx.beginPath();
              ctx.moveTo(n.x, n.y);
              ctx.lineTo(m.x, m.y);
              ctx.stroke();
            }
          }
          if (ptr.active) {
            var pd = Math.hypot(n.x - ptr.x, n.y - ptr.y);
            if (pd < 200) {
              ctx.strokeStyle = "rgba(255, 255, 255," + ((1 - pd / 200) * 0.50).toFixed(3) + ")";
              ctx.lineWidth = 1.05;
              ctx.beginPath();
              ctx.moveTo(ptr.x, ptr.y);
              ctx.quadraticCurveTo((ptr.x + n.x) / 2, (ptr.y + n.y) / 2 - 12, n.x, n.y);
              ctx.stroke();
            }
          }
          var tw = 0.24 + 0.28 * (0.5 + 0.5 * Math.sin(t + n.phase));
          ctx.fillStyle = n.isWhite
            ? "rgba(255, 255, 255," + Math.min(0.92, tw + 0.30).toFixed(3) + ")"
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
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      requestAnimationFrame(tickSky);
    }
    requestAnimationFrame(tickSky);
  }

  // Progressive scroll reveal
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

  if (revealNodes.length && root.classList.contains("has-reveal") && !reducedMotion) {
    var vh = window.innerHeight || 900;
    var stagger = 0;
    var pending = [];
    revealNodes.forEach(function(el) {
      el.classList.add("reveal-item");
      var rect = el.getBoundingClientRect();
      if (rect.top < vh + 30) {
        el.style.setProperty("--reveal-delay", Math.min(stagger * 45, 180) + "ms");
        stagger += 1;
        requestAnimationFrame(function() { el.classList.add("is-revealed"); });
      } else {
        pending.push(el);
      }
    });
    if (pending.length) {
      var io = new IntersectionObserver(function(entries) {
        var batch = 0;
        entries.forEach(function(entry) {
          if (entry.isIntersecting) {
            entry.target.style.setProperty("--reveal-delay", Math.min(batch * 36, 140) + "ms");
            batch += 1;
            entry.target.classList.add("is-revealed");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px 96px 0px", threshold: 0.01 });
      pending.forEach(function(el) { io.observe(el); });
      window.addEventListener("hashchange", revealAll);
      window.addEventListener("beforeprint", revealAll);
    }
  } else {
    revealAll();
  }

  // Smooth accordion animation for <details> drawers
  if (!reducedMotion && typeof Element.prototype.animate === "function") {
    document.querySelectorAll("details.toc-inline, .prose details").forEach(function(details) {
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
            anim = details.animate({ height: [startH, endH] }, { duration: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
            anim.onfinish = function() { details.style.height = ""; details.style.overflow = ""; anim = null; isExpanding = false; };
          });
        } else if (isExpanding || details.open) {
          isClosing = true;
          var startH = details.offsetHeight + "px";
          var endH = summary.offsetHeight + "px";
          if (anim) anim.cancel();
          anim = details.animate({ height: [startH, endH] }, { duration: 220, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
          anim.onfinish = function() { details.open = false; details.style.height = ""; details.style.overflow = ""; anim = null; isClosing = false; };
        }
      });
    });
  }
})();`;
}

function buildArticleScript(ui) {
  return `(function(){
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
        navigator.clipboard.writeText(fullUrl).then(function() { showToast(${JSON.stringify(ui.copiedLabel)}); }).catch(function() {});
      }
    });
  });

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
    btn.addEventListener("click", function() {
      var text = pre.innerText || pre.textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function() {
          btn.textContent = copiedText;
          btn.classList.add("is-copied");
          setTimeout(function() { btn.textContent = copyText; btn.classList.remove("is-copied"); }, 1600);
        }).catch(function() {});
      }
    });
    wrap.appendChild(btn);
  });

  var tocInline = document.querySelector(".toc-inline");
  if (tocInline) {
    tocInline.querySelectorAll("a[href^='#']").forEach(function(link) {
      link.addEventListener("click", function() { tocInline.removeAttribute("open"); });
    });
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
      if (lbZoom) { lbZoom.setAttribute("aria-pressed", zoomed ? "true" : "false"); lbZoom.textContent = zoomed ? fitText : zoomText; }
      if (lbStage) { lbStage.scrollLeft = 0; lbStage.scrollTop = 0; }
    }
    function openFigure(frame) {
      var img = frame.querySelector("img");
      var fig = frame.closest("figure");
      if (!img || !lbStage) return;
      var lbImg = lbStage.querySelector("img");
      if (!lbImg) {
        lbImg = document.createElement("img");
        lbImg.addEventListener("click", function() { setZoom(!dialog.classList.contains("is-zoomed")); });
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
      frame.addEventListener("keydown", function(e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFigure(frame); } });
    });
    if (lbZoom) lbZoom.addEventListener("click", function() { setZoom(!dialog.classList.contains("is-zoomed")); });
    lbClose.addEventListener("click", function() { dialog.close(); });
    dialog.addEventListener("click", function(e) { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener("close", function() { setZoom(false); if (lbStage) lbStage.textContent = ""; });
  }
})();`;
}

function frame(title, description, canonical, sheetInnerHtml, opts) {
  const {
    isArticle,
    isIndex,
    lang = "zh",
    rootPrefix,
    blogsIndex,
    blogCss,
    altZh,
    altEn,
    structured
  } = opts || {};
  const ui = UI[lang];

  return [
    '<!doctype html><html lang="' + ui.htmlLang + '"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="theme-color" content="#96C9FF">',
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
    '<link rel="stylesheet" href="' + rootPrefix + 'assets/vendor/aetherfield/fonts.css">',
    '<link rel="stylesheet" href="' + blogCss + '">',
    isArticle ? '<link rel="stylesheet" href="' + rootPrefix + 'assets/vendor/katex-0.19.1/katex.min.css">' : "",
    structured ? '<script type="application/ld+json">' +
      JSON.stringify(structured).replace(/</g, "\\u003c") + "</script>" : "",
    '</head><body id="top" class="' + (isArticle ? "page-post" : "page-index") + '">',
    '<canvas id="sky-field" class="sky-canvas" aria-hidden="true"></canvas>',
    '<main class="sheet-page"><div class="bp-paper-sheet">',
    TORN_TOP_SVG,
    '<div class="bp-sheet-inner">',
    sheetInnerHtml,
    '<footer class="site-footer">' +
      '<span class="footer-copy">© 2026 Zhaoyuan Sun</span>' +
      '<div class="footer-links">' +
        (isIndex
          ? '<a href="' + rootPrefix + 'index.html">Home</a><a href="https://github.com/JoeSun-421">GitHub</a><a href="#top">' + escape(ui.backToTop) + ' ↑</a>'
          : '<a href="' + blogsIndex + '">' + escape(ui.allBlogs) + '</a><a href="' + rootPrefix + 'index.html">Home</a><a href="#top">' + escape(ui.backToTop) + ' ↑</a>') +
      "</div>" +
    "</footer>",
    '</div>',
    TORN_BOT_SVG,
    '</div></main>',
    isArticle ? [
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
    "<script>" + buildSharedUiScript() + "</script>",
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

  html = html.replace(/<table(\b[^>]*)>([\s\S]*?)<\/table>/g, '<div class="table-scroll"><table$1>$2</table></div>');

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

  html = html.replace(/<p><strong>([^<]+)<\/strong><\/p>/g, '<p class="subtopic-lead"><strong>$1</strong></p>');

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

  html = html.replace(/(<h3\b[^>]*>[\s\S]*?<\/h3>\s*)<p><em>((?:(?!<\/em><\/p>)[\s\S])*)<\/em><\/p>/g, '$1<p class="paper-meta">$2</p>');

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

function postHrefFromArticle(targetPost, isEn) {
  if (targetPost.standalone) {
    return (isEn ? "../../" : "../") + (targetPost.href || targetPost.slug + "/index.html");
  }
  return isEn ? "../../" + targetPost.slug + "/en/index.html" : "../" + targetPost.slug + "/index.html";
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

  const rootPrefix = isEn ? "../../../" : "../../";
  const blogsIndex = isEn ? "../../index.html" : "../zh/index.html";
  const zhHref = isEn ? "../index.html" : "index.html";
  const enHref = isEn ? "index.html" : "en/index.html";

  const prevPost = postIndex > 0 ? posts[postIndex - 1] : null;
  const nextPost = postIndex < posts.length - 1 ? posts[postIndex + 1] : null;
  const pagerLinks = [];
  if (prevPost) {
    const pTitle = isEn ? (prevPost.title_en || prevPost.title) : prevPost.title;
    pagerLinks.push(
      '<a class="pager-link is-prev" href="' + postHrefFromArticle(prevPost, isEn) + '">' +
      '<span class="pager-dir">' + escape(ui.prevPost) + "</span>" +
      '<span class="pager-title">' + escape(pTitle) + "</span></a>"
    );
  }
  if (nextPost) {
    const nTitle = isEn ? (nextPost.title_en || nextPost.title) : nextPost.title;
    pagerLinks.push(
      '<a class="pager-link is-next" href="' + postHrefFromArticle(nextPost, isEn) + '">' +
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
  if (compiled.figureCount > 0) metaParts.push('<span class="meta-group">' + escape(ui.figures(compiled.figureCount)) + "</span>");
  if (compiled.displayMath > 0) metaParts.push('<span class="meta-group">' + escape(ui.equations(compiled.displayMath)) + "</span>");
  const sourceHref = isEn ? "../" + sourceFilename : sourceFilename;
  metaParts.push('<span class="meta-group"><a href="' + sourceHref + '">' + escape(ui.sourceLabel) + "</a></span>");
  const metaGroups = metaParts.join('<span class="meta-dot" aria-hidden="true">·</span>');

  const langSwitchHtml =
    '<div class="lang-switch" role="group" aria-label="' + escape(ui.langAria) + '">' +
      '<a href="' + enHref + '" data-lang="en"' + (lang === "en" ? ' class="is-active" aria-current="true"' : "") + '>EN</a>' +
      '<a href="' + zhHref + '" data-lang="zh"' + (lang === "zh" ? ' class="is-active" aria-current="true"' : "") + '>中文</a>' +
    "</div>";

  const sheetInnerHtml = [
    '<div class="bp-head">',
      '<div class="trail-links"><a href="' + rootPrefix + 'index.html">← Home</a><span class="trail-sep">/</span><a href="' + blogsIndex + '">' + escape(ui.blogsLabel) + '</a></div>',
      langSwitchHtml,
    '</div>',
    '<div class="article-wrap">',
      '<header class="post-header">',
        '<div class="eyebrow"><span class="eyebrow-mark" aria-hidden="true"></span>' + escape(categoryLabel) + " · " + escape(ui.postEyebrow) + "</div>",
        '<h1>' + escape(title) + "</h1>",
        '<div class="post-meta">' + metaGroups + "</div>",
      "</header>",
      compiled.outline.length > 0 ? [
        '<details class="toc-inline">',
        '<summary><span>' + escape(ui.tocTitle) + '</span><span class="toc-summary-meta">' + escape(ui.sections(compiled.outline.length)) + '</span></summary>',
        '<nav class="toc-nav" aria-label="' + escape(ui.tocAria) + '">' + tocMarkup + '</nav>',
        '</details>'
      ].join("\n") : "",
      '<article class="prose">' + compiled.html + "</article>",
      pagerHtml,
    "</div>"
  ].filter(Boolean).join("\n");

  const outDir = isEn ? path.join(dir, "en") : dir;
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "index.html"), frame(
    title + " — Zhaoyuan Sun",
    summary,
    canonical,
    sheetInnerHtml,
    {
      isArticle: true,
      isIndex: false,
      lang,
      rootPrefix,
      blogsIndex,
      blogCss: isEn ? "../../blog.css" : "../blog.css",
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
  const rootPrefix = isNested ? "../../" : "../";
  const filterLabels = {
    interactive: isEn ? "Interactive" : "交互报告",
    audit: isEn ? "Empirical Audit" : "实证审计",
    proposal: isEn ? "Research Proposal" : "方法提案",
    review: isEn ? "Mechanism Review" : "机制综述"
  };
  const seenCats = new Map();
  posts.forEach(p => {
    if (p.category_key && !seenCats.has(p.category_key)) {
      seenCats.set(p.category_key, filterLabels[p.category_key] || (isEn ? (p.category_en || p.category_key) : (p.category || p.category_key)));
    }
  });
  const filterBar = seenCats.size > 1
    ? '<div class="filter-bar" role="group" aria-label="' + escape(ui.filterAria) + '">' +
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
    const href = post.standalone
      ? relPrefix + (post.href || post.slug + "/index.html")
      : (isEn ? relPrefix + post.slug + "/en/index.html" : relPrefix + post.slug + "/index.html");
    const st = statsByLang && statsByLang.get(post.slug);
    const statBits = [];
    if (post.standalone) {
      statBits.push(isEn ? (post.format_en || "Interactive Deck") : (post.format_zh || "交互报告"));
    } else if (st) {
      statBits.push(ui.minRead(st.readingMinutes));
      if (st.figureCount > 0) statBits.push(ui.figures(st.figureCount));
    }
    const statLine = statBits.length ? '<span class="post-item-stats">' + escape(statBits.join(" · ")) + "</span>" : "";
    const badgeClass = post.standalone ? "post-badge is-interactive" : "post-badge";
    const badgeLine = catLabel ? '<span class="' + badgeClass + '">' + escape(catLabel) + "</span>" : "";
    const ctaText = post.standalone ? ui.openInteractive : ui.readMore;
    return [
      '<li class="post-item" data-category="' + escape(catKey) + '">',
      '<a class="post-card" href="' + href + '">',
      '<div class="post-item-aside"><time datetime="' + post.date + '">' + post.date + "</time>" + statLine + badgeLine + "</div>",
      '<div class="post-item-body">',
      "<h2>" + escape(title) + "</h2>",
      "<p>" + escape(summary) + "</p>",
      '<span class="post-read-more">' + escape(ctaText) + ' <span class="arrow" aria-hidden="true">→</span></span>',
      "</div></a></li>"
    ].join("\n");
  }).join("\n");

  const outDir = isNested ? path.join(root, "blogs", outSubdir) : path.join(root, "blogs");
  fs.mkdirSync(outDir, { recursive: true });
  const altEn = site + "/blogs/";
  const altZh = site + "/blogs/zh/";
  const zhHref = isNested ? (outSubdir === "zh" ? "index.html" : "../zh/index.html") : "zh/index.html";
  const enHref = isNested ? "../index.html" : "index.html";

  const langSwitchHtml =
    '<div class="lang-switch" role="group" aria-label="' + escape(ui.langAria) + '">' +
      '<a href="' + enHref + '" data-lang="en"' + (lang === "en" ? ' class="is-active" aria-current="true"' : "") + '>EN</a>' +
      '<a href="' + zhHref + '" data-lang="zh"' + (lang === "zh" ? ' class="is-active" aria-current="true"' : "") + '>中文</a>' +
    "</div>";

  const sheetInnerHtml = [
    '<div class="bp-head">',
      '<div class="trail-links"><a href="' + rootPrefix + 'index.html">' + escape(ui.homeLabel) + '</a></div>',
      langSwitchHtml,
    '</div>',
    '<header class="index-header">',
      '<div class="eyebrow"><span class="eyebrow-mark" aria-hidden="true"></span>' + escape(ui.indexEyebrow) + "</div>",
      '<h1>Blogs</h1>',
      '<p>' + escape(ui.indexLead) + "</p>",
      filterBar,
    "</header>",
    '<ol class="post-list">' + entries + "</ol>"
  ].join("\n");

  fs.writeFileSync(path.join(outDir, "index.html"), frame(
    ui.indexTitle,
    ui.indexDesc,
    isEn ? altEn : altZh,
    sheetInnerHtml,
    {
      isArticle: false,
      isIndex: true,
      isDefaultRootIndex,
      lang,
      rootPrefix,
      blogsIndex: "index.html",
      blogCss: isNested ? "../blog.css" : "blog.css",
      altZh,
      altEn
    }
  ));
}

const reports = [];
const zhStats = new Map();
const enStats = new Map();

posts.forEach((post, postIndex) => {
  if (post.standalone) {
    reports.push({ slug: post.slug, standalone: true, href: post.href });
    return;
  }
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
    zh: { math: zhCompiled.math, displayMath: zhCompiled.displayMath, figures: zhCompiled.figureCount, papers: zhCompiled.paperCount, readingMinutes: zhCompiled.readingMinutes },
    en: enCompiled ? { math: enCompiled.math, displayMath: enCompiled.displayMath, figures: enCompiled.figureCount, papers: enCompiled.paperCount, readingMinutes: enCompiled.readingMinutes } : null
  });
});

buildIndexPage("en", enStats, { outSubdir: "", isDefaultRootIndex: true });
buildIndexPage("zh", zhStats, { outSubdir: "zh" });
buildIndexPage("en", enStats, { outSubdir: "en" });

function syncHomepage() {
  const indexPath = path.join(root, "index.html");
  if (!fs.existsSync(indexPath)) return;
  const html = fs.readFileSync(indexPath, "utf8");
  const startTag = "<!-- AUTO:LATEST_WRITING_START -->";
  const endTag = "<!-- AUTO:LATEST_WRITING_END -->";
  const sIdx = html.indexOf(startTag);
  const eIdx = html.indexOf(endTag);
  if (sIdx === -1 || eIdx === -1 || eIdx <= sIdx) return;

  const filterLabels = {
    interactive: "Interactive",
    audit: "Audit",
    proposal: "Proposal",
    review: "Review"
  };
  const catCounts = new Map();
  posts.forEach(p => {
    if (p.category_key) catCounts.set(p.category_key, (catCounts.get(p.category_key) || 0) + 1);
  });
  const tabBtns = [
    '              <button type="button" class="case-tab" data-filter="all" aria-pressed="true">All (' + posts.length + ')</button>'
  ].concat(Array.from(catCounts.entries()).map(([key, count]) =>
    '              <button type="button" class="case-tab" data-filter="' + escape(key) + '" aria-pressed="false">' + escape(filterLabels[key] || key) + ' (' + count + ')</button>'
  )).join("\n");

  const listItems = posts.map(p => {
    const title = escape(p.title_en || p.title);
    const summary = escape(p.summary_en || p.summary || "");
    const badge = escape(p.category_en || p.category || "Essay");
    const badgeClass = p.standalone ? "badge badge-live" : "badge";
    const catKey = escape(p.category_key || "other");
    const href = p.standalone
      ? "blogs/" + (p.href || p.slug + "/index.html")
      : "blogs/" + p.slug + (enStats.has(p.slug) ? "/en/index.html" : "/index.html");
    const ctaText = p.standalone ? "Open interactive deck" : "Read essay";
    return [
      '                <li class="writing-item" data-category="' + catKey + '">',
      '                  <a class="writing-link" href="' + href + '">',
      '                    <div class="writing-meta"><time datetime="' + escape(p.date) + '">' + escape(p.date) + '</time><span class="' + badgeClass + '">' + badge + '</span></div>',
      '                    <h3>' + title + '</h3>',
      '                    <p>' + summary + '</p>',
      '                    <span class="writing-cta">' + ctaText + ' <span class="arrow" aria-hidden="true">→</span></span>',
      '                  </a>',
      '                </li>'
    ].join("\n");
  }).join("\n");

  const replacement = [
    startTag,
    '            <div class="case-tabs" role="group" aria-label="Filter blogs" data-anim style="--d:80ms">',
    tabBtns,
    '            </div>',
    '            <div class="blogs-pane" data-anim style="--d:130ms">',
    '              <ol class="writing-list">',
    listItems,
    '              </ol>',
    '            </div>',
    '            ' + endTag
  ].join("\n");

  const nextHtml = html.slice(0, sIdx) + replacement + html.slice(eIdx + endTag.length);
  if (nextHtml !== html) {
    fs.writeFileSync(indexPath, nextHtml, "utf8");
  }
}

syncHomepage();

console.log(JSON.stringify(reports, null, 2));
