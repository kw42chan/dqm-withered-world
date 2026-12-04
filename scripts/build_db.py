#!/usr/bin/env python3
"""Build unified Traditional Chinese DQM4 database (cache/dqm4_db.json) from harvested GameWith & Game8 sources."""

import json
import os
import re
from pathlib import Path
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT / "cache"
CACHE_DIR.mkdir(parents=True, exist_ok=True)

REF_DIR = Path(
    os.environ.get(
        "DQM4_REF_DIR",
        r"C:\Users\curab\.gemini\antigravity\brain\f8714680-ccf3-4a4f-bd02-81a0863c40cd\scratch\ref",
    )
)

ASSET_BASE = "https://assets.gamewith.ai/dragon-quest-monsters-the-withered-world/1796356126200-923"

FAMILY_ZH = {
    "slime": "史萊姆系",
    "dragon": "龍系",
    "nature": "自然系",
    "beast": "魔獸系",
    "demon": "惡魔系",
    "undead": "喪屍系",
    "material": "物質系",
    "unknown": "？？？系",
}

ELEMENT_ZH = {
    "fire": "火",
    "water": "水",
    "wind": "風",
    "earth": "地",
    "explosion": "爆炸",
    "ice": "冰結",
    "electric": "電擊",
    "light": "光",
    "dark": "闇",
}

STATUS_ZH = {
    "dazzle": "迷幻",
    "seal": "封印",
    "mp-drain": "MP吸收",
    "confusion": "混亂",
    "sleep": "睡眠",
    "paralysis": "麻痺",
    "rest": "休息",
    "poison": "毒",
    "death": "即死",
}

ATTACK_TYPE_ZH = {
    "slash": "斬擊",
    "blow": "打擊",
    "spell": "咒文",
    "breath": "吐息",
    "dance": "舞蹈",
    "martial": "體技",
}

ITEM_CAT_ZH = {
    "seed": "種子",
    "meat": "肉類",
    "hp": "HP恢復",
    "mp": "MP恢復",
    "cure": "異常恢復",
    "battle": "戰鬥道具",
    "material": "素材",
    "proof": "證明",
    "book": "書籍",
    "accessory": "飾品",
    "other": "其他",
}

TRAIT_CAT_ZH = {
    "at1": "破系",
    "at2": "訣竅系",
    "at3": "軀體系",
    "at4": "剋星／殺手系",
    "at5": "多次行動系",
    "at6": "突發系",
    "at7": "偶發系",
    "at8": "HP回復",
    "at9": "MP回復",
    "at10": "異常狀態恢復",
    "at11": "異常狀態攻擊系",
    "at12": "自身強化",
    "at13": "我方強化",
    "at14": "單體弱化",
    "at15": "全體弱化",
}


def extract_rsc(html_path: Path) -> str:
    html_text = html_path.read_text(encoding="utf-8", errors="ignore")
    soup = BeautifulSoup(html_text, "html.parser")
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
    return "".join(chunks)


def find_json_val(text: str, key: str, start: int = 0):
    idx = text.find(f'"{key}":', start)
    if idx == -1:
        return None
    pos = idx + len(key) + 3
    while pos < len(text) and text[pos] in " \t\r\n":
        pos += 1
    if pos >= len(text) or text[pos] not in "[{":
        return None
    opener = text[pos]
    closer = "]" if opener == "[" else "}"
    depth = 0
    in_str = False
    esc = False
    for i in range(pos, len(text)):
        ch = text[i]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
        else:
            if ch == '"':
                in_str = True
            elif ch == opener:
                depth += 1
            elif ch == closer:
                depth -= 1
                if depth == 0:
                    return json.loads(text[pos : i + 1])
    return None


def abs_asset(p: str) -> str:
    if not p:
        return ""
    if p.startswith("http://") or p.startswith("https://"):
        return p
    if not p.startswith("/"):
        p = "/" + p
    return ASSET_BASE + p


def build():
    rsc_calc = extract_rsc(REF_DIR / "gw_calc.html")
    rsc_mon = extract_rsc(REF_DIR / "gw_monsters.html")
    rsc_stats = extract_rsc(REF_DIR / "gw_stats.html")
    rsc_tal = extract_rsc(REF_DIR / "gw_talents.html")
    rsc_ab = extract_rsc(REF_DIR / "gw_abilities.html")
    rsc_tr = extract_rsc(REF_DIR / "gw_traits.html")
    rsc_it = extract_rsc(REF_DIR / "gw_items.html")
    rsc_tier = extract_rsc(REF_DIR / "gw_tier.html")
    rsc_map = extract_rsc(REF_DIR / "gw_map.html")

    calc_monsters = find_json_val(rsc_calc, "monsters") or []
    calc_recipes = find_json_val(rsc_calc, "recipes") or []
    calc_used_in = find_json_val(rsc_calc, "usedIn") or {}
    calc_family_used_in = find_json_val(rsc_calc, "familyUsedIn") or {}

    mon_rows = find_json_val(rsc_mon, "rows") or []
    mon_regions = find_json_val(rsc_mon, "regions") or []
    mon_families = find_json_val(rsc_mon, "families") or []

    stats_rows = find_json_val(rsc_stats, "rows") or []
    tal_rows = find_json_val(rsc_tal, "rows") or []
    ab_rows = find_json_val(rsc_ab, "rows") or []
    tr_rows = find_json_val(rsc_tr, "rows") or []
    tr_monsters = find_json_val(rsc_tr, "monsters") or {}
    it_rows = find_json_val(rsc_it, "rows") or []
    it_categories = find_json_val(rsc_it, "categories") or []

    tier_items = find_json_val(rsc_tier, "items") or []
    tier_groups = find_json_val(rsc_tier, "groups") or []
    tier_roles = find_json_val(rsc_tier, "itemRoleLabels") or {}

    maps_list = find_json_val(rsc_map, "maps") or []
    map_groups = find_json_val(rsc_map, "groups") or []
    map_types = find_json_val(rsc_map, "types") or []
    pins = json.loads((REF_DIR / "gw_pins.json").read_text(encoding="utf-8"))

    # Area code -> Chinese name lookup
    area_name_map = {}
    for reg in mon_regions:
        for ar in reg.get("areas") or []:
            area_name_map[ar["id"]] = {"name": ar["n"], "regionId": reg["id"], "regionName": reg["n"]}

    stats_by_id = {r["id"]: r for r in stats_rows}
    mon_row_by_id = {r[0]: r for r in mon_rows}
    tier_by_id = {t["id"]: t for t in tier_items}

    # Talent lookup
    talents = []
    talent_by_id = {}
    talent_by_slug = {}
    for t in tal_rows:
        obj = {
            "id": t["id"],
            "slug": t["slug"],
            "name": t["name"],
            "codes": t.get("codes") or [],
            "learns": t.get("learns") or [],
            "owners": t.get("owners") or [],
            "f": t.get("f") or {},
        }
        talents.append(obj)
        talent_by_id[t["id"]] = obj
        talent_by_slug[t["slug"]] = obj

    # Abilities lookup
    abilities = []
    ability_by_id = {}
    for a in ab_rows:
        obj = {
            "id": a["id"],
            "slug": a["slug"],
            "name": a["name"],
            "effect": a.get("effect") or "",
            "talents": a.get("talents") or [],
            "type": a.get("type") or "",
            "attackType": a.get("attackType") or "",
            "target": a.get("target") or "",
            "damageStat": a.get("damageStat") or "",
            "mp": a.get("mp"),
            "element": a.get("element") or "",
            "statuses": a.get("statuses") or [],
            "effects": a.get("effects") or [],
        }
        abilities.append(obj)
        ability_by_id[a["id"]] = obj

    # Traits lookup
    traits = []
    trait_by_id = {}
    for tr in tr_rows:
        obj = {
            "id": tr["id"],
            "slug": tr["slug"],
            "name": tr["name"],
            "effect": tr.get("effect") or "",
            "categories": tr.get("categories") or [],
            "owners": tr.get("owners") or [],
            "talents": tr.get("talents") or [],
        }
        traits.append(obj)
        trait_by_id[tr["id"]] = obj

    # Items
    items = []
    for it in it_rows:
        # [slug, name, sub, icon, cat, effect, srcTypes, dropMonsterIds, shopLocs, mapLocs, otherLocs]
        items.append(
            {
                "slug": it[0],
                "name": it[1],
                "sub": it[2],
                "icon": abs_asset(it[3]) if it[3] else "",
                "category": it[4],
                "categoryZh": ITEM_CAT_ZH.get(it[4], it[4]),
                "effect": it[5] or "",
                "srcTypes": it[6] or [],
                "dropMonsterIds": it[7] or [],
                "shopLocs": it[8] or [],
                "mapLocs": it[9] or [],
                "otherLocs": it[10] or [],
            }
        )

    # Recipes grouped by result monster id
    recipes_by_result = {}
    for r in calc_recipes:
        recipes_by_result.setdefault(r["r"], []).append(
            {"k": r["k"], "p": r["p"], "rank": r.get("rank")}
        )

    # Monsters unified (all 580)
    monsters = []
    for m in calc_monsters:
        mid = m["id"]
        st = stats_by_id.get(mid) or {}
        mr = mon_row_by_id.get(mid) or []
        trm = tr_monsters.get(str(mid))
        tr_list = trm[3] if trm and len(trm) > 3 else []
        traits_s = [[tid, lv] for tid, sz, lv in tr_list if sz == "S"]
        traits_l = [[tid, lv] for tid, sz, lv in tr_list if sz == "L"]
        raw_stats = st.get("stats") or []
        total_stats = sum(raw_stats) if raw_stats else 0

        # English name from q (remove Chinese name prefix)
        q_str = m.get("q") or ""
        en_name = q_str.replace(m["name"], "").strip() or m["slug"].replace("-", " ").title()

        acq_flags = mr[4] if len(mr) > 4 else ""
        acq_details = mr[5] if len(mr) > 5 else []
        innate_talent_id = mr[3] if len(mr) > 3 else None

        # Parse area IDs from acq_details
        areas = []
        for d_item in acq_details:
            if isinstance(d_item, list) and d_item and d_item[0] == "c":
                aid = d_item[1]
                cond = d_item[2] if len(d_item) > 2 else 3
                ainfo = area_name_map.get(aid, {})
                areas.append(
                    {
                        "id": aid,
                        "name": ainfo.get("name", aid),
                        "regionId": ainfo.get("regionId", ""),
                        "regionName": ainfo.get("regionName", ""),
                        "cond": cond,
                    }
                )

        ti = tier_by_id.get(mid)
        monsters.append(
            {
                "id": mid,
                "dex": st.get("dex"),
                "slug": m["slug"],
                "name": m["name"],
                "en": en_name,
                "family": m["family"],
                "familyZh": FAMILY_ZH.get(m["family"], m["family"]),
                "rank": m["rank"],
                "icon": abs_asset(m.get("icon") or ""),
                "stats": raw_stats,
                "total": total_stats,
                "innateTalentId": innate_talent_id,
                "traitsS": traits_s,
                "traitsL": traits_l,
                "scout": m.get("scout") or [],
                "other": m.get("other") or [],
                "areas": areas,
                "acqFlags": acq_flags,
                "recipes": recipes_by_result.get(mid, []),
                "usedIn": calc_used_in.get(str(mid), []),
                "tier": ti["tier"] if ti else None,
                "tierRole": tier_roles.get(str(mid), "") if ti else "",
                "gwUrl": f"https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/monsters/{m['slug']}",
                "gwSynthUrl": f"https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/synthesis/{m['slug']}",
            }
        )

    # Extract GameWith Articles from gw_articles.html & gw_home.html
    art_soup = BeautifulSoup((REF_DIR / "gw_articles.html").read_text(encoding="utf-8", errors="ignore"), "html.parser")
    gw_articles = []
    seen_art = set()
    for a in art_soup.select('a[href*="/zh-hant/articles/"]'):
        href = a.get("href") or ""
        slug = href.split("/zh-hant/articles/")[-1].split("?")[0].split("#")[0].strip("/")
        title = a.get_text(" ", strip=True)
        if not slug or not title or slug in seen_art:
            continue
        seen_art.add(slug)
        gw_articles.append(
            {
                "slug": slug,
                "title": title,
                "source": "GameWith",
                "url": f"https://gamewith.ai/dragon-quest-monsters-the-withered-world/zh-hant/articles/{slug}",
            }
        )

    # Extract Game8 Home Directory links (key walkthrough, boss, arena, dlc, beginner)
    g8_soup = BeautifulSoup((REF_DIR / "g8_home.html").read_text(encoding="utf-8", errors="ignore"), "html.parser")
    g8_sections = []
    wrap = g8_soup.select_one(".archive-style-wrapper")
    # Static Traditional Chinese mapping for Game8 section titles & top links
    G8_SECTION_ZH = {
        "ドラクエモンスターズ4の人気おすすめ攻略記事": "熱門推薦攻略",
        "ドラクエモンスターズ4のストーリー攻略": "主線劇情攻略（Game8）",
        "ドラクエモンスターズ4のモンスター・配合": "怪物與配種攻略",
        "ドラクエモンスターズ4の最強ランキング": "最強排行榜",
        "ドラクエモンスターズ4のボス攻略": "頭目打法攻略",
        "ドラクエモンスターズ4のマップ": "地圖與收集要素",
        "ドラクエモンスターズ4のスキル": "技能樹與配點",
        "ドラクエモンスターズ4の特性": "特性攻略",
        "ドラクエモンスターズ4の特技": "特技攻略",
        "ドラクエモンスターズ4の種": "能力種子刷法",
        "ドラクエモンスターズ4のアクセサリー": "飾品一覽",
        "ドラクエモンスターズ4の素材": "素材一覽",
        "ドラクエモンスターズ4の闘技場": "鬥技場與共鬥",
        "ドラクエモンスターズ4のお役立ち攻略情報": "實用系統與育成指南",
        "ドラクエモンスターズ4のDLC": "DLC 擴充內容",
    }
    if wrap:
        cur = None
        for el in wrap.find_all(["h2", "a"], recursive=True):
            if el.name == "h2":
                ja = el.get_text(" ", strip=True)
                if ja in G8_SECTION_ZH:
                    cur = {"titleJa": ja, "title": G8_SECTION_ZH[ja], "links": []}
                    g8_sections.append(cur)
                else:
                    cur = None
            elif el.name == "a" and cur is not None:
                href = el.get("href") or ""
                txt = el.get_text(" ", strip=True)
                if "/dqm4/" in href and txt and not any(x["url"].endswith(href.split("/dqm4/")[-1]) for x in cur["links"]):
                    full = href if href.startswith("http") else ("https://game8.jp" + href)
                    cur["links"].append({"titleJa": txt, "url": full})

    # Structured Game8 Story Roadmap (Translated & unified with GameWith area names)
    story_roadmap = [
        {
            "step": 1,
            "region": "枯木地區（カレキ地方）",
            "clearTime": "約 1 小時",
            "arena": "G 級",
            "bosses": [
                {"name": "小鴉（コガラッサ）", "lv": "Lv 4", "g8Url": "https://game8.jp/dqm4/832937"},
                {"name": "咚・古奧（ドン・グオーン）", "lv": "Lv 8", "g8Url": "https://game8.jp/dqm4/832494"},
            ],
            "unlocks": ["魯拉（傳送）", "聖鳥噴壺", "怪物配種（鬥技場G級優勝後）", "原野馴服（鬥技場G級優勝後）", "牧場／寄放所", "馴服Ｑ", "線上要素＆共鬥戰鬥 G 級", "DLC 真・追憶的鼴鼠迷宮／怪物探險隊"],
            "g8Url": "https://game8.jp/dqm4/847841",
            "gwSlug": "witherwood-walkthrough",
        },
        {
            "step": 2,
            "region": "原木地區（マルタ地方）",
            "clearTime": "約 2 小時 25 分",
            "arena": "F 級・E 級",
            "bosses": [
                {"name": "海盜巴羅（海賊バロウ）", "lv": "Lv 19", "g8Url": "https://game8.jp/dqm4/849875"},
            ],
            "unlocks": ["海邊原野探索", "鬥技場 F 級／E 級開放", "中階系統配種素材解鎖"],
            "g8Url": "https://game8.jp/dqm4/849751",
            "gwSlug": "pays-de-loseille-walkthrough",
        },
        {
            "step": 3,
            "region": "大木地區（タイボク地方）",
            "clearTime": "約 45 分",
            "arena": "D 級",
            "bosses": [
                {"name": "暗黑武將克成（暗黒武将カツナリ）", "lv": "Lv 27", "g8Url": "https://game8.jp/dqm4/849956"},
            ],
            "unlocks": ["大木城下區域", "鬥技場 D 級開放", "B／C 級推薦配種解鎖"],
            "g8Url": "https://game8.jp/dqm4/849775",
            "gwSlug": "grandwood-walkthrough",
        },
        {
            "step": 4,
            "region": "樹冰地區（ジュヒョウ地方）",
            "clearTime": "約 40 分",
            "arena": "C 級",
            "bosses": [
                {"name": "吉加提斯（ギガテス）", "lv": "Lv 37", "g8Url": "https://game8.jp/dqm4/850105"},
                {"name": "佐爾巴爾德（ゾルバルド）", "lv": "Lv 37", "g8Url": "https://game8.jp/dqm4/850108"},
            ],
            "unlocks": ["冰原探索與冰結系強力怪物", "鬥技場 C 級開放"],
            "g8Url": "https://game8.jp/dqm4/849801",
            "gwSlug": "frostgrove-walkthrough",
        },
        {
            "step": 5,
            "region": "大樹地區（タイジュ地方）",
            "clearTime": "約 1 小時 30 分",
            "arena": "無（劇情衝刺）",
            "bosses": [
                {"name": "巴埃內（バエネー）", "lv": "Lv 39", "g8Url": "https://game8.jp/dqm4/850202"},
                {"name": "古爾格瑪（グルゴーマ）", "lv": "Lv 55", "g8Url": "https://game8.jp/dqm4/850215"},
                {"name": "凶團長古爾格瑪（凶座長グルゴーマ）", "lv": "Lv 55", "g8Url": "https://game8.jp/dqm4/850223"},
            ],
            "unlocks": ["大樹頂部主線高潮", "S 級／A 級高階怪物配種解禁"],
            "g8Url": "https://game8.jp/dqm4/849808",
            "gwSlug": "greatree-walkthrough",
        },
        {
            "step": 6,
            "region": "魔界・破關主線（愁嘆魔巢）",
            "clearTime": "約 2～3 小時（主線總計約 30 小時）",
            "arena": "B 級・A 級・S 級（破關後）",
            "bosses": [
                {"name": "魔界最終頭目群", "lv": "Lv 60+", "g8Url": "https://game8.jp/dqm4/841854"},
            ],
            "unlocks": ["破關後隱藏頭目", "X 級終極特殊／4體配種解禁", "線上對戰與高難度共鬥"],
            "g8Url": "https://game8.jp/dqm4/830070",
            "gwSlug": "post-game-content",
        },
    ]

    # Protagonist comparison (Game8 Beginner Guide)
    protagonists = [
        {
            "name": "碧安卡（ビアンカ）",
            "specialty": "冒險前期與高難度Boss對策優勢",
            "effect": "提升戰鬥支援與回復／輔助類穩定度，適合想穩紮穩打通關的玩家。",
            "recommendedFor": "首次遊玩或偏好穩定推進劇情的玩家",
        },
        {
            "name": "芙蘿拉（フローラ）",
            "specialty": "咒文與資源效率優勢",
            "effect": "強化魔法輸出與培養節奏，搭配高智力咒文隊伍表現出色。",
            "recommendedFor": "偏好咒文隊與中後期高速刷圖的玩家",
        },
        {
            "name": "狄波拉（デボラ）",
            "specialty": "破關後／特殊路線解鎖",
            "effect": "物理壓制與高爆發風格，適合二周目或進階配隊嘗試。",
            "recommendedFor": "進階挑戰與收集全要素的玩家",
        },
    ]

    # Game8 Story Phase Tiers (linked to real GameWith monster IDs by slug/name!)
    mon_by_name = {m["name"]: m["id"] for m in monsters}
    mon_by_slug = {m["slug"]: m["id"] for m in monsters}

    def mid_for(name_or_slug):
        return mon_by_slug.get(name_or_slug) or mon_by_name.get(name_or_slug)

    story_tiers = [
        {
            "phase": "序盤推薦（枯木～原木地區）",
            "summary": "低階級高CP值戰力：以好取得、自帶訣竅或多次行動特性為主。",
            "party": {"main": ["金屬獵人", "霍伊米史萊姆", "獨角獸"], "sub": []},
            "picks": [
                {"name": "金屬獵人", "role": "攻擊手", "recipe": "徘徊鎧甲 × 托爾托利納", "notes": ["低階級中攻擊力極高", "S尺寸即具備行動1～2次", "初始技能「劍術」可學多屬性斬擊"]},
                {"name": "陸行水手", "role": "攻擊手", "recipe": "惡魔系 × 物質系（任一方F級）", "notes": ["Lv20習得爆炸的訣竅", "自帶爆炸屬性技能，前中期推圖極快"]},
                {"name": "霍伊米史萊姆", "role": "回復", "recipe": "史萊姆系 × 惡魔系（任一方G級）／原木地區馴服", "notes": ["S尺寸Lv1即擁有回復的訣竅", "開局即可穩定擔當主補師"]},
                {"name": "獨角獸", "role": "回復", "recipe": "天使史萊姆 × 魔獸系", "notes": ["兼顧回復能力與高機動速度", "中期可持續銜接上位補師"]},
            ],
        },
        {
            "phase": "中盤推薦（大木～樹冰地區）",
            "summary": "開始進入B／C級系統配種與「訣竅＋破‧大」雙重加成期。",
            "party": {"main": ["殺戮機器", "上級惡魔", "史萊姆貝霍瑪曾"], "sub": ["金屬史萊姆王"]},
            "picks": [
                {"name": "殺戮機器", "role": "攻擊手", "recipe": "原型殺戮機 × 原型殺戮機／金屬獵人 × 殺戮鎧甲", "notes": ["物理輸出與速度成長大幅領先同階", "S尺寸行動1～2次，手感極佳"]},
                {"name": "科亞特爾", "role": "攻擊手", "recipe": "龍系 × 喪屍系（任一方C級）", "notes": ["Lv1爆炸訣竅＋Lv40爆炸破‧大", "L尺寸擁有行動2～3次的高爆發"]},
                {"name": "上級惡魔", "role": "攻擊手", "recipe": "沙漠惡魔 × 獨角惡魔／惡魔系 × 龍系（任一方B級）", "notes": ["Lv1爆炸訣竅＋Lv20爆炸破‧大", "B級系統配種即可取得，容易進階貝利亞"]},
                {"name": "史萊姆貝霍瑪曾", "role": "回復", "recipe": "史萊姆系 × 魔獸系（任一方B級）", "notes": ["優秀的群體全回復與抗性體質"]},
                {"name": "狼龍", "role": "火屬性特化", "recipe": "龍系 × 魔獸系（任一方B級）", "notes": ["S尺寸同時具備火的訣竅＋火破‧大", "建議縮小為S尺寸搭配煉獄火炎"]},
                {"name": "帕祖祖", "role": "風屬性特化", "recipe": "銀色惡魔 × 臉孔球", "notes": ["S尺寸兼備風的訣竅＋風破‧大", "推薦繼承巴基穆喬系技能樹"]},
            ],
        },
        {
            "phase": "終盤推薦（大樹～魔界）",
            "summary": "雙修訣竅＋破‧大的主力元素砲與高耐久坦克成軍。",
            "party": {"main": ["殺戮機器２", "殺戮魔神", "貝利亞", "史萊姆貝霍瑪曾"], "sub": ["黃金史萊姆"]},
            "picks": [
                {"name": "殺戮機器２", "role": "攻擊手", "recipe": "殺戮機器 × 地獄粉碎者／殺戮機器 × 殺戮機器（+20以上）", "notes": ["攻擊與速度成長頂尖", "S尺寸行動1～2次＋電擊破‧大"]},
                {"name": "殺戮魔神", "role": "攻擊手", "recipe": "殺戮機器２ × 暴龍", "notes": ["面板成長全遊戲前段班", "固有技能兼顧多段物理輸出"]},
                {"name": "貝利亞", "role": "攻擊／副補", "recipe": "上級惡魔 × 巴法隆", "notes": ["行動1～2次且Lv40學會回復的訣竅", "能打能補、容錯率極高"]},
                {"name": "神騎士", "role": "回復", "recipe": "史萊姆將軍 × 天界守衛", "notes": ["S尺寸起即帶回復的訣竅，L尺寸行動2～3次", "混亂與麻痺抗性極高"]},
                {"name": "黃金史萊姆", "role": "替身坦克", "recipe": "金屬史萊姆王 × 黃金魔像", "notes": ["金屬身軀全屬性抗性+50", "替身護衛同時兼任回復手"]},
            ],
        },
        {
            "phase": "破關後＆對戰／馴服特化",
            "summary": "X級終極魔王4體配種成型，並組建高智力全黃金史萊姆馴服隊。",
            "party": {"main": ["黑暗朵雷姆", "拉米亞"], "sub": ["黃金史萊姆"]},
            "picks": [
                {"name": "黑暗朵雷姆", "role": "頂級物理攻擊手", "recipe": "4體配種：死亡塔穆爾 × 龍神王 × 死亡皮薩羅 × 邪龍軍王加林加", "notes": ["全怪物攻擊力No.1", "擊倒敵人觸發追加行動，長期戰壓制力最強"]},
                {"name": "索瑪", "role": "頂級冰結攻擊手", "recipe": "4體配種：邪神尼茲傑爾法 × 西多 × 巴拉莫斯喪屍 × 許德拉王", "notes": ["L尺寸兼具冰結訣竅與冰結破‧大"]},
                {"name": "喀戎", "role": "全體連擊／弱化", "recipe": "射手座 × 殺戮魔神", "notes": ["6連擊全體輸出＋力量吸收削弱敵方能力"]},
                {"name": "聖鳥艾魯羅", "role": "頂級回復", "recipe": "虹孔雀 × 神獸卡夏爾", "notes": ["抗異常能力強，具備自動復活隊友手段"]},
                {"name": "拉米亞", "role": "頂級回復", "recipe": "神龍 × 聖鳥提佩爾", "notes": ["光之波動解場與倒地後2回合自動復活"]},
            ],
        },
    ]

    for phase in story_tiers:
        for pk in phase["picks"]:
            pk["monsterId"] = mid_for(pk["name"])
        phase["partyIds"] = {
            "main": [mid_for(x) for x in phase["party"]["main"]],
            "sub": [mid_for(x) for x in phase["party"]["sub"]],
        }

    # Normalize map data
    maps_out = []
    for mp in maps_list:
        maps_out.append(
            {
                "id": mp["id"],
                "name": mp["name"],
                "count": mp.get("count", 0),
                "labels": mp.get("labels") or [],
                "tileTemplate": f"{ASSET_BASE}/map/{mp['id']}/{{z}}/{{x}}/{{y}}.webp",
            }
        )

    map_types_out = []
    for mt in map_types:
        map_types_out.append(
            {
                "id": mt["id"],
                "name": mt["name"],
                "count": mt.get("count", 0),
                "icon": abs_asset(mt.get("icon") or ""),
                "defaultOff": bool(mt.get("defaultOff")),
            }
        )

    pins_out = []
    for p in pins:
        pins_out.append(
            {
                "id": p["id"],
                "map": p["map"],
                "type": p["type"],
                "pos": p["pos"],
                "checkable": bool(p.get("checkable")),
                "title": p.get("title") or "",
                "lines": p.get("lines") or [],
                "icon": abs_asset(p.get("icon") or ""),
                "label": p.get("label") or "",
                "monster": p.get("monster"),
                "note": p.get("note") or "",
            }
        )

    db = {
        "meta": {
            "title": "勇者鬥惡龍 怪物仙境4：枯木國的碧安卡與芙蘿拉",
            "version": "2026-12-04",
            "counts": {
                "monsters": len(monsters),
                "recipes": len(calc_recipes),
                "talents": len(talents),
                "abilities": len(abilities),
                "traits": len(traits),
                "items": len(items),
                "maps": len(maps_out),
                "pins": len(pins_out),
                "gwArticles": len(gw_articles),
            },
        },
        "taxonomy": {
            "families": [{"key": k, "label": v, "icon": f"{ASSET_BASE}/icons/families/{k}.webp"} for k, v in FAMILY_ZH.items()],
            "ranks": ["G", "F", "E", "D", "C", "B", "A", "S", "X"],
            "elements": [{"key": k, "label": v, "icon": f"{ASSET_BASE}/icons/elements/{k}.webp"} for k, v in ELEMENT_ZH.items()],
            "statuses": [{"key": k, "label": v, "icon": f"{ASSET_BASE}/icons/elements/{k}.webp"} for k, v in STATUS_ZH.items()],
            "attackTypes": ATTACK_TYPE_ZH,
            "traitCategories": TRAIT_CAT_ZH,
            "itemCategories": [{"code": c["code"], "label": ITEM_CAT_ZH.get(c["code"], c["label"])} for c in it_categories],
            "regions": mon_regions,
        },
        "monsters": monsters,
        "recipes": calc_recipes,
        "familyUsedIn": calc_family_used_in,
        "talents": talents,
        "abilities": abilities,
        "traits": traits,
        "items": items,
        "tierList": {
            "groups": [{"tier": g["tier"], "heading": g["heading"], "count": g["count"], "ids": g["ids"]} for g in tier_groups],
            "items": [
                {
                    "id": t["id"],
                    "slug": t["slug"],
                    "name": t["name"],
                    "tier": t["tier"],
                    "role": t["role"],
                    "roleZh": tier_roles.get(str(t["id"]), t["role"]),
                    "elements": t.get("elements") or [],
                    "sizes": t.get("sizes") or [],
                    "summary": t.get("summary") or [],
                    "traits": t.get("traits") or [],
                }
                for t in tier_items
            ],
        },
        "storyRoadmap": story_roadmap,
        "protagonists": protagonists,
        "storyTiers": story_tiers,
        "mapData": {
            "maps": maps_out,
            "groups": map_groups,
            "types": map_types_out,
            "pins": pins_out,
        },
        "guides": {
            "gamewith": gw_articles,
            "game8Sections": g8_sections,
        },
    }

    out_file = CACHE_DIR / "dqm4_db.json"
    out_file.write_text(json.dumps(db, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Seed translations for Game8 Japanese -> Traditional Chinese glossary
    seed_tr = {
        "ドラクエモンスターズ4": "勇者鬥惡龍 怪物仙境4",
        "モンスター図鑑": "怪物圖鑑",
        "配合表": "配種表",
        "ストーリー攻略": "主線劇情攻略",
        "最強ランキング": "最強排行榜",
        "ボス攻略": "頭目攻略",
        "マップ": "地圖",
        "スキル": "技能樹",
        "特性": "特性",
        "特技": "特技",
        "種": "能力種子",
        "アクセサリー": "飾品",
        "素材": "素材",
        "闘技場": "鬥技場",
        "スカウト": "馴服",
        "配合": "配種",
        "特殊配合": "特殊配種",
        "4体配合": "4體配種",
        "系統配合": "系統配種",
        "Sサイズ": "S尺寸",
        "Lサイズ": "L尺寸",
        "生命樹の花": "生命樹之花",
        "生命樹の根": "生命樹之根",
        "ちいさなメダル": "小徽章",
        "カレキ地方": "枯木地區",
        "マルタ地方": "原木地區",
        "タイボク地方": "大木地區",
        "ジュヒョウ地方": "樹冰地區",
        "タイジュ地方": "大樹地區",
        "魔界": "魔界",
        "序盤": "序盤",
        "中盤": "中盤",
        "終盤": "終盤",
        "クリア後": "破關後",
        "目次": "目錄",
        "関連記事": "相關攻略",
        "入手方法": "取得方式",
        "弱点": "弱點",
        "耐性": "抗性",
        "ステータス": "能力值",
    }
    for m in monsters:
        seed_tr[m["en"]] = m["name"]
    tr_file = CACHE_DIR / "translations.json"
    tr_file.write_text(json.dumps(seed_tr, ensure_ascii=False, indent=2), encoding="utf-8")

    print("BUILT", out_file, f"({out_file.stat().st_size:,} bytes)")
    print("COUNTS:", json.dumps(db["meta"]["counts"], ensure_ascii=False))
    print("STORY TIER IDS RESOLVED:", [[pk["name"], pk["monsterId"]] for ph in story_tiers for pk in ph["picks"][:2]])


if __name__ == "__main__":
    build()
