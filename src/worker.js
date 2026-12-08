const GAME_ICON = 'https://gamewith.ai/icons/dragon-quest-monsters-the-withered-world.png?v=315b9091';

const ALLOWED_IMG_HOSTS = [
  'https://assets.gamewith.ai/',
  'https://gamewith.ai/',
  'https://img.gamewith.jp/',
  'https://img.game8.jp/',
  'https://assets.game8.jp/',
  'https://img.game8.co/',
  'https://j-img.game8.co/',
];

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function absUrl(raw, base) {
  try {
    return new URL(raw, base).toString();
  } catch {
    return raw || '';
  }
}

function proxyImgUrl(u) {
  return '/img?url=' + encodeURIComponent(u);
}

async function handleImg(url) {
  const imgUrl = (url.searchParams.get('url') || '').trim();
  if (!ALLOWED_IMG_HOSTS.some((h) => imgUrl.startsWith(h))) {
    return new Response('Unsupported image host', { status: 400 });
  }
  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: 'GET' });
  try {
    const hit = await cache.match(cacheKey);
    if (hit) return hit;
  } catch {}

  const ref = imgUrl.includes('game8.co')
    ? 'https://game8.co/'
    : imgUrl.includes('game8')
      ? 'https://game8.jp/'
      : 'https://gamewith.ai/';

  let resp = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      resp = await fetch(imgUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: ref,
        },
        cf: {
          cacheEverything: true,
          cacheTtl: 604800,
        },
      });
      if (resp.ok || (resp.status >= 400 && resp.status < 500 && resp.status !== 429)) {
        break;
      }
    } catch (e) {
      lastErr = e;
    }
  }
  if (!resp || !resp.ok) {
    const code = resp ? resp.status : String(lastErr?.message || 'network');
    return new Response(`Image fetch failed: ${code}`, {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  const headers = new Headers();
  headers.set('Content-Type', resp.headers.get('Content-Type') || 'image/png');
  headers.set('Cache-Control', 'public, max-age=604800');
  const out = new Response(resp.body, { status: 200, headers });
  try {
    await cache.put(cacheKey, out.clone());
  } catch {}
  return out;
}

async function handleMonsterExtra(url) {
  const slug = (url.searchParams.get('slug') || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!slug) {
    return Response.json({ error: 'Missing slug' }, { status: 400 });
  }
  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  try {
    const target = `https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/monsters/${slug}`;
    const res = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'zh-TW,zh;q=0.9',
      },
    });
    const html = await res.text();
    const resistances = [];
    const panelRe = /<div[^>]*class="[^"]*mdr-panel[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
    let pm;
    while ((pm = panelRe.exec(html)) !== null) {
      const block = pm[1];
      const titleM = block.match(/class="[^"]*mdr-panel__title[^"]*"[^>]*>([\s\S]*?)<\/[^>]+>/i);
      const heading = titleM ? titleM[1].replace(/<[^>]+>/g, '').trim() : '弱點與抗性';
      const rows = [];
      const tierRe = /<li[^>]*class="[^"]*mdr-tier[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
      let tm;
      while ((tm = tierRe.exec(block)) !== null) {
        const liHtml = tm[1];
        const lblM = liHtml.match(/class="[^"]*mdr-tier__label[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
        const lbl = lblM ? lblM[1].replace(/<[^>]+>/g, '').trim() : '';
        const rest = lblM ? liHtml.slice(liHtml.indexOf(lblM[0]) + lblM[0].length) : liHtml;
        const chips = [...rest.matchAll(/<span[^>]*>([^<]+)<\/span>/gi)]
          .map((m) => m[1].trim())
          .filter(Boolean);
        if (lbl && chips.length) rows.push([lbl, chips.join('、')]);
      }
      if (rows.length) resistances.push({ heading, rows });
    }
    const out = Response.json(
      { slug, resistances, evalNotes: [] },
      { headers: { 'Cache-Control': 'public, max-age=86400' } }
    );
    await cache.put(cacheKey, out.clone());
    return out;
  } catch (e) {
    return Response.json({ slug, resistances: [], evalNotes: [], error: String(e.message || e) });
  }
}

function renderArticleShell(titleZh, titleOrig, sourceName, sourceUrl, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="zh-Hant" data-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escHtml(titleZh)}｜DQM4 枯木國攻略百科</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Noto+Sans+TC:wght@400;500;600;700&family=Outfit:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root { --bg:#0a0a0a; --surface:#151515; --ink:#efefef; --muted:#9a9a9f; --accent:#b11226; --grid:rgba(239,239,239,0.10); --border:rgba(239,239,239,0.16); }
    [data-theme="light"] { --bg:#f6f5f2; --surface:#ffffff; --ink:#0a0a0a; --muted:#565656; --accent:#b11226; --grid:rgba(10,10,10,0.10); --border:rgba(10,10,10,0.16); }
    * { box-sizing:border-box; }
    body { margin:0; font-family:"Outfit","Noto Sans TC",sans-serif; background:var(--bg); color:var(--ink); line-height:1.7; }
    a { color:var(--accent); text-decoration:none; }
    a:hover { text-decoration:underline; }
    .topbar { position:sticky; top:0; z-index:40; background:var(--bg); border-bottom:1px solid var(--grid); }
    .topbar-inner { max-width:1024px; margin:0 auto; padding:12px 20px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; }
    .btn { display:inline-flex; align-items:center; gap:6px; min-height:38px; padding:6px 14px; border:1px solid var(--border); border-radius:8px; background:var(--bg); color:var(--ink); font-size:13px; font-weight:600; cursor:pointer; }
    .btn:hover { border-color:var(--accent); color:var(--accent); text-decoration:none; }
    .btn-primary { background:var(--accent); border-color:var(--accent); color:#fff; }
    .container { max-width:960px; margin:0 auto; padding:28px 20px 64px; }
    .art-meta { font-family:"DM Mono",monospace; font-size:12px; color:var(--accent); margin-bottom:8px; }
    h1 { font-size:clamp(1.5rem,2.5vw,2rem); line-height:1.25; margin:0 0 8px; }
    .orig-title { font-size:13px; color:var(--muted); margin-bottom:18px; }
    .art-body { border-top:1px solid var(--grid); padding-top:20px; }
    .art-body img { max-width:100%; height:auto; border-radius:8px; border:1px solid var(--grid); }
    .art-body table { width:100%; border-collapse:collapse; margin:14px 0; display:block; overflow-x:auto; }
    .art-body th, .art-body td { border:1px solid var(--grid); padding:10px 12px; text-align:left; font-size:14px; vertical-align:top; }
    .art-body th { background:var(--surface); }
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
        <button id="toggleTheme" class="btn" type="button">淺色模式</button>
        <a class="btn btn-primary" href="${escHtml(sourceUrl)}" target="_blank" rel="noopener">前往 ${escHtml(sourceName)} 原頁 ↗</a>
      </div>
    </div>
  </header>
  <main class="container">
    <div class="art-meta">資料來源：${escHtml(sourceName)} · 無廣告繁體中文閱讀版</div>
    <h1>${escHtml(titleZh)}</h1>
    <div class="orig-title">${escHtml(titleOrig)}</div>
    <article class="art-body">${bodyHtml}</article>
  </main>
  <script>
    const savedTheme = localStorage.getItem('dqm4:theme');
    if (savedTheme === 'light') { document.documentElement.setAttribute('data-theme', 'light'); document.getElementById('toggleTheme').textContent = '深色模式'; }
    document.getElementById('toggleTheme').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('dqm4:theme', next);
      document.getElementById('toggleTheme').textContent = next === 'dark' ? '淺色模式' : '深色模式';
    });
  </script>
</body>
</html>`;
}

async function handleArticle(url) {
  const targetUrl = (url.searchParams.get('url') || '').trim();
  const hintTitle = (url.searchParams.get('title') || '').trim();
  const isG8 = targetUrl.startsWith('https://game8.jp/dqm4');
  const isGw = targetUrl.startsWith('https://gamewith.ai/dragon-quest-monsters-the-withered-world/');
  if (!isG8 && !isGw) {
    return new Response('Only Game8 DQM4 or GameWith DQM4 URLs are supported.', { status: 400 });
  }

  const cache = caches.default;
  const cacheKey = new Request(url.toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const res = await fetch(targetUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Language': isG8 ? 'ja,zh-TW;q=0.8' : 'zh-TW,zh;q=0.9',
    },
  });
  if (!res.ok) {
    return new Response(`Upstream error: ${res.status}`, { status: 502 });
  }
  const rawHtml = await res.text();
  const baseOrigin = isG8 ? 'https://game8.jp' : 'https://gamewith.ai';

  // Extract main article body & rewrite img/a tags cleanly
  const h1Match = rawHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const origTitle = h1Match ? h1Match[1].replace(/<[^>]+>/g, '').trim() : (hintTitle || '攻略');
  let bodyMatch = isG8
    ? rawHtml.match(/<div[^>]*class="[^"]*archive-style-wrapper[^"]*"[^>]*>([\s\S]*?)<\/div>\s*(?:<div[^>]*class="[^"]*a-recommend|$)/i)
    : rawHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i) || rawHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  let bodyHtml = bodyMatch ? bodyMatch[1] : rawHtml;

  bodyHtml = bodyHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, '')
    .replace(/(<img[^>]+)(?:data-src|src)="([^"]+)"([^>]*>)/gi, (_, pre, src, post) => {
      const full = absUrl(src, baseOrigin);
      const proxied = full.startsWith('http') ? proxyImgUrl(full) : src;
      return `${pre}src="${escHtml(proxied)}"${post}`;
    })
    .replace(/<a([^>]+)href="([^"]+)"([^>]*)>/gi, (_, pre, href, post) => {
      const full = absUrl(href, baseOrigin);
      if (full.includes('/zh-hant/monsters/')) {
        const slug = full.split('/zh-hant/monsters/').pop().split('?')[0].replace(/\/$/, '');
        return `<a${pre}href="/?tab=monsters&m=${encodeURIComponent(slug)}"${post}>`;
      }
      if (full.includes('/zh-hant/synthesis/') && !full.includes('/calculator')) {
        const slug = full.split('/zh-hant/synthesis/').pop().split('?')[0].replace(/\/$/, '');
        return `<a${pre}href="/?tab=tree&m=${encodeURIComponent(slug)}"${post}>`;
      }
      if (full.startsWith('https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/articles/') || full.startsWith('https://game8.jp/dqm4')) {
        return `<a${pre}href="/article?url=${encodeURIComponent(full)}"${post}>`;
      }
      if (full.startsWith('http')) {
        return `<a${pre}href="${escHtml(full)}" target="_blank" rel="noopener"${post}>`;
      }
      return `<a${pre}href="${escHtml(href)}"${post}>`;
    });

  const html = renderArticleShell(
    hintTitle || origTitle,
    origTitle,
    isG8 ? 'Game8.jp' : 'GameWith.ai (繁體中文)',
    targetUrl,
    bodyHtml
  );
  const out = new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
  await cache.put(cacheKey, out.clone());
  return out;
}

let cachedGwBuild = null;
let cachedGwBuildAt = 0;

async function getLiveGameWithBuild() {
  const now = Date.now();
  if (cachedGwBuild && now - cachedGwBuildAt < 3600_000) {
    return cachedGwBuild;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch('https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/map', {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'zh-TW,zh;q=0.9',
      },
      cf: { cacheEverything: true, cacheTtl: 3600 },
    });
    clearTimeout(timer);
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/assets\.gamewith\.ai\/dragon-quest-monsters-the-withered-world\/(\d+-\d+)\//);
      if (m && m[1]) {
        cachedGwBuild = m[1];
        cachedGwBuildAt = now;
        return cachedGwBuild;
      }
    }
  } catch {}
  return cachedGwBuild;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === '/favicon.ico') {
      return Response.redirect(new URL(proxyImgUrl(GAME_ICON), url.origin).toString(), 302);
    }
    if (p === '/api/db') {
      const assetReq = new Request(new URL('/cache/dqm4_db.json', url.origin).toString(), request);
      const res = await env.ASSETS.fetch(assetReq);
      let bodyText = await res.text();
      const liveBuild = await getLiveGameWithBuild();
      if (liveBuild) {
        bodyText = bodyText.replace(
          /assets\.gamewith\.ai\/dragon-quest-monsters-the-withered-world\/\d+-\d+\//g,
          `assets.gamewith.ai/dragon-quest-monsters-the-withered-world/${liveBuild}/`
        );
      }
      const headers = new Headers(res.headers);
      headers.set('Content-Type', 'application/json; charset=utf-8');
      headers.set('Cache-Control', 'public, max-age=1800');
      headers.delete('Content-Length');
      return new Response(bodyText, { status: res.status, headers });
    }
    if (p === '/img') {
      return handleImg(url);
    }
    if (p === '/api/monster-extra') {
      return handleMonsterExtra(url);
    }
    if (p === '/article') {
      return handleArticle(url);
    }
    return env.ASSETS.fetch(request);
  },
};
