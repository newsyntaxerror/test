# 데일리 트렌드 뷰어 수집 스크립트

`https://newsyntaxerror.github.io/test/daily-trend-viewer/` 의 데이터(`daily-trend-viewer/data/*.json`)를
`gh-pages` 브랜치에서 갱신합니다. GitHub Actions `.github/workflows/daily-trend-update.yml` 이
매일 06:30(KST)에 이 스크립트를 실행하고, 직접 돌릴 때는 아래처럼 실행합니다.

## 구성
- `server.py` — 수집 함수 모음(유튜브/쇼츠, 인스타 릴스, X, 스레드, 틱톡, AI 뉴스). 표준 라이브러리만 사용.
- `collect_data.py` — 위 함수로 JSON을 만들고 `gh-pages` 체크아웃 안의 `daily-trend-viewer/`에 씀.
  `index.html`·`custom.js`·`static_shim.js`는 건드리지 않습니다(화면은 그대로, 데이터만 갱신).

## 실행
```bash
# 저장소(main)와 gh-pages를 함께 받은 상태에서
git clone --branch main https://github.com/newsyntaxerror/test.git repo && cd repo
git clone --branch gh-pages https://github.com/newsyntaxerror/test.git site
python3 scripts/daily_trend/collect_data.py site/daily-trend-viewer
cd site && git add daily-trend-viewer/data daily-trend-viewer/img && git commit -m "데이터 갱신" && git push
```

## 동작 규칙
- 수집에 실패(0건)한 소스는 이전 배포 스냅샷(`PAGES_BASE`)을 그대로 재사용하고 로그에 남깁니다.
  **가짜 데이터는 만들지 않습니다.** 이전 데이터도 없으면 빈 목록으로 둡니다.
- 검색어가 너무 좁아 0건인 카테고리는 카테고리 이름만으로 한 번 더 조회합니다(`fill_empty`).
- 썸네일은 핫링크가 막힌 소스(인스타/틱톡/트위터/스레드)만 `daily-trend-viewer/img/`에 내려받습니다.
- 실행 끝에 소스별 수집 건수·신규/이전 유지 여부·기준 시각을 표로 출력합니다.

## 현재 알려진 제약
- **릴스(인스타그램)**: 미러(imginn)가 프로필 페이지를 403으로 막아 2026-09-15 이후 신규 수집 불가.
- **X(트위터)**: nitter 인스턴스들이 모두 폐쇄(410/451/403)되어 수집 불가. RSSHub·syndication도 빈 응답.
- **틱톡**: tikwm 무료 API 레이트리밋으로 일부 계정만 수집되는 날이 있음.
