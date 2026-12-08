#!/usr/bin/env python3
"""
DQM4 枯木國的碧安卡與芙蘿拉｜繁體中文攻略百科伺服器
- Serves revamped SPA (index.html, styles.css, app.js) at /
- Serves gzipped unified DB at /api/db (from cache/dqm4_db.json)
- Fetches & caches live S/L resistance & extra details at /api/monster-extra?slug=...
- Proxies & disk-caches GameWith / Game8 images at /img?url=...
- Fetches, strips ads, translates (ja -> zh-TW for Game8, clean passthrough for GameWith zh-hant),
  and caches any Game8 / GameWith article at /article?url=...
"""

import gzip
import hashlib
import html as html_lib
import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString

ROOT = Path(__file__).resolve().parent
IS_VERCEL = bool(os.environ.get("VERCEL"))
CACHE_DIR = Path("/tmp/dqm4-cache") if IS_VERCEL else (ROOT / "cache")
PAGES_DIR = CACHE_DIR / "pages"
IMAGES_DIR = CACHE_DIR / "images"
EXTRA_DIR = CACHE_DIR / "extra"
DB_FILE = ROOT / "cache" / "dqm4_db.json"
TR_SEED_FILE = ROOT / "cache" / "translations.json"
TR_CACHE_FILE = CACHE_DIR / "translations.json"

PAGES_DIR.mkdir(parents=True, exist_ok=True)
IMAGES_DIR.mkdir(parents=True, exist_ok=True)
EXTRA_DIR.mkdir(parents=True, exist_ok=True)

GAME_ICON = "https://gamewith.ai/icons/dragon-quest-monsters-the-withered-world.png?v=315b9091"

ALLOWED_IMG_HOSTS = (
    "https://assets.gamewith.ai/",
    "https://gamewith.ai/",
    "https://img.gamewith.jp/",
    "https://img.game8.jp/",
    "https://assets.game8.jp/",
    "https://img.game8.co/",
    "https://j-img.game8.co/",
)

_tr_lock = threading.Lock()
TR_CACHE = {}
for _src in (TR_SEED_FILE, TR_CACHE_FILE):
    if _src.exists():
        try:
            TR_CACHE.update(json.loads(_src.read_text(encoding="utf-8")))
        except Exception:
            pass

_db_bytes_raw = DB_FILE.read_bytes() if DB_FILE.exists() else b"{}"
_db_bytes_gz = gzip.compress(_db_bytes_raw, compresslevel=6)
_hash_lock = threading.Lock()
_last_hash_check = 0.0


def refresh_gw_asset_hash_if_needed():
    """Auto-sync GameWith's CDN build hash if GameWith deploys a new build."""
    global _db_bytes_raw, _db_bytes_gz, _last_hash_check
    now = time.time()
    if now - _last_hash_check < 14400:  # check at most once every 4 hours
        return
    with _hash_lock:
        if time.time() - _last_hash_check < 14400:
            return
        _last_hash_check = time.time()
        try:
            html_txt = fetch_url_html(
                "https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/map",
                accept_lang="zh-TW,zh;q=0.9",
            )
            m = re.search(
                r"https://assets\.gamewith\.ai/dragon-quest-monsters-the-withered-world/([0-9]+-[0-9]+)/",
                html_txt,
            )
            if not m:
                return
            live_hash = m.group(1)
            raw_txt = _db_bytes_raw.decode("utf-8", "ignore")
            cur_m = re.search(
                r"https://assets\.gamewith\.ai/dragon-quest-monsters-the-withered-world/([0-9]+-[0-9]+)/",
                raw_txt,
            )
            if cur_m and cur_m.group(1) != live_hash:
                updated = raw_txt.replace(cur_m.group(1), live_hash)
                _db_bytes_raw = updated.encode("utf-8")
                _db_bytes_gz = gzip.compress(_db_bytes_raw, compresslevel=6)
                if not IS_VERCEL:
                    DB_FILE.write_text(updated, encoding="utf-8")
        except Exception:
            pass


def save_tr_cache():
    with _tr_lock:
        try:
            TR_CACHE_FILE.write_text(
                json.dumps(TR_CACHE, ensure_ascii=False, indent=2), encoding="utf-8"
            )
        except Exception:
            pass


def needs_ja_translation(text: str) -> bool:
    t = text.strip()
    if len(t) < 2:
        return False
    if t.startswith("http://") or t.startswith("https://"):
        return False
    # Translate strings containing Japanese Kana or Japanese kanji phrases not already pure ASCII/digits
    if re.search(r"[\u3040-\u30ff]", t):
        return True
    if re.search(r"[\u4e00-\u9fff]", t) and t not in TR_CACHE:
        return True
    return False


def _translate_chunk(chunk, sl="ja", tl="zh-TW"):
    if not chunk:
        return
    params = [("client", "dict-chrome-ex"), ("sl", sl), ("tl", tl)]
    for s in chunk:
        params.append(("q", s))
    url = "https://clients5.google.com/translate_a/t?" + urllib.parse.urlencode(params)
    for attempt in range(2):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                },
            )
            raw = urllib.request.urlopen(req, timeout=14).read().decode("utf-8", "ignore")
            res = json.loads(raw)
            if isinstance(res, list) and len(res) == len(chunk):
                with _tr_lock:
                    for orig, item in zip(chunk, res):
                        if isinstance(item, list):
                            tr = item[0] if item else orig
                        elif isinstance(item, str):
                            tr = item
                        else:
                            tr = orig
                        tr = html_lib.unescape(str(tr)).strip()
                        if tr:
                            TR_CACHE[orig] = tr
                return
        except Exception:
            if attempt == 0:
                time.sleep(0.25)
    if len(chunk) > 1:
        mid = len(chunk) // 2
        _translate_chunk(chunk[:mid], sl=sl, tl=tl)
        _translate_chunk(chunk[mid:], sl=sl, tl=tl)


def batch_translate_ja(strings):
    unique = []
    seen = set()
    for s in strings:
        t = s.strip()
        if t and t not in seen and needs_ja_translation(t):
            with _tr_lock:
                if t not in TR_CACHE:
                    seen.add(t)
                    unique.append(t)
    if not unique:
        return
    batches = []
    cur = []
    cur_len = 0
    for s in unique:
        est = len(urllib.parse.quote(s)) + 4
        if cur and (len(cur) >= 18 or cur_len + est > 1400):
            batches.append(cur)
            cur = []
            cur_len = 0
        cur.append(s)
        cur_len += est
    if cur:
        batches.append(cur)
    with ThreadPoolExecutor(max_workers=4) as ex:
        list(ex.map(_translate_chunk, batches))
    save_tr_cache()


def fetch_url_html(url: str, accept_lang: str = "zh-TW,zh;q=0.9,ja;q=0.8") -> str:
    last_err = None
    for _ in range(2):
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
                    "Accept-Language": accept_lang,
                },
            )
            return urllib.request.urlopen(req, timeout=22).read().decode("utf-8", "ignore")
        except Exception as e:
            last_err = e
    raise last_err


def proxy_img_url(src: str) -> str:
    return "/img?" + urllib.parse.urlencode({"url": src})


def abs_url(href: str, base: str) -> str:
    if not href:
        return ""
    if href.startswith("http://") or href.startswith("https://"):
        return href
    if href.startswith("//"):
        return "https:" + href
    return urllib.parse.urljoin(base, href)


def render_article_shell(title_zh: str, title_orig: str, source_name: str, source_url: str, body_html: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{html_lib.escape(title_zh)}｜DQM4 枯木國攻略百科</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Noto+Sans+TC:wght@400;500;600;700&family=Outfit:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {{
      --bg: #0a0a0a;
      --surface: #151515;
      --ink: #efefef;
      --muted: #9a9a9f;
      --accent: #b11226;
      --grid: rgba(239, 239, 239, 0.10);
      --border: rgba(239, 239, 239, 0.16);
    }}
    [data-theme="light"] {{
      --bg: #f6f5f2;
      --surface: #ffffff;
      --ink: #0a0a0a;
      --muted: #565656;
      --accent: #b11226;
      --grid: rgba(10, 10, 10, 0.10);
      --border: rgba(10, 10, 10, 0.16);
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      font-family: "Outfit", "Noto Sans TC", -apple-system, BlinkMacSystemFont, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.7;
      font-feature-settings: "tnum" 1;
    }}
    a {{ color: var(--accent); text-decoration: none; }}
    a:hover {{ text-decoration: underline; }}
    .topbar {{
      position: sticky;
      top: 0;
      z-index: 40;
      background: var(--bg);
      border-bottom: 1px solid var(--grid);
    }}
    .topbar-inner {{
      max-width: 1024px;
      margin: 0 auto;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }}
    .btn {{
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 38px;
      padding: 6px 14px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
      color: var(--ink);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 140ms ease, color 140ms ease;
    }}
    .btn:hover {{ border-color: var(--accent); color: var(--accent); text-decoration: none; }}
    .btn-primary {{ background: var(--accent); border-color: var(--accent); color: #fff; }}
    .btn-primary:hover {{ color: #fff; opacity: 0.92; }}
    .progress-track {{ height: 2px; background: var(--grid); width: 100%; }}
    .progress-fill {{ height: 100%; width: 0%; background: var(--accent); }}
    .container {{
      max-width: 960px;
      margin: 0 auto;
      padding: 28px 20px 64px;
    }}
    .art-meta {{
      font-family: "DM Mono", monospace;
      font-size: 12px;
      font-weight: 500;
      color: var(--accent);
      margin-bottom: 8px;
    }}
    h1 {{
      font-size: clamp(1.5rem, 2.5vw, 2rem);
      line-height: 1.25;
      margin: 0 0 8px;
      letter-spacing: -0.02em;
    }}
    .orig-title {{ font-size: 13px; color: var(--muted); margin-bottom: 18px; }}
    .art-toc {{
      display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; margin: 0 0 22px;
      border: 1px solid var(--grid); border-radius: 12px; background: var(--surface);
    }}
    .art-toc-lbl {{ font-family: "DM Mono", monospace; font-size: 11px; color: var(--muted); letter-spacing: 0.06em; }}
    .art-toc-pills {{ display: flex; flex-wrap: wrap; gap: 6px; }}
    .art-toc-pills a {{
      padding: 4px 10px; border: 1px solid var(--border); border-radius: 6px;
      background: var(--bg); color: var(--ink); font-size: 12.5px; font-weight: 600;
    }}
    .art-toc-pills a:hover {{ border-color: var(--accent); color: var(--accent); text-decoration: none; }}
    .art-body {{
      border-top: 1px solid var(--grid);
      padding-top: 20px;
    }}
    .art-body h2 {{
      display: flex; align-items: baseline; gap: 10px;
      font-size: 1.25rem;
      margin: 32px 0 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }}
    .art-h2-idx {{
      font-family: "DM Mono", monospace; font-size: 12px; color: var(--accent);
      background: rgba(177, 18, 38, 0.12); padding: 2px 7px; border-radius: 4px;
    }}
    .art-body h3 {{
      font-size: 1.06rem;
      margin: 22px 0 10px;
      padding-left: 10px;
      border-left: 3px solid var(--accent);
    }}
    .art-table-wrap {{
      width: 100%; overflow-x: auto; margin: 16px 0 22px;
      border: 1px solid var(--grid); border-radius: 12px; background: var(--surface);
    }}
    .art-table-wrap table {{ width: 100%; border-collapse: collapse; margin: 0; display: table; }}
    .art-body th, .art-body td {{
      border-bottom: 1px solid var(--grid);
      border-right: 1px solid var(--grid);
      padding: 11px 14px;
      text-align: left;
      font-size: 14px;
      vertical-align: top;
    }}
    .art-body th:last-child, .art-body td:last-child {{ border-right: 0; }}
    .art-body tr:last-child td {{ border-bottom: 0; }}
    .art-body th {{ background: var(--bg); color: var(--muted); font-size: 12.5px; font-weight: 700; white-space: nowrap; }}
    .art-img-card {{ display: flex; flex-direction: column; gap: 8px; text-decoration: none; }}
    .art-img-card img {{ display: block; width: 100%; max-width: 520px; height: auto; border-radius: 8px; border: 1px solid var(--grid); }}
    .art-img-cap {{ font-size: 13.5px; font-weight: 700; color: var(--accent); }}
    .art-body img {{ max-width: 100%; height: auto; border-radius: 8px; border: 1px solid var(--grid); }}
    .art-body ul, .art-body ol {{ padding-left: 22px; }}
    .art-body li {{ margin: 4px 0; }}
    .ja-orig {{ display: none; font-size: 12px; color: var(--muted); }}
    body.show-orig .ja-orig {{ display: inline; margin-left: 6px; }}
    @media (max-width: 640px) {{
      .topbar-inner {{ padding: 10px 14px; }}
      .container {{ padding: 20px 14px 56px; }}
    }}
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div style="display:flex;gap:8px;align-items:center;">
        <a class="btn" href="/">← 返回攻略百科</a>
        <a class="btn" href="/?tab=guides">攻略目錄</a>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button id="toggleOrig" class="btn" type="button">顯示原文</button>
        <button id="toggleTheme" class="btn" type="button">淺色模式</button>
        <a class="btn btn-primary" href="{html_lib.escape(source_url, quote=True)}" target="_blank" rel="noopener">前往 {html_lib.escape(source_name)} 原頁 ↗</a>
      </div>
    </div>
    <div class="progress-track"><div id="progFill" class="progress-fill"></div></div>
  </header>
  <main class="container">
    <div class="art-meta">資料來源：{html_lib.escape(source_name)} · 無廣告繁體中文閱讀版</div>
    <h1>{html_lib.escape(title_zh)}</h1>
    <div class="orig-title">{html_lib.escape(title_orig)}</div>
    <div id="artTocSlot"></div>
    <article id="artBody" class="art-body">{body_html}</article>
  </main>
  <script>
    const savedTheme = localStorage.getItem('dqm4:theme');
    if (savedTheme === 'light') {{
      document.documentElement.setAttribute('data-theme', 'light');
      document.getElementById('toggleTheme').textContent = '深色模式';
    }}
    document.getElementById('toggleTheme').addEventListener('click', () => {{
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const next = isLight ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('dqm4:theme', next);
      document.getElementById('toggleTheme').textContent = next === 'dark' ? '淺色模式' : '深色模式';
    }});
    document.getElementById('toggleOrig').addEventListener('click', () => {{
      const on = document.body.classList.toggle('show-orig');
      document.getElementById('toggleOrig').textContent = on ? '隱藏原文' : '顯示原文';
    }});
    window.addEventListener('scroll', () => {{
      const h = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      document.getElementById('progFill').style.width = Math.min(100, Math.round((window.scrollY / h) * 100)) + '%';
    }});
    (function() {{
      const root = document.getElementById('artBody');
      if (!root) return;
      root.querySelectorAll('table').forEach((t) => {{
        const w = document.createElement('div'); w.className = 'art-table-wrap';
        t.parentNode.insertBefore(w, t); w.appendChild(t);
      }});
      root.querySelectorAll('td a, th a').forEach((a) => {{
        const img = a.querySelector('img'); const txt = a.textContent.trim();
        if (!img || !txt || /\\/icons\\//.test(img.getAttribute('src') || '')) return;
        a.className = 'art-img-card'; a.textContent = ''; a.appendChild(img);
        const cap = document.createElement('span'); cap.className = 'art-img-cap'; cap.textContent = txt + ' →';
        a.appendChild(cap);
      }});
      const toc = [];
      root.querySelectorAll('h2').forEach((h2, i) => {{
        const lbl = h2.textContent.trim(); if (!lbl) return;
        const id = 'sec-' + i; h2.id = id;
        const n = String(i + 1).padStart(2, '0');
        const b = document.createElement('span'); b.className = 'art-h2-idx'; b.textContent = n;
        h2.prepend(b); toc.push([id, n, lbl]);
      }});
      if (toc.length >= 2) {{
        document.getElementById('artTocSlot').innerHTML = '<nav class="art-toc"><span class="art-toc-lbl">章節導覽</span><div class="art-toc-pills">' +
          toc.map(([id, n, l]) => '<a href="#' + id + '">' + n + ' ' + l + '</a>').join('') + '</div></nav>';
      }}
    }})();
  </script>
</body>
</html>"""


def build_game8_article(target_url: str, hint_title: str = "") -> str:
    raw = fetch_url_html(target_url, accept_lang="ja,zh-TW;q=0.8")
    soup = BeautifulSoup(raw, "html.parser")
    h1_el = soup.select_one("h1")
    orig_title = h1_el.get_text(" ", strip=True) if h1_el else (hint_title or "Game8 攻略")

    wrap = soup.select_one(".archive-style-wrapper") or soup.select_one("article") or soup.body
    if wrap:
        for sel in (
            "script", "style", "iframe", "noscript", ".ad-box", "[class*='ad_']",
            "[id*='ad_']", ".a-recommend", ".p-archiveHeader", ".l-breadcrumb",
            ".a-comment", ".p-comment", "[data-react-class]", "a[href*='/lp/']"
        ):
            for el in wrap.select(sel):
                el.decompose()

        for img in wrap.select("img"):
            src = img.get("data-src") or img.get("src") or ""
            full_src = abs_url(src, "https://game8.jp")
            if full_src.startswith("http"):
                img["src"] = proxy_img_url(full_src)
            for attr in ("data-src", "srcset", "data-srcset"):
                if img.has_attr(attr):
                    del img[attr]

        for a in wrap.select("a"):
            href = a.get("href") or ""
            full = abs_url(href, "https://game8.jp")
            if full.startswith("https://game8.jp/dqm4"):
                t = a.get_text(" ", strip=True)
                a["href"] = "/article?" + urllib.parse.urlencode({"url": full, "title": t})
            elif full.startswith("http"):
                a["href"] = full
                a["target"] = "_blank"
                a["rel"] = "noopener"

    # Collect Japanese text nodes to translate
    texts = [orig_title]
    text_nodes = []
    if wrap:
        for node in wrap.descendants:
            if isinstance(node, NavigableString):
                parent_name = node.parent.name if node.parent else ""
                if parent_name in ("script", "style"):
                    continue
                s = str(node).strip()
                if s and needs_ja_translation(s):
                    texts.append(s)
                    text_nodes.append(node)

    batch_translate_ja(texts)
    title_zh = hint_title or TR_CACHE.get(orig_title, orig_title)

    for node in text_nodes:
        s = str(node).strip()
        tr = TR_CACHE.get(s)
        if tr and tr != s:
            for old, new in (
                ("最強政黨", "最強隊伍"),
                ("政黨", "隊伍"),
                ("具屍體", "隻"),
                ("老闆", "頭目"),
                ("童子軍", "馴服"),
                ("偵察", "馴服"),
            ):
                tr = tr.replace(old, new)
            node.replace_with(str(node).replace(s, tr, 1))

    body_html = wrap.decode_contents() if wrap else "<p>無法解析文章內容。</p>"
    return render_article_shell(title_zh, orig_title, "Game8.jp", target_url, body_html)


def build_gamewith_article(target_url: str, hint_title: str = "") -> str:
    raw = fetch_url_html(target_url, accept_lang="zh-TW,zh;q=0.9")
    soup = BeautifulSoup(raw, "html.parser")
    h1_el = soup.select_one("h1")
    title = h1_el.get_text(" ", strip=True) if h1_el else (hint_title or "GameWith 攻略")
    main_el = soup.select_one("article") or soup.select_one("main") or soup.body
    if main_el:
        for sel in ("script", "style", "iframe", "noscript", "nav", "aside", "[data-ad]", "[class*='ad-']"):
            for el in main_el.select(sel):
                el.decompose()
        if h1_el and h1_el in main_el.descendants:
            h1_el.decompose()
        for img in main_el.select("img"):
            src = img.get("src") or ""
            full_src = abs_url(src, "https://gamewith.ai")
            if full_src.startswith("http"):
                img["src"] = proxy_img_url(full_src)
        for a in main_el.select("a"):
            href = a.get("href") or ""
            full = abs_url(href, "https://gamewith.ai")
            if "/zh-hant/monsters/" in full:
                slug = full.split("/zh-hant/monsters/")[-1].split("?")[0].strip("/")
                a["href"] = f"/?tab=monsters&m={urllib.parse.quote(slug)}"
            elif "/zh-hant/synthesis/" in full and "/calculator" not in full:
                slug = full.split("/zh-hant/synthesis/")[-1].split("?")[0].strip("/")
                a["href"] = f"/?tab=tree&m={urllib.parse.quote(slug)}"
            elif full.startswith("https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/articles/"):
                a["href"] = "/article?" + urllib.parse.urlencode({"url": full, "title": a.get_text(" ", strip=True)})
            elif full.startswith("http"):
                a["href"] = full
                a["target"] = "_blank"
                a["rel"] = "noopener"
    body_html = main_el.decode_contents() if main_el else "<p>無法解析文章內容。</p>"
    return render_article_shell(title, target_url, "GameWith.ai (繁體中文)", target_url, body_html)


def fetch_monster_extra(slug: str) -> dict:
    clean_slug = re.sub(r"[^a-zA-Z0-9_-]", "", slug)
    cache_file = EXTRA_DIR / f"{clean_slug}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))

    url = f"https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/monsters/{clean_slug}"
    html_text = fetch_url_html(url)
    soup = BeautifulSoup(html_text, "html.parser")
    # Extract RSC chunks for resistance & evaluation details
    chunks = []
    for s in soup.find_all("script"):
        t = s.string or ""
        if "__next_f.push" in t:
            m = re.search(r'self\.__next_f\.push\(\[\d+,(".*")\]\)\s*;?\s*$', t, re.S)
            if m:
                try:
                    chunks.append(json.loads(m.group(1)))
                except Exception:
                    pass
    rsc = "".join(chunks)

    # Parse S/L resistance panels (.mdr-panel) cleanly
    resistances = []
    for panel in soup.select(".mdr-panel"):
        title_el = panel.select_one(".mdr-panel__title")
        heading = title_el.get_text(" ", strip=True) if title_el else "弱點與抗性"
        rows = []
        for li in panel.select(".mdr-tier"):
            lbl_el = li.select_one(".mdr-tier__label")
            lbl = lbl_el.get_text(" ", strip=True) if lbl_el else ""
            # Element/ailment chips are inside the sibling span after .mdr-tier__label
            chips = [
                sp.get_text(" ", strip=True)
                for sp in li.select(":scope > span:not(.mdr-tier__label) > span")
                if sp.get_text(" ", strip=True)
            ]
            if lbl and chips:
                rows.append([lbl, "、".join(chips)])
        if rows:
            resistances.append({"heading": heading, "rows": rows})

    eval_notes = []
    for h in soup.select("h2, h3"):
        ht = h.get_text(" ", strip=True)
        if "評價" in ht or "推薦技能" in ht:
            ul = h.find_next("ul")
            if ul:
                eval_notes.append(
                    {
                        "heading": ht,
                        "items": [li.get_text(" ", strip=True) for li in ul.select("li")[:12]],
                    }
                )

    out = {"slug": clean_slug, "resistances": resistances[:4], "evalNotes": eval_notes[:4], "hasData": bool(resistances or eval_notes)}
    cache_file.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    return out


class DQM4Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        route_hint = (qs.get("__route") or [""])[0]
        req_path = parsed.path

        if route_hint == "article":
            req_path = "/article"
        elif route_hint == "img":
            req_path = "/img"
        elif route_hint == "db":
            req_path = "/api/db"
        elif route_hint == "monster-extra":
            req_path = "/api/monster-extra"
        elif route_hint == "favicon":
            req_path = "/favicon.ico"

        if req_path == "/favicon.ico":
            self.send_response(302)
            self.send_header("Location", proxy_img_url(GAME_ICON))
            self.end_headers()
            return

        if req_path == "/api/db":
            refresh_gw_asset_hash_if_needed()
            ae = self.headers.get("Accept-Encoding", "")
            use_gz = "gzip" in ae
            payload = _db_bytes_gz if use_gz else _db_bytes_raw
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            if use_gz:
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Cache-Control", "public, max-age=3600")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        if req_path == "/api/monster-extra":
            slug = (qs.get("slug") or [""])[0].strip()
            if not slug:
                self.send_error(400, "Missing slug")
                return
            try:
                data = fetch_monster_extra(slug)
                raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Cache-Control", "public, max-age=86400")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                raw = json.dumps({"slug": slug, "resistances": [], "evalNotes": [], "error": str(e)}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            return

        if req_path == "/img":
            img_url = (qs.get("url") or [""])[0].strip()
            if not img_url.startswith(ALLOWED_IMG_HOSTS):
                self.send_error(400, "Unsupported image host")
                return
            key = hashlib.md5(img_url.encode("utf-8")).hexdigest()
            data_file = IMAGES_DIR / f"{key}.bin"
            meta_file = IMAGES_DIR / f"{key}.ct"
            try:
                if data_file.exists() and meta_file.exists():
                    blob = data_file.read_bytes()
                    ctype = meta_file.read_text(encoding="utf-8").strip()
                else:
                    ref = "https://game8.jp/" if "game8" in img_url else "https://gamewith.ai/"
                    req = urllib.request.Request(
                        img_url,
                        headers={
                            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                            "Referer": ref,
                        },
                    )
                    resp = urllib.request.urlopen(req, timeout=12)
                    ctype = resp.headers.get("Content-Type", "image/png").split(";")[0]
                    blob = resp.read()
                    data_file.write_bytes(blob)
                    meta_file.write_text(ctype, encoding="utf-8")
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Cache-Control", "public, max-age=604800")
                self.send_header("Content-Length", str(len(blob)))
                self.end_headers()
                self.wfile.write(blob)
            except Exception as e:
                self.send_error(502, f"Image fetch failed: {e}")
            return

        if req_path == "/article":
            target_url = (qs.get("url") or [""])[0].strip()
            hint_title = (qs.get("title") or [""])[0].strip()
            refresh = (qs.get("refresh") or ["0"])[0] == "1"
            is_g8 = target_url.startswith("https://game8.jp/dqm4")
            is_gw = target_url.startswith("https://gamewith.ai/dragon-quest-monsters-the-withered-world/")
            if not (is_g8 or is_gw):
                self.send_error(400, "Only Game8 DQM4 or GameWith DQM4 URLs are supported.")
                return
            key = hashlib.md5(target_url.encode("utf-8")).hexdigest()
            cache_file = PAGES_DIR / f"{key}.html"
            try:
                if cache_file.exists() and not refresh:
                    body = cache_file.read_text(encoding="utf-8")
                else:
                    body = build_game8_article(target_url, hint_title) if is_g8 else build_gamewith_article(target_url, hint_title)
                    cache_file.write_text(body, encoding="utf-8")
                raw = body.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "public, s-maxage=86400")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                err_html = f"""<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8"><title>載入失敗</title></head>
                <body style="font-family:sans-serif;max-width:680px;margin:48px auto;padding:0 20px;">
                <h2>暫時無法載入此攻略頁面</h2>
                <p>錯誤訊息：{html_lib.escape(str(e))}</p>
                <p><a href="/">← 返回攻略首頁</a> &nbsp;|&nbsp; <a href="{html_lib.escape(target_url, quote=True)}" target="_blank" rel="noopener">直接開啟來源網頁 ↗</a></p>
                </body></html>""".encode("utf-8")
                self.send_response(502)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(err_html)))
                self.end_headers()
                self.wfile.write(err_html)
            return

        return super().do_GET()


def main():
    port = int(os.environ.get("PORT", "8766"))
    default_host = "0.0.0.0" if os.environ.get("K_SERVICE") else "127.0.0.1"
    host = os.environ.get("HOST", default_host)
    server = ThreadingHTTPServer((host, port), DQM4Handler)
    print(f"DQM4 Withered World Traditional Chinese Wiki Server running at http://{host}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
