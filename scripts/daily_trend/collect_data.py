#!/usr/bin/env python3
"""데일리 트렌드 뷰어 스냅샷 데이터 빌더 (GitHub Actions용).

`server.py`의 수집 함수를 그대로 재사용해 아래 JSON을 만듭니다.
  - categories.json, videos_<cat>_<period>_<short>.json, pool_<period>_<short>.json  (유튜브/쇼츠)
  - threads.json, tiktok.json, reels.json, x.json                                      (SNS)
  - ai.json                                                                            (AI 뉴스·모델)
  - img/*  (핫링크가 막힌 썸네일을 내려받은 로컬 파일)

index.html·custom.js·static_shim.js는 건드리지 않습니다(사이트 화면은 그대로, 데이터만 갱신).
수집에 실패한 소스(0건)는 이전 배포 스냅샷(PAGES_BASE)에서 그대로 재사용하고 그 사실을
로그에 남깁니다 — 가짜 데이터를 만들지 않습니다.

사용:
  python3 collect_data.py <gh-pages 체크아웃 안의 daily-trend-viewer 경로>
  # 예) python3 scripts/daily_trend/collect_data.py site/daily-trend-viewer
환경변수:
  PAGES_BASE  이전 스냅샷을 가져올 주소 (기본 https://newsyntaxerror.github.io/test/daily-trend-viewer/)
  MAX_WORKERS 유튜브 검색 동시 실행 수 (기본 3)
"""
import hashlib
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import server

OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
PERIODS = ("day", "week", "month")
IMG_LIMIT = 400
MAX_WORKERS = int(os.environ.get("MAX_WORKERS", "3"))
PAGES_BASE = os.environ.get(
    "PAGES_BASE", "https://newsyntaxerror.github.io/test/daily-trend-viewer/").rstrip("/") + "/"

# static_shim.js의 SLUG, custom.js의 BUILTIN 표와 반드시 일치해야 합니다 (파일명에 쓸 영문 슬러그)
CATEGORY_SLUGS = {
    "전체": "all", "AI": "ai", "먹방": "mukbang", "뷰티/패션": "beauty",
    "브이로그": "vlog", "예능/코미디": "fun", "영화/드라마": "movie",
    "테크/IT": "tech", "지식/교육": "edu", "여행": "travel", "동물": "animal",
    "육아·살림": "parenting", "쿠파스·쇼핑템": "shopping", "예짜·밈": "memes",
}
CATEGORY_ORDER = ["전체", "육아·살림", "쿠파스·쇼핑템", "예짜·밈", "AI"] + [
    c for c in ("먹방", "뷰티/패션", "브이로그", "예능/코미디", "영화/드라마",
                "테크/IT", "지식/교육", "여행", "동물")]
POOL_LIMIT = 400

STATUS = []  # 수집 결과 요약 (로그·보고용)


def now_stamp():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def write_json(name, obj):
    path = os.path.join(OUT, "data", name)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def collect_videos():
    def one(args):
        cat, period, shorts = args
        vids, fetched = server.get_videos(cat, period, shorts, force=True)
        return args, vids[:60], fetched

    jobs = [(c, p, s) for c in CATEGORY_SLUGS for p in PERIODS for s in (False, True)]
    results = {}
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        for (cat, period, shorts), vids, fetched in pool.map(one, jobs):
            name = "videos_%s_%s_%s.json" % (CATEGORY_SLUGS[cat], period, "1" if shorts else "0")
            write_json(name, {"videos": vids, "fetchedAt": fetched})
            results[(cat, period, shorts)] = (vids, fetched)
    print("유튜브/쇼츠: %d개 조합 저장" % len(jobs))
    return results


def fill_empty(results):
    """검색어가 너무 좁아 0건이 나온 카테고리는 카테고리 이름만으로 한 번 더 조회합니다.
    (예: '테크 리뷰' → 오늘 0건, '테크' → 오늘 18건. 실제 수집 결과만 사용합니다)"""
    for (cat, period, shorts), (vids, fetched) in list(results.items()):
        if cat in ("전체", "AI") or vids:
            continue
        retry, ts = server.get_videos(cat, period, shorts, force=True, query=cat)
        if retry:
            name = "videos_%s_%s_%s.json" % (CATEGORY_SLUGS[cat], period, "1" if shorts else "0")
            write_json(name, {"videos": retry[:60], "fetchedAt": ts})
            results[(cat, period, shorts)] = (retry[:60], ts)
            print("  ↩ %s/%s%s: 0건 → '%s' 검색으로 %d건" % (
                cat, period, "/쇼츠" if shorts else "", cat, len(retry)))


def build_pools(results):
    """카테고리 구분 없이 모든 수집 영상을 합친 풀 (커스텀 키워드가 여기서 골라 봅니다)."""
    for period in PERIODS:
        for shorts in (False, True):
            merged, fetched = {}, 0
            for cat in CATEGORY_SLUGS:
                if cat == "전체":
                    continue
                vids, ts = results.get((cat, period, shorts), ([], 0))
                fetched = max(fetched, ts or 0)
                for v in vids:
                    item = merged.get(v["id"])
                    if item is None:
                        item = dict(v)
                        item["cats"] = []
                        merged[v["id"]] = item
                    if cat not in item["cats"]:
                        item["cats"].append(cat)
            vids = sorted(merged.values(), key=lambda v: v.get("views") or 0, reverse=True)
            write_json("pool_%s_%s.json" % (period, "1" if shorts else "0"),
                       {"videos": vids[:POOL_LIMIT], "fetchedAt": fetched})
            print("  풀(%s/%s): %d개" % (period, "쇼츠" if shorts else "영상", len(vids[:POOL_LIMIT])))


def download_images(items, field):
    """items[*][field]의 CDN 이미지를 img/로 내려받고 값을 로컬 경로로 바꿉니다."""
    urls = []
    for it in items:
        u = it.get(field) or ""
        if u.startswith("https://") and urlparse(u).netloc.lower().endswith(server.IMG_PROXY_ALLOW):
            urls.append(u)
    urls = list(dict.fromkeys(urls))[:IMG_LIMIT]

    def fetch(u):
        try:
            ctype, body = server.http_get(u, timeout=12)
        except Exception:
            return u, None
        ext = ".png" if "png" in ctype else ".webp" if "webp" in ctype else ".jpg"
        name = hashlib.sha1(u.encode()).hexdigest()[:16] + ext
        with open(os.path.join(OUT, "img", name), "wb") as f:
            f.write(body)
        return u, "img/" + name

    with ThreadPoolExecutor(max_workers=4) as pool:
        mapping = {u: local for u, local in pool.map(fetch, urls) if local}
    for it in items:
        u = it.get(field) or ""
        if u in mapping:
            it[field] = mapping[u]
    return len(mapping)


def carry_forward(name, items_key, current, label):
    """이번 수집이 0건이면 이전 배포 스냅샷을 그대로 재사용 (가짜 데이터 생성 금지)."""
    if current.get(items_key):
        STATUS.append((label, len(current[items_key]), "신규 수집", current.get("fetchedAt")))
        return current
    prev = None
    try:
        _, body = server.http_get(PAGES_BASE + "data/" + name, timeout=20)
        prev = json.loads(body.decode("utf-8"))
    except Exception as e:
        print("  ! %s: 이전 스냅샷 조회 실패 (%s)" % (name, e))
    if not prev or not prev.get(items_key):
        print("  ! %s: 신규 0건, 이전 스냅샷도 없음" % name)
        STATUS.append((label, 0, "수집 실패(이전 스냅샷 없음)", 0))
        return current
    # 이미지 경로(img/...)는 체크아웃에 그대로 있으므로 재사용
    for it in prev[items_key]:
        for fld in ("thumbnail", "media"):
            v = it.get(fld) or ""
            if v.startswith("img/"):
                dst = os.path.join(OUT, v)
                if not os.path.exists(dst):
                    it[fld] = ""
    print("  → %s: 이번 수집 0건, 이전 스냅샷 %d개 유지" % (name, len(prev[items_key])))
    STATUS.append((label, len(prev[items_key]), "이전 스냅샷 유지", prev.get("fetchedAt")))
    return prev


def guard_stale(name, data, max_age_days=7):
    """이전 스냅샷까지 너무 오래됐으면 화면에 미수집임을 알 수 있게 표시만 남깁니다."""
    ts = data.get("fetchedAt") or 0
    if ts and time.time() - float(ts) > max_age_days * 86400:
        print("  ! %s: 마지막 수집이 %s (%d일 전)" % (
            name, time.strftime("%Y-%m-%d", time.localtime(float(ts))),
            (time.time() - float(ts)) // 86400))


def main():
    assert set(CATEGORY_SLUGS) == {"전체", "AI", *server.CATEGORIES}, \
        "server.py 카테고리가 바뀌었습니다. CATEGORY_SLUGS를 갱신하세요."
    t0 = time.time()
    print("출력: %s / 이전 스냅샷: %s / 시작 %s" % (OUT, PAGES_BASE, now_stamp()))
    os.makedirs(os.path.join(OUT, "data"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "img"), exist_ok=True)

    write_json("categories.json", {
        "categories": CATEGORY_ORDER,
        "keywords": server.CATEGORY_KEYWORDS,
    })
    results = collect_videos()
    fill_empty(results)
    build_pools(results)
    total_videos = sum(len(v) for v, _ in results.values())
    STATUS.append(("유튜브/쇼츠", total_videos, "신규 수집(%d개 조합)" % len(results), time.time()))

    reels, accounts, _ = server.get_reels(True)
    n = download_images(reels, "thumbnail")
    data = carry_forward("reels.json", "reels",
                         {"reels": reels[:80], "accounts": accounts, "fetchedAt": time.time()},
                         "릴스")
    write_json("reels.json", data)
    guard_stale("reels.json", data)

    posts, accounts, _ = server.get_x_posts(True)
    n = download_images(posts, "media")
    data = carry_forward("x.json", "posts",
                         {"posts": posts, "accounts": accounts, "fetchedAt": time.time()},
                         "X(트위터)")
    write_json("x.json", data)
    guard_stale("x.json", data)

    posts, accounts, _ = server.get_threads_posts(True)
    n = download_images(posts, "media")
    data = carry_forward("threads.json", "posts",
                         {"posts": posts, "accounts": accounts, "fetchedAt": time.time()},
                         "스레드")
    write_json("threads.json", data)
    guard_stale("threads.json", data)

    posts, accounts, _ = server.get_tiktok(True)
    n = download_images(posts[:100], "thumbnail")
    data = carry_forward("tiktok.json", "posts",
                         {"posts": posts[:100], "accounts": accounts, "fetchedAt": time.time()},
                         "틱톡")
    write_json("tiktok.json", data)
    guard_stale("tiktok.json", data)

    adata, _ = server.get_ai_data(True)
    write_json("ai.json", {**adata, "fetchedAt": time.time()})
    STATUS.append(("AI 뉴스", len(adata["news"]), "신규 수집", time.time()))
    print("AI: 뉴스 %d건" % len(adata["news"]))

    print("\n=== 수집 요약 (%s) ===" % now_stamp())
    for label, count, note, ts in STATUS:
        stamp = time.strftime("%Y-%m-%d %H:%M", time.localtime(float(ts))) if ts else "-"
        print("- %-10s %4d건  %s  (기준 %s)" % (label, count, note, stamp))
    print("완료: %.0f초" % (time.time() - t0))


if __name__ == "__main__":
    main()
