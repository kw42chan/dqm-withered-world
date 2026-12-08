(() => {
  'use strict';

  const RANK_ORDER = { G: 1, F: 2, E: 3, D: 4, C: 5, B: 6, A: 7, S: 8, X: 9 };
  const HD_MAPS = new Set(['witherwood', 'soleil-sands']);
  // Single-layer GameWith maps that directly correspond 1:1 with Game8.co 728x728 maps
  const GW_TO_G8_AREA = {
    'witherwood': 'Witherwood',
    'the-spelunk': 'The Spelunk',
    'shrine-of-serenity-b1': 'Shrine of Serenity',
    'soleil-sands': "Pays de l'Oseille - Soleil Sands",
    'tourbillon-seabed': "Pays de l'Oseille - Tourbillon Seabed",
    'taiboku': 'Taiboku',
    'morkenheim': 'Morkenheim',
    'lushland': 'Lushland',
  };
  const STAT_NAMES = ['HP', 'MP', '攻擊力', '守備力', '速度', '智力'];
  const STAT_KEY_ZH = { hp: '最大 HP', mp: '最大 MP', atk: '攻擊力', def: '守備力', agi: '速度', wis: '智力' };
  const COND_ZH = { 1: '白天', 2: '夜晚', 3: '白天/夜晚', 4: '僅限草叢' };

  function renderLearnRow(entry) {
    const [sp, kind, refId, val] = entry;
    if (kind === 'a') {
      const ab = state.abilityById.get(refId);
      return `<tr><td>${sp}</td><td><strong>${esc(ab ? ab.name : refId)}</strong></td><td>${esc(ab ? ab.effect : '')}</td></tr>`;
    }
    if (kind === 't') {
      const tr = state.traitById.get(refId);
      return `<tr><td>${sp}</td><td><strong>特性：${esc(tr ? tr.name : refId)}</strong></td><td>${esc(tr ? tr.effect : '')}</td></tr>`;
    }
    if (kind === 's') {
      const lbl = STAT_KEY_ZH[refId] || refId;
      return `<tr><td>${sp}</td><td><strong>${esc(lbl)} +${esc(val)}</strong></td><td>被動能力提升</td></tr>`;
    }
    return '';
  }

  const state = {
    db: null,
    monById: new Map(),
    monBySlug: new Map(),
    talentById: new Map(),
    talentBySlug: new Map(),
    abilityById: new Map(),
    traitById: new Map(),
    tierById: new Map(),
    statRanks: new Map(),
    monsterPinsById: new Map(),
    mapById: new Map(),
    owned: new Set(loadJson('dqm4:owned', [])),
    wishlist: loadJson('dqm4:wishlist', []),
    mapFound: new Set(loadJson('dqm4:mapFound', [])),
    activeTab: 'home',
    // Tree state
    treeTargetId: 1,
    treeDepthMode: 'scout', // '2' | 'scout' | 'all'
    treeExpandOverrides: new Map(),
    treeRecipeChoice: new Map(),
    treeHighlightId: null,
    bpZoom: 1,
    // Calc state
    calcP1: { type: 'monster', value: 29 },
    calcP2: { type: 'monster', value: 30 },
    // Monsters tab state
    monView: 'acq',
    monPage: 1,
    monFamilies: new Set(),
    monRanks: new Set(),
    monAcq: 'all',
    monArea: '',
    monOwnedFilter: 'all',
    monSort: 'id',
    monQuery: '',
    monIncludeLargeTraits: true,
    // Tiers tab
    tierSub: 'story',
    metaRole: 'all',
    metaEl: 'all',
    metaSize: 'all',
    statMetric: 'total',
    statRankCap: 'X',
    statSize: 'S',
    statBuffs: { family: false, sparkle: false, boost4: false, acc110: false, inBattle: false },
    // Codex tab
    codexKind: 'talents',
    codexCat: 'all',
    codexEl: 'all',
    codexQuery: '',
    codexPage: 1,
    codexSelectedKey: null,
    // Map tab
    mapMode: 'area', // 'area' | 'monster' | 'game8'
    mapBgSource: 'game8', // 'game8' | 'gamewith' | 'hd'
    leafletMap: null,
    mapLayers: { base: null, pins: null, labels: null, tiles: null, hiTiles: null, hd: null },
    currentMapId: null,
    hiddenMapTypes: new Set(),
    mapHideFound: false,
    mapSelectedMonsterId: 1,
    // Game8 Map Mode 3
    g8LeafletMap: null,
    g8Layers: { img: null, pins: null },
    g8AreaId: 'g8_0',
    g8HiddenClasses: new Set(),
    // Guides tab
    guideSrc: 'all', // 'all' | 'gamewith' | 'game8' | 'saved'
    guideCat: 'all',
    guideQuery: '',
    guidePage: 1,
    savedGuides: new Set(loadJson('dqm4:savedGuides', [])),
    recentGuides: loadJson('dqm4:recentGuides', []),
    guidesIndex: null,
    guideReaderHistory: [],
    guideReaderCurrent: null,
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function imgProxy(url) {
    if (!url) return '';
    // Load GameWith CDN assets directly over HTTP/2 (avoids Python proxy bottleneck)
    if (url.startsWith('https://assets.gamewith.ai/') || url.startsWith('https://gamewith.ai/')) {
      return url;
    }
    return '/img?url=' + encodeURIComponent(url);
  }

  function articleUrl(url, title) {
    return '/article?url=' + encodeURIComponent(url) + '&title=' + encodeURIComponent(title || '');
  }

  function toggleOwned(id) {
    if (state.owned.has(id)) state.owned.delete(id);
    else state.owned.add(id);
    saveJson('dqm4:owned', [...state.owned]);
    updateOwnedBadge();
  }

  function updateOwnedBadge() {
    const el = document.getElementById('ownedCountBadge');
    if (el) el.textContent = String(state.owned.size);
  }

  function toggleWishlist(id) {
    const idx = state.wishlist.indexOf(id);
    if (idx >= 0) state.wishlist.splice(idx, 1);
    else state.wishlist.unshift(id);
    if (state.wishlist.length > 16) state.wishlist.length = 16;
    saveJson('dqm4:wishlist', state.wishlist);
    renderWishlistStrip();
  }

  // ---- Bootstrap ----
  async function init() {
    applySavedPrefs();
    bindChromeEvents();
    try {
      const res = await fetch('/api/db', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const db = await res.json();
      state.db = db;
      indexDatabase(db);
      document.getElementById('loadingBanner').hidden = true;
      populateStaticControls();
      handleInitialUrl();
      renderActiveTab();
    } catch (err) {
      document.getElementById('loadingBanner').textContent = '資料庫載入失敗：' + err.message;
    }
  }

  function indexDatabase(db) {
    db.monsters.forEach((m) => {
      state.monById.set(m.id, m);
      state.monBySlug.set(m.slug, m);
    });
    db.talents.forEach((t) => {
      state.talentById.set(t.id, t);
      state.talentBySlug.set(t.slug, t);
    });
    db.abilities.forEach((a) => state.abilityById.set(a.id, a));
    db.traits.forEach((tr) => state.traitById.set(tr.id, tr));
    db.tierList.items.forEach((ti) => state.tierById.set(ti.id, ti));

    const ranked = db.monsters.filter((m) => m.stats && m.stats.length === 6);
    const byTotal = [...ranked].sort((a, b) => b.total - a.total);
    byTotal.forEach((m, i) => state.statRanks.set(m.id, { totalRank: i + 1, outOf: ranked.length }));

    db.mapData.maps.forEach((mp) => state.mapById.set(mp.id, mp));
    db.mapData.pins.forEach((p) => {
      if (!p.monster) return;
      if (!state.monsterPinsById.has(p.monster)) state.monsterPinsById.set(p.monster, []);
      state.monsterPinsById.get(p.monster).push(p);
    });
  }

  function applySavedPrefs() {
    const saved = localStorage.getItem('dqm4:theme');
    if (saved === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.getElementById('toggleTheme').textContent = '淺色模式';
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
      document.getElementById('toggleTheme').textContent = '深色模式';
    }
    if (localStorage.getItem('dqm4:bilingual') === '1') {
      document.body.classList.add('show-bilingual');
      document.getElementById('toggleBilingual').classList.add('active');
    }
    updateOwnedBadge();
  }

  function handleInitialUrl() {
    const p = new URLSearchParams(window.location.search);
    const tab = p.get('tab');
    const m = p.get('m');
    const sub = p.get('sub');
    if (m) {
      const found = state.monBySlug.get(m) || state.monById.get(Number(m));
      if (found) state.treeTargetId = found.id;
    }
    if (tab && document.getElementById('tab-' + tab)) {
      switchTab(tab, false);
      if (tab === 'tree' && sub === 'calc') switchTreeMode('calc');
      if (tab === 'monsters' && m) {
        const found = state.monBySlug.get(m) || state.monById.get(Number(m));
        if (found) openMonsterModal(found.id);
      }
    }
  }

  function switchTab(tab, pushHistory = true) {
    state.activeTab = tab;
    document.querySelectorAll('#mainTabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === 'tab-' + tab);
    });
    if (pushHistory) {
      const u = new URL(window.location.href);
      u.searchParams.set('tab', tab);
      history.replaceState(null, '', u.toString());
    }
    renderActiveTab();
  }

  function renderActiveTab() {
    if (!state.db) return;
    if (state.activeTab === 'home') renderHome();
    else if (state.activeTab === 'tree') renderTreeTab();
    else if (state.activeTab === 'monsters') renderMonstersTab();
    else if (state.activeTab === 'tiers') renderTiersTab();
    else if (state.activeTab === 'codex') renderCodexTab();
    else if (state.activeTab === 'map') renderMapTab();
    else if (state.activeTab === 'guides') renderGuidesTab();
  }

  // ---- Chrome & Global Search ----
  function bindChromeEvents() {
    document.getElementById('mainTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (btn) switchTab(btn.dataset.tab);
    });

    document.addEventListener('click', (e) => {
      const goBtn = e.target.closest('[data-go-tab]');
      if (goBtn) {
        const t = goBtn.dataset.goTab;
        const sub = goBtn.dataset.sub;
        switchTab(t);
        if (t === 'tree' && sub) switchTreeMode(sub);
        if (t === 'tiers' && sub) switchTierSub(sub);
        return;
      }
      if (!e.target.closest('#globalSearchWrap')) {
        document.getElementById('globalSearchMenu').hidden = true;
      }
      if (!e.target.closest('.picker-wrap')) {
        document.querySelectorAll('.picker-wrap .search-dropdown').forEach((d) => (d.hidden = true));
      }
      if (!e.target.closest('#treeMonsterPicker')) {
        closeTreePicker();
      }
      if (!e.target.closest('#codexPicker')) {
        closeCodexPicker();
      }
      if (!e.target.closest('#mapMonPicker')) {
        closeMapMonPicker();
      }
    });

    document.getElementById('toggleTheme').addEventListener('click', () => {
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      const next = isLight ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('dqm4:theme', next);
      document.getElementById('toggleTheme').textContent = next === 'dark' ? '淺色模式' : '深色模式';
    });

    // Dealt cursor-spotlight moment on Pickup grid (fine pointer only)
    const pickupGrid = document.querySelector('.pickup-grid');
    if (pickupGrid && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      pickupGrid.addEventListener('pointermove', (ev) => {
        const card = ev.target.closest('.pickup-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', (ev.clientX - rect.left) + 'px');
        card.style.setProperty('--my', (ev.clientY - rect.top) + 'px');
      });
    }

    document.getElementById('toggleBilingual').addEventListener('click', (e) => {
      const on = document.body.classList.toggle('show-bilingual');
      e.currentTarget.classList.toggle('active', on);
      localStorage.setItem('dqm4:bilingual', on ? '1' : '0');
    });

    document.getElementById('openOwnedBtn').addEventListener('click', openOwnedModal);
    document.getElementById('closeOwnedModal').addEventListener('click', () => {
      document.getElementById('ownedModal').hidden = true;
    });
    document.getElementById('closeMonsterModal').addEventListener('click', () => {
      document.getElementById('monsterModal').hidden = true;
    });
    document.getElementById('monsterModal').addEventListener('click', (e) => {
      if (e.target.id === 'monsterModal') e.currentTarget.hidden = true;
    });
    document.getElementById('ownedModal').addEventListener('click', (e) => {
      if (e.target.id === 'ownedModal') e.currentTarget.hidden = true;
    });
    document.getElementById('closeCodexModal').addEventListener('click', () => {
      document.getElementById('codexModal').hidden = true;
    });
    document.getElementById('codexModal').addEventListener('click', (e) => {
      if (e.target.id === 'codexModal') e.currentTarget.hidden = true;
    });
    document.getElementById('closeGuideReaderModal').addEventListener('click', () => {
      document.getElementById('guideReaderModal').hidden = true;
    });
    document.getElementById('guideReaderModal').addEventListener('click', (e) => {
      if (e.target.id === 'guideReaderModal') e.currentTarget.hidden = true;
    });
    document.getElementById('guideReaderBackBtn').addEventListener('click', () => {
      if (state.guideReaderHistory.length > 1) {
        state.guideReaderHistory.pop();
        const prev = state.guideReaderHistory[state.guideReaderHistory.length - 1];
        openGuideReader(prev, false);
      }
    });
    document.getElementById('guideReaderOrigBtn').addEventListener('click', (e) => {
      const body = document.getElementById('guideReaderBody');
      const on = body.classList.toggle('show-orig');
      e.currentTarget.classList.toggle('active', on);
      e.currentTarget.textContent = on ? '隱藏原文' : '顯示原文';
    });
    document.getElementById('guideReaderStarBtn').addEventListener('click', () => {
      if (!state.guideReaderCurrent) return;
      toggleSavedGuide(state.guideReaderCurrent.url);
      syncGuideReaderStarBtn();
    });
    document.getElementById('guideReaderBody').addEventListener('scroll', (e) => {
      const el = e.currentTarget;
      const fill = document.getElementById('guideReaderProgress');
      if (fill) {
        const max = Math.max(1, el.scrollHeight - el.clientHeight);
        fill.style.width = Math.min(100, Math.round((el.scrollTop / max) * 100)) + '%';
      }
      updateGuideTocActive(el);
    });
    // Intercept /article links anywhere on the site (and inside #guideReaderBody) in one delegated handler
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="/article?"]');
      if (!a || a.id === 'guideReaderExtLink' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      const inReader = Boolean(a.closest('#guideReaderBody'));
      try {
        const u = new URL(a.getAttribute('href'), window.location.origin);
        const targetUrl = u.searchParams.get('url');
        const targetTitle = u.searchParams.get('title') || a.textContent.trim();
        if (targetUrl) {
          if (!inReader) state.guideReaderHistory = [];
          openGuideReader({ url: targetUrl, title: targetTitle, sourceLabel: targetUrl.includes('game8') ? 'Game8 翻譯' : 'GameWith 繁中' }, true);
        }
      } catch {}
    });
    document.getElementById('mapLightbox').addEventListener('click', (e) => {
      if (e.target.closest('[data-jump-map]')) return;
      e.currentTarget.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('monsterModal').hidden = true;
        document.getElementById('ownedModal').hidden = true;
        document.getElementById('codexModal').hidden = true;
        document.getElementById('guideReaderModal').hidden = true;
        document.getElementById('mapLightbox').hidden = true;
        document.getElementById('globalSearchMenu').hidden = true;
        closeCodexPicker();
        closeMapMonPicker();
      }
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        e.preventDefault();
        document.getElementById('globalSearchInput').focus();
      }
    });

    const gInput = document.getElementById('globalSearchInput');
    gInput.addEventListener('input', () => renderGlobalSearch(gInput.value));
    gInput.addEventListener('focus', () => { if (gInput.value.trim()) renderGlobalSearch(gInput.value); });
  }

  function renderGlobalSearch(raw) {
    const menu = document.getElementById('globalSearchMenu');
    const q = raw.trim().toLowerCase();
    if (!q || !state.db) {
      menu.hidden = true;
      return;
    }

    const mHits = state.db.monsters
      .filter((m) => m.name.toLowerCase().includes(q) || m.en.toLowerCase().includes(q) || String(m.dex || '').includes(q) || m.slug.includes(q))
      .slice(0, 10);
    const tHits = state.db.talents.filter((t) => t.name.toLowerCase().includes(q)).slice(0, 4);
    const aHits = state.db.abilities.filter((a) => a.name.toLowerCase().includes(q) || a.effect.toLowerCase().includes(q)).slice(0, 4);
    const trHits = state.db.traits.filter((tr) => tr.name.toLowerCase().includes(q) || tr.effect.toLowerCase().includes(q)).slice(0, 4);
    const gHits = state.db.guides.gamewith.filter((g) => g.title.toLowerCase().includes(q)).slice(0, 4);

    let html = '';
    if (mHits.length) {
      html += `<div class="sd-group-title">怪物（${mHits.length} 筆匹配）</div>`;
      html += mHits.map((m) => `
        <div class="sd-row" data-sd-mon="${m.id}">
          <div class="sd-left">
            <img src="${esc(imgProxy(m.icon))}" alt="">
            <div>
              <div class="sd-title">${esc(m.name)} <span class="bilingual-sub">${esc(m.en)}</span></div>
              <div class="sd-meta">${esc(m.rank)}級 · ${esc(m.familyZh)}${m.dex ? ' · No.' + m.dex : ''}</div>
            </div>
          </div>
          <div class="sd-actions">
            <button class="btn btn-xs btn-primary" type="button" data-go-tree="${m.id}">配種樹</button>
            <button class="btn btn-xs" type="button" data-go-detail="${m.id}">詳情</button>
          </div>
        </div>`).join('');
    }
    if (tHits.length || aHits.length || trHits.length) {
      html += `<div class="sd-group-title">技能樹 / 特技 / 特性</div>`;
      tHits.forEach((t) => {
        html += `<div class="sd-row" data-go-codex="talents:${t.id}"><div class="sd-left"><div><div class="sd-title">技能樹：${esc(t.name)}</div></div></div><span class="sd-meta">查看 →</span></div>`;
      });
      aHits.forEach((a) => {
        html += `<div class="sd-row" data-go-codex="abilities:${a.id}"><div class="sd-left"><div><div class="sd-title">特技：${esc(a.name)}</div><div class="sd-meta">${esc(a.effect)}</div></div></div><span class="sd-meta">查看 →</span></div>`;
      });
      trHits.forEach((tr) => {
        html += `<div class="sd-row" data-go-codex="traits:${tr.id}"><div class="sd-left"><div><div class="sd-title">特性：${esc(tr.name)}</div><div class="sd-meta">${esc(tr.effect)}</div></div></div><span class="sd-meta">查看 →</span></div>`;
      });
    }
    if (gHits.length) {
      html += `<div class="sd-group-title">攻略指南</div>`;
      gHits.forEach((g) => {
        html += `<a class="sd-row" href="${esc(articleUrl(g.url, g.title))}"><div class="sd-left"><div><div class="sd-title">${esc(g.title)}</div></div></div><span class="sd-meta">閱讀 ↗</span></a>`;
      });
    }
    if (!html) html = `<div class="sd-row"><span class="sd-meta">找不到符合「${esc(raw)}」的項目</span></div>`;

    menu.innerHTML = html;
    menu.hidden = false;

    menu.querySelectorAll('[data-go-tree]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        menu.hidden = true;
        openBreedingTree(Number(b.dataset.goTree));
      });
    });
    menu.querySelectorAll('[data-go-detail]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        menu.hidden = true;
        openMonsterModal(Number(b.dataset.goDetail));
      });
    });
    menu.querySelectorAll('[data-sd-mon]').forEach((row) => {
      row.addEventListener('click', () => {
        menu.hidden = true;
        openMonsterModal(Number(row.dataset.sdMon));
      });
    });
    menu.querySelectorAll('[data-go-codex]').forEach((row) => {
      row.addEventListener('click', () => {
        const [kind, key] = row.dataset.goCodex.split(':');
        menu.hidden = true;
        state.codexKind = kind;
        state.codexCat = 'all';
        state.codexEl = 'all';
        state.codexPage = 1;
        const parsedKey = (kind === 'talents' || kind === 'traits') ? Number(key) : key;
        switchTab('codex');
        openCodexModal(kind, parsedKey);
      });
    });
  }

  function populateStaticControls() {
    const db = state.db;
    // Monster family chips
    const famWrap = document.getElementById('monFamilyChips');
    famWrap.innerHTML = db.taxonomy.families
      .map((f) => `<button class="chip-btn" data-fam="${esc(f.key)}" type="button"><img src="${esc(imgProxy(f.icon))}" alt="">${esc(f.label)}</button>`)
      .join('');

    // Rank chips
    const rankWrap = document.getElementById('monRankChips');
    rankWrap.innerHTML = db.taxonomy.ranks
      .map((r) => `<button class="chip-btn" data-rank="${esc(r)}" type="button">${esc(r)}級</button>`)
      .join('');

    // Area select
    const areaSel = document.getElementById('monAreaSelect');
    areaSel.innerHTML = '<option value="">全部地區</option>' + db.taxonomy.regions
      .map((reg) => `<optgroup label="${esc(reg.n)}">${reg.areas.map((a) => `<option value="${esc(a.id)}">${esc(a.n)}</option>`).join('')}</optgroup>`)
      .join('');

    // Map selects
    const mapSel = document.getElementById('mapAreaSelect');
    mapSel.innerHTML = db.mapData.maps
      .map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${m.count})</option>`)
      .join('');
    state.currentMapId = db.mapData.maps[0]?.id || 'witherwood';

    const g8Sel = document.getElementById('g8MapAreaSelect');
    if (g8Sel && db.game8Map) {
      g8Sel.innerHTML = db.game8Map.areas
        .map((a) => `<option value="${esc(a.id)}">${esc(a.name)} (${a.count})</option>`)
        .join('');
      state.g8AreaId = db.game8Map.areas[0]?.id || 'g8_0';
    }

    bindTabEvents();
  }

  function bindTabEvents() {
    // Breeding tree mode switch
    document.querySelectorAll('[data-tree-mode]').forEach((b) => {
      b.addEventListener('click', () => switchTreeMode(b.dataset.treeMode));
    });

    // Breeding tree dropdown picker
    const pickerTrigger = document.getElementById('treePickerTrigger');
    const pickerMenu = document.getElementById('treePickerMenu');
    const treeInput = document.getElementById('treeMonsterSearch');
    pickerTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = pickerMenu.hidden;
      if (opening) openTreePicker();
      else closeTreePicker();
    });
    treeInput.addEventListener('input', () => renderTreePickerList(treeInput.value));
    treeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = document.querySelector('#treeMonsterResults .picker-item');
        if (first) {
          openBreedingTree(Number(first.dataset.pickM));
          closeTreePicker();
        }
      }
    });

    document.getElementById('treeExpand2Btn').addEventListener('click', () => {
      state.treeDepthMode = '2';
      state.treeExpandOverrides.clear();
      renderBlueprintTree();
    });
    document.getElementById('treeExpandScoutBtn').addEventListener('click', () => {
      state.treeDepthMode = 'scout';
      state.treeExpandOverrides.clear();
      renderBlueprintTree();
    });
    document.getElementById('treeExpandAllBtn').addEventListener('click', () => {
      state.treeDepthMode = 'all';
      state.treeExpandOverrides.clear();
      renderBlueprintTree();
    });
    document.getElementById('treeCollapseAllBtn').addEventListener('click', () => {
      state.treeDepthMode = '0';
      state.treeExpandOverrides.clear();
      renderBlueprintTree();
    });
    document.getElementById('treeShareBtn').addEventListener('click', (e) => {
      const m = state.monById.get(state.treeTargetId);
      const u = new URL(window.location.href);
      u.searchParams.set('tab', 'tree');
      if (m) u.searchParams.set('m', m.slug);
      navigator.clipboard?.writeText(u.toString());
      e.currentTarget.textContent = '已複製連結 ✓';
      setTimeout(() => { e.target.textContent = '複製路線連結'; }, 1500);
    });

    // Calc inputs
    const p1In = document.getElementById('calcP1Input');
    const p1Menu = document.getElementById('calcP1Menu');
    const p2In = document.getElementById('calcP2Input');
    const p2Menu = document.getElementById('calcP2Menu');
    p1In.addEventListener('input', () => showCalcDropdown(p1In.value, p1Menu, (pick) => {
      state.calcP1 = pick; p1In.value = ''; p1Menu.hidden = true; renderCalcView();
    }));
    p1In.addEventListener('focus', () => showCalcDropdown(p1In.value, p1Menu, (pick) => {
      state.calcP1 = pick; p1In.value = ''; p1Menu.hidden = true; renderCalcView();
    }));
    p2In.addEventListener('input', () => showCalcDropdown(p2In.value, p2Menu, (pick) => {
      state.calcP2 = pick; p2In.value = ''; p2Menu.hidden = true; renderCalcView();
    }));
    p2In.addEventListener('focus', () => showCalcDropdown(p2In.value, p2Menu, (pick) => {
      state.calcP2 = pick; p2In.value = ''; p2Menu.hidden = true; renderCalcView();
    }));
    document.getElementById('calcSwapBtn').addEventListener('click', () => {
      const tmp = state.calcP1;
      state.calcP1 = state.calcP2;
      state.calcP2 = tmp;
      renderCalcView();
    });

    // Monsters filters
    document.getElementById('monToggleFilters').addEventListener('click', (e) => {
      const dr = document.getElementById('monFilterDrawer');
      dr.hidden = !dr.hidden;
      e.currentTarget.setAttribute('aria-expanded', dr.hidden ? 'false' : 'true');
    });
    document.getElementById('monResetFilters').addEventListener('click', () => {
      state.monFamilies.clear();
      state.monRanks.clear();
      state.monAcq = 'all';
      state.monArea = '';
      state.monOwnedFilter = 'all';
      state.monQuery = '';
      state.monSort = 'id';
      state.monPage = 1;
      document.getElementById('monSearchInput').value = '';
      document.getElementById('monAreaSelect').value = '';
      document.getElementById('monOwnedSelect').value = 'all';
      document.getElementById('monSortSelect').value = 'id';
      document.querySelectorAll('#monFamilyChips .chip-btn, #monRankChips .chip-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('#monAcqChips .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.acq === 'all'));
      renderMonstersTab();
    });
    document.getElementById('monSearchInput').addEventListener('input', (e) => {
      state.monQuery = e.target.value;
      state.monPage = 1;
      renderMonstersTab();
    });
    document.getElementById('monSortSelect').addEventListener('change', (e) => {
      state.monSort = e.target.value;
      state.monPage = 1;
      renderMonstersTab();
    });
    document.getElementById('monDisplayModes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      state.monView = b.dataset.view;
      document.querySelectorAll('#monDisplayModes .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderMonstersTab();
    });
    document.getElementById('monFamilyChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fam]');
      if (!b) return;
      const f = b.dataset.fam;
      if (state.monFamilies.has(f)) state.monFamilies.delete(f);
      else state.monFamilies.add(f);
      b.classList.toggle('active', state.monFamilies.has(f));
      state.monPage = 1;
      renderMonstersTab();
    });
    document.getElementById('monRankChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rank]');
      if (!b) return;
      const r = b.dataset.rank;
      if (state.monRanks.has(r)) state.monRanks.delete(r);
      else state.monRanks.add(r);
      b.classList.toggle('active', state.monRanks.has(r));
      state.monPage = 1;
      renderMonstersTab();
    });
    document.getElementById('monAcqChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-acq]');
      if (!b) return;
      state.monAcq = b.dataset.acq;
      document.querySelectorAll('#monAcqChips .chip-btn').forEach((x) => x.classList.toggle('active', x === b));
      state.monPage = 1;
      renderMonstersTab();
    });
    document.getElementById('monAreaSelect').addEventListener('change', (e) => {
      state.monArea = e.target.value; state.monPage = 1; renderMonstersTab();
    });
    document.getElementById('monOwnedSelect').addEventListener('change', (e) => {
      state.monOwnedFilter = e.target.value; state.monPage = 1; renderMonstersTab();
    });
    document.getElementById('monIncludeLargeTraits').addEventListener('change', (e) => {
      state.monIncludeLargeTraits = e.target.checked; state.monPage = 1; renderMonstersTab();
    });

    // Tiers subtabs
    document.getElementById('tierSubTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tier-tab]');
      if (b) switchTierSub(b.dataset.tierTab);
    });

    // Codex subtabs & searchable dropdown picker
    document.getElementById('codexSubTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-codex]');
      if (!b) return;
      state.codexKind = b.dataset.codex;
      state.codexCat = 'all';
      state.codexEl = 'all';
      state.codexPage = 1;
      state.codexQuery = '';
      document.getElementById('codexSearchInput').value = '';
      document.querySelectorAll('#codexSubTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      closeCodexPicker();
      renderCodexTab();
    });
    document.getElementById('codexSearchInput').addEventListener('input', (e) => {
      state.codexQuery = e.target.value;
      state.codexPage = 1;
      renderCodexTab();
    });
    document.getElementById('codexPickerTrigger').addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = document.getElementById('codexPickerMenu');
      if (menu.hidden) openCodexPicker();
      else closeCodexPicker();
    });
    document.getElementById('codexPickerSearch').addEventListener('input', (e) => {
      renderCodexPickerList(e.target.value);
    });
    document.getElementById('codexPickerSearch').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = document.querySelector('#codexPickerList .picker-item');
        if (first) first.click();
      }
    });

    // Map mode tabs & controls
    document.getElementById('mapModeTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-map-mode]');
      if (!b) return;
      switchMapMode(b.dataset.mapMode);
    });
    document.getElementById('mapAreaSelect').addEventListener('change', (e) => {
      state.currentMapId = e.target.value;
      renderMapTypeBar();
      renderMapCanvas();
      renderMapAreaMonstersTable();
    });
    document.getElementById('mapHideFound').addEventListener('change', (e) => {
      state.mapHideFound = e.target.checked;
      renderMapPins();
    });
    document.getElementById('mapShowAllTypes').addEventListener('click', () => {
      state.hiddenMapTypes.clear();
      renderMapTypeBar();
      renderMapPins();
    });
    document.getElementById('mapHideAllTypes').addEventListener('click', () => {
      state.db.mapData.types.forEach((t) => state.hiddenMapTypes.add(t.id));
      renderMapTypeBar();
      renderMapPins();
    });
    document.getElementById('mapBgCycleBtn').addEventListener('click', () => {
      const hasG8 = Boolean(getGame8BgForMap(state.currentMapId));
      const hasHd = HD_MAPS.has(state.currentMapId);
      const order = [
        ...(hasG8 ? ['game8'] : []),
        'gamewith',
        ...(hasHd ? ['hd'] : []),
      ];
      const idx = order.indexOf(state.mapBgSource);
      state.mapBgSource = order[(idx + 1) % order.length];
      renderMapCanvas();
    });
    document.getElementById('mapZoomSlider').addEventListener('input', (e) => {
      if (state.leafletMap) state.leafletMap.setZoom(Number(e.target.value), { animate: false });
    });
    document.getElementById('mapZoomInBtn').addEventListener('click', () => {
      if (state.leafletMap) state.leafletMap.setZoom(Math.min(3.5, state.leafletMap.getZoom() + 0.25));
    });
    document.getElementById('mapZoomOutBtn').addEventListener('click', () => {
      if (state.leafletMap) state.leafletMap.setZoom(Math.max(0, state.leafletMap.getZoom() - 0.25));
    });
    document.getElementById('mapZoomResetBtn').addEventListener('click', () => {
      if (state.leafletMap) state.leafletMap.fitBounds([[-256, 0], [0, 256]]);
    });
    document.getElementById('mapMonPickerTrigger').addEventListener('click', (e) => {
      e.stopPropagation();
      const menu = document.getElementById('mapMonPickerMenu');
      if (menu.hidden) openMapMonPicker();
      else closeMapMonPicker();
    });
    document.getElementById('mapMonPickerSearch').addEventListener('input', (e) => {
      renderMapMonPickerList(e.target.value);
    });
    document.getElementById('mapMonPickerSearch').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const first = document.querySelector('#mapMonPickerList .picker-item');
        if (first) first.click();
      }
    });

    // Game8 Map Mode 3 controls
    document.getElementById('g8MapAreaSelect').addEventListener('change', (e) => {
      state.g8AreaId = e.target.value;
      renderGame8MapMode();
    });
    document.getElementById('g8ZoomSlider').addEventListener('input', (e) => {
      if (state.g8LeafletMap) state.g8LeafletMap.setZoom(Number(e.target.value), { animate: false });
    });
    document.getElementById('g8ZoomInBtn').addEventListener('click', () => {
      if (state.g8LeafletMap) state.g8LeafletMap.setZoom(Math.min(3.5, state.g8LeafletMap.getZoom() + 0.25));
    });
    document.getElementById('g8ZoomOutBtn').addEventListener('click', () => {
      if (state.g8LeafletMap) state.g8LeafletMap.setZoom(Math.max(0, state.g8LeafletMap.getZoom() - 0.25));
    });
    document.getElementById('g8ZoomResetBtn').addEventListener('click', () => {
      if (state.g8LeafletMap) state.g8LeafletMap.fitBounds([[0, 0], [256, 256]]);
    });
    document.getElementById('g8ShowAllBtn').addEventListener('click', () => {
      state.g8HiddenClasses.clear();
      renderGame8ClassBar();
      renderGame8Pins();
    });
    document.getElementById('g8HideAllBtn').addEventListener('click', () => {
      (state.db.game8Map?.classes || []).forEach((c) => state.g8HiddenClasses.add(c.key));
      renderGame8ClassBar();
      renderGame8Pins();
    });

    // Guides
    document.getElementById('guideSearchInput').addEventListener('input', (e) => {
      state.guideQuery = e.target.value;
      state.guidePage = 1;
      renderGuidesTab();
    });
    document.getElementById('guideClearBtn').addEventListener('click', () => {
      state.guideQuery = '';
      state.guideCat = 'all';
      state.guideSrc = 'all';
      state.guidePage = 1;
      document.getElementById('guideSearchInput').value = '';
      document.querySelectorAll('#guideSourceTabs .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.gsrc === 'all'));
      renderGuidesTab();
    });
    document.getElementById('guideSourceTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-gsrc]');
      if (!b) return;
      state.guideSrc = b.dataset.gsrc;
      state.guidePage = 1;
      document.querySelectorAll('#guideSourceTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderGuidesTab();
    });
    const featGrid = document.getElementById('guidesFeatured');
    if (featGrid && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      featGrid.addEventListener('pointermove', (ev) => {
        const card = ev.target.closest('.guide-feat-card');
        if (!card) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', (ev.clientX - rect.left) + 'px');
        card.style.setProperty('--my', (ev.clientY - rect.top) + 'px');
      });
    }
  }

  // ---- HOME TAB ----
  function renderHome() {
    const c = state.db.meta.counts;
    document.getElementById('homeStatStrip').innerHTML = `
      <div class="stat-cell"><span class="val">${c.monsters}</span><span class="lbl">收錄怪物</span></div>
      <div class="stat-cell"><span class="val">${c.recipes}</span><span class="lbl">配種配方</span></div>
      <div class="stat-cell"><span class="val">${c.talents}</span><span class="lbl">技能樹</span></div>
      <div class="stat-cell"><span class="val">${c.abilities} / ${c.traits}</span><span class="lbl">特技 / 特性</span></div>
      <div class="stat-cell"><span class="val">${c.maps} 區</span><span class="lbl">${c.pins} 個地圖標記</span></div>
    `;

    document.getElementById('storyRoadmapWrap').innerHTML = state.db.storyRoadmap.map((r) => `
      <article class="roadmap-card">
        <div class="rm-top">
          <span class="rm-step">第 ${r.step} 站 · ${esc(r.clearTime)}</span>
          <span class="num-pill">鬥技場：${esc(r.arena)}</span>
        </div>
        <h3 class="rm-title">${esc(r.region)}</h3>
        <div class="rm-bosses">
          ${r.bosses.map((b) => `<a class="rm-boss-link" href="${esc(articleUrl(b.g8Url, b.name))}">${esc(b.name)} (${esc(b.lv)})</a>`).join('')}
        </div>
        <details class="rm-unlocks">
          <summary>查看本區解鎖系統（${r.unlocks.length} 項）</summary>
          <ul>${r.unlocks.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
        </details>
        <div class="rm-links">
          <a href="${esc(articleUrl('https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/articles/' + r.gwSlug, r.region))}">GameWith 繁中流程 ↗</a>
          <a href="${esc(articleUrl(r.g8Url, r.region))}">Game8 圖文攻略（繁中翻譯） ↗</a>
        </div>
      </article>
    `).join('');

    document.getElementById('protagonistGrid').innerHTML = state.db.protagonists.map((p) => `
      <div class="proto-card">
        <h3>${esc(p.name)}</h3>
        <p><strong>定位特色：</strong>${esc(p.specialty)}</p>
        <p>${esc(p.effect)}</p>
        <p><strong>適合對象：</strong>${esc(p.recommendedFor)}</p>
      </div>
    `).join('');

    const taxHtml = `
      <div class="tax-box">
        <h3>依怪物系統進入圖鑑</h3>
        <div class="chip-row">
          ${state.db.taxonomy.families.map((f) => {
            const cnt = state.db.monsters.filter((m) => m.family === f.key).length;
            return `<button class="chip-btn" data-jump-fam="${esc(f.key)}" type="button"><img src="${esc(imgProxy(f.icon))}" alt="">${esc(f.label)} (${cnt})</button>`;
          }).join('')}
        </div>
      </div>
      <div class="tax-box">
        <h3>依階級 (G → X) 進入圖鑑</h3>
        <div class="chip-row">
          ${state.db.taxonomy.ranks.map((r) => {
            const cnt = state.db.monsters.filter((m) => m.rank === r).length;
            return `<button class="chip-btn" data-jump-rank="${esc(r)}" type="button">${esc(r)}級 (${cnt})</button>`;
          }).join('')}
        </div>
      </div>
    `;
    const homeTax = document.getElementById('homeTaxonomyGrid');
    homeTax.innerHTML = taxHtml;
    homeTax.querySelectorAll('[data-jump-fam]').forEach((b) => {
      b.addEventListener('click', () => {
        state.monFamilies = new Set([b.dataset.jumpFam]);
        state.monRanks.clear();
        state.monPage = 1;
        switchTab('monsters');
        document.querySelectorAll('#monFamilyChips .chip-btn').forEach((c) => c.classList.toggle('active', c.dataset.fam === b.dataset.jumpFam));
      });
    });
    homeTax.querySelectorAll('[data-jump-rank]').forEach((b) => {
      b.addEventListener('click', () => {
        state.monRanks = new Set([b.dataset.jumpRank]);
        state.monFamilies.clear();
        state.monPage = 1;
        switchTab('monsters');
        document.querySelectorAll('#monRankChips .chip-btn').forEach((c) => c.classList.toggle('active', c.dataset.rank === b.dataset.jumpRank));
      });
    });
  }

  // ---- TAB 2: BREEDING TREE & CALCULATOR ----
  function openBreedingTree(monsterId) {
    state.treeTargetId = monsterId;
    state.treeExpandOverrides.clear();
    state.treeHighlightId = null;
    switchTab('tree');
    switchTreeMode('route');
  }

  function switchTreeMode(mode) {
    document.querySelectorAll('[data-tree-mode]').forEach((b) => b.classList.toggle('active', b.dataset.treeMode === mode));
    document.getElementById('treeRouteView').hidden = mode !== 'route';
    document.getElementById('treeCalcView').hidden = mode !== 'calc';
    if (mode === 'calc') renderCalcView();
  }

  function monsterNumLabel(m) {
    return '#' + (m.dex || m.id);
  }

  function openTreePicker() {
    const picker = document.getElementById('treeMonsterPicker');
    const menu = document.getElementById('treePickerMenu');
    const trigger = document.getElementById('treePickerTrigger');
    const inp = document.getElementById('treeMonsterSearch');
    picker.classList.add('open');
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    inp.value = '';
    renderTreePickerList('');
    inp.focus();
    const activeEl = menu.querySelector('.picker-item.active');
    if (activeEl) activeEl.scrollIntoView({ block: 'center' });
  }

  function closeTreePicker() {
    const picker = document.getElementById('treeMonsterPicker');
    const menu = document.getElementById('treePickerMenu');
    const trigger = document.getElementById('treePickerTrigger');
    if (!picker || !menu) return;
    picker.classList.remove('open');
    menu.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function renderTreePickerList(raw) {
    const listEl = document.getElementById('treeMonsterResults');
    if (!listEl || !state.db) return;
    const q = raw.trim().toLowerCase().replace(/^#/, '');
    const sorted = [...state.db.monsters].sort((a, b) => (a.dex || 9999) - (b.dex || 9999) || a.id - b.id);
    const filtered = q
      ? sorted.filter((m) =>
          m.name.toLowerCase().includes(q) ||
          m.en.toLowerCase().includes(q) ||
          String(m.dex || '').includes(q) ||
          String(m.id) === q
        )
      : sorted;

    listEl.innerHTML = filtered.map((m) => {
      const active = m.id === state.treeTargetId;
      return `
        <button class="picker-item ${active ? 'active' : ''}" role="option" aria-selected="${active}" data-pick-m="${m.id}" type="button">
          <img class="picker-icon" src="${esc(imgProxy(m.icon))}" alt="" loading="lazy">
          <span class="picker-num">${esc(monsterNumLabel(m))}</span>
          <span>${esc(m.name)} [${esc(m.rank)}]</span>
          <span class="bilingual-sub">${esc(m.en)}</span>
        </button>`;
    }).join('') || '<div class="empty-state" style="padding:12px;">找不到符合的怪物。</div>';

    listEl.querySelectorAll('[data-pick-m]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeTreePicker();
        openBreedingTree(Number(btn.dataset.pickM));
      });
    });
  }

  function updateTreePickerTrigger(m) {
    const lbl = document.getElementById('treePickerLabel');
    if (!lbl || !m) return;
    lbl.innerHTML = `<img class="picker-icon" src="${esc(imgProxy(m.icon))}" alt=""><span>${esc(monsterNumLabel(m))} ${esc(m.name)} [${esc(m.rank)}]</span>`;
  }

  function renderWishlistStrip() {
    const wrap = document.getElementById('wishlistStrip');
    if (!state.wishlist.length) {
      wrap.innerHTML = `<span class="block-sub">願望清單：尚未加入（於目標怪物列按 ☆ 加入）</span>`;
      return;
    }
    wrap.innerHTML = `<span class="block-sub">願望清單：</span>` + state.wishlist
      .map((id) => state.monById.get(id))
      .filter(Boolean)
      .map((m) => `<button class="mon-chip-link" data-wl-id="${m.id}" type="button"><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)}</button>`)
      .join('');
    wrap.querySelectorAll('[data-wl-id]').forEach((b) => {
      b.addEventListener('click', () => openBreedingTree(Number(b.dataset.wlId)));
    });
  }

  function renderTreeTab() {
    renderWishlistStrip();
    const m = state.monById.get(state.treeTargetId) || state.db.monsters[0];
    state.treeTargetId = m.id;
    updateTreePickerTrigger(m);
    const inWl = state.wishlist.includes(m.id);
    const isOwned = state.owned.has(m.id);

    const hdr = document.getElementById('treeTargetHeader');
    hdr.innerHTML = `
      <div class="target-left">
        <span class="num-pill">#${m.dex || m.id}</span>
        <img src="${esc(imgProxy(m.icon))}" alt="${esc(m.name)}">
        <div>
          <strong style="font-size:17px;">${esc(m.name)} <span class="bilingual-sub">${esc(m.en)}</span></strong>
          <div class="mon-submeta">${esc(m.rank)}級 · ${esc(m.familyZh)}${m.dex ? ' · 圖鑑 No.' + m.dex : ''}${m.scout.length ? ' · 原野：' + esc(m.scout.join('、')) : ''}</div>
        </div>
      </div>
      <div class="target-right">
        <button class="btn btn-sm ${isOwned ? 'btn-primary' : ''}" id="targetOwnedBtn" type="button">${isOwned ? '✓ 已持有' : '設為已持有'}</button>
        <button class="btn btn-sm ${inWl ? 'active' : ''}" id="targetWlBtn" type="button">${inWl ? '★ 已在願望清單' : '☆ 加入願望清單'}</button>
        <button class="btn btn-sm" id="targetDetailBtn" type="button">怪物詳細資料</button>
      </div>
    `;
    document.getElementById('targetOwnedBtn').addEventListener('click', () => {
      toggleOwned(m.id);
      renderTreeTab();
    });
    document.getElementById('targetWlBtn').addEventListener('click', () => toggleWishlist(m.id));
    document.getElementById('targetDetailBtn').addEventListener('click', () => openMonsterModal(m.id));

    renderBlueprintTree();
    renderReverseSynthesis(m);
  }

  function getMonsterRecipesSorted(m) {
    const list = m.recipes || [];
    // Prefer special & fourParent over generic family recipes first
    return [...list].sort((a, b) => {
      const score = (r) => (r.k === 'special' ? 0 : r.k === 'fourParent' ? 1 : 2);
      return score(a) - score(b);
    });
  }

  function shouldExpandNode(m, depth, pathKey, visited) {
    if (depth >= 7) return false;
    if (visited.has(m.id)) return false;
    if (state.owned.has(m.id) && depth > 0) return false;
    if (state.treeExpandOverrides.has(pathKey)) return state.treeExpandOverrides.get(pathKey);
    const recs = getMonsterRecipesSorted(m);
    if (!recs.length) return false;
    if (state.treeDepthMode === '0') return depth === 0;
    if (state.treeDepthMode === '2') return depth < 2;
    if (state.treeDepthMode === 'scout') {
      if (depth > 0 && m.scout && m.scout.length > 0) return false;
      return depth < 5;
    }
    return depth < 5;
  }

  function renderBlueprintTree() {
    const rootM = state.monById.get(state.treeTargetId);
    const rootEl = document.getElementById('synthTreeRoot');
    if (!rootM || !rootEl) return;

    const leafAgg = new Map();

    function buildNodeHtml(item, depth, pathKey, visited) {
      if (typeof item === 'string') {
        const famObj = state.db.taxonomy.families.find((f) => f.key === item);
        const famLabel = famObj ? famObj.label : item;
        const aggKey = 'fam:' + item + ':' + (pathKey.split('>').pop() || '');
        if (!leafAgg.has(aggKey)) {
          leafAgg.set(aggKey, { type: 'family', family: item, label: famLabel + ' 任意怪物', scout: [] });
        }
        return `
          <div class="st-node st-base">
            <div class="st-head">
              <span class="st-leaf-dot" aria-hidden="true"></span>
              ${famObj ? `<img class="st-icon" src="${esc(imgProxy(famObj.icon))}" alt="">` : ''}
              <span>${esc(famLabel)}</span>
              <span class="st-tag">種族素材</span>
            </div>
          </div>`;
      }

      const m = state.monById.get(item);
      if (!m) return '';
      const recs = getMonsterRecipesSorted(m);
      const isOwned = state.owned.has(m.id);
      const isScout = m.scout && m.scout.length > 0;
      const isCycle = visited.has(m.id);
      const canExpand = recs.length > 0 && !isCycle && !(isOwned && depth > 0);
      const expand = canExpand && shouldExpandNode(m, depth, pathKey, visited);

      if (!expand) {
        if (!leafAgg.has('m:' + m.id)) {
          leafAgg.set('m:' + m.id, { type: 'monster', monster: m });
        }
      }

      const nodeCls = [
        'st-node',
        depth === 0 ? 'st-root' : '',
        isOwned ? 'st-owned' : (!canExpand || isScout ? 'st-base' : ''),
        !expand ? 'collapsed' : '',
      ].filter(Boolean).join(' ');

      const headCls = ['st-head', state.treeHighlightId === m.id ? 'is-highlight' : ''].filter(Boolean).join(' ');

      const toggleHtml = canExpand
        ? `<button class="st-toggle" data-st-toggle="${esc(pathKey)}" data-st-cur="${expand ? '1' : '0'}" type="button" aria-label="展開或收合">${expand ? '▾' : '▸'}</button>`
        : `<span class="st-leaf-dot" aria-hidden="true"></span>`;

      let statusTag = '';
      if (isOwned && depth > 0) {
        statusTag = `<span class="st-tag st-tag-owned">已持有（已剪枝）</span>`;
      } else if (isCycle) {
        statusTag = `<span class="st-tag">循環參照</span>`;
      } else if (isScout) {
        const locShort = m.scout[0];
        statusTag = `<span class="st-tag st-tag-base">${canExpand ? '可野外馴服' : '可馴服・最低階素材'}：${esc(locShort)}</span>`;
      } else if (!canExpand) {
        statusTag = `<span class="st-tag">${esc(m.other[0] || '限定取得')}</span>`;
      }

      let childrenHtml = '';
      if (expand && recs.length) {
        const nextVisited = new Set(visited);
        nextVisited.add(m.id);
        const recBlocks = recs.map((rec, rIdx) => {
          const kindCls = rec.k === 'special' ? 'st-tag-special' : rec.k === 'fourParent' ? 'st-tag-quad' : 'st-tag-family';
          const kindLbl = rec.k === 'special' ? '特殊配種' : rec.k === 'fourParent' ? '4體配種' : `系統配種 (${rec.rank}級以上)`;
          const parentCountLbl = `親代素材 (${rec.p.length} 體)`;
          const parentRows = rec.p.map((pItem, pIdx) =>
            `<div class="st-parent-row">${buildNodeHtml(pItem, depth + 1, `${pathKey}>r${rIdx}p${pIdx}:${pItem}`, nextVisited)}</div>`
          ).join('');
          return `
            <div class="st-recipe">
              <div class="st-recipe-hdr">
                <span class="st-tag ${kindCls}">${esc(kindLbl)}</span>
                <span>${esc(parentCountLbl)}</span>
              </div>
              <div class="st-parents">${parentRows}</div>
            </div>`;
        }).join('');
        childrenHtml = `<div class="st-children">${recBlocks}</div>`;
      }

      return `
        <div class="${nodeCls}">
          <div class="${headCls}" data-node-mid="${m.id}">
            ${toggleHtml}
            <span class="st-num">${esc(monsterNumLabel(m))}</span>
            <img class="st-icon" src="${esc(imgProxy(m.icon))}" alt="">
            <button class="st-name" data-open-modal="${m.id}" type="button">${esc(m.name)}</button>
            <span class="rank-badge rank-${esc(m.rank)}">${esc(m.rank)}</span>
            ${statusTag}
            <button class="st-own-btn ${isOwned ? 'is-on' : ''}" data-st-own="${m.id}" type="button">${isOwned ? '✓ 已持有' : '持有'}</button>
          </div>
          ${childrenHtml}
        </div>`;
    }

    rootEl.innerHTML = buildNodeHtml(rootM.id, 0, String(rootM.id), new Set());

    rootEl.querySelectorAll('[data-open-modal]').forEach((el) => {
      el.addEventListener('click', () => openMonsterModal(Number(el.dataset.openModal)));
    });
    rootEl.querySelectorAll('[data-st-toggle]').forEach((b) => {
      b.addEventListener('click', () => {
        const cur = b.dataset.stCur === '1';
        state.treeExpandOverrides.set(b.dataset.stToggle, !cur);
        renderBlueprintTree();
      });
    });
    rootEl.querySelectorAll('[data-st-own]').forEach((b) => {
      b.addEventListener('click', () => {
        toggleOwned(Number(b.dataset.stOwn));
        renderTreeTab();
      });
    });

    renderLeafChecklist([...leafAgg.values()]);
  }

  function getMapPreviewForMonster(m) {
    const pins = state.monsterPinsById.get(m.id) || [];
    if (pins.length) {
      const mapId = pins[0].map;
      const mapInfo = state.mapById.get(mapId);
      if (mapInfo) {
        const sameMapPins = pins.filter((p) => p.map === mapId);
        return { mapId, mapInfo, pins: sameMapPins };
      }
    }
    // Fallback: match monster's area or regionId to a map in mapById
    for (const ar of (m.areas || [])) {
      if (state.mapById.has(ar.id)) {
        return { mapId: ar.id, mapInfo: state.mapById.get(ar.id), pins: [] };
      }
      if (ar.regionId && state.mapById.has(ar.regionId)) {
        return { mapId: ar.regionId, mapInfo: state.mapById.get(ar.regionId), pins: [] };
      }
    }
    return null;
  }

  function mapTileUrl(mapInfo, z, x, y) {
    return imgProxy(mapInfo.tileTemplate.replace('{z}', z).replace('{x}', x).replace('{y}', y));
  }

  function mapPreviewBgUrl(mapInfo) {
    const g8Url = getGame8BgForMap(mapInfo.id);
    if (g8Url) return imgProxy(g8Url);
    return mapTileUrl(mapInfo, 0, 0, 0);
  }

  function openMapLightbox(monsterId, mapId) {
    const m = state.monById.get(monsterId);
    const mapInfo = state.mapById.get(mapId);
    if (!m || !mapInfo) return;
    const pins = (state.monsterPinsById.get(m.id) || []).filter((p) => p.map === mapId);
    const lb = document.getElementById('mapLightbox');
    const inner = document.getElementById('mapLightboxInner');

    const pinsHtml = pins.map((p) => {
      const leftPct = Math.max(2, Math.min(98, (p.pos[1] / 256) * 100));
      const topPct = Math.max(2, Math.min(98, (-p.pos[0] / 256) * 100));
      return `<span class="map-lb-pin" style="left:${leftPct.toFixed(2)}%;top:${topPct.toFixed(2)}%;" title="${esc(p.label || m.name)}"><img src="${esc(imgProxy(m.icon))}" alt=""></span>`;
    }).join('');

    const g8Url = getGame8BgForMap(mapId);
    const hdUrl = HD_MAPS.has(mapId) ? `/assets/maps-hd/${mapId}.webp` : null;
    const stageImgHtml = g8Url
      ? `<img class="map-lb-base" src="${esc(imgProxy(g8Url))}" alt="${esc(mapInfo.name)} (Game8 高清)">`
      : hdUrl
      ? `<img class="map-lb-base" src="${esc(hdUrl)}" alt="${esc(mapInfo.name)} (HD 強化)">`
      : `<img class="map-lb-base" src="${esc(mapTileUrl(mapInfo, 0, 0, 0))}" alt="${esc(mapInfo.name)}">
        <div class="map-lb-tiles">
          <img src="${esc(mapTileUrl(mapInfo, 1, 0, 0))}" alt="" onload="this.style.opacity='1'" onerror="this.remove()">
          <img src="${esc(mapTileUrl(mapInfo, 1, 1, 0))}" alt="" onload="this.style.opacity='1'" onerror="this.remove()">
          <img src="${esc(mapTileUrl(mapInfo, 1, 0, 1))}" alt="" onload="this.style.opacity='1'" onerror="this.remove()">
          <img src="${esc(mapTileUrl(mapInfo, 1, 1, 1))}" alt="" onload="this.style.opacity='1'" onerror="this.remove()">
        </div>`;
    const bgTag = g8Url ? ' (Game8 高清)' : hdUrl ? ' (HD)' : '';

    inner.innerHTML = `
      <div class="map-lb-head">
        <strong>${esc(monsterNumLabel(m))} ${esc(m.name)} — ${esc(mapInfo.name)}${bgTag}</strong>
        <span class="mon-submeta">點擊地圖任意處即可關閉</span>
      </div>
      <div class="map-lb-stage">
        ${stageImgHtml}
        ${pinsHtml}
      </div>
      <div class="map-lb-foot">
        <span>${m.scout.length ? '出沒地點：' + esc(m.scout.join('、')) : esc(mapInfo.name)}${pins.length ? `（共標示 ${pins.length} 個出沒點）` : ''}</span>
        <button class="btn btn-xs btn-primary" data-jump-map="${esc(mapId)}" data-jump-mon="${m.id}" type="button">在完整互動地圖開啟 →</button>
      </div>
    `;
    lb.hidden = false;

    const jumpBtn = inner.querySelector('[data-jump-map]');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        lb.hidden = true;
        jumpToAreaMapPin(jumpBtn.dataset.jumpMap, Number(jumpBtn.dataset.jumpMon));
      });
    }
  }

  function renderRecipeChipsHtml(m) {
    const recs = getMonsterRecipesSorted(m);
    if (!recs.length) return '<span class="mon-submeta">無配種合成配方（須野外馴服或特殊取得）</span>';
    return `<div class="leaf-recipes">` + recs.map((r) => {
      const kindCls = r.k === 'special' ? 'st-tag-special' : r.k === 'fourParent' ? 'st-tag-quad' : 'st-tag-family';
      const kindLbl = r.k === 'special' ? '特殊配種' : r.k === 'fourParent' ? '4體配種' : `一般配種 (${r.rank}級)`;
      const parts = r.p.map((p) => {
        if (typeof p === 'string') {
          const famObj = state.db.taxonomy.families.find((f) => f.key === p);
          return `<span class="mon-chip-link" style="cursor:default;">${famObj ? `<img src="${esc(imgProxy(famObj.icon))}" alt="">` : ''}${esc(famObj ? famObj.label : p)}</span>`;
        }
        const pm = state.monById.get(p);
        if (!pm) return '';
        return `<button class="mon-chip-link" data-chk-mon="${pm.id}" type="button"><span class="st-num">${esc(monsterNumLabel(pm))}</span><img src="${esc(imgProxy(pm.icon))}" alt="">${esc(pm.name)} <span class="rank-badge rank-${esc(pm.rank)}">${esc(pm.rank)}</span></button>`;
      }).join('<span class="leaf-rec-op">×</span>');
      return `<div class="leaf-rec-line"><span class="st-tag ${kindCls}">${esc(kindLbl)}</span>${parts}</div>`;
    }).join('') + `</div>`;
  }

  function renderLeafChecklist(leaves) {
    const monLeaves = leaves.filter((x) => x.type === 'monster').map((x) => x.monster);
    const famLeaves = leaves.filter((x) => x.type === 'family');
    const doneCount = monLeaves.filter((m) => state.owned.has(m.id)).length;
    document.getElementById('checklistProgress').textContent = `${doneCount} / ${monLeaves.length}（共 ${monLeaves.length + famLeaves.length} 種）`;

    const wrap = document.getElementById('tameableChecklist');
    if (!monLeaves.length && !famLeaves.length) {
      wrap.innerHTML = '<div class="empty-state">無需額外基礎素材。</div>';
      return;
    }

    let rowsHtml = monLeaves.map((m, idx) => {
      const own = state.owned.has(m.id);
      const preview = getMapPreviewForMonster(m);
      let locHtml = '';
      if (preview) {
        const thumbUrl = mapPreviewBgUrl(preview.mapInfo);
        const pinDots = preview.pins.map((p) => {
          const leftPct = Math.max(4, Math.min(96, (p.pos[1] / 256) * 100));
          const topPct = Math.max(4, Math.min(96, (-p.pos[0] / 256) * 100));
          return `<span class="leaf-map-pin" style="left:${leftPct.toFixed(1)}%;top:${topPct.toFixed(1)}%;"></span>`;
        }).join('');
        locHtml = `
          <div class="leaf-loc-cell">
            <button class="leaf-map-thumb" data-map-preview-mon="${m.id}" data-map-preview-id="${esc(preview.mapId)}" type="button" title="點擊放大地圖預覽">
              <img src="${esc(thumbUrl)}" alt="${esc(preview.mapInfo.name)} 地圖預覽" loading="lazy">
              ${pinDots}
            </button>
            <div class="leaf-loc-info">
              <div><span class="st-tag st-tag-base">可馴服</span> <strong>${esc(preview.mapInfo.name)}</strong></div>
              ${m.scout.length ? `<div class="mon-submeta">${esc(m.scout.join('、'))}</div>` : ''}
              <button class="leaf-map-link" data-map-preview-mon="${m.id}" data-map-preview-id="${esc(preview.mapId)}" type="button">點擊小圖放大地圖 →</button>
            </div>
          </div>`;
      } else if (m.scout.length) {
        locHtml = `
          <div class="leaf-loc-info">
            <div><span class="st-tag st-tag-base">可馴服</span> ${esc(m.scout.join('、'))}</div>
          </div>`;
      } else if (m.other.length) {
        locHtml = `<div class="leaf-loc-info"><span class="st-tag">特殊取得</span> <span>${esc(m.other.join('、'))}</span></div>`;
      } else {
        locHtml = `<span class="mon-submeta">須透過右側合成方法配種取得</span>`;
      }

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <div class="leaf-mat-cell">
              <button class="mon-chip-link" data-chk-mon="${m.id}" type="button">
                <span class="st-num">${esc(monsterNumLabel(m))}</span>
                <img src="${esc(imgProxy(m.icon))}" alt="">
                <strong>${esc(m.name)}</strong>
                <span class="rank-badge rank-${esc(m.rank)}">${esc(m.rank)}</span>
              </button>
              <div class="leaf-mat-actions">
                <button class="btn btn-xs" data-hl-node="${m.id}" type="button">樹中定位</button>
                <button class="btn btn-xs ${own ? 'btn-primary' : ''}" data-chk-own="${m.id}" type="button">${own ? '✓ 已持有' : '標記持有'}</button>
              </div>
            </div>
          </td>
          <td>${locHtml}</td>
          <td>${renderRecipeChipsHtml(m)}</td>
        </tr>`;
    }).join('');

    rowsHtml += famLeaves.map((f, fIdx) => {
      const famObj = state.db.taxonomy.families.find((x) => x.key === f.family);
      return `
        <tr>
          <td>${monLeaves.length + fIdx + 1}</td>
          <td>
            <span class="mon-chip-link" style="cursor:default;">
              ${famObj ? `<img src="${esc(imgProxy(famObj.icon))}" alt="">` : ''}
              <strong>${esc(f.label)}</strong>
            </span>
          </td>
          <td><span class="st-tag">種族素材</span> <span class="mon-submeta">任意同系統怪物皆可</span></td>
          <td><span class="mon-submeta">無需特定配方</span></td>
        </tr>`;
    }).join('');

    wrap.innerHTML = `
      <div class="leaves-table-wrap">
        <table class="leaves-table">
          <thead>
            <tr>
              <th>#</th>
              <th>基礎素材</th>
              <th>野外馴服地點／取得方式</th>
              <th>合成方法</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;

    wrap.querySelectorAll('[data-chk-mon]').forEach((el) => {
      el.addEventListener('click', () => openMonsterModal(Number(el.dataset.chkMon)));
    });
    wrap.querySelectorAll('[data-chk-own]').forEach((b) => {
      b.addEventListener('click', () => {
        toggleOwned(Number(b.dataset.chkOwn));
        renderTreeTab();
      });
    });
    wrap.querySelectorAll('[data-hl-node]').forEach((b) => {
      b.addEventListener('click', () => {
        state.treeHighlightId = Number(b.dataset.hlNode);
        renderBlueprintTree();
        const card = document.querySelector(`[data-node-mid="${state.treeHighlightId}"]`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      });
    });
    wrap.querySelectorAll('[data-map-preview-mon]').forEach((b) => {
      b.addEventListener('click', () => openMapLightbox(Number(b.dataset.mapPreviewMon), b.dataset.mapPreviewId));
    });
  }

  function renderReverseSynthesis(m) {
    const usedIds = m.usedIn || [];
    const famIds = state.db.familyUsedIn[m.family] || [];
    const results = [];
    usedIds.forEach((rid) => {
      const rm = state.monById.get(rid);
      if (!rm) return;
      const rec = (rm.recipes || []).find((r) => r.p.includes(m.id));
      if (rec) results.push({ target: rm, rec, kind: rec.k === 'fourParent' ? '4體配種' : '特殊配種' });
    });
    famIds.forEach((rid) => {
      const rm = state.monById.get(rid);
      if (!rm) return;
      const rec = (rm.recipes || []).find((r) => r.k === 'family' && r.p.includes(m.family));
      if (rec) results.push({ target: rm, rec, kind: `系統素材 (${rec.rank}級)` });
    });

    document.getElementById('reverseCount').textContent = String(results.length);
    const wrap = document.getElementById('reverseSynthList');
    if (!results.length) {
      wrap.innerHTML = '<div class="empty-state">此怪物暫無指定或系統進化配方（仍可作為同系統一般配種材料）。</div>';
      return;
    }

    wrap.innerHTML = results.slice(0, 40).map((item) => {
      const formula = item.rec.p.map((p) => {
        if (typeof p === 'string') return state.db.taxonomy.families.find((f) => f.key === p)?.label || p;
        return state.monById.get(p)?.name || ('#' + p);
      }).join(' × ');
      return `
        <div class="rev-row">
          <div class="checklist-left">
            <img src="${esc(imgProxy(item.target.icon))}" alt="">
            <div>
              <div><strong style="cursor:pointer;" data-rev-tree="${item.target.id}">${esc(item.target.name)}</strong> <span class="mon-submeta">${esc(item.target.rank)}級</span></div>
              <div class="mon-submeta">${esc(item.kind)}：${esc(formula)}</div>
            </div>
          </div>
          <button class="btn btn-xs" data-rev-tree="${item.target.id}" type="button">追此路線 →</button>
        </div>`;
    }).join('');
    wrap.querySelectorAll('[data-rev-tree]').forEach((el) => {
      el.addEventListener('click', () => openBreedingTree(Number(el.dataset.revTree)));
    });
  }

  function showMonsterDropdown(raw, menuEl, onPick) {
    const q = raw.trim().toLowerCase();
    const list = (q
      ? state.db.monsters.filter((m) => m.name.toLowerCase().includes(q) || m.en.toLowerCase().includes(q) || String(m.dex || '').includes(q))
      : state.db.monsters.filter((m) => ['X', 'S', 'A'].includes(m.rank))
    ).slice(0, 20);
    menuEl.innerHTML = list.map((m) => `
      <div class="sd-row" data-pick-m="${m.id}">
        <div class="sd-left">
          <img src="${esc(imgProxy(m.icon))}" alt="">
          <div>
            <div class="sd-title">${esc(m.name)} <span class="bilingual-sub">${esc(m.en)}</span></div>
            <div class="sd-meta">${esc(m.rank)}級 · ${esc(m.familyZh)}</div>
          </div>
        </div>
      </div>`).join('');
    menuEl.hidden = false;
    menuEl.querySelectorAll('[data-pick-m]').forEach((row) => {
      row.addEventListener('click', () => onPick(Number(row.dataset.pickM)));
    });
  }

  function showCalcDropdown(raw, menuEl, onPick, activeFamilyKey = null) {
    const q = raw.trim().toLowerCase();
    if (!q && activeFamilyKey) {
      const fam = state.db.taxonomy.families.find((f) => f.key === activeFamilyKey);
      const famMons = state.db.monsters.filter((m) => m.family === activeFamilyKey);
      let html = `
        <div class="sd-row sd-back-row" data-calc-back="1" style="font-weight:700;border-bottom:1px solid var(--border);cursor:pointer;">
          <div class="sd-left">← 返回系統列表</div>
        </div>`;
      if (fam) {
        html += `
          <div class="sd-row" data-pick-type="family" data-pick-val="${esc(fam.key)}" style="border-bottom:1px solid var(--border);">
            <div class="sd-left"><img src="${esc(imgProxy(fam.icon))}" alt=""><div class="sd-title">選擇整個「${esc(fam.label)}」</div></div>
          </div>`;
      }
      html += `<div class="sd-group-title">${esc(fam ? fam.label : activeFamilyKey)} 怪物 (${famMons.length})</div>` + famMons.map((m) => `
        <div class="sd-row" data-pick-type="monster" data-pick-val="${m.id}">
          <div class="sd-left"><span class="num-pill">#${m.dex || m.id}</span><img src="${esc(imgProxy(m.icon))}" alt=""><div><div class="sd-title">${esc(m.name)}</div><div class="sd-meta">${esc(m.rank)}級 · ${esc(m.familyZh)}</div></div></div>
        </div>`).join('');
      menuEl.innerHTML = html;
      menuEl.hidden = false;
      menuEl.scrollTop = 0;
      menuEl.querySelector('[data-calc-back]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        showCalcDropdown(raw, menuEl, onPick, null);
      });
      menuEl.querySelectorAll('[data-pick-type]').forEach((row) => {
        row.addEventListener('click', () => {
          const tp = row.dataset.pickType;
          const val = tp === 'monster' ? Number(row.dataset.pickVal) : row.dataset.pickVal;
          onPick({ type: tp, value: val });
        });
      });
      return;
    }

    const famHits = state.db.taxonomy.families.filter((f) => !q || f.label.includes(q) || f.key.includes(q));
    const monHits = q
      ? state.db.monsters.filter((m) => m.name.toLowerCase().includes(q) || m.en.toLowerCase().includes(q)).slice(0, 16)
      : [];

    let html = '';
    if (famHits.length) {
      html += '<div class="sd-group-title">系統（Family）</div>' + famHits.map((f) => `
        <div class="sd-row" data-drill-family="${esc(f.key)}">
          <div class="sd-left"><img src="${esc(imgProxy(f.icon))}" alt=""><div class="sd-title">${esc(f.label)}</div></div>
        </div>`).join('');
    }
    if (monHits.length) {
      html += '<div class="sd-group-title">指定怪物</div>' + monHits.map((m) => `
        <div class="sd-row" data-pick-type="monster" data-pick-val="${m.id}">
          <div class="sd-left"><span class="num-pill">#${m.dex || m.id}</span><img src="${esc(imgProxy(m.icon))}" alt=""><div><div class="sd-title">${esc(m.name)}</div><div class="sd-meta">${esc(m.rank)}級 · ${esc(m.familyZh)}</div></div></div>
        </div>`).join('');
    }
    menuEl.innerHTML = html;
    menuEl.hidden = false;
    menuEl.scrollTop = 0;
    menuEl.querySelectorAll('[data-drill-family]').forEach((row) => {
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        showCalcDropdown('', menuEl, onPick, row.dataset.drillFamily);
      });
    });
    menuEl.querySelectorAll('[data-pick-type]').forEach((row) => {
      row.addEventListener('click', () => {
        const tp = row.dataset.pickType;
        const val = tp === 'monster' ? Number(row.dataset.pickVal) : row.dataset.pickVal;
        onPick({ type: tp, value: val });
      });
    });
  }

  function renderCalcView() {
    function formatPick(p) {
      if (p.type === 'family') {
        const f = state.db.taxonomy.families.find((x) => x.key === p.value);
        return `<span class="num-pill">已選系統：${esc(f ? f.label : p.value)}</span>`;
      }
      const m = state.monById.get(p.value);
      return m ? `<span class="mon-chip-link"><span class="num-pill">#${m.dex || m.id}</span><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)} (${esc(m.rank)}級 · ${esc(m.familyZh)})</span>` : '';
    }
    document.getElementById('calcP1Chosen').innerHTML = formatPick(state.calcP1);
    document.getElementById('calcP2Chosen').innerHTML = formatPick(state.calcP2);

    const p1 = state.calcP1;
    const p2 = state.calcP2;
    const m1 = p1.type === 'monster' ? state.monById.get(p1.value) : null;
    const m2 = p2.type === 'monster' ? state.monById.get(p2.value) : null;
    const f1 = m1 ? m1.family : p1.value;
    const f2 = m2 ? m2.family : p2.value;

    const specialHits = [];
    const familyHits = [];
    const quadHints = [];

    state.db.recipes.forEach((r) => {
      const target = state.monById.get(r.r);
      if (!target) return;
      if (r.k === 'special' && m1 && m2) {
        const [a, b] = r.p;
        const matchExact = (a === m1.id && b === m2.id) || (a === m2.id && b === m1.id);
        const matchMonFam = (a === m1.id && b === m2.family) || (b === m1.id && a === m2.family) || (a === m2.id && b === m1.family) || (b === m2.id && a === m1.family);
        if (matchExact || matchMonFam) {
          specialHits.push({ target, recipe: r, swapped: (a === m2.id || a === m2.family) });
        }
      } else if (r.k === 'special' && (m1 || m2) && (p1.type === 'family' || p2.type === 'family')) {
        const mOnly = m1 || m2;
        const fOnly = p1.type === 'family' ? p1.value : p2.value;
        if ((r.p[0] === mOnly.id && r.p[1] === fOnly) || (r.p[1] === mOnly.id && r.p[0] === fOnly)) {
          specialHits.push({ target, recipe: r, swapped: false });
        }
      } else if (r.k === 'family') {
        const [fa, fb] = r.p;
        if ((fa === f1 && fb === f2) || (fa === f2 && fb === f1)) {
          const reqRank = RANK_ORDER[r.rank] || 1;
          const ok = (m1 && m2) ? Math.max(RANK_ORDER[m1.rank], RANK_ORDER[m2.rank]) >= reqRank : true;
          familyHits.push({ target, recipe: r, ok, swapped: fa === f2 && fb === f1 && f1 !== f2 });
        }
      } else if (r.k === 'fourParent' && (m1 || m2)) {
        if ((m1 && r.p.includes(m1.id)) && (m2 && r.p.includes(m2.id) && m1.id !== m2.id)) {
          quadHints.push({ target, recipe: r });
        }
      }
    });

    familyHits.sort((a, b) => (b.ok - a.ok) || (RANK_ORDER[b.target.rank] - RANK_ORDER[a.target.rank]));

    let html = '';
    if (specialHits.length) {
      html += `<h3>特殊配種結果（${specialHits.length}）</h3>`;
      html += specialHits.map((h) => renderCalcCard(h.target, `<span class="status-ok">✓ 特殊配種成立</span>${h.swapped ? ' <span class="mon-submeta">(親代對調組合)</span>' : ''}`)).join('');
    }
    if (quadHints.length) {
      html += `<h3>4體配種關聯提示（${quadHints.length}）</h3>`;
      html += quadHints.map((h) => {
        const names = h.recipe.p.map((pid) => state.monById.get(pid)?.name || pid).join(' × ');
        return renderCalcCard(h.target, `<span class="num-pill">需祖父母 4 體：${esc(names)}</span>`);
      }).join('');
    }
    html += `<h3>一般系統配種結果（${familyHits.length}）</h3>`;
    if (!familyHits.length) {
      html += `<div class="empty-state">此兩系統組合沒有對應的一般系統配種產物。</div>`;
    } else {
      html += familyHits.map((h) => {
        const badge = (m1 && m2)
          ? (h.ok
            ? `<span class="status-ok">✓ 符合階級條件（需任一方達 ${esc(h.recipe.rank)} 級以上）</span>`
            : `<span class="status-warn">✗ 階級不足（需任一方達 ${esc(h.recipe.rank)} 級以上）</span>`)
          : `<span class="num-pill">條件：任一方 ${esc(h.recipe.rank)} 級以上</span>`;
        return renderCalcCard(h.target, badge + (h.swapped ? ' <span class="mon-submeta">（親代1與親代2對調組合）</span>' : ''));
      }).join('');
    }

    const wrap = document.getElementById('calcResultsWrap');
    wrap.innerHTML = html;
    wrap.querySelectorAll('[data-calc-tree]').forEach((b) => {
      b.addEventListener('click', () => openBreedingTree(Number(b.dataset.calcTree)));
    });
    wrap.querySelectorAll('[data-calc-detail]').forEach((b) => {
      b.addEventListener('click', () => openMonsterModal(Number(b.dataset.calcDetail)));
    });
  }

  function renderCalcCard(m, badgeHtml) {
    return `
      <div class="calc-card">
        <div class="mon-id-cell">
          <span class="num-pill">#${m.dex || m.id}</span>
          <img src="${esc(imgProxy(m.icon))}" alt="">
          <div>
            <strong>${esc(m.name)}</strong> <span class="mon-submeta">${esc(m.rank)}級 · ${esc(m.familyZh)}</span>
            <div style="margin-top:4px;">${badgeHtml}</div>
          </div>
        </div>
        <div class="mon-actions-cell">
          <button class="btn btn-xs btn-primary" data-calc-tree="${m.id}" type="button">配種路線</button>
          <button class="btn btn-xs" data-calc-detail="${m.id}" type="button">詳細資料</button>
        </div>
      </div>`;
  }

  // ---- TAB 3: MONSTERS ENCYCLOPEDIA (580) ----
  function renderMonstersTab() {
    const q = state.monQuery.trim().toLowerCase();
    let list = state.db.monsters.filter((m) => {
      if (state.monFamilies.size && !state.monFamilies.has(m.family)) return false;
      if (state.monRanks.size && !state.monRanks.has(m.rank)) return false;
      if (state.monAcq !== 'all' && !m.acqFlags.includes(state.monAcq)) return false;
      if (state.monArea && !(m.areas || []).some((a) => a.id === state.monArea)) return false;
      if (state.monOwnedFilter === 'owned' && !state.owned.has(m.id)) return false;
      if (state.monOwnedFilter === 'unowned' && state.owned.has(m.id)) return false;
      if (q) {
        const hitName = m.name.toLowerCase().includes(q) || m.en.toLowerCase().includes(q) || String(m.dex || '').includes(q);
        const inn = m.innateTalentId ? (state.talentById.get(m.innateTalentId)?.name || '').toLowerCase() : '';
        const trS = (m.traitsS || []).map(([tid]) => state.traitById.get(tid)?.name || '').join(' ').toLowerCase();
        const trL = state.monIncludeLargeTraits ? (m.traitsL || []).map(([tid]) => state.traitById.get(tid)?.name || '').join(' ').toLowerCase() : '';
        if (!hitName && !inn.includes(q) && !trS.includes(q) && !trL.includes(q)) return false;
      }
      return true;
    });

    const statIdx = { hp: 0, mp: 1, atk: 2, def: 3, agl: 4, wis: 5 };
    list.sort((a, b) => {
      if (state.monSort === 'dex') return (a.dex || 9999) - (b.dex || 9999);
      if (state.monSort === 'rank') return (RANK_ORDER[b.rank] - RANK_ORDER[a.rank]) || (a.id - b.id);
      if (state.monSort === 'total') return (b.total || 0) - (a.total || 0);
      if (state.monSort in statIdx) {
        const i = statIdx[state.monSort];
        return ((b.stats[i] || 0) - (a.stats[i] || 0));
      }
      return a.id - b.id;
    });

    const pageSize = 40;
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    if (state.monPage > totalPages) state.monPage = totalPages;
    const slice = list.slice((state.monPage - 1) * pageSize, state.monPage * pageSize);

    document.getElementById('monResultCount').textContent = `顯示 ${list.length} / ${state.db.monsters.length} 隻（第 ${state.monPage} / ${totalPages} 頁）`;

    const grid = document.getElementById('monGrid');
    grid.innerHTML = slice.map((m) => {
      const own = state.owned.has(m.id);
      const inn = m.innateTalentId ? state.talentById.get(m.innateTalentId) : null;
      let midHtml = '';
      if (state.monView === 'acq') {
        const recSummary = (m.recipes || []).slice(0, 2).map((r) => {
          const pTxt = r.p.map((p) => typeof p === 'string' ? (state.db.taxonomy.families.find((f) => f.key === p)?.label || p) : (state.monById.get(p)?.name || p)).join(' × ');
          const tag = r.k === 'special' ? '特殊' : r.k === 'fourParent' ? '4體' : `${r.rank}級系統`;
          return `<div><span class="num-pill">${tag}</span> ${esc(pTxt)}</div>`;
        }).join('');
        const scTxt = m.scout.length ? `<div><span class="num-pill">原野</span> ${esc(m.scout.slice(0, 2).join('、'))}${m.scout.length > 2 ? '…' : ''}</div>` : '';
        midHtml = recSummary + scTxt || '<span class="mon-submeta">特殊活動／劇情取得</span>';
      } else if (state.monView === 'stats') {
        const s = m.stats || [];
        midHtml = s.length === 6
          ? `<div class="stat-mini-grid">
              ${STAT_NAMES.map((lbl, i) => `<div class="stat-mini-cell"><span>${lbl}</span><strong>${s[i]}</strong></div>`).join('')}
              <div class="stat-mini-cell"><span>合計</span><strong>${m.total}</strong></div>
            </div>`
          : '<span class="mon-submeta">無數值資料</span>';
      } else {
        const ts = (m.traitsS || []).map(([tid, lv]) => `${state.traitById.get(tid)?.name || tid}(Lv${lv})`).join('、');
        const tl = (m.traitsL || []).map(([tid, lv]) => `${state.traitById.get(tid)?.name || tid}(Lv${lv})`).join('、');
        midHtml = `<div><strong>固有技能樹：</strong>${esc(inn ? inn.name : '—')}</div>
          <div class="mon-submeta">S：${esc(ts || '—')}</div>
          <div class="mon-submeta">L追加：${esc(tl || '—')}</div>`;
      }

      return `
        <div class="mon-row">
          <div class="mon-id-cell">
            <span class="num-pill">#${m.dex || m.id}</span>
            <img src="${esc(imgProxy(m.icon))}" alt="${esc(m.name)}" loading="lazy">
            <div style="min-width:0;">
              <button class="mon-name-btn" data-open-mon="${m.id}" type="button">${esc(m.name)} <span class="bilingual-sub">${esc(m.en)}</span></button>
              <div class="mon-submeta">${esc(m.rank)}級 · ${esc(m.familyZh)}${m.dex ? ' · No.' + m.dex : ''}${m.tier ? ' · 評價 ' + esc(m.tier === 'SS' ? 'S' : m.tier === 'S' ? 'A' : m.tier) : ''}</div>
            </div>
          </div>
          <div class="mon-mid-cell">${midHtml}</div>
          <div class="mon-actions-cell">
            <button class="btn btn-xs ${own ? 'btn-primary' : ''}" data-mon-own="${m.id}" type="button">${own ? '✓ 已持有' : '設為已持有'}</button>
            <button class="btn btn-xs" data-mon-tree="${m.id}" type="button">配種樹</button>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll('[data-open-mon]').forEach((b) => b.addEventListener('click', () => openMonsterModal(Number(b.dataset.openMon))));
    grid.querySelectorAll('[data-mon-own]').forEach((b) => b.addEventListener('click', () => { toggleOwned(Number(b.dataset.monOwn)); renderMonstersTab(); }));
    grid.querySelectorAll('[data-mon-tree]').forEach((b) => b.addEventListener('click', () => openBreedingTree(Number(b.dataset.monTree))));

    const pg = document.getElementById('monPagination');
    let pHtml = '';
    if (totalPages > 1) {
      pHtml += `<button class="btn btn-xs" data-pg="${Math.max(1, state.monPage - 1)}" ${state.monPage === 1 ? 'disabled' : ''}>← 上一頁</button>`;
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - state.monPage) <= 2) {
          pHtml += `<button class="btn btn-xs ${i === state.monPage ? 'btn-primary' : ''}" data-pg="${i}">${i}</button>`;
        } else if (Math.abs(i - state.monPage) === 3) {
          pHtml += `<span class="mon-submeta" style="padding:0 4px;">…</span>`;
        }
      }
      pHtml += `<button class="btn btn-xs" data-pg="${Math.min(totalPages, state.monPage + 1)}" ${state.monPage === totalPages ? 'disabled' : ''}>下一頁 →</button>`;
    }
    pg.innerHTML = pHtml;
    pg.querySelectorAll('[data-pg]').forEach((b) => {
      b.addEventListener('click', () => {
        state.monPage = Number(b.dataset.pg);
        renderMonstersTab();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  // ---- MONSTER DETAIL MODAL (WITH PRE-LOADED BREEDING TREE) ----
  async function openMonsterModal(id) {
    const m = state.monById.get(id);
    if (!m) return;
    const modal = document.getElementById('monsterModal');
    const body = document.getElementById('monsterModalBody');
    document.getElementById('modalMonsterTitle').textContent = `${m.name}（${m.rank}級 · ${m.familyZh}）`;
    modal.hidden = false;

    const own = state.owned.has(m.id);
    const inn = m.innateTalentId ? state.talentById.get(m.innateTalentId) : null;
    const sr = state.statRanks.get(m.id);
    const ti = state.tierById.get(m.id);

    // Pre-loaded 2-level mini breeding tree HTML (Game8 signature UX)
    function renderMiniRec(r) {
      const chips = r.p.map((p) => {
        if (typeof p === 'string') {
          const fl = state.db.taxonomy.families.find((f) => f.key === p)?.label || p;
          return `<span class="num-pill">${esc(fl)}</span>`;
        }
        const pm = state.monById.get(p);
        if (!pm) return '';
        const pmRec = getMonsterRecipesSorted(pm)[0];
        const subHint = pm.scout.length ? `（原野：${pm.scout[0]}）` : pmRec ? `（${pmRec.p.map((gp) => typeof gp === 'string' ? (state.db.taxonomy.families.find((f) => f.key === gp)?.label || gp) : (state.monById.get(gp)?.name || gp)).join('×')}）` : '';
        return `<button class="mon-chip-link" data-modal-mon="${pm.id}" type="button"><img src="${esc(imgProxy(pm.icon))}" alt="">${esc(pm.name)}${subHint ? `<span class="mon-submeta">${esc(subHint)}</span>` : ''}</button>`;
      }).join(' <span style="font-weight:700;">×</span> ');
      const kind = r.k === 'special' ? '特殊配種' : r.k === 'fourParent' ? '4體配種' : `系統配種 (${r.rank}級)`;
      return `<div style="margin:6px 0;display:flex;flex-wrap:wrap;gap:6px;align-items:center;"><span class="num-pill">${esc(kind)}</span> ${chips}</div>`;
    }

    const maxStats = [3200, 1400, 1400, 1400, 1400, 1400];
    const statBars = (m.stats && m.stats.length === 6)
      ? m.stats.map((v, i) => `
        <div class="stat-bar-row">
          <span>${STAT_NAMES[i]}</span>
          <strong>${v}</strong>
          <div class="stat-track"><div class="stat-fill" style="width:${Math.min(100, Math.round((v / maxStats[i]) * 100))}%"></div></div>
        </div>`).join('') + `<div class="mon-submeta" style="margin-top:6px;">能力總合：<strong>${m.total}</strong>${sr ? `（全 ${sr.outOf} 隻中第 <strong>${sr.totalRank}</strong> 名）` : ''}</div>`
      : '<div class="empty-state">無基礎能力值資料</div>';

    const traitRows = (list, szLabel) => (list || []).map(([tid, lv]) => {
      const tr = state.traitById.get(tid);
      return tr ? `<tr><td>${szLabel}</td><td>Lv${lv}</td><td><strong>${esc(tr.name)}</strong></td><td>${esc(tr.effect)}</td></tr>` : '';
    }).join('');

    const innSkillsHtml = inn
      ? `<p><strong>${esc(inn.name)}</strong></p>
         <table class="data-table"><thead><tr><th>SP</th><th>習得內容</th><th>效果</th></tr></thead><tbody>
         ${inn.learns.map(renderLearnRow).join('')}
         </tbody></table>`
      : '<div class="empty-state">無固有技能樹資料</div>';

    body.innerHTML = `
      <div class="target-summary" style="margin:0;">
        <div class="target-left">
          <span class="num-pill">#${m.dex || m.id}</span>
          <img src="${esc(imgProxy(m.icon))}" alt="${esc(m.name)}">
          <div>
            <strong style="font-size:18px;">${esc(m.name)} <span style="font-size:13px;color:var(--muted);">${esc(m.en)}</span></strong>
            <div class="mon-submeta">${esc(m.rank)}級 · ${esc(m.familyZh)}${m.dex ? ' · 圖鑑 No.' + m.dex : ''}</div>
          </div>
        </div>
        <div class="target-right">
          <button class="btn btn-sm ${own ? 'btn-primary' : ''}" id="modalOwnBtn" type="button">${own ? '✓ 已持有' : '設為已持有'}</button>
          <button class="btn btn-sm btn-primary" id="modalOpenTreeBtn" type="button">在完整配種樹開啟 →</button>
          <a class="btn btn-sm" href="${esc(articleUrl(m.gwUrl, m.name))}">GameWith 原頁 ↗</a>
        </div>
      </div>

      <div class="panel-box">
        <div class="panel-head"><h3>預載配種樹與取得途徑</h3></div>
        ${m.scout.length ? `<p style="margin:4px 0 8px;"><strong>原野馴服：</strong>${esc(m.scout.join('、'))}</p>` : ''}
        ${m.other.length ? `<p style="margin:4px 0 8px;"><strong>其他取得：</strong>${esc(m.other.join('、'))}</p>` : ''}
        ${m.recipes.length ? m.recipes.map(renderMiniRec).join('') : '<div class="mon-submeta">無配種合成配方。</div>'}
      </div>

      ${ti ? `
        <div class="panel-box">
          <div class="panel-head"><h3>強度評價（${esc(ti.roleZh)}）</h3><span class="num-pill">${esc(ti.tier === 'SS' ? 'S 級' : ti.tier === 'S' ? 'A 級' : ti.tier)}</span></div>
          <ul style="margin:6px 0 0;padding-left:18px;font-size:13.5px;">${ti.summary.map((s) => `<li>${esc(s.replace(/^[•・]\s*/, ''))}</li>`).join('')}</ul>
        </div>` : ''}

      <div class="tree-lower-grid">
        <div class="panel-box">
          <div class="panel-head"><h3>基礎能力值上限</h3></div>
          ${statBars}
        </div>
        <div class="panel-box">
          <div class="panel-head"><h3>弱點與屬性抗性（S / L 尺寸）</h3></div>
          <div id="modalExtraResist"><span class="mon-submeta">正在載入即時抗性資料...</span></div>
        </div>
      </div>

      <div class="panel-box">
        <div class="panel-head"><h3>持有特性（S 尺寸 / L 尺寸追加）</h3></div>
        <table class="data-table">
          <thead><tr><th>尺寸</th><th>等級</th><th>特性</th><th>效果</th></tr></thead>
          <tbody>${traitRows(m.traitsS, 'S尺寸')}${traitRows(m.traitsL, 'L尺寸追加')}</tbody>
        </table>
      </div>

      <div class="panel-box">
        <div class="panel-head"><h3>固有技能樹</h3></div>
        ${innSkillsHtml}
      </div>
    `;

    document.getElementById('modalOwnBtn').addEventListener('click', () => {
      toggleOwned(m.id);
      openMonsterModal(m.id);
    });
    document.getElementById('modalOpenTreeBtn').addEventListener('click', () => {
      modal.hidden = true;
      openBreedingTree(m.id);
    });
    body.querySelectorAll('[data-modal-mon]').forEach((b) => {
      b.addEventListener('click', () => openMonsterModal(Number(b.dataset.modalMon)));
    });

    try {
      const resp = await fetch('/api/monster-extra?v=2&slug=' + encodeURIComponent(m.slug));
      const extra = await resp.json();
      const el = document.getElementById('modalExtraResist');
      if (!el) return;
      if (extra.resistances && extra.resistances.length) {
        el.innerHTML = extra.resistances.map((r) => `
          <div style="margin-bottom:10px;">
            <strong style="font-size:12.5px;">${esc(r.heading)}</strong>
            <table class="data-table"><tbody>
              ${r.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}
            </tbody></table>
          </div>`).join('');
      } else {
        el.innerHTML = `<span class="mon-submeta">暫無法即時擷取抗性表，可點擊上方「GameWith 原頁」檢視。</span>`;
      }
    } catch {
      const el = document.getElementById('modalExtraResist');
      if (el) el.innerHTML = '<span class="mon-submeta">離線模式下無法讀取即時抗性表。</span>';
    }
  }

  function openOwnedModal() {
    const modal = document.getElementById('ownedModal');
    const body = document.getElementById('ownedModalBody');
    const ownedList = [...state.owned].map((id) => state.monById.get(id)).filter(Boolean);
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span>已標記持有 <strong>${ownedList.length}</strong> 隻怪物（儲存於本機瀏覽器，自動剪枝配種樹）</span>
        ${ownedList.length ? `<button id="clearOwnedAll" class="btn btn-xs" type="button">全部清除</button>` : ''}
      </div>
      <div class="checklist-body">
        ${ownedList.length ? ownedList.map((m) => `
          <div class="checklist-row">
            <div class="checklist-left"><img src="${esc(imgProxy(m.icon))}" alt=""><strong>${esc(m.name)}</strong> <span class="mon-submeta">${esc(m.rank)}級</span></div>
            <button class="btn btn-xs" data-rm-own="${m.id}" type="button">移除</button>
          </div>`).join('') : '<div class="empty-state">尚未標記任何已持有怪物。</div>'}
      </div>`;
    modal.hidden = false;
    const clr = document.getElementById('clearOwnedAll');
    if (clr) {
      clr.addEventListener('click', () => {
        state.owned.clear();
        saveJson('dqm4:owned', []);
        updateOwnedBadge();
        openOwnedModal();
        renderActiveTab();
      });
    }
    body.querySelectorAll('[data-rm-own]').forEach((b) => {
      b.addEventListener('click', () => {
        toggleOwned(Number(b.dataset.rmOwn));
        openOwnedModal();
        renderActiveTab();
      });
    });
  }

  // ---- TAB 4: TIER LISTS & STAT RANKING ----
  function switchTierSub(sub) {
    state.tierSub = sub;
    document.querySelectorAll('#tierSubTabs .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.tierTab === sub));
    document.getElementById('tier-story-view').hidden = sub !== 'story';
    document.getElementById('tier-meta-view').hidden = sub !== 'meta';
    document.getElementById('tier-stats-view').hidden = sub !== 'stats';
    renderTiersTab();
  }

  function renderTiersTab() {
    if (state.tierSub === 'story') renderStoryTiers();
    else if (state.tierSub === 'meta') renderMetaTiers();
    else renderStatRanking();
  }

  function renderStoryTiers() {
    const wrap = document.getElementById('tier-story-view');
    const chipFor = (id, name) => {
      const m = state.monById.get(id);
      if (!m) return `<span class="num-pill">${esc(name)}</span>`;
      return `<button class="mon-chip-link" data-tier-mon="${m.id}" type="button"><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)} (${esc(m.rank)})</button>`;
    };

    wrap.innerHTML = state.db.storyTiers.map((ph) => `
      <div class="phase-card">
        <h3>${esc(ph.phase)}</h3>
        <p class="panel-note">${esc(ph.summary)}</p>
        <div class="party-bar">
          <strong>推薦隊伍：</strong>
          ${ph.party.main.map((nm, idx) => chipFor(ph.partyIds.main[idx], nm)).join('')}
          ${ph.party.sub.length ? `<span class="mon-submeta" style="margin-left:8px;">後備：</span>` + ph.party.sub.map((nm, idx) => chipFor(ph.partyIds.sub[idx], nm)).join('') : ''}
        </div>
        <div class="picks-grid">
          ${ph.picks.map((pk) => {
            const m = pk.monsterId ? state.monById.get(pk.monsterId) : null;
            return `
              <div class="pick-box">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <div style="display:flex;align-items:center;gap:8px;">
                    ${m ? `<img src="${esc(imgProxy(m.icon))}" alt="" width="32" height="32" style="object-fit:contain;">` : ''}
                    <div>
                      <strong>${esc(pk.name)}</strong> <span class="num-pill">${esc(pk.role)}</span>
                      <div class="mon-submeta">配合／入手：${esc(pk.recipe)}</div>
                    </div>
                  </div>
                  ${m ? `<button class="btn btn-xs" data-tier-tree="${m.id}" type="button">配種樹</button>` : ''}
                </div>
                <ul>${pk.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
              </div>`;
          }).join('')}
        </div>
      </div>
    `).join('');

    wrap.querySelectorAll('[data-tier-mon]').forEach((b) => b.addEventListener('click', () => openMonsterModal(Number(b.dataset.tierMon))));
    wrap.querySelectorAll('[data-tier-tree]').forEach((b) => b.addEventListener('click', () => openBreedingTree(Number(b.dataset.tierTree))));
  }

  function renderMetaTiers() {
    const wrap = document.getElementById('tier-meta-view');
    const roles = [['all', '全部定位'], ['attacker', '攻擊手'], ['debuffer', '減益'], ['tank', '坦克'], ['support', '輔助']];
    const items = state.db.tierList.items.filter((t) => {
      if (state.metaRole !== 'all' && t.role !== state.metaRole) return false;
      if (state.metaEl !== 'all' && !t.elements.includes(state.metaEl)) return false;
      if (state.metaSize !== 'all' && !t.sizes.includes(state.metaSize)) return false;
      return true;
    });

    const tierMap = new Map();
    items.forEach((it) => {
      const k = it.tier === 'SS' ? 'S級' : it.tier === 'S' ? 'A級' : it.tier === 'A' ? 'B級' : it.tier;
      if (!tierMap.has(k)) tierMap.set(k, []);
      tierMap.get(k).push(it);
    });

    wrap.innerHTML = `
      <div class="buff-bar">
        <div class="chip-row">
          ${roles.map(([k, lbl]) => `<button class="chip-btn ${state.metaRole === k ? 'active' : ''}" data-mrole="${k}" type="button">${lbl}</button>`).join('')}
        </div>
        <select id="metaElSel" class="select-ctrl">
          <option value="all">全部屬性</option>
          ${state.db.taxonomy.elements.map((e) => `<option value="${e.key}" ${state.metaEl === e.key ? 'selected' : ''}>${esc(e.label)}屬性</option>`).join('')}
        </select>
        <select id="metaSizeSel" class="select-ctrl">
          <option value="all">S / L 尺寸不限</option>
          <option value="S" ${state.metaSize === 'S' ? 'selected' : ''}>S 尺寸</option>
          <option value="L" ${state.metaSize === 'L' ? 'selected' : ''}>L 尺寸</option>
        </select>
      </div>
      ${[...tierMap.entries()].map(([tierLbl, arr]) => `
        <div class="tier-table-row">
          <div class="tier-badge-col"><span>${esc(tierLbl)}</span><span class="mon-submeta">${arr.length}隻</span></div>
          <div class="tier-icons-col">
            ${arr.map((it) => {
              const m = state.monById.get(it.id);
              return m ? `<button class="mon-chip-link" data-meta-mon="${m.id}" type="button"><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)} <span class="mon-submeta">${esc(it.roleZh)}</span></button>` : '';
            }).join('')}
          </div>
        </div>
      `).join('')}
      <h3 style="margin-top:24px;">評價重點一覽（點擊怪物可看完整資料）</h3>
      <div class="picks-grid">
        ${items.slice(0, 24).map((it) => {
          const m = state.monById.get(it.id);
          return `
            <div class="pick-box">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <button class="mon-name-btn" data-meta-mon="${it.id}" type="button">${m ? `<img src="${esc(imgProxy(m.icon))}" width="24" height="24" style="vertical-align:middle;margin-right:6px;">` : ''}${esc(it.name)}</button>
                <span class="num-pill">${esc(it.roleZh)} · ${esc(it.sizes.join('/'))}</span>
              </div>
              <ul>${it.summary.map((s) => `<li>${esc(s.replace(/^[•・]\s*/, ''))}</li>`).join('')}</ul>
            </div>`;
        }).join('')}
      </div>
    `;

    wrap.querySelectorAll('[data-mrole]').forEach((b) => b.addEventListener('click', () => { state.metaRole = b.dataset.mrole; renderMetaTiers(); }));
    document.getElementById('metaElSel').addEventListener('change', (e) => { state.metaEl = e.target.value; renderMetaTiers(); });
    document.getElementById('metaSizeSel').addEventListener('change', (e) => { state.metaSize = e.target.value; renderMetaTiers(); });
    wrap.querySelectorAll('[data-meta-mon]').forEach((b) => b.addEventListener('click', () => openMonsterModal(Number(b.dataset.metaMon))));
  }

  function renderStatRanking() {
    const wrap = document.getElementById('tier-stats-view');
    const metrics = [['total', '合計'], ['0', 'HP'], ['1', 'MP'], ['2', '攻擊力'], ['3', '守備力'], ['4', '速度'], ['5', '智力']];
    const capVal = RANK_ORDER[state.statRankCap] || 9;

    const computeVal = (base, idx) => {
      let v = base;
      if (state.statSize === 'L') v = Math.round(v * (idx === 0 ? 1.5 : 1.1));
      if (state.statBuffs.family) v = Math.round(v * 1.1);
      if (state.statBuffs.sparkle) v = Math.round(v * 1.1);
      if (state.statBuffs.boost4) v += (idx === 0 ? 400 : 200);
      if (state.statBuffs.acc110) v += 110;
      if (state.statBuffs.inBattle) v = Math.round(v * 1.2);
      return v;
    };

    const rows = state.db.monsters
      .filter((m) => m.stats && m.stats.length === 6 && (RANK_ORDER[m.rank] || 0) <= capVal)
      .map((m) => {
        const calc = m.stats.map((v, i) => computeVal(v, i));
        const tot = calc.reduce((a, b) => a + b, 0);
        const keyVal = state.statMetric === 'total' ? tot : calc[Number(state.statMetric)];
        return { m, calc, tot, keyVal };
      })
      .sort((a, b) => b.keyVal - a.keyVal)
      .slice(0, 80);

    wrap.innerHTML = `
      <div class="buff-bar">
        <select id="statMetricSel" class="select-ctrl">
          ${metrics.map(([k, l]) => `<option value="${k}" ${state.statMetric === k ? 'selected' : ''}>排行指標：${l}</option>`).join('')}
        </select>
        <select id="statCapSel" class="select-ctrl">
          ${[...state.db.taxonomy.ranks].reverse().map((r) => `<option value="${r}" ${state.statRankCap === r ? 'selected' : ''}>${r} 級以下</option>`).join('')}
        </select>
        <select id="statSizeSel" class="select-ctrl">
          <option value="S" ${state.statSize === 'S' ? 'selected' : ''}>S 尺寸</option>
          <option value="L" ${state.statSize === 'L' ? 'selected' : ''}>L 尺寸 (HP×1.5 / 餘×1.1)</option>
        </select>
        <label class="inline-check"><input type="checkbox" data-sbuff="family" ${state.statBuffs.family ? 'checked' : ''}> 系統加成 (+10%)</label>
        <label class="inline-check"><input type="checkbox" data-sbuff="sparkle" ${state.statBuffs.sparkle ? 'checked' : ''}> 閃閃發光 (+10%)</label>
        <label class="inline-check"><input type="checkbox" data-sbuff="boost4" ${state.statBuffs.boost4 ? 'checked' : ''}> 技能「能力提升4」</label>
        <label class="inline-check"><input type="checkbox" data-sbuff="acc110" ${state.statBuffs.acc110 ? 'checked' : ''}> +110 飾品</label>
        <label class="inline-check"><input type="checkbox" data-sbuff="inBattle" ${state.statBuffs.inBattle ? 'checked' : ''}> 戰鬥中強化 (×1.2)</label>
      </div>
      <div style="overflow-x:auto;">
        <table class="data-table">
          <thead><tr><th>#</th><th>怪物</th><th>階級</th><th>HP</th><th>MP</th><th>攻擊</th><th>守備</th><th>速度</th><th>智力</th><th>合計</th></tr></thead>
          <tbody>
            ${rows.map((r, i) => `
              <tr>
                <td>${i + 1}</td>
                <td><button class="mon-name-btn" data-st-mon="${r.m.id}" type="button"><img src="${esc(imgProxy(r.m.icon))}" width="24" height="24" style="vertical-align:middle;margin-right:6px;">${esc(r.m.name)}</button></td>
                <td>${esc(r.m.rank)}</td>
                ${r.calc.map((v) => `<td>${v}</td>`).join('')}
                <td><strong>${r.tot}</strong></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('statMetricSel').addEventListener('change', (e) => { state.statMetric = e.target.value; renderStatRanking(); });
    document.getElementById('statCapSel').addEventListener('change', (e) => { state.statRankCap = e.target.value; renderStatRanking(); });
    document.getElementById('statSizeSel').addEventListener('change', (e) => { state.statSize = e.target.value; renderStatRanking(); });
    wrap.querySelectorAll('[data-sbuff]').forEach((cb) => cb.addEventListener('change', () => {
      state.statBuffs[cb.dataset.sbuff] = cb.checked;
      renderStatRanking();
    }));
    wrap.querySelectorAll('[data-st-mon]').forEach((b) => b.addEventListener('click', () => openMonsterModal(Number(b.dataset.stMon))));
  }

  // ---- TAB 5: CODEX (OPTION 1: PICKER + PAGINATED GRID/TABLE + MODAL) ----
  const CODEX_KIND_ZH = {
    talents: '技能樹',
    abilities: '特技與咒文',
    traits: '特性',
    items: '道具與飾品',
  };

  function getCodexAllItems(kind) {
    if (kind === 'talents') return state.db.talents;
    if (kind === 'abilities') return state.db.abilities;
    if (kind === 'traits') return state.db.traits;
    return state.db.items;
  }

  function openCodexPicker() {
    const picker = document.getElementById('codexPicker');
    const menu = document.getElementById('codexPickerMenu');
    const trigger = document.getElementById('codexPickerTrigger');
    const inp = document.getElementById('codexPickerSearch');
    picker.classList.add('open');
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    inp.value = '';
    renderCodexPickerList('');
    inp.focus();
  }

  function closeCodexPicker() {
    const picker = document.getElementById('codexPicker');
    const menu = document.getElementById('codexPickerMenu');
    const trigger = document.getElementById('codexPickerTrigger');
    if (!picker || !menu) return;
    picker.classList.remove('open');
    menu.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function renderCodexPickerList(raw) {
    const listEl = document.getElementById('codexPickerList');
    if (!listEl || !state.db) return;
    const kind = state.codexKind;
    const q = raw.trim().toLowerCase();
    const all = getCodexAllItems(kind);
    const matches = (q
      ? all.filter((it) => it.name.toLowerCase().includes(q) || (it.effect || '').toLowerCase().includes(q))
      : all
    ).slice(0, 80);

    listEl.innerHTML = matches.map((it) => {
      const key = kind === 'items' ? it.slug : it.id;
      const meta = kind === 'talents'
        ? `${it.learns.length} 項習得`
        : kind === 'abilities'
        ? `MP ${it.mp ?? '—'}`
        : kind === 'traits'
        ? `${it.owners.length} 隻`
        : it.categoryZh;
      return `
        <button class="picker-item" role="option" data-cpick-key="${esc(key)}" type="button">
          ${it.icon ? `<img class="picker-icon" src="${esc(imgProxy(it.icon))}" alt="" loading="lazy">` : ''}
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.name)}</span>
          <span class="num-pill">${esc(meta)}</span>
        </button>`;
    }).join('') || '<div class="empty-state" style="padding:12px;">找不到符合的項目。</div>';

    listEl.querySelectorAll('[data-cpick-key]').forEach((b) => {
      b.addEventListener('click', () => {
        const rawKey = b.dataset.cpickKey;
        const parsedKey = (kind === 'talents' || kind === 'traits') ? Number(rawKey) : rawKey;
        closeCodexPicker();
        openCodexModal(kind, parsedKey);
      });
    });
  }

  function talentPreviewLine(t) {
    const names = [];
    for (const entry of (t.learns || [])) {
      if (entry[1] === 'a') {
        const ab = state.abilityById.get(entry[2]);
        if (ab) names.push(ab.name);
      } else if (entry[1] === 't') {
        const tr = state.traitById.get(entry[2]);
        if (tr) names.push(tr.name);
      }
      if (names.length >= 4) break;
    }
    return names.length ? names.join(' · ') : '能力值被動強化技能樹';
  }

  function renderCodexTab() {
    const kind = state.codexKind;
    const q = state.codexQuery.trim().toLowerCase();
    const filtWrap = document.getElementById('codexFilters');
    const bodyWrap = document.getElementById('codexBody');
    const countEl = document.getElementById('codexResultCount');
    const pgWrap = document.getElementById('codexPagination');

    document.querySelectorAll('#codexSubTabs .seg-btn').forEach((x) => x.classList.toggle('active', x.dataset.codex === kind));
    const allCount = getCodexAllItems(kind).length;
    document.getElementById('codexPickerLabel').textContent = `快速跳轉：搜尋${CODEX_KIND_ZH[kind]}（共 ${allCount} 項）`;

    let rows = [];
    let cats = [];
    const elMap = new Map(state.db.taxonomy.elements.map((e) => [e.key, e.label]));

    if (kind === 'talents') {
      cats = [['all', '全部'], ['atkElements', '屬性攻擊'], ['atkStatuses', '異常狀態'], ['stats', '能力提升'], ['guardElements', '耐性防護'], ['innate', '怪物固有']];
      rows = state.db.talents.filter((t) => {
        if (state.codexCat === 'innate' && !(t.owners && t.owners.length)) return false;
        if (state.codexCat !== 'all' && state.codexCat !== 'innate' && !(t.f && t.f[state.codexCat] && t.f[state.codexCat].length)) return false;
        if (q) {
          const hitName = t.name.toLowerCase().includes(q);
          const hitPrev = talentPreviewLine(t).toLowerCase().includes(q);
          if (!hitName && !hitPrev) return false;
        }
        return true;
      });
    } else if (kind === 'abilities') {
      cats = [['all', '全部'], ['attack', '攻擊'], ['heal', '回復'], ['support', '輔助']];
      rows = state.db.abilities.filter((a) => {
        if (state.codexCat !== 'all' && a.type !== state.codexCat) return false;
        if (state.codexEl !== 'all' && a.element !== state.codexEl) return false;
        if (q && !a.name.toLowerCase().includes(q) && !a.effect.toLowerCase().includes(q)) return false;
        return true;
      });
    } else if (kind === 'traits') {
      cats = [['all', '全部'], ...Object.entries(state.db.taxonomy.traitCategories)];
      rows = state.db.traits.filter((tr) => {
        if (state.codexCat !== 'all' && !(tr.categories || []).includes(state.codexCat)) return false;
        if (q && !tr.name.toLowerCase().includes(q) && !tr.effect.toLowerCase().includes(q)) return false;
        return true;
      });
    } else {
      cats = [['all', '全部'], ...state.db.taxonomy.itemCategories.map((c) => [c.code, c.label])];
      rows = state.db.items.filter((it) => {
        if (state.codexCat !== 'all' && it.category !== state.codexCat) return false;
        if (q && !it.name.toLowerCase().includes(q) && !it.effect.toLowerCase().includes(q)) return false;
        return true;
      });
    }

    let filterHtml = cats.map(([k, lbl]) => `<button class="chip-btn ${state.codexCat === k ? 'active' : ''}" data-ccat="${esc(k)}" type="button">${esc(lbl)}</button>`).join('');
    if (kind === 'abilities') {
      filterHtml += `<span style="width:1px;background:var(--grid);margin:0 4px;"></span>`;
      filterHtml += `<button class="chip-btn ${state.codexEl === 'all' ? 'active' : ''}" data-cel="all" type="button">全屬性</button>`;
      filterHtml += state.db.taxonomy.elements.map((e) => `<button class="chip-btn ${state.codexEl === e.key ? 'active' : ''}" data-cel="${esc(e.key)}" type="button">${esc(e.label)}</button>`).join('');
    }
    filtWrap.innerHTML = filterHtml;
    filtWrap.querySelectorAll('[data-ccat]').forEach((b) => b.addEventListener('click', () => {
      state.codexCat = b.dataset.ccat;
      state.codexPage = 1;
      renderCodexTab();
    }));
    filtWrap.querySelectorAll('[data-cel]').forEach((b) => b.addEventListener('click', () => {
      state.codexEl = b.dataset.cel;
      state.codexPage = 1;
      renderCodexTab();
    }));

    const pageSize = kind === 'abilities' ? 20 : 18;
    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
    if (state.codexPage > totalPages) state.codexPage = totalPages;
    const startIdx = (state.codexPage - 1) * pageSize;
    const slice = rows.slice(startIdx, startIdx + pageSize);
    countEl.textContent = rows.length
      ? `顯示第 ${startIdx + 1}–${startIdx + slice.length} 項，共 ${rows.length} 項（第 ${state.codexPage} / ${totalPages} 頁）`
      : '沒有符合條件的項目';

    if (!slice.length) {
      bodyWrap.innerHTML = '<div class="empty-state">找不到符合條件的項目，請調整篩選或搜尋關鍵字。</div>';
    } else if (kind === 'abilities') {
      bodyWrap.innerHTML = `
        <div class="leaves-table-wrap">
          <table class="data-table">
            <thead><tr><th>特技名稱</th><th>MP</th><th>種類／屬性</th><th>效果說明</th><th>習得來源</th></tr></thead>
            <tbody>
              ${slice.map((a) => `
                <tr class="codex-table-row" data-copen="${esc(a.id)}">
                  <td><strong>${esc(a.name)}</strong></td>
                  <td><span class="num-pill">${a.mp ?? '—'}</span></td>
                  <td>${esc(state.db.taxonomy.attackTypes[a.attackType] || a.type)}${a.element ? ' · ' + esc(elMap.get(a.element) || a.element) : ''}</td>
                  <td>${esc(a.effect)}</td>
                  <td><span class="num-pill">${(a.talents || []).length} 個技能樹</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } else if (kind === 'talents') {
      bodyWrap.innerHTML = `<div class="codex-card-grid">` + slice.map((t) => {
        const els = (t.f?.atkElements || []).slice(0, 3).map((e) => `<span class="st-tag st-tag-family">${esc(elMap.get(e) || e)}</span>`).join('');
        const ownTag = (t.owners || []).length ? `<span class="st-tag st-tag-base">固有 ${t.owners.length} 隻</span>` : `<span class="st-tag">進化／組合</span>`;
        return `
          <button class="codex-card" data-copen="${t.id}" type="button">
            <div class="codex-card-top">
              <span class="codex-card-title">${esc(t.name)}</span>
              <span class="num-pill">${t.learns.length} 項</span>
            </div>
            <div class="codex-card-preview">${esc(talentPreviewLine(t))}</div>
            <div class="codex-card-tags">${ownTag}${els}</div>
          </button>`;
      }).join('') + `</div>`;
    } else if (kind === 'traits') {
      bodyWrap.innerHTML = `<div class="codex-card-grid">` + slice.map((tr) => {
        const sCnt = tr.owners.filter((o) => o[1] === 'S').length;
        const lCnt = tr.owners.filter((o) => o[1] === 'L').length;
        const catTags = (tr.categories || []).slice(0, 2).map((c) => `<span class="st-tag">${esc(state.db.taxonomy.traitCategories[c] || c)}</span>`).join('');
        return `
          <button class="codex-card" data-copen="${tr.id}" type="button">
            <div class="codex-card-top">
              <span class="codex-card-title">${esc(tr.name)}</span>
              <span class="num-pill">${tr.owners.length} 隻</span>
            </div>
            <div class="codex-card-preview">${esc(tr.effect)}</div>
            <div class="codex-card-tags">${catTags}<span class="st-tag st-tag-base">S:${sCnt} · L:${lCnt}</span></div>
          </button>`;
      }).join('') + `</div>`;
    } else {
      bodyWrap.innerHTML = `<div class="codex-card-grid">` + slice.map((it) => `
        <button class="codex-card" data-copen="${esc(it.slug)}" type="button">
          <div class="codex-card-top">
            <span class="codex-card-title">${it.icon ? `<img src="${esc(imgProxy(it.icon))}" alt="" loading="lazy">` : ''}${esc(it.name)}</span>
            <span class="num-pill">${esc(it.categoryZh)}</span>
          </div>
          <div class="codex-card-preview">${esc(it.effect)}</div>
          <div class="codex-card-tags">
            ${it.mapLocs.length ? `<span class="st-tag st-tag-base">地圖 ${it.mapLocs.length} 處</span>` : ''}
            ${it.dropMonsterIds.length ? `<span class="st-tag st-tag-special">掉落 ${it.dropMonsterIds.length} 隻</span>` : ''}
          </div>
        </button>`).join('') + `</div>`;
    }

    bodyWrap.querySelectorAll('[data-copen]').forEach((el) => {
      el.addEventListener('click', () => {
        const rawKey = el.dataset.copen;
        const parsedKey = (kind === 'talents' || kind === 'traits') ? Number(rawKey) : rawKey;
        openCodexModal(kind, parsedKey);
      });
    });

    // Pagination bar
    let pHtml = '';
    if (totalPages > 1) {
      pHtml += `<button class="btn btn-xs" data-cpg="${Math.max(1, state.codexPage - 1)}" ${state.codexPage === 1 ? 'disabled' : ''}>← 上一頁</button>`;
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - state.codexPage) <= 2) {
          pHtml += `<button class="btn btn-xs ${i === state.codexPage ? 'btn-primary' : ''}" data-cpg="${i}">${i}</button>`;
        } else if (Math.abs(i - state.codexPage) === 3) {
          pHtml += `<span class="mon-submeta" style="padding:0 4px;">…</span>`;
        }
      }
      pHtml += `<button class="btn btn-xs" data-cpg="${Math.min(totalPages, state.codexPage + 1)}" ${state.codexPage === totalPages ? 'disabled' : ''}>下一頁 →</button>`;
    }
    pgWrap.innerHTML = pHtml;
    pgWrap.querySelectorAll('[data-cpg]').forEach((b) => {
      b.addEventListener('click', () => {
        state.codexPage = Number(b.dataset.cpg);
        renderCodexTab();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function openCodexModal(kind, key) {
    const modal = document.getElementById('codexModal');
    const titleEl = document.getElementById('codexModalTitle');
    const body = document.getElementById('codexModalBody');
    let html = '';

    if (kind === 'talents') {
      const t = state.talentById.get(key);
      if (!t) return;
      titleEl.textContent = `技能樹：${t.name}`;
      const ownersHtml = (t.owners || []).map((mid) => {
        const m = state.monById.get(mid);
        return m ? `<button class="mon-chip-link" data-cdx-mon="${m.id}" type="button"><span class="st-num">${esc(monsterNumLabel(m))}</span><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)} <span class="rank-badge rank-${esc(m.rank)}">${esc(m.rank)}</span></button>` : '';
      }).join('');
      html = `
        <div class="panel-box">
          <div class="panel-head"><h3>SP 習得表（共 ${t.learns.length} 項）</h3></div>
          <table class="data-table"><thead><tr><th>SP</th><th>習得內容</th><th>效果</th></tr></thead><tbody>
            ${t.learns.map(renderLearnRow).join('')}
          </tbody></table>
        </div>
        <div class="panel-box">
          <div class="panel-head"><h3>天生持有此技能樹的怪物 (${t.owners.length})</h3></div>
          <div class="chip-row">${ownersHtml || '<span class="mon-submeta">須透過技能進化／組合取得</span>'}</div>
        </div>`;
    } else if (kind === 'abilities') {
      const ab = state.abilityById.get(key);
      if (!ab) return;
      titleEl.textContent = `特技與咒文：${ab.name}`;
      const tChips = (ab.talents || []).map(([tslug, sp]) => {
        const t = state.talentBySlug.get(tslug);
        return t ? `<button class="chip-btn" data-cdx-tal="${t.id}" type="button">${esc(t.name)} (${sp} SP)</button>` : '';
      }).join('');
      html = `
        <div class="panel-box">
          <p style="margin:0 0 8px;font-size:15px;">${esc(ab.effect)}</p>
          <p class="mon-submeta" style="margin:0;">消耗 MP：${ab.mp ?? '—'} · 種類：${esc(state.db.taxonomy.attackTypes[ab.attackType] || ab.type)} · 目標：${esc(ab.target)}</p>
        </div>
        <div class="panel-box">
          <div class="panel-head"><h3>可習得此特技的技能樹 (${(ab.talents || []).length})</h3></div>
          <div class="chip-row">${tChips || '<span class="mon-submeta">無</span>'}</div>
        </div>`;
    } else if (kind === 'traits') {
      const tr = state.traitById.get(key);
      if (!tr) return;
      titleEl.textContent = `特性：${tr.name}`;
      const sOwners = tr.owners.filter((o) => o[1] === 'S');
      const lOwners = tr.owners.filter((o) => o[1] === 'L');
      const chip = ([mid, sz, lv]) => {
        const m = state.monById.get(mid);
        return m ? `<button class="mon-chip-link" data-cdx-mon="${m.id}" type="button"><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)} (Lv${lv})</button>` : '';
      };
      html = `
        <div class="panel-box"><p style="margin:0;font-size:15px;">${esc(tr.effect)}</p></div>
        <div class="panel-box">
          <div class="panel-head"><h3>S 尺寸學會的怪物 (${sOwners.length})</h3></div>
          <div class="chip-row">${sOwners.slice(0, 60).map(chip).join('') || '<span class="mon-submeta">無</span>'}</div>
        </div>
        <div class="panel-box">
          <div class="panel-head"><h3>L 尺寸追加學會 (${lOwners.length})</h3></div>
          <div class="chip-row">${lOwners.slice(0, 60).map(chip).join('') || '<span class="mon-submeta">無</span>'}</div>
        </div>`;
    } else {
      const it = state.db.items.find((x) => x.slug === key);
      if (!it) return;
      titleEl.textContent = `道具：${it.name}`;
      html = `
        <div class="panel-box">
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;">
            ${it.icon ? `<img src="${esc(imgProxy(it.icon))}" width="44" height="44" alt="">` : ''}
            <div><strong style="font-size:16px;">${esc(it.name)}</strong><div><span class="num-pill">${esc(it.categoryZh)}</span></div></div>
          </div>
          <p style="margin:0;">${esc(it.effect)}</p>
        </div>
        ${it.mapLocs.length ? `<div class="panel-box"><div class="panel-head"><h3>地圖取得位置</h3></div><p style="margin:0;">${esc(it.mapLocs.join('、'))}</p></div>` : ''}
        ${it.otherLocs.length ? `<div class="panel-box"><div class="panel-head"><h3>其他來源</h3></div><p style="margin:0;">${esc(it.otherLocs.join('、'))}</p></div>` : ''}
        ${it.dropMonsterIds.length ? `<div class="panel-box"><div class="panel-head"><h3>掉落怪物 (${it.dropMonsterIds.length})</h3></div><div class="chip-row">${it.dropMonsterIds.map((mid) => {
          const m = state.monById.get(mid);
          return m ? `<button class="mon-chip-link" data-cdx-mon="${m.id}" type="button"><img src="${esc(imgProxy(m.icon))}" alt="">${esc(m.name)}</button>` : '';
        }).join('')}</div></div>` : ''}`;
    }

    body.innerHTML = html;
    modal.hidden = false;

    body.querySelectorAll('[data-cdx-mon]').forEach((b) => {
      b.addEventListener('click', () => {
        modal.hidden = true;
        openMonsterModal(Number(b.dataset.cdxMon));
      });
    });
    body.querySelectorAll('[data-cdx-tal]').forEach((b) => {
      b.addEventListener('click', () => openCodexModal('talents', Number(b.dataset.cdxTal)));
    });
  }

  // ---- TAB 6: INTERACTIVE MAP (2 MODES: AREA MAP + MONSTER SEARCH) ----
  const PIN_TYPE_ZH = {
    monster: '原野怪物',
    strong: '強敵',
    grass: '稀有出現',
  };

  function switchMapMode(mode) {
    state.mapMode = mode;
    document.querySelectorAll('#mapModeTabs .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mapMode === mode));
    document.getElementById('mapAreaView').hidden = mode !== 'area';
    document.getElementById('mapMonsterView').hidden = mode !== 'monster';
    document.getElementById('mapGame8View').hidden = mode !== 'game8';
    document.getElementById('mapAreaProgressWrap').hidden = mode !== 'area';
    if (mode === 'area') {
      renderMapTypeBar();
      renderMapCanvas();
      renderMapAreaMonstersTable();
      updateMapProgress();
    } else if (mode === 'monster') {
      renderMapMonsterMode();
    } else {
      renderGame8MapMode();
    }
  }

  function jumpToAreaMapPin(mapId, monsterId) {
    state.currentMapId = mapId;
    document.getElementById('mapAreaSelect').value = mapId;
    state.hiddenMapTypes.delete('monster');
    state.hiddenMapTypes.delete('strong');
    state.hiddenMapTypes.delete('grass');
    switchTab('map');
    switchMapMode('area');
    setTimeout(() => {
      const pins = state.db.mapData.pins.filter((p) => p.map === mapId && p.monster === monsterId);
      if (pins.length && state.leafletMap) {
        state.leafletMap.flyTo(pins[0].pos, 2.5, { duration: 0.4 });
        showMapPinDetail(pins[0]);
      }
    }, 120);
  }

  function renderMapTab() {
    switchMapMode(state.mapMode);
  }

  function renderMapTypeBar() {
    const bar = document.getElementById('mapTypeToggles');
    const mapPins = state.db.mapData.pins.filter((p) => p.map === state.currentMapId);
    const localCounts = new Map();
    mapPins.forEach((p) => localCounts.set(p.type, (localCounts.get(p.type) || 0) + 1));

    bar.innerHTML = state.db.mapData.types.map((t) => {
      const on = !state.hiddenMapTypes.has(t.id);
      const cnt = localCounts.get(t.id) || 0;
      return `<button class="chip-btn ${on ? 'active' : ''}" data-mtype="${esc(t.id)}" type="button">${t.icon ? `<img src="${esc(imgProxy(t.icon))}" alt="">` : ''}${esc(t.name)} (${cnt})</button>`;
    }).join('');
    bar.querySelectorAll('[data-mtype]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.mtype;
        if (state.hiddenMapTypes.has(id)) state.hiddenMapTypes.delete(id);
        else state.hiddenMapTypes.add(id);
        renderMapTypeBar();
        renderMapPins();
      });
    });
  }

  function updateMapProgress() {
    const checkables = state.db.mapData.pins.filter((p) => p.checkable);
    const done = checkables.filter((p) => state.mapFound.has(p.id)).length;
    document.getElementById('mapProgressText').textContent = `已找到 ${done} / ${checkables.length}`;
  }

  function getGame8BgForMap(mapId) {
    const g8Name = GW_TO_G8_AREA[mapId];
    if (!g8Name || !state.db?.game8Map?.areas) return null;
    const area = state.db.game8Map.areas.find((a) => a.nameEn === g8Name);
    return area ? area.imageUrl : null;
  }

  function renderMapCanvas() {
    const box = document.getElementById('leafletMap');
    if (typeof window.L === 'undefined') {
      box.innerHTML = '<div style="padding:24px;color:#fff;">無法載入 Leaflet 地圖套件，請確認網路連線。</div>';
      return;
    }
    const mapInfo = state.db.mapData.maps.find((m) => m.id === state.currentMapId) || state.db.mapData.maps[0];
    if (!mapInfo) return;
    const bounds = [[-256, 0], [0, 256]];

    if (!state.leafletMap) {
      const L = window.L;
      const lm = L.map(box, {
        crs: L.CRS.Simple,
        attributionControl: false,
        minZoom: 0,
        maxZoom: 3.5,
        zoomSnap: 0.1,
        zoomDelta: 0.25,
        wheelPxPerZoomLevel: 260,
        wheelDebounceTime: 40,
        maxBounds: [[-294.4, -76.8], [38.4, 332.8]],
        maxBoundsViscosity: 0.85,
      });
      const syncZoomUi = () => {
        const z = lm.getZoom();
        const sl = document.getElementById('mapZoomSlider');
        const rd = document.getElementById('mapZoomReadout');
        if (sl) sl.value = String(Math.round(z * 10) / 10);
        if (rd) rd.textContent = Math.round(Math.pow(2, z) * 100) + '%';
      };
      lm.on('zoom zoomend', syncZoomUi);
      if (typeof ResizeObserver !== 'undefined') {
        let wasEmpty = box.clientWidth === 0 || box.clientHeight === 0;
        const ro = new ResizeObserver(() => {
          const hasSize = box.clientWidth > 0 && box.clientHeight > 0;
          if (!hasSize) {
            wasEmpty = true;
            return;
          }
          lm.invalidateSize({ animate: false });
          if (wasEmpty) {
            wasEmpty = false;
            lm.fitBounds(bounds);
            syncZoomUi();
          }
        });
        ro.observe(box);
      }
      state.leafletMap = lm;
      state.mapLayers.labels = L.layerGroup().addTo(lm);
      state.mapLayers.pins = L.layerGroup().addTo(lm);
    }

    const L = window.L;
    const lm = state.leafletMap;
    if (state.mapLayers.base) lm.removeLayer(state.mapLayers.base);
    if (state.mapLayers.tiles) lm.removeLayer(state.mapLayers.tiles);
    if (state.mapLayers.hiTiles) lm.removeLayer(state.mapLayers.hiTiles);
    if (state.mapLayers.hd) lm.removeLayer(state.mapLayers.hd);
    state.mapLayers.base = null;
    state.mapLayers.tiles = null;
    state.mapLayers.hiTiles = null;
    state.mapLayers.hd = null;

    const g8Url = getGame8BgForMap(mapInfo.id);
    const hasHd = HD_MAPS.has(mapInfo.id);
    let activeBg = state.mapBgSource;
    if (activeBg === 'game8' && !g8Url) activeBg = 'gamewith';
    if (activeBg === 'hd' && !hasHd) activeBg = g8Url ? 'game8' : 'gamewith';

    const bgBtn = document.getElementById('mapBgCycleBtn');
    if (bgBtn) {
      const canSwitch = Boolean(g8Url) || hasHd;
      bgBtn.hidden = !canSwitch;
      bgBtn.classList.toggle('btn-primary', activeBg === 'game8' || activeBg === 'hd');
      bgBtn.textContent = activeBg === 'game8'
        ? '底圖：Game8 高清'
        : activeBg === 'hd'
        ? '底圖：HD AI 強化'
        : '底圖：GameWith 原生';
    }

    const mountGameWithLayers = () => {
      if (state.mapLayers.base) lm.removeLayer(state.mapLayers.base);
      if (state.mapLayers.tiles) lm.removeLayer(state.mapLayers.tiles);
      if (state.mapLayers.hiTiles) lm.removeLayer(state.mapLayers.hiTiles);

      const baseUrl = mapInfo.tileTemplate.replace('{z}', '0').replace('{x}', '0').replace('{y}', '0');
      state.mapLayers.base = L.imageOverlay(baseUrl, bounds, { zIndex: 0 }).addTo(lm);

      const CustomTiles = L.TileLayer.extend({
        getTileUrl(coords) {
          return mapInfo.tileTemplate
            .replace('{z}', coords.z)
            .replace('{x}', coords.x)
            .replace('{y}', coords.y);
        },
      });
      const emptyGif = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

      state.mapLayers.tiles = new CustomTiles('', {
        tileSize: 256,
        minZoom: 0,
        maxZoom: 3.5,
        maxNativeZoom: 2,
        zIndex: 1,
        noWrap: true,
        updateWhenIdle: true,
        keepBuffer: 2,
        errorTileUrl: emptyGif,
        bounds,
      }).addTo(lm);

      state.mapLayers.hiTiles = new CustomTiles('', {
        tileSize: 256,
        minZoom: 2.2,
        maxZoom: 3.5,
        maxNativeZoom: 3,
        minNativeZoom: 3,
        zIndex: 2,
        noWrap: true,
        updateWhenIdle: true,
        keepBuffer: 2,
        errorTileUrl: emptyGif,
        bounds,
      }).addTo(lm);
    };

    if (activeBg === 'game8' && g8Url) {
      const overlay = L.imageOverlay(imgProxy(g8Url), bounds, { zIndex: 2 }).addTo(lm);
      let retried = false;
      overlay.on('error', () => {
        if (!retried) {
          retried = true;
          overlay.setUrl(imgProxy(g8Url) + '&retry=1');
          return;
        }
        if (state.mapLayers.hd === overlay) {
          lm.removeLayer(overlay);
          state.mapLayers.hd = null;
          mountGameWithLayers();
        }
      });
      state.mapLayers.hd = overlay;
    } else if (activeBg === 'hd' && hasHd) {
      const overlay = L.imageOverlay(`/assets/maps-hd/${mapInfo.id}.webp`, bounds, { zIndex: 2 }).addTo(lm);
      overlay.on('error', () => {
        if (state.mapLayers.hd === overlay) {
          lm.removeLayer(overlay);
          state.mapLayers.hd = null;
          mountGameWithLayers();
        }
      });
      state.mapLayers.hd = overlay;
    } else {
      mountGameWithLayers();
    }

    const fitAndSync = () => {
      if (box.clientWidth === 0 || box.clientHeight === 0) return;
      lm.invalidateSize({ animate: false });
      lm.fitBounds(bounds);
      const sl = document.getElementById('mapZoomSlider');
      const rd = document.getElementById('mapZoomReadout');
      if (sl) sl.value = String(Math.round(lm.getZoom() * 10) / 10);
      if (rd) rd.textContent = Math.round(Math.pow(2, lm.getZoom()) * 100) + '%';
    };
    fitAndSync();
    requestAnimationFrame(fitAndSync);
    setTimeout(fitAndSync, 120);

    // Portal Labels
    state.mapLayers.labels.clearLayers();
    (mapInfo.labels || []).forEach((lb) => {
      const hasTarget = lb.to && lb.to !== '$undefined' && state.db.mapData.maps.some((x) => x.id === lb.to);
      const icon = L.divIcon({
        className: '',
        html: `<span class="map-label-tag ${hasTarget ? 'is-link' : ''}">${esc(lb.name)}</span>`,
        iconSize: [0, 0],
      });
      const mk = L.marker(lb.pos, { icon, interactive: Boolean(hasTarget) }).addTo(state.mapLayers.labels);
      if (hasTarget) {
        mk.on('click', () => {
          state.currentMapId = lb.to;
          document.getElementById('mapAreaSelect').value = lb.to;
          renderMapTypeBar();
          renderMapCanvas();
          renderMapAreaMonstersTable();
        });
      }
    });

    renderMapPins();
  }

  function renderMapPins() {
    if (!state.leafletMap || !state.mapLayers.pins) return;
    const L = window.L;
    state.mapLayers.pins.clearLayers();
    const pins = state.db.mapData.pins.filter((p) => {
      if (p.map !== state.currentMapId) return false;
      if (state.hiddenMapTypes.has(p.type)) return false;
      if (state.mapHideFound && p.checkable && state.mapFound.has(p.id)) return false;
      return true;
    });

    pins.forEach((p) => {
      const found = p.checkable && state.mapFound.has(p.id);
      const iconHtml = p.icon
        ? `<img src="${esc(imgProxy(p.icon))}" width="26" height="26" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="border-radius:${p.monster ? '50%' : '4px'};border:2px solid ${found ? '#22c55e' : '#fff'};opacity:${found ? 0.55 : 1};background:#0f172a;">`
        : `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${found ? '#22c55e' : '#ef4444'};border:2px solid #fff;"></span>`;
      const icon = L.divIcon({ className: '', html: iconHtml, iconSize: [28, 28], iconAnchor: [14, 14] });
      const mk = L.marker(p.pos, { icon, title: p.title || p.label }).addTo(state.mapLayers.pins);
      mk.on('click', () => showMapPinDetail(p));
    });
  }

  function renderMapAreaMonstersTable() {
    const mapInfo = state.mapById.get(state.currentMapId);
    const heading = document.getElementById('mapMonstersHeading');
    const countEl = document.getElementById('mapMonstersCount');
    const wrap = document.getElementById('mapMonstersTableWrap');
    if (!mapInfo || !wrap) return;
    heading.textContent = `${mapInfo.name} — 出現怪物一覽`;

    const grouped = new Map(); // monsterId -> { monster, types: Set, pins: [], notes: Set }
    state.db.mapData.pins
      .filter((p) => p.map === state.currentMapId && p.monster)
      .forEach((p) => {
        const m = state.monById.get(p.monster);
        if (!m) return;
        if (!grouped.has(m.id)) grouped.set(m.id, { monster: m, types: new Set(), pins: [], notes: new Set() });
        const g = grouped.get(m.id);
        g.types.add(PIN_TYPE_ZH[p.type] || p.type);
        g.pins.push(p);
        if (p.note) g.notes.add(p.note);
        (p.lines || []).forEach((l) => g.notes.add(l));
      });

    // Also include monsters whose region/area maps here even without explicit pin
    state.db.monsters.forEach((m) => {
      const hitArea = (m.areas || []).some((a) => a.id === state.currentMapId || a.regionId === state.currentMapId);
      if (hitArea && !grouped.has(m.id)) {
        grouped.set(m.id, { monster: m, types: new Set(['原野出現']), pins: [], notes: new Set() });
      }
    });

    const list = [...grouped.values()].sort((a, b) => (a.monster.dex || 9999) - (b.monster.dex || 9999) || a.monster.id - b.monster.id);
    countEl.textContent = `${list.length} 隻`;

    if (!list.length) {
      wrap.innerHTML = '<div class="empty-state">此區域沒有記錄到原野怪物。</div>';
      return;
    }

    wrap.innerHTML = `
      <div class="leaves-table-wrap">
        <table class="leaves-table">
          <thead><tr><th>#</th><th>怪物</th><th>出現類型</th><th>出沒地點／資訊</th><th>操作</th></tr></thead>
          <tbody>
            ${list.map((g, i) => {
              const m = g.monster;
              const typeBadges = [...g.types].map((t) => `<span class="st-tag ${t === '強敵' ? 'st-tag-special' : 'st-tag-base'}">${esc(t)}</span>`).join(' ');
              const locInfo = [
                m.scout.length ? m.scout.join('、') : '',
                g.pins.length ? `地圖標記 ${g.pins.length} 處` : '',
                ...[...g.notes].slice(0, 2),
              ].filter(Boolean).join(' · ');
              return `
                <tr>
                  <td>${i + 1}</td>
                  <td>
                    <button class="mon-chip-link" data-am-detail="${m.id}" type="button">
                      <span class="st-num">${esc(monsterNumLabel(m))}</span>
                      <img src="${esc(imgProxy(m.icon))}" alt="">
                      <strong>${esc(m.name)}</strong>
                      <span class="rank-badge rank-${esc(m.rank)}">${esc(m.rank)}</span>
                    </button>
                  </td>
                  <td>${typeBadges}</td>
                  <td>${esc(locInfo || mapInfo.name)}</td>
                  <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      ${g.pins.length ? `<button class="btn btn-xs btn-primary" data-am-loc="${m.id}" type="button">在地圖定位</button>` : ''}
                      <button class="btn btn-xs" data-am-tree="${m.id}" type="button">配種樹</button>
                    </div>
                  </td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;

    wrap.querySelectorAll('[data-am-detail]').forEach((b) => b.addEventListener('click', () => openMonsterModal(Number(b.dataset.amDetail))));
    wrap.querySelectorAll('[data-am-tree]').forEach((b) => b.addEventListener('click', () => openBreedingTree(Number(b.dataset.amTree))));
    wrap.querySelectorAll('[data-am-loc]').forEach((b) => {
      b.addEventListener('click', () => {
        const mid = Number(b.dataset.amLoc);
        const g = grouped.get(mid);
        if (!g || !g.pins.length || !state.leafletMap) return;
        g.pins.forEach((p) => state.hiddenMapTypes.delete(p.type));
        renderMapTypeBar();
        renderMapPins();
        state.leafletMap.flyTo(g.pins[0].pos, 2.5, { duration: 0.4 });
        showMapPinDetail(g.pins[0]);
        document.getElementById('leafletMap').scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }

  // ---- Map Mode 2: Monster Location Search ----
  function getFieldMonstersList() {
    return state.db.monsters
      .filter((m) => (state.monsterPinsById.get(m.id)?.length || 0) > 0 || (m.scout && m.scout.length > 0))
      .sort((a, b) => (a.dex || 9999) - (b.dex || 9999) || a.id - b.id);
  }

  function openMapMonPicker() {
    const picker = document.getElementById('mapMonPicker');
    const menu = document.getElementById('mapMonPickerMenu');
    const trigger = document.getElementById('mapMonPickerTrigger');
    const inp = document.getElementById('mapMonPickerSearch');
    picker.classList.add('open');
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    inp.value = '';
    renderMapMonPickerList('');
    inp.focus();
    const activeEl = menu.querySelector('.picker-item.active');
    if (activeEl) activeEl.scrollIntoView({ block: 'center' });
  }

  function closeMapMonPicker() {
    const picker = document.getElementById('mapMonPicker');
    const menu = document.getElementById('mapMonPickerMenu');
    const trigger = document.getElementById('mapMonPickerTrigger');
    if (!picker || !menu) return;
    picker.classList.remove('open');
    menu.hidden = true;
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }

  function renderMapMonPickerList(raw) {
    const listEl = document.getElementById('mapMonPickerList');
    if (!listEl || !state.db) return;
    const q = raw.trim().toLowerCase().replace(/^#/, '');
    const all = getFieldMonstersList();
    const filtered = q
      ? all.filter((m) =>
          m.name.toLowerCase().includes(q) ||
          m.en.toLowerCase().includes(q) ||
          String(m.dex || '').includes(q) ||
          String(m.id) === q
        )
      : all;

    listEl.innerHTML = filtered.map((m) => {
      const active = m.id === state.mapSelectedMonsterId;
      const pinCnt = (state.monsterPinsById.get(m.id) || []).length;
      return `
        <button class="picker-item ${active ? 'active' : ''}" role="option" aria-selected="${active}" data-mpick="${m.id}" type="button">
          <img class="picker-icon" src="${esc(imgProxy(m.icon))}" alt="" loading="lazy">
          <span class="picker-num">${esc(monsterNumLabel(m))}</span>
          <span style="flex:1;">${esc(m.name)} [${esc(m.rank)}]</span>
          <span class="num-pill">${pinCnt ? pinCnt + ' 標記' : '原野'}</span>
        </button>`;
    }).join('') || '<div class="empty-state" style="padding:12px;">找不到有原野出沒紀錄的怪物。</div>';

    listEl.querySelectorAll('[data-mpick]').forEach((b) => {
      b.addEventListener('click', () => {
        state.mapSelectedMonsterId = Number(b.dataset.mpick);
        closeMapMonPicker();
        renderMapMonsterMode();
      });
    });
  }

  function renderMapMonsterMode() {
    const fieldMons = getFieldMonstersList();
    const m = state.monById.get(state.mapSelectedMonsterId) || fieldMons[0];
    if (!m) return;
    state.mapSelectedMonsterId = m.id;

    document.getElementById('mapMonPickerLabel').innerHTML =
      `<img class="picker-icon" src="${esc(imgProxy(m.icon))}" alt=""><span>${esc(monsterNumLabel(m))} ${esc(m.name)} [${esc(m.rank)}]</span>`;

    document.getElementById('mapMonSummary').innerHTML = `
      <div class="target-left">
        <span class="num-pill">#${m.dex || m.id}</span>
        <img src="${esc(imgProxy(m.icon))}" alt="${esc(m.name)}">
        <div>
          <strong style="font-size:17px;">${esc(monsterNumLabel(m))} ${esc(m.name)} <span class="bilingual-sub">${esc(m.en)}</span></strong>
          <div class="mon-submeta">${esc(m.rank)}級 · ${esc(m.familyZh)}${m.scout.length ? ' · 原野：' + esc(m.scout.join('、')) : ''}</div>
        </div>
      </div>
      <div class="target-right">
        <button class="btn btn-sm" id="mmOpenDetail" type="button">怪物詳細資料</button>
        <button class="btn btn-sm btn-primary" id="mmOpenTree" type="button">查看配種樹</button>
      </div>`;
    document.getElementById('mmOpenDetail').addEventListener('click', () => openMonsterModal(m.id));
    document.getElementById('mmOpenTree').addEventListener('click', () => openBreedingTree(m.id));

    // Group all map locations where this monster appears
    const mapGroups = new Map(); // mapId -> { mapInfo, pins: [], types: Set, subAreas: Set }
    (state.monsterPinsById.get(m.id) || []).forEach((p) => {
      const mi = state.mapById.get(p.map);
      if (!mi) return;
      if (!mapGroups.has(p.map)) mapGroups.set(p.map, { mapInfo: mi, pins: [], types: new Set(), subAreas: new Set() });
      const g = mapGroups.get(p.map);
      g.pins.push(p);
      g.types.add(PIN_TYPE_ZH[p.type] || p.type);
    });
    (m.areas || []).forEach((ar) => {
      const targetMapId = state.mapById.has(ar.id) ? ar.id : (state.mapById.has(ar.regionId) ? ar.regionId : null);
      if (!targetMapId) return;
      if (!mapGroups.has(targetMapId)) {
        mapGroups.set(targetMapId, { mapInfo: state.mapById.get(targetMapId), pins: [], types: new Set(['原野出現']), subAreas: new Set() });
      }
      mapGroups.get(targetMapId).subAreas.add(`${ar.name} (${COND_ZH[ar.cond] || '全天'})`);
    });

    const resWrap = document.getElementById('mapMonResults');
    const groups = [...mapGroups.values()];
    if (!groups.length) {
      resWrap.innerHTML = `<div class="empty-state">此怪物僅記錄文字出沒位置（${esc(m.scout.join('、') || '無原野出沒資料')}），尚未對應至區域地圖圖磚。</div>`;
      return;
    }

    resWrap.innerHTML = groups.map((g) => {
      const mi = g.mapInfo;
      const thumbUrl = mapPreviewBgUrl(mi);
      const pinDots = g.pins.map((p) => {
        const leftPct = Math.max(4, Math.min(96, (p.pos[1] / 256) * 100));
        const topPct = Math.max(4, Math.min(96, (-p.pos[0] / 256) * 100));
        return `<span class="leaf-map-pin" style="left:${leftPct.toFixed(1)}%;top:${topPct.toFixed(1)}%;"></span>`;
      }).join('');
      const typeBadges = [...g.types].map((t) => `<span class="st-tag ${t === '強敵' ? 'st-tag-special' : 'st-tag-base'}">${esc(t)}</span>`).join(' ');
      const subText = [...g.subAreas].join('、') || (m.scout.length ? m.scout.join('、') : mi.name);
      return `
        <article class="map-mon-card">
          <button class="leaf-map-thumb map-mon-thumb" data-mm-lb="${esc(mi.id)}" type="button" title="點擊放大地圖預覽">
            <img src="${esc(thumbUrl)}" alt="${esc(mi.name)} 地圖預覽" loading="lazy">
            ${pinDots}
          </button>
          <div class="map-mon-info">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <h3>${esc(mi.name)}</h3>
              <span class="num-pill">${g.pins.length ? `共 ${g.pins.length} 個出沒點` : '區域出沒'}</span>
            </div>
            <div>${typeBadges}</div>
            <div class="mon-submeta">詳細地點：${esc(subText)}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">
              <button class="btn btn-xs" data-mm-lb="${esc(mi.id)}" type="button">放大地圖預覽</button>
              <button class="btn btn-xs btn-primary" data-mm-area="${esc(mi.id)}" type="button">在區域地圖查看 →</button>
            </div>
          </div>
        </article>`;
    }).join('');

    resWrap.querySelectorAll('[data-mm-lb]').forEach((b) => {
      b.addEventListener('click', () => openMapLightbox(m.id, b.dataset.mmLb));
    });
    resWrap.querySelectorAll('[data-mm-area]').forEach((b) => {
      b.addEventListener('click', () => jumpToAreaMapPin(b.dataset.mmArea, m.id));
    });
  }

  // ---- Map Mode 3: Game8.co 17 HD Areas + In-Game Screenshots ----
  function renderGame8MapMode() {
    if (!state.db.game8Map) return;
    renderGame8ClassBar();
    renderGame8Canvas();
  }

  function renderGame8ClassBar() {
    const bar = document.getElementById('g8MapClassToggles');
    const g8 = state.db.game8Map;
    if (!bar || !g8) return;
    const localCounts = new Map();
    g8.pins.filter((p) => p.areaId === state.g8AreaId).forEach((p) => {
      localCounts.set(p.cls, (localCounts.get(p.cls) || 0) + 1);
    });
    bar.innerHTML = g8.classes.map((c) => {
      const on = !state.g8HiddenClasses.has(c.key);
      const cnt = localCounts.get(c.key) || 0;
      return `<button class="chip-btn ${on ? 'active' : ''}" data-g8cls="${esc(c.key)}" type="button">${esc(c.label)} (${cnt})</button>`;
    }).join('');
    bar.querySelectorAll('[data-g8cls]').forEach((b) => {
      b.addEventListener('click', () => {
        const k = b.dataset.g8cls;
        if (state.g8HiddenClasses.has(k)) state.g8HiddenClasses.delete(k);
        else state.g8HiddenClasses.add(k);
        renderGame8ClassBar();
        renderGame8Pins();
      });
    });
  }

  function renderGame8Canvas() {
    const box = document.getElementById('g8LeafletMap');
    const g8 = state.db.game8Map;
    if (!box || !g8 || typeof window.L === 'undefined') return;
    const area = g8.areas.find((a) => a.id === state.g8AreaId) || g8.areas[0];
    if (!area) return;
    const bounds = [[0, 0], [256, 256]];

    if (!state.g8LeafletMap) {
      const L = window.L;
      const lm = L.map(box, {
        crs: L.CRS.Simple,
        attributionControl: false,
        minZoom: 0,
        maxZoom: 3.5,
        zoomSnap: 0.1,
        zoomDelta: 0.25,
        wheelPxPerZoomLevel: 260,
        wheelDebounceTime: 40,
        maxBounds: [[-40, -40], [296, 296]],
        maxBoundsViscosity: 0.85,
      });
      const syncZoom = () => {
        const z = lm.getZoom();
        const sl = document.getElementById('g8ZoomSlider');
        const rd = document.getElementById('g8ZoomReadout');
        if (sl) sl.value = String(Math.round(z * 10) / 10);
        if (rd) rd.textContent = Math.round(Math.pow(2, z) * 100) + '%';
      };
      lm.on('zoom zoomend', syncZoom);
      if (typeof ResizeObserver !== 'undefined') {
        let wasEmpty = box.clientWidth === 0 || box.clientHeight === 0;
        const ro = new ResizeObserver(() => {
          const hasSize = box.clientWidth > 0 && box.clientHeight > 0;
          if (!hasSize) {
            wasEmpty = true;
            return;
          }
          lm.invalidateSize({ animate: false });
          if (wasEmpty) {
            wasEmpty = false;
            lm.fitBounds(bounds);
            syncZoom();
          }
        });
        ro.observe(box);
      }
      state.g8LeafletMap = lm;
      state.g8Layers.pins = L.layerGroup().addTo(lm);
    }

    const L = window.L;
    const lm = state.g8LeafletMap;
    if (state.g8Layers.img) lm.removeLayer(state.g8Layers.img);
    const g8Overlay = L.imageOverlay(imgProxy(area.imageUrl), bounds, { zIndex: 1 }).addTo(lm);
    let g8Retried = false;
    g8Overlay.on('error', () => {
      if (!g8Retried) {
        g8Retried = true;
        g8Overlay.setUrl(imgProxy(area.imageUrl) + '&retry=1');
      }
    });
    state.g8Layers.img = g8Overlay;
    const fitG8AndSync = () => {
      if (box.clientWidth === 0 || box.clientHeight === 0) return;
      lm.invalidateSize({ animate: false });
      lm.fitBounds(bounds);
      const sl = document.getElementById('g8ZoomSlider');
      const rd = document.getElementById('g8ZoomReadout');
      if (sl) sl.value = String(Math.round(lm.getZoom() * 10) / 10);
      if (rd) rd.textContent = Math.round(Math.pow(2, lm.getZoom()) * 100) + '%';
    };
    fitG8AndSync();
    requestAnimationFrame(fitG8AndSync);
    setTimeout(fitG8AndSync, 120);

    renderGame8Pins();
  }

  function renderGame8Pins() {
    if (!state.g8LeafletMap || !state.g8Layers.pins || !state.db.game8Map) return;
    const L = window.L;
    state.g8Layers.pins.clearLayers();
    const pins = state.db.game8Map.pins.filter((p) => p.areaId === state.g8AreaId && !state.g8HiddenClasses.has(p.cls));
    pins.forEach((p) => {
      const found = state.mapFound.has(p.id);
      const iconHtml = p.icon
        ? `<img src="${esc(imgProxy(p.icon))}" width="26" height="26" loading="lazy" decoding="async" style="border-radius:50%;border:2px solid ${found ? '#22c55e' : '#fff'};opacity:${found ? 0.55 : 1};background:#0f172a;">`
        : `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${found ? '#22c55e' : '#ef4444'};border:2px solid #fff;"></span>`;
      const icon = L.divIcon({ className: '', html: iconHtml, iconSize: [28, 28], iconAnchor: [14, 14] });
      const mk = L.marker(p.pos, { icon, title: p.title }).addTo(state.g8Layers.pins);
      mk.on('click', () => showGame8PinDetail(p));
    });
  }

  function showGame8PinDetail(p) {
    const panel = document.getElementById('g8PinPanel');
    const found = state.mapFound.has(p.id);
    panel.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
        ${p.icon ? `<img src="${esc(imgProxy(p.icon))}" width="32" height="32" alt="">` : ''}
        <div>
          <strong>${esc(p.title)}</strong>
          <div class="mon-submeta">${esc(p.clsZh)}</div>
        </div>
      </div>
      ${p.desc ? `<p style="font-size:13px;margin:6px 0;">${esc(p.desc)}</p>` : ''}
      ${p.popupImage ? `<img class="g8-popup-shot" id="g8ShotImg" src="${esc(imgProxy(p.popupImage))}" alt="${esc(p.title)} 實地截圖" title="點擊放大截圖">` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
        <button id="g8PinFoundBtn" class="btn btn-sm ${found ? 'btn-primary' : ''}" type="button">${found ? '✓ 已找到' : '標記為已找到'}</button>
      </div>`;
    document.getElementById('g8PinFoundBtn').addEventListener('click', () => {
      if (state.mapFound.has(p.id)) state.mapFound.delete(p.id);
      else state.mapFound.add(p.id);
      saveJson('dqm4:mapFound', [...state.mapFound]);
      renderGame8Pins();
      showGame8PinDetail(p);
    });
    const shot = document.getElementById('g8ShotImg');
    if (shot) {
      shot.addEventListener('click', () => {
        const lb = document.getElementById('mapLightbox');
        const inner = document.getElementById('mapLightboxInner');
        inner.innerHTML = `
          <div class="map-lb-head"><strong>${esc(p.title)}（${esc(p.clsZh)}）</strong><span class="mon-submeta">點擊任意處關閉</span></div>
          <img src="${esc(imgProxy(p.popupImage))}" alt="${esc(p.title)}" style="width:100%;display:block;">`;
        lb.hidden = false;
      });
    }
  }

  function showMapPinDetail(p) {
    const panel = document.getElementById('mapPinPanel');
    const found = p.checkable && state.mapFound.has(p.id);
    const m = p.monster ? state.monById.get(p.monster) : null;
    panel.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
        ${p.icon ? `<img src="${esc(imgProxy(p.icon))}" width="36" height="36" alt="">` : ''}
        <div><strong>${esc(p.title || p.label)}</strong><div class="mon-submeta">${esc(p.type)}</div></div>
      </div>
      ${p.lines.length ? `<ul style="margin:6px 0;padding-left:18px;font-size:13px;">${p.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${p.note ? `<p class="mon-submeta">${esc(p.note)}</p>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
        ${p.checkable ? `<button id="pinToggleFound" class="btn btn-sm ${found ? 'btn-primary' : ''}" type="button">${found ? '✓ 已找到' : '標記為已找到'}</button>` : ''}
        ${m ? `<button id="pinOpenMon" class="btn btn-sm" type="button">怪物詳情</button><button id="pinOpenTree" class="btn btn-sm" type="button">配種樹</button>` : ''}
      </div>
    `;
    const btnFound = document.getElementById('pinToggleFound');
    if (btnFound) {
      btnFound.addEventListener('click', () => {
        if (state.mapFound.has(p.id)) state.mapFound.delete(p.id);
        else state.mapFound.add(p.id);
        saveJson('dqm4:mapFound', [...state.mapFound]);
        updateMapProgress();
        renderMapPins();
        showMapPinDetail(p);
      });
    }
    const btnMon = document.getElementById('pinOpenMon');
    if (btnMon && m) btnMon.addEventListener('click', () => openMonsterModal(m.id));
    const btnTree = document.getElementById('pinOpenTree');
    if (btnTree && m) btnTree.addEventListener('click', () => openBreedingTree(m.id));
  }

  // ---- TAB 7: GUIDES DIRECTORY & IN-PAGE READER ----
  const GUIDE_CATEGORIES = [
    { key: 'all', label: '全部主題' },
    { key: 'story', label: '主線流程' },
    { key: 'boss', label: '頭目與強敵' },
    { key: 'breeding', label: '配種與育成' },
    { key: 'farming', label: '練等與刷素材' },
    { key: 'map', label: '地圖與收集' },
    { key: 'arena', label: '鬥技場與共鬥' },
    { key: 'system', label: '系統與設定' },
    { key: 'dlc', label: 'DLC 與特典' },
  ];

  const GUIDE_CAT_LABEL = Object.fromEntries(GUIDE_CATEGORIES.map((c) => [c.key, c.label]));

  const FEATURED_GUIDES = [
    { num: '01', cat: '主線流程', slug: 'story-walkthrough', desc: '全章節推進順序、解鎖條件與通關後路線。' },
    { num: '02', cat: '配種與育成', slug: 'synthesis-guide', desc: '強化配種規則、4體配種與閃亮繼承重點。' },
    { num: '03', cat: '頭目與強敵', slug: 'boss-list', desc: '主線 Boss 與隱藏頭目弱點、抗性與隊伍對策。' },
    { num: '04', cat: '練等與刷素材', slug: 'metal-slime-farming', desc: '金屬史萊姆出沒點、一擊斬配置與刷等效率。' },
  ];

  function classifyGwGuide(slug, title) {
    if (slug.includes('walkthrough') || slug === 'post-game-content' || slug === 'how-long-to-beat' || slug === 'which-protagonist' || slug === 'path-to-true-monster-wrangler') return 'story';
    if (slug.startsWith('how-to-beat-') || slug.includes('boss') || slug === 'strong-monster-locations') return 'boss';
    if (slug.includes('synthesis') || slug.includes('reverse-search') || slug.includes('monster-size') || slug.includes('sparkly') || slug.includes('plus-values') || slug.includes('stat-caps') || slug.includes('family-bonus') || slug.includes('matchmaking') || slug.includes('talent') || slug.includes('personality') || slug.includes('scout') || slug.includes('l-size') || slug.startsWith('best-') || slug === 'wranglers-spirit') return 'breeding';
    if (slug.includes('farming') || slug.includes('level-up') || slug === 'eggs' || slug === 'gauntlet-goods') return 'farming';
    if (slug.endsWith('-map') || slug.includes('locations') || slug === 'mini-medals' || slug === 'trophy-guide') return 'map';
    if (slug.includes('battle-arena') || slug.includes('joint-battles') || slug.includes('online-') || slug.includes('foreign-masters') || slug === 'bunny-girl' || slug === 'tonys-trials') return 'arena';
    if (slug === 'dlc' || slug.includes('demo') || slug.includes('release-date') || slug.includes('deluxe') || slug.includes('pre-order') || slug.includes('bonus') || slug.includes('switch-2') || slug.includes('cross-') || slug === 'metallic-ring' || slug === 'mega-mole-hole' || slug === 'monster-marathons' || slug === 'scout-run-vip-card' || slug === 'codes' || slug === 'collaborations' || slug === 'storage-size-and-system-requirements' || slug === 'review' || slug === 'voice-actors') return 'dlc';
    if (/攻略流程|主線/.test(title)) return 'story';
    return 'system';
  }

  function classifyG8Section(secTitle) {
    if (secTitle.includes('主線')) return 'story';
    if (secTitle.includes('頭目')) return 'boss';
    if (secTitle.includes('配種') || secTitle.includes('排行') || secTitle.includes('技能') || secTitle.includes('特性') || secTitle.includes('特技')) return 'breeding';
    if (secTitle.includes('種子') || secTitle.includes('飾品') || secTitle.includes('素材')) return 'farming';
    if (secTitle.includes('地圖')) return 'map';
    if (secTitle.includes('鬥技場')) return 'arena';
    if (secTitle.includes('DLC')) return 'dlc';
    return 'system';
  }

  function getGuidesIndex() {
    if (state.guidesIndex) return state.guidesIndex;
    const list = [];
    (state.db.guides.gamewith || []).forEach((g) => {
      list.push({
        id: 'gw:' + g.slug,
        source: 'gamewith',
        sourceLabel: 'GameWith 繁中',
        slug: g.slug,
        title: g.title,
        titleJa: '',
        section: '',
        cat: classifyGwGuide(g.slug, g.title),
        url: g.url,
      });
    });
    (state.db.guides.game8Sections || []).forEach((sec, sIdx) => {
      const cat = classifyG8Section(sec.title);
      (sec.links || []).forEach((lk, lIdx) => {
        list.push({
          id: `g8:${sIdx}:${lIdx}`,
          source: 'game8',
          sourceLabel: `Game8 · ${sec.title}`,
          slug: '',
          title: lk.title || lk.titleJa,
          titleJa: lk.titleJa || '',
          section: sec.title,
          cat,
          url: lk.url,
        });
      });
    });
    state.guidesIndex = list;
    return list;
  }

  function toggleSavedGuide(url) {
    if (state.savedGuides.has(url)) state.savedGuides.delete(url);
    else state.savedGuides.add(url);
    saveJson('dqm4:savedGuides', [...state.savedGuides]);
    renderGuidesTab();
  }

  function recordRecentGuide(guide) {
    const entry = { url: guide.url, title: guide.title, sourceLabel: guide.sourceLabel || '' };
    state.recentGuides = [entry, ...state.recentGuides.filter((x) => x.url !== entry.url)].slice(0, 5);
    saveJson('dqm4:recentGuides', state.recentGuides);
  }

  function syncGuideReaderStarBtn() {
    const btn = document.getElementById('guideReaderStarBtn');
    if (!btn || !state.guideReaderCurrent) return;
    const saved = state.savedGuides.has(state.guideReaderCurrent.url);
    btn.classList.toggle('btn-primary', saved);
    btn.textContent = saved ? '★ 已收藏' : '☆ 收藏';
  }

  function enhanceGuideArticleDom(articleEl) {
    let updatedAt = '';
    // 1. Clean scraped GameWith/Game8 boilerplate (raw "最後更新", orphaned "目錄", empty blocks)
    [...articleEl.querySelectorAll('p, div, span, button')].forEach((el) => {
      if (el.querySelector('img, table, h2, h3, ul, ol')) return;
      const txt = el.textContent.trim();
      if (!txt) {
        if (!el.children.length) el.remove();
        return;
      }
      if (/^最後更新[：:]/.test(txt) && txt.length < 60) {
        updatedAt = txt.replace(/^最後更新[：:]\s*/, '');
        el.remove();
        return;
      }
      if (/^(目錄|目次|Table of Contents)$/i.test(txt)) {
        el.remove();
        return;
      }
      if (/正在載入地圖/.test(txt) && txt.length < 40) {
        const box = el.closest('section, div') || el;
        box.innerHTML = `<button class="btn btn-sm btn-primary" data-art-open-map="1" type="button">在內建互動地圖開啟（Game8 高清底圖＋全要素）→</button>`;
        box.querySelector('[data-art-open-map]')?.addEventListener('click', () => {
          document.getElementById('guideReaderModal').hidden = true;
          switchTab('map');
        });
      }
    });

    // 2. Wrap every table in a full-width editorial .art-table-wrap
    articleEl.querySelectorAll('table').forEach((tbl) => {
      if (tbl.parentElement?.classList.contains('art-table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'art-table-wrap';
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    });

    // 3. Fix image + text links inside tables (stack screenshot cleanly above caption instead of cramming text at corner)
    articleEl.querySelectorAll('td a, th a').forEach((a) => {
      const img = a.querySelector('img');
      if (!img) return;
      const txt = a.textContent.trim();
      if (!txt) return;
      const src = img.getAttribute('src') || '';
      const wAttr = Number(img.getAttribute('width') || 0);
      const isSmallIcon = (wAttr > 0 && wAttr <= 64) || /\/icons\/|icon_|mini_/.test(src);
      if (isSmallIcon) {
        img.classList.add('art-inline-icon');
        return;
      }
      a.classList.add('art-img-card-link');
      const frame = document.createElement('span');
      frame.className = 'art-img-frame';
      const cap = document.createElement('span');
      cap.className = 'art-img-card-cap';
      cap.innerHTML = `${esc(txt)} <span class="arrow" aria-hidden="true">→</span>`;
      a.textContent = '';
      frame.appendChild(img);
      a.appendChild(frame);
      a.appendChild(cap);
    });

    // 4. Classify remaining images: click-to-enlarge screenshots vs inline icons
    articleEl.querySelectorAll('img').forEach((img) => {
      if (img.closest('.art-img-card-link') || img.classList.contains('art-inline-icon')) return;
      const src = img.getAttribute('src') || '';
      const wAttr = Number(img.getAttribute('width') || 0);
      const isSmall = (wAttr > 0 && wAttr <= 64) || /\/icons\/|icon_|mini_/.test(src);
      if (isSmall) {
        img.classList.add('art-inline-icon');
      } else {
        img.classList.add('art-media-shot');
        if (!img.closest('a')) {
          img.title = '點擊放大檢視原圖';
          img.addEventListener('click', () => {
            const lb = document.getElementById('mapLightbox');
            const inner = document.getElementById('mapLightboxInner');
            inner.innerHTML = `
              <div class="map-lb-head"><strong>${esc(img.alt || '攻略圖片預覽')}</strong><span class="mon-submeta">點擊任意處關閉</span></div>
              <img src="${esc(img.src)}" alt="${esc(img.alt || '')}" style="width:100%;display:block;">`;
            lb.hidden = false;
          });
        }
      }
    });

    // 5. Number h2 headings & collect TOC items
    const toc = [];
    articleEl.querySelectorAll('h2').forEach((h2, idx) => {
      const label = h2.textContent.trim();
      if (!label) return;
      const id = `art-sec-${idx}`;
      h2.id = id;
      const numStr = String(idx + 1).padStart(2, '0');
      const badge = document.createElement('span');
      badge.className = 'art-h2-idx';
      badge.textContent = numStr;
      h2.prepend(badge);
      toc.push({ id, num: numStr, label });
    });

    return { updatedAt, toc };
  }

  function updateGuideTocActive(scrollBox) {
    const pills = scrollBox.querySelectorAll('.art-toc-pill[data-toc-id]');
    if (!pills.length) return;
    const headings = [...scrollBox.querySelectorAll('.guide-article-body h2[id]')];
    if (!headings.length) return;
    const boxTop = scrollBox.getBoundingClientRect().top;
    let activeId = headings[0].id;
    for (const h of headings) {
      if (h.getBoundingClientRect().top - boxTop <= 90) activeId = h.id;
      else break;
    }
    pills.forEach((p) => {
      const on = p.dataset.tocId === activeId;
      p.classList.toggle('active', on);
      if (on) p.setAttribute('aria-current', 'location');
      else p.removeAttribute('aria-current');
    });
  }

  const guideHtmlCache = new Map();
  const guideHtmlInflight = new Map();

  function fetchGuideHtml(artHref) {
    if (guideHtmlCache.has(artHref)) return Promise.resolve(guideHtmlCache.get(artHref));
    if (guideHtmlInflight.has(artHref)) return guideHtmlInflight.get(artHref);
    const p = fetch(artHref)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((htmlText) => {
        guideHtmlCache.set(artHref, htmlText);
        guideHtmlInflight.delete(artHref);
        return htmlText;
      })
      .catch((err) => {
        guideHtmlInflight.delete(artHref);
        throw err;
      });
    guideHtmlInflight.set(artHref, p);
    return p;
  }

  async function openGuideReader(guide, pushHistory = true) {
    if (!guide || !guide.url) return;
    const modal = document.getElementById('guideReaderModal');
    const titleEl = document.getElementById('guideReaderTitle');
    const bodyEl = document.getElementById('guideReaderBody');
    const extEl = document.getElementById('guideReaderExtLink');
    const backBtn = document.getElementById('guideReaderBackBtn');
    const origBtn = document.getElementById('guideReaderOrigBtn');
    const progFill = document.getElementById('guideReaderProgress');

    if (pushHistory) {
      const last = state.guideReaderHistory[state.guideReaderHistory.length - 1];
      if (!last || last.url !== guide.url) state.guideReaderHistory.push(guide);
    }
    state.guideReaderCurrent = guide;
    recordRecentGuide(guide);

    const artHref = articleUrl(guide.url, guide.title);
    titleEl.textContent = guide.title || '攻略閱讀器';
    extEl.href = artHref;
    backBtn.hidden = state.guideReaderHistory.length <= 1;
    bodyEl.classList.remove('show-orig');
    origBtn.classList.remove('active');
    origBtn.textContent = '顯示原文';
    if (progFill) progFill.style.width = '0%';
    syncGuideReaderStarBtn();

    bodyEl.innerHTML = '<div class="guide-reader-loading">正在載入無廣告繁體中文攻略全文...</div>';
    modal.hidden = false;
    if (state.activeTab === 'guides') renderGuideRecentStrip();

    try {
      const htmlText = await fetchGuideHtml(artHref);
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const sourceText = guide.url.includes('game8') ? 'Game8.jp · 自動繁中翻譯' : 'GameWith.ai · 繁體中文';
      const orig = doc.querySelector('.orig-title')?.textContent || guide.titleJa || '';
      const artBody = doc.querySelector('.art-body');
      const h1 = doc.querySelector('h1')?.textContent?.trim() || guide.title || '攻略閱讀器';
      titleEl.textContent = h1;

      bodyEl.innerHTML = `
        <div id="guideReaderSplit" class="guide-reader-split no-toc">
          <aside id="guideArtTocSlot" class="art-toc-aside" aria-label="章節快速導覽" hidden></aside>
          <div class="guide-reader-main">
            <header class="guide-article-hero">
              <div id="guideArtMetaRow" class="guide-article-meta-row">
                <span class="guide-meta-pill is-accent">${esc(sourceText)}</span>
                <span class="guide-meta-pill">無廣告閱讀版</span>
              </div>
              <h1 class="guide-article-h1">${esc(h1)}</h1>
              ${orig && orig !== guide.url ? `<div class="guide-article-orig">${esc(orig)}</div>` : ''}
            </header>
            <article class="guide-article-body">${artBody ? artBody.innerHTML : '<div class="empty-state">無法解析攻略內文，請點擊右上角「新分頁 ↗」閱讀。</div>'}</article>
          </div>
        </div>`;

      const articleEl = bodyEl.querySelector('.guide-article-body');
      articleEl?.querySelectorAll('img:not([loading])').forEach((img) => { img.loading = 'lazy'; });
      const { updatedAt, toc } = enhanceGuideArticleDom(articleEl);
      const metaRow = document.getElementById('guideArtMetaRow');
      if (updatedAt && metaRow) {
        metaRow.insertAdjacentHTML('beforeend', `<span class="guide-meta-pill">更新：${esc(updatedAt)}</span>`);
      }
      if (toc.length >= 2) {
        if (metaRow) metaRow.insertAdjacentHTML('beforeend', `<span class="guide-meta-pill">${toc.length} 個章節</span>`);
        const splitEl = document.getElementById('guideReaderSplit');
        const tocSlot = document.getElementById('guideArtTocSlot');
        splitEl.classList.remove('no-toc');
        tocSlot.hidden = false;
        tocSlot.innerHTML = `
          <div class="art-toc-head">
            <span class="art-toc-label">章節導覽 (${toc.length})</span>
            <button id="guideTocTopBtn" class="art-toc-top-btn" type="button">↑ 頂部</button>
          </div>
          <div class="art-toc-pills">
            ${toc.map((t, idx) => `<button class="art-toc-pill ${idx === 0 ? 'active' : ''}" data-toc-id="${esc(t.id)}" type="button"><span class="art-toc-num">${esc(t.num)}</span><span>${esc(t.label)}</span></button>`).join('')}
          </div>`;
        document.getElementById('guideTocTopBtn')?.addEventListener('click', () => {
          bodyEl.scrollTo({ top: 0, behavior: 'smooth' });
        });
        tocSlot.querySelectorAll('[data-toc-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const target = articleEl.querySelector('#' + CSS.escape(btn.dataset.tocId));
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
      }

      bodyEl.scrollTop = 0;
      updateGuideTocActive(bodyEl);

      // Intercept internal monster & breeding tree links directly in-app
      bodyEl.querySelectorAll('a[href^="/?tab="]').forEach((a) => {
        a.addEventListener('click', (ev) => {
          try {
            const u = new URL(a.getAttribute('href'), window.location.origin);
            const tab = u.searchParams.get('tab');
            const slug = u.searchParams.get('m');
            const mon = slug ? state.monBySlug.get(slug) : null;
            if (tab === 'monsters' && mon) {
              ev.preventDefault();
              openMonsterModal(mon.id);
            } else if (tab === 'tree' && mon) {
              ev.preventDefault();
              modal.hidden = true;
              openBreedingTree(mon.id);
            }
          } catch {}
        });
      });
    } catch (err) {
      bodyEl.innerHTML = `
        <div class="empty-state">
          載入失敗（${esc(String(err.message || err))}）。
          <a href="${esc(artHref)}" target="_blank" rel="noopener" style="margin-left:8px;">改用新分頁開啟 ↗</a>
        </div>`;
    }
  }

  function renderGuideRecentStrip() {
    const strip = document.getElementById('guideRecentStrip');
    if (!strip) return;
    if (!state.recentGuides.length) {
      strip.hidden = true;
      return;
    }
    strip.hidden = false;
    strip.innerHTML = `<span class="guides-recent-lbl">最近閱讀</span>` + state.recentGuides.map((r, i) =>
      `<button class="guide-recent-pill" data-recent-idx="${i}" type="button">${esc(r.title)}</button>`
    ).join('');
    strip.querySelectorAll('[data-recent-idx]').forEach((b) => {
      b.addEventListener('click', () => {
        const item = state.recentGuides[Number(b.dataset.recentIdx)];
        if (item) {
          state.guideReaderHistory = [];
          openGuideReader(item, true);
        }
      });
    });
  }

  function renderGuidesTab() {
    const all = getGuidesIndex();
    const q = state.guideQuery.trim().toLowerCase();

    // Update source tab labels with live counts
    const gwCount = all.filter((g) => g.source === 'gamewith').length;
    const g8Count = all.filter((g) => g.source === 'game8').length;
    const savedCount = all.filter((g) => state.savedGuides.has(g.url)).length;
    const srcBtns = document.querySelectorAll('#guideSourceTabs [data-gsrc]');
    srcBtns.forEach((b) => {
      const k = b.dataset.gsrc;
      if (k === 'all') b.textContent = `全部攻略 (${all.length})`;
      else if (k === 'gamewith') b.textContent = `GameWith 繁中 (${gwCount})`;
      else if (k === 'game8') b.textContent = `Game8 翻譯 (${g8Count})`;
      else if (k === 'saved') b.textContent = `★ 已收藏 (${savedCount})`;
    });
    document.getElementById('guidesCountBadge').textContent = `共 ${all.length} 篇`;
    document.getElementById('guideClearBtn').hidden = !(q || state.guideCat !== 'all' || state.guideSrc !== 'all');

    // Source + search filter (used to compute live category chip counts)
    const srcFiltered = all.filter((g) => {
      if (state.guideSrc === 'gamewith' && g.source !== 'gamewith') return false;
      if (state.guideSrc === 'game8' && g.source !== 'game8') return false;
      if (state.guideSrc === 'saved' && !state.savedGuides.has(g.url)) return false;
      if (q) {
        const hit = g.title.toLowerCase().includes(q)
          || g.titleJa.toLowerCase().includes(q)
          || g.slug.includes(q)
          || g.section.toLowerCase().includes(q)
          || (GUIDE_CAT_LABEL[g.cat] || '').includes(q);
        if (!hit) return false;
      }
      return true;
    });

    // Category bar with live counts
    const catCounts = new Map();
    srcFiltered.forEach((g) => catCounts.set(g.cat, (catCounts.get(g.cat) || 0) + 1));
    const catBar = document.getElementById('guideCategoryBar');
    catBar.innerHTML = GUIDE_CATEGORIES.map((c) => {
      const cnt = c.key === 'all' ? srcFiltered.length : (catCounts.get(c.key) || 0);
      const active = state.guideCat === c.key;
      return `<button class="chip-btn ${active ? 'active' : ''}" data-gcat="${esc(c.key)}" type="button">${esc(c.label)} (${cnt})</button>`;
    }).join('');
    catBar.querySelectorAll('[data-gcat]').forEach((b) => {
      b.addEventListener('click', () => {
        state.guideCat = b.dataset.gcat;
        state.guidePage = 1;
        renderGuidesTab();
      });
    });

    // Recent strip
    renderGuideRecentStrip();

    // Featured 4-card spotlight (shown in default unfiltered overview)
    const featWrap = document.getElementById('guidesFeaturedWrap');
    const showFeat = state.guideSrc === 'all' && state.guideCat === 'all' && !q;
    featWrap.hidden = !showFeat;
    if (showFeat) {
      const featEl = document.getElementById('guidesFeatured');
      featEl.innerHTML = FEATURED_GUIDES.map((fg) => {
        const hit = all.find((x) => x.slug === fg.slug);
        if (!hit) return '';
        return `
          <button class="guide-feat-card" data-feat-url="${esc(hit.url)}" type="button">
            <div class="guide-feat-top">
              <span class="guide-feat-num">${esc(fg.num)} · ${esc(fg.cat)}</span>
              <span class="guide-src">GameWith</span>
            </div>
            <div class="guide-feat-title">${esc(hit.title)}</div>
            <div class="guide-feat-desc">${esc(fg.desc)}</div>
            <div class="guide-feat-cta">立即閱讀 <span class="arrow" aria-hidden="true">→</span></div>
          </button>`;
      }).join('');
      featEl.querySelectorAll('[data-feat-url]').forEach((b) => {
        b.addEventListener('click', () => {
          const hit = all.find((x) => x.url === b.dataset.featUrl);
          if (hit) {
            state.guideReaderHistory = [];
            openGuideReader(hit, true);
          }
        });
      });
    }

    // Final filtered + paginated list
    const filtered = state.guideCat === 'all'
      ? srcFiltered
      : srcFiltered.filter((g) => g.cat === state.guideCat);

    const pageSize = 24;
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    if (state.guidePage > totalPages) state.guidePage = totalPages;
    const slice = filtered.slice((state.guidePage - 1) * pageSize, state.guidePage * pageSize);

    document.getElementById('guidesListHeading').textContent = state.guideSrc === 'saved'
      ? '已收藏攻略'
      : state.guideCat === 'all'
      ? '全部攻略文章'
      : `${GUIDE_CAT_LABEL[state.guideCat] || state.guideCat}攻略`;
    document.getElementById('guidesResultMeta').textContent = `顯示 ${filtered.length} 篇（第 ${state.guidePage} / ${totalPages} 頁）`;

    const wrap = document.getElementById('guidesContainer');
    if (!slice.length) {
      wrap.innerHTML = state.guideSrc === 'saved'
        ? '<div class="empty-state">尚未收藏任何攻略。點擊任意攻略卡片右上角的「☆」即可加入書籤。</div>'
        : '<div class="empty-state">沒有符合篩選條件的攻略文章，請嘗試更換關鍵字或主題分類。</div>';
    } else {
      wrap.innerHTML = slice.map((g) => {
        const saved = state.savedGuides.has(g.url);
        const catLbl = GUIDE_CAT_LABEL[g.cat] || '系統';
        return `
          <div class="guide-card" role="button" tabindex="0" data-open-guide="${esc(g.id)}">
            <div>
              <div class="guide-card-top">
                <div class="guide-card-badges">
                  <span class="guide-cat-pill">${esc(catLbl)}</span>
                  <span class="guide-src ${g.source === 'game8' ? 'is-g8' : ''}">${esc(g.sourceLabel)}</span>
                </div>
                <button class="guide-star-btn ${saved ? 'is-saved' : ''}" data-star-url="${esc(g.url)}" type="button" aria-label="${saved ? '取消收藏' : '收藏此攻略'}" title="${saved ? '取消收藏' : '收藏此攻略'}">${saved ? '★' : '☆'}</button>
              </div>
              <div class="guide-card-title" style="margin-top:8px;">
                ${esc(g.title)}${g.titleJa ? ` <span class="bilingual-sub">${esc(g.titleJa)}</span>` : ''}
              </div>
            </div>
            <div class="guide-card-foot">
              <span>${g.source === 'gamewith' ? '繁中原文' : '自動繁中翻譯'}</span>
              <span class="guide-card-cta">無廣告閱讀 <span class="arrow" aria-hidden="true">→</span></span>
            </div>
          </div>`;
      }).join('');

      wrap.querySelectorAll('[data-star-url]').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          toggleSavedGuide(b.dataset.starUrl);
        });
      });
      wrap.querySelectorAll('[data-open-guide]').forEach((card) => {
        const openIt = () => {
          const hit = all.find((x) => x.id === card.dataset.openGuide);
          if (hit) {
            state.guideReaderHistory = [];
            openGuideReader(hit, true);
          }
        };
        card.addEventListener('click', openIt);
        card.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            openIt();
          }
        });
      });
    }

    // Pagination bar
    const pg = document.getElementById('guidesPagination');
    let pHtml = '';
    if (totalPages > 1) {
      pHtml += `<button class="btn btn-xs" data-gpg="${Math.max(1, state.guidePage - 1)}" ${state.guidePage === 1 ? 'disabled' : ''}>← 上一頁</button>`;
      for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || Math.abs(i - state.guidePage) <= 2) {
          pHtml += `<button class="btn btn-xs ${i === state.guidePage ? 'btn-primary' : ''}" data-gpg="${i}">${i}</button>`;
        } else if (Math.abs(i - state.guidePage) === 3) {
          pHtml += `<span class="mon-submeta" style="padding:0 4px;">…</span>`;
        }
      }
      pHtml += `<button class="btn btn-xs" data-gpg="${Math.min(totalPages, state.guidePage + 1)}" ${state.guidePage === totalPages ? 'disabled' : ''}>下一頁 →</button>`;
    }
    pg.innerHTML = pHtml;
    pg.querySelectorAll('[data-gpg]').forEach((b) => {
      b.addEventListener('click', () => {
        state.guidePage = Number(b.dataset.gpg);
        renderGuidesTab();
        document.getElementById('guidesListHeading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  init();
})();
