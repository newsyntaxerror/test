# 우리끼리 안드로이드 앱 (v23-android-1.0)

테스트 서버 웹앱(`https://newsyntaxerror.github.io/test/`)을 WebView 로 띄우고,
**화면이 꺼지거나 앱을 닫아도 위치를 계속 보내는 백그라운드 실시간 위치공유**를 붙인 안드로이드 껍데기 앱입니다.
구글 플레이 서비스 없이 표준 `LocationManager` 로 동작하고, 위치 전송은 웹앱과 같은 Supabase RPC(`friend_publish`, `friend_log_point`)를 씁니다.

## 빌드

로컬에 안드로이드 SDK 가 없어도 됩니다. GitHub Actions 로 빌드합니다.

- 워크플로: `.github/workflows/build-apk.yml` (`workflow_dispatch` 또는 `android/**` 푸시)
- 결과물: `android/app/build/outputs/apk/debug/app-debug.apk` → 아티팩트 `urikkiri-v23-android-debug`

## 웹앱과의 연결 (bridge)

웹앱 `app.js` 의 `syncNativeSharing()` 이 앱 안에서만 아래 함수를 호출합니다(일반 브라우저에서는 아무 일도 없음).

    window.AndroidBridge.startSharing(userId, secret, nickname, supabaseUrl, anonKey, intervalSec)
    window.AndroidBridge.stopSharing()

- 자동 갱신이 **ON** 이고 로그인된 상태 → `startSharing` → 포그라운드 서비스 시작
- 자동 갱신 **OFF** 또는 로그아웃 → `stopSharing` → 서비스 종료

## 사용 흐름

1. 앱 설치 → 실행 → 로그인
2. 위치 권한 **허용** → 이어서 **'항상 허용'** 선택 (화면 꺼짐 상태 공유에 필요)
3. 알림 권한 허용 (상단 고정 알림 `우리끼리 · 실시간 위치 공유 중`)
4. 앱에서 자동 갱신이 켜져 있으면 홈으로 나가거나 화면을 꺼도 위치가 10~20초 간격으로 전송됨
5. 알림의 `공유 끄기` 또는 앱에서 자동 갱신 OFF 로 중지

## 권한

`INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`,
`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`, `WAKE_LOCK`
