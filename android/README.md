# 우리끼리 안드로이드 앱 (v25-android-1.0)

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
4. 앱에서 자동 갱신이 켜져 있으면 홈으로 나가거나 화면을 꺼도 위치가 3~20초 간격으로 전송됨
5. 알림의 `공유 끄기` 또는 앱에서 자동 갱신 OFF 로 중지

## 권한

`INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`,
`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`, `WAKE_LOCK`,
`RECEIVE_BOOT_COMPLETED`

## v25 — 위치 전송이 16시간 멈추던 문제 수정

- **원인**: 위치 콜백(`onLocationChanged`)이 와야만 전송해서, 실내·절전(Doze)·콜백 누락 시 전송이 영영 끊겼습니다.
- **강제 하트비트**: `LocationForegroundService` 에 30초마다 도는 `ScheduledExecutorService` 를 넣어,
  마지막 전송 시도에서 **40초**가 지났고 마지막 좌표가 있으면 그 좌표로 `friend_publish`(배터리 포함)를 다시 보냅니다.
  하트비트는 새 위치가 아니므로 `friend_log_point`(동선)는 남기지 않습니다.
- **자동 재시작**: `BootReceiver` 가 `BOOT_COMPLETED` · `MY_PACKAGE_REPLACED` 에서, 마지막 상태가 '공유 중'이고
  위치 권한이 있으면 서비스를 다시 띄웁니다(Android 12+ 백그라운드 시작 제한은 try/catch 로 조용히 넘김).
- **복구력**: 위치 요청 등록이 실패해도 `listening` 상태를 실제와 맞추고 하트비트가 다시 겁니다.
  전송이 밀릴 때 작업 큐가 무한히 쌓이지 않도록 상한(4건)을 두었습니다.

## v25 — 앱이 꺼져 있어도 새 채팅·콕 알림

- **알림 채널**: `urikkiri_location`(무음·LOW, 상단 고정)과 별도로 **`urikkiri_alert`(IMPORTANCE_HIGH)** 를 만듭니다.
  소리·진동·헤드업 팝업이 뜨고, 알림을 누르면 앱이 열립니다.
- **확인 주기**: 30초 하트비트에서 `friend_feed`(친구별 `last_message_at`·`last_from_me`)와
  `poke_poll`(미확인 콕)을 확인합니다.
- **중복 방지**: 앱이 화면 앞에 있으면(`MainActivity.isForeground`) OS 알림을 띄우지 않고 기준값만 갱신합니다.
  첫 확인 때는 기존 메시지·콕을 알림으로 띄우지 않고 기준(`alert_msg_at`, `alert_poke_max`)만 잡습니다.
  다른 계정으로 로그인하면 기준값을 초기화합니다.
- **콕**: 일반 콕은 `"○○님의 콕 · 👋 콕 찔렀어요"`, `📍` 콕은 `"📍 위치 요청 · ○○님이 내 위치 업데이트를 요청했어요!"`
  로 띄우고, 위치 요청이면 지금 위치를 한 번 바로 보냅니다.
- 알림을 받으려면 **알림 권한(POST_NOTIFICATIONS)** 이 허용되어 있어야 하고, 알림 채널이 시끄러우면
  폰 설정에서 `새 메시지·콕 알림` 채널을 조정할 수 있습니다.
