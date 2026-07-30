import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const productionUrl = "https://onecard-arena.exact-dove-3008.chatgpt.site";
const tauriConfig = JSON.parse(
  await readFile(new URL("../desktop/src-tauri/tauri.conf.json", import.meta.url), "utf8"),
);
const androidConfig = JSON.parse(
  await readFile(
    new URL("../desktop/src-tauri/tauri.android.conf.json", import.meta.url),
    "utf8",
  ),
);
const macosConfig = JSON.parse(
  await readFile(
    new URL("../desktop/src-tauri/tauri.macos.conf.json", import.meta.url),
    "utf8",
  ),
);
const remoteCapability = JSON.parse(
  await readFile(
    new URL(
      "../desktop/src-tauri/capabilities/remote-window-control.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
const mainRust = await readFile(
  new URL("../desktop/src-tauri/src/main.rs", import.meta.url),
  "utf8",
);
const mobileRust = await readFile(
  new URL("../desktop/src-tauri/src/lib.rs", import.meta.url),
  "utf8",
);
const cargoManifest = await readFile(
  new URL("../desktop/src-tauri/Cargo.toml", import.meta.url),
  "utf8",
);
const desktopPackage = JSON.parse(
  await readFile(new URL("../desktop/package.json", import.meta.url), "utf8"),
);
const configureAndroid = await readFile(
  new URL("../desktop/scripts/configure-android.mjs", import.meta.url),
  "utf8",
);
const androidAdaptiveIcon = await readFile(
  new URL(
    "../desktop/src-tauri/icons/android/mipmap-anydpi-v26/ic_launcher.xml",
    import.meta.url,
  ),
  "utf8",
);
const androidIconBackground = await readFile(
  new URL(
    "../desktop/src-tauri/icons/android/values/ic_launcher_background.xml",
    import.meta.url,
  ),
  "utf8",
);
const androidLauncherIcon = await readFile(
  new URL(
    "../desktop/src-tauri/icons/android/mipmap-xxxhdpi/ic_launcher.png",
    import.meta.url,
  ),
);
const workflow = await readFile(
  new URL("../.github/workflows/build-windows-setup.yml", import.meta.url),
  "utf8",
);
const app = await readFile(new URL("../app/GameApp.tsx", import.meta.url), "utf8");

test("Tauri 데스크톱 앱은 운영 사이트를 같은 출처로 연다", () => {
  assert.equal(tauriConfig.build.devUrl, productionUrl);
  assert.equal(tauriConfig.build.frontendDist, productionUrl);
  assert.equal(tauriConfig.app.windows[0].url, productionUrl);
});

test("데스크톱 창은 1440×900 기준 전체화면으로 시작하고 F11 전환을 지원한다", () => {
  const window = tauriConfig.app.windows[0];
  assert.equal(window.width, 1440);
  assert.equal(window.height, 900);
  assert.equal(window.minWidth, 960);
  assert.equal(window.minHeight, 600);
  assert.equal(window.fullscreen, true);
  assert.match(app, /event\.key !== "F11"/);
  assert.match(app, /appWindow\.setFullscreen\(!fullscreen\)/);
});

test("운영 원격 화면에는 게임 종료와 전체화면 전환 권한만 허용한다", () => {
  assert.deepEqual(remoteCapability.remote.urls, [productionUrl]);
  assert.deepEqual(remoteCapability.permissions, [
    "core:window:allow-close",
    "core:window:allow-is-fullscreen",
    "core:window:allow-set-fullscreen",
    "process:allow-exit",
  ]);
  assert.match(app, /window\.__TAURI__\?\.process\?\.exit/);
  assert.match(app, /nativeExit\(0\)/);
  assert.match(app, /getCurrentWindow\(\)\.close\(\)/);
  assert.match(mobileRust, /tauri_plugin_process::init\(\)/);
  assert.match(cargoManifest, /tauri-plugin-process = "2"/);
});

test("릴리스 앱은 Windows 콘솔을 숨기고 NSIS 설치 파일만 생성한다", () => {
  assert.match(mainRust, /windows_subsystem = "windows"/);
  assert.deepEqual(tauriConfig.bundle.targets, ["nsis"]);
  assert.equal(tauriConfig.bundle.windows.nsis.installMode, "currentUser");
});

test("Android 앱은 태블릿용 가로 화면과 Android 7 이상을 지원한다", () => {
  assert.equal(androidConfig.bundle.android.minSdkVersion, 24);
  assert.equal(androidConfig.bundle.android.versionCode, 1001);
  assert.equal(androidConfig.bundle.category, "CardGame");
  assert.equal(androidConfig.productName, "원카드");
  assert.equal(androidConfig.app.windows[0].url, productionUrl);
  assert.equal(androidConfig.app.windows[0].fullscreen, true);
  assert.match(configureAndroid, /sensorLandscape/);
  assert.match(
    configureAndroid,
    /"windowSoftInputMode",\s*"adjustPan"/,
  );
  assert.match(configureAndroid, /WindowInsetsCompat\.Type\.systemBars\(\)/);
  assert.match(configureAndroid, /window\.decorView\.post/);
  assert.match(configureAndroid, /runCatching/);
  assert.match(configureAndroid, /enableEdgeToEdge\(\)/);
  assert.match(configureAndroid, /onWindowFocusChanged/);
  assert.doesNotMatch(configureAndroid, /app\.tauri\.activity\.TauriActivity/);
  assert.match(mobileRust, /cfg_attr\(mobile, tauri::mobile_entry_point\)/);
  assert.match(cargoManifest, /crate-type = \["staticlib", "cdylib", "rlib"\]/);
});

test("Android 런처와 앱 목록에는 짧은 이름 원카드를 표시한다", () => {
  assert.match(configureAndroid, /setAndroidAttribute\(\s*landscapeActivity,\s*"label",\s*"원카드"/s);
  assert.match(configureAndroid, /setAndroidAttribute\(\s*setAndroidAttribute\([\s\S]*"label",\s*"원카드"/);
});

test("Android 앱은 데스크톱 문양을 런처 아이콘으로 사용한다", () => {
  assert.match(configureAndroid, /icons\/android/);
  assert.match(configureAndroid, /@mipmap\/ic_launcher/);
  assert.match(androidAdaptiveIcon, /@mipmap\/ic_launcher_foreground/);
  assert.match(androidIconBackground, /#08060A/);
  assert.equal(androidLauncherIcon.readUInt32BE(16), 192);
  assert.equal(androidLauncherIcon.readUInt32BE(20), 192);
});

test("Android 빌드는 ARM 32·64비트 설치용 APK를 생성한다", () => {
  assert.match(
    desktopPackage.scripts["build:android"],
    /android build --apk --target aarch64 armv7/,
  );
  assert.doesNotMatch(desktopPackage.scripts["build:android"], /--debug/);
  assert.match(
    desktopPackage.scripts["init:android"],
    /android init --ci --skip-targets-install/,
  );
});

test("macOS 앱은 Intel·Apple Silicon Universal 번들을 임시 서명한다", () => {
  assert.deepEqual(macosConfig.bundle.targets, ["app"]);
  assert.deepEqual(macosConfig.bundle.icon, [
    "icons/icon.png",
    "icons/icon.icns",
  ]);
  assert.equal(macosConfig.bundle.macOS.signingIdentity, "-");
  assert.match(
    desktopPackage.scripts["build:macos"],
    /--target universal-apple-darwin --bundles app/,
  );
});

test("자동화는 웹 검증 후 Windows Setup, Android APK와 macOS app을 Artifact로 올린다", () => {
  assert.match(workflow, /runs-on: ubuntu-latest/);
  assert.match(workflow, /runs-on: windows-latest/);
  assert.match(workflow, /needs: verify-web/);
  assert.match(workflow, /npm run build:windows/);
  assert.match(workflow, /bundle\/nsis\/\*-setup\.exe/);
  assert.match(workflow, /android-actions\/setup-android@v3/);
  assert.match(workflow, /aarch64-linux-android,armv7-linux-androideabi/);
  assert.match(workflow, /npm run build:android/);
  assert.match(workflow, /apksigner" sign/);
  assert.match(workflow, /apksigner" verify --verbose/);
  assert.match(workflow, /Midnight-Velvet-Pro-Onecard-Android-Tablet\.apk/);
  assert.match(workflow, /runs-on: macos-14/);
  assert.match(workflow, /aarch64-apple-darwin,x86_64-apple-darwin/);
  assert.match(workflow, /npm run build:macos/);
  assert.match(workflow, /lipo -archs/);
  assert.match(workflow, /codesign --verify --deep --strict/);
  assert.match(workflow, /ditto -c -k --sequesterRsrc --keepParent/);
  assert.match(
    workflow,
    /Midnight-Velvet-Pro-Onecard-macOS-Universal\.app\.zip/,
  );
  assert.match(workflow, /actions\/upload-artifact@v4/);
});
