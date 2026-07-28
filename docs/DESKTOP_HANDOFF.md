# 미드나이트 벨벳 프로 원카드 인수인계

## 현재 버전

- 웹 게임: `0.1.0`
- Tauri 데스크톱 앱: `0.1.0`
- 운영 주소: `https://onecard-arena.exact-dove-3008.chatgpt.site`
- 설치 방식: Tauri 2 + Windows NSIS
- 코드 서명: 없음
- 자동 업데이트: 없음

## 데스크톱 구조

```text
desktop/
├─ package.json
├─ package-lock.json
└─ src-tauri/
   ├─ Cargo.toml
   ├─ build.rs
   ├─ tauri.conf.json
   ├─ capabilities/
   │  └─ remote-window-control.json
   ├─ icons/
   └─ src/
      └─ main.rs
```

데스크톱 앱은 운영 HTTPS 사이트를 직접 표시하는 얇은 클라이언트입니다. 계정·매칭·게임 상태·결과는 계속 운영 서버와 D1이 최종 권위를 가집니다. 로컬 데이터베이스는 사용하지 않습니다.

## 보안 경계

- 운영 웹 출처 외에는 Tauri 명령 권한을 부여하지 않습니다.
- 운영 웹에 허용한 네이티브 권한은 현재 창의 전체화면 상태 확인과 변경뿐입니다.
- 파일 시스템, 셸, 프로세스, 클립보드, 네트워크 플러그인 권한은 허용하지 않습니다.
- 비밀키와 인증 토큰을 앱 설정에 포함하지 않습니다.

## 창 동작

- 기본 논리 크기: 1440×900
- 최소 크기: 960×600
- 시작 상태: 전체화면
- 창 모드 전환: `F11`
- 릴리스 실행 시 Windows 콘솔 창 숨김

## 웹과 설치 앱의 업데이트

- 게임 UI·규칙·음악·서버 변경: 웹을 배포하면 설치 앱에도 즉시 반영
- Tauri 권한·아이콘·창 설정 변경: 앱 버전을 올리고 새 NSIS 설치 파일 빌드
- 기존 설치 앱 자동 업데이트: 아직 미구현

## Windows 설치 파일 만들기

GitHub 저장소의 `main` 브랜치에 변경사항을 올리면 `Build Windows Setup` workflow가 실행됩니다. 성공 후 해당 실행의 Artifacts에서 `Midnight-Velvet-Pro-Onecard-Windows-Setup`을 다운로드합니다.

Windows 개발 PC에서는 다음 명령으로 직접 빌드할 수 있습니다.

```powershell
cd desktop
npm ci
npm run build:windows
```

## 다음 출시 단계

1. 프로젝트를 GitHub 저장소에 연결
2. Actions에서 Windows NSIS 빌드 성공 확인
3. 생성된 Setup을 Windows 10·11에서 설치, 실행, 제거, 재설치 시험
4. 로그인 유지, 매칭, 인게임, BGM, F11, 강제 종료 후 재접속 시험
5. 외부 배포 전 Windows 코드 서명 인증서 적용 여부 결정
6. 자동 업데이트가 필요해질 때 Tauri Updater 서명키와 태그 Release 구성

## 알려진 제약

- 인터넷 연결이 없으면 게임을 실행할 수 없습니다.
- 현재 환경은 Windows 빌드 머신이 아니므로 실제 NSIS 실행 파일 생성과 설치 시험은 Windows 또는 GitHub Actions에서 수행해야 합니다.
- 코드 서명 전 설치 파일에는 SmartScreen 경고가 나타날 수 있습니다.
