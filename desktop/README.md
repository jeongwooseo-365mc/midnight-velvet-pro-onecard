# 미드나이트 벨벳 프로 원카드 설치형 앱

Tauri 2로 운영 웹 게임을 감싸는 Windows 및 Android 클라이언트입니다.

## 동작 방식

- 운영 사이트를 WebView2 안에서 직접 엽니다.
- 웹과 앱이 같은 HTTPS 출처를 사용하므로 로그인 쿠키와 서버 API를 그대로 사용합니다.
- 웹 화면을 고치면 설치본을 다시 만들지 않아도 다음 실행부터 새 화면이 반영됩니다.
- 인터넷 연결이 없으면 게임을 실행할 수 없습니다.
- 원격 웹에는 로컬 파일·셸·클립보드 권한을 주지 않습니다.
- 운영 게임 출처에는 현재 창의 전체화면 확인·전환과 종료 권한만 부여합니다.
- 앱은 전체화면으로 시작하며 `F11`로 전체화면과 창 모드를 전환합니다.
- Android 앱은 화면이 깨지지 않도록 가로 방향으로 실행됩니다.
- Android 앱 아이콘은 Windows 설치형 앱과 같은 달·스페이드 문양을 사용합니다.
- Android 앱 실행 중에는 상태 표시줄과 하단 내비게이션 바를 숨깁니다. 화면 가장자리에서 스와이프하면 시스템 버튼이 잠시 나타날 수 있습니다.

## Windows에서 직접 빌드

필수 도구:

- Node.js 22
- Rust stable
- Microsoft C++ Build Tools
- WebView2 Runtime

```powershell
cd desktop
npm ci
npm run build:windows
```

설치 파일:

```text
desktop/src-tauri/target/release/bundle/nsis/*-setup.exe
```

## Android에서 직접 빌드

필수 도구:

- Node.js 22
- Rust stable과 Android ARM 32/64비트 타깃
- JDK 17
- Android SDK와 NDK 27.2

```bash
cd desktop
npm ci
npm run init:android
npm run build:android
```

APK:

```text
desktop/src-tauri/gen/android/app/build/outputs/apk/**/release/*.apk
```

Android 7(API 24) 이상 ARM 태블릿에서 설치할 수 있는 가로 화면용 APK입니다.

## 자동 빌드

`.github/workflows/build-windows-setup.yml`은 `main` 브랜치 변경 또는 수동 실행 시 다음 순서로 동작합니다.

1. Linux 환경에서 웹 테스트와 운영 빌드
2. Windows 환경에서 Tauri NSIS 설치 파일 빌드
3. Linux 환경에서 Android 태블릿 APK 빌드
4. `Midnight-Velvet-Pro-Onecard-Windows-Setup`과 `Midnight-Velvet-Pro-Onecard-Android-Tablet-APK` Artifact 업로드

GitHub 저장소의 Actions 실행 화면에서 Artifact ZIP을 내려받을 수 있습니다.

## 배포 주의사항

- 현재 설치 파일은 Windows 코드 서명이 없는 구성을 기준으로 합니다.
- 코드 서명 인증서가 없으면 Windows SmartScreen에 알 수 없는 게시자 경고가 표시될 수 있습니다.
- Android APK는 직접 설치용 인증서로 서명되며, 동일한 인증서가 자동 빌드 사이에 유지됩니다.
- Android에서 처음 설치할 때는 브라우저 또는 파일 앱의 `알 수 없는 앱 설치` 권한을 한 번 허용해야 합니다.
- Tauri Updater는 아직 연결하지 않았습니다. 얇은 원격 클라이언트이므로 웹 화면과 게임 규칙은 서버 배포만으로 갱신됩니다.
- 앱 자체의 창 설정이나 권한이 바뀌면 새 설치 파일을 빌드해야 합니다.
