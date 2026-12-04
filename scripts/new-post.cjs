#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const CATEGORY_MAP = {
  audit: { category: "实证审计", category_en: "Empirical Audit", category_key: "audit" },
  proposal: { category: "方法提案", category_en: "Research Proposal", category_key: "proposal" },
  review: { category: "机制综述", category_en: "Mechanism Review", category_key: "review" }
};

function printHelp() {
  console.log(`Usage: node scripts/new-post.cjs --slug <slug> [options]

Scaffold a new bilingual technical blog post (ZH + EN) and prepend its entry to blogs/posts.json.

Options:
  --slug <slug>           Required. Lowercase URL slug (e.g. my-new-essay)
  --type <genre>          Template genre: audit | proposal | review (default: proposal)
  --title <text>          Chinese post title
  --title-en <text>       English post title
  --summary <text>        Chinese summary shown on index & meta tags
  --summary-en <text>     English summary shown on index & meta tags
  --date <YYYY-MM-DD>     Publication date (default: today)
  -h, --help              Show this help message

Example:
  node scripts/new-post.cjs \\
    --slug closed-loop-latency-audit \\
    --type audit \\
    --title "闭环机器人延迟实证审计" \\
    --title-en "Closed-Loop Latency Audit for Robot-Use Agents"
`);
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      args.help = true;
      continue;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        args[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const val = argv[i + 1];
        if (!val || val.startsWith("--")) {
          throw new Error("Missing value for flag --" + key);
        }
        args[key] = val;
        i += 1;
      }
    } else {
      throw new Error("Unexpected positional argument: " + token);
    }
  }
  return args;
}

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function slugToTitle(slug) {
  return slug
    .split("-")
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error("Error:", err.message);
    process.exit(1);
  }

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const slug = (args.slug || "").trim();
  if (!slug) {
    console.error("Error: --slug is required. Run with --help for usage.");
    process.exit(1);
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    console.error("Error: --slug must be lowercase alphanumeric with hyphens (e.g. my-post-slug).");
    process.exit(1);
  }

  const type = (args.type || "proposal").trim().toLowerCase();
  const cat = CATEGORY_MAP[type];
  if (!cat) {
    console.error(`Error: --type must be one of: ${Object.keys(CATEGORY_MAP).join(", ")} (got "${type}").`);
    process.exit(1);
  }

  const date = (args.date || todayIso()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error(`Error: --date must be YYYY-MM-DD (got "${date}").`);
    process.exit(1);
  }

  const root = path.resolve(__dirname, "..");
  const blogsDir = path.join(root, "blogs");
  const templatesDir = path.join(blogsDir, "_templates");
  const postDir = path.join(blogsDir, slug);
  const postsJsonPath = path.join(blogsDir, "posts.json");

  if (fs.existsSync(postDir)) {
    console.error(`Error: directory already exists: ${postDir}`);
    process.exit(1);
  }

  const zhTplPath = path.join(templatesDir, `${type}.zh.md`);
  const enTplPath = path.join(templatesDir, `${type}.en.md`);
  if (!fs.existsSync(zhTplPath) || !fs.existsSync(enTplPath)) {
    console.error(`Error: template files not found in ${templatesDir}`);
    process.exit(1);
  }

  const posts = fs.existsSync(postsJsonPath)
    ? JSON.parse(fs.readFileSync(postsJsonPath, "utf8"))
    : [];
  if (posts.some(p => p.slug === slug)) {
    console.error(`Error: slug "${slug}" already exists in ${postsJsonPath}`);
    process.exit(1);
  }

  const fallbackTitle = slugToTitle(slug);
  const titleEn = (args["title-en"] || args.title || fallbackTitle).trim();
  const titleZh = (args.title || titleEn).trim();
  const summaryZh = (args.summary || "待补充中文摘要（1–2 句核心发现与边界条件）。").trim();
  const summaryEn = (args["summary-en"] || "Draft English summary (1–2 sentences on the core finding and scope).").trim();

  const zhContent = fs.readFileSync(zhTplPath, "utf8").replace(/\{\{TITLE\}\}/g, titleZh);
  const enContent = fs.readFileSync(enTplPath, "utf8").replace(/\{\{TITLE\}\}/g, titleEn);

  fs.mkdirSync(path.join(postDir, "assets"), { recursive: true });
  fs.writeFileSync(path.join(postDir, "source.md"), zhContent, "utf8");
  fs.writeFileSync(path.join(postDir, "source.en.md"), enContent, "utf8");

  const entry = {
    slug,
    category: cat.category,
    category_en: cat.category_en,
    category_key: cat.category_key,
    title: titleZh,
    title_en: titleEn,
    date,
    published: date,
    updated: date,
    summary: summaryZh,
    summary_en: summaryEn
  };
  posts.unshift(entry);
  fs.writeFileSync(postsJsonPath, JSON.stringify(posts, null, 2) + "\n", "utf8");

  console.log(`Created bilingual post scaffold (${type}):`);
  console.log(`  - blogs/${slug}/source.md`);
  console.log(`  - blogs/${slug}/source.en.md`);
  console.log(`  - blogs/${slug}/assets/`);
  console.log(`  - Updated blogs/posts.json (prepended "${slug}")`);
  console.log("");
  console.log("Next steps:");
  console.log(`  1. Draft blogs/${slug}/source.md and blogs/${slug}/source.en.md`);
  console.log(`  2. Lint:  python3 ~/.gemini/config/skills/technical-blog-writing/scripts/check_blog.py blogs/${slug}/source.md`);
  console.log(`  3. Build: node scripts/build-blogs.cjs`);
}

main();
