import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const manifestUrl = new URL(
  "../src-tauri/gen/android/app/src/main/AndroidManifest.xml",
  import.meta.url,
);
const androidSourceUrl = new URL(
  "../src-tauri/gen/android/app/src/main/java/",
  import.meta.url,
);
const androidResourcesUrl = new URL(
  "../src-tauri/gen/android/app/src/main/res/",
  import.meta.url,
);
const androidIconsUrl = new URL(
  "../src-tauri/icons/android/",
  import.meta.url,
);
const activityPattern =
  /<activity\b(?=[^>]*android:name="[^"]*MainActivity")[^>]*>/;
const applicationPattern = /<application\b[^>]*>/;

const manifest = await readFile(manifestUrl, "utf8");
const activity = manifest.match(activityPattern)?.[0];
const application = manifest.match(applicationPattern)?.[0];

if (!activity) {
  throw new Error("Android MainActivity 설정을 찾지 못했습니다.");
}

if (!application) {
  throw new Error("Android application 설정을 찾지 못했습니다.");
}

const configuredActivity = activity.includes("android:screenOrientation=")
  ? activity.replace(
      /android:screenOrientation="[^"]*"/,
      'android:screenOrientation="sensorLandscape"',
    )
  : activity.replace(
      />$/,
      '\n            android:screenOrientation="sensorLandscape">',
    );

function setAndroidAttribute(tag, name, value) {
  const attributePattern = new RegExp(`android:${name}="[^"]*"`);

  return attributePattern.test(tag)
    ? tag.replace(attributePattern, `android:${name}="${value}"`)
    : tag.replace(/>$/, `\n        android:${name}="${value}">`);
}

const configuredApplication = setAndroidAttribute(
  setAndroidAttribute(application, "icon", "@mipmap/ic_launcher"),
  "roundIcon",
  "@mipmap/ic_launcher_round",
);

await writeFile(
  manifestUrl,
  manifest
    .replace(application, configuredApplication)
    .replace(activity, configuredActivity),
);

async function findFile(directoryUrl, filename) {
  const entries = await readdir(directoryUrl, { withFileTypes: true });

  for (const entry of entries) {
    const entryUrl = new URL(entry.name, directoryUrl);

    if (entry.isFile() && entry.name === filename) {
      return entryUrl;
    }

    if (entry.isDirectory()) {
      const match = await findFile(new URL(`${entry.name}/`, directoryUrl), filename);
      if (match) return match;
    }
  }

  return null;
}

const mainActivityUrl = await findFile(androidSourceUrl, "MainActivity.kt");

if (!mainActivityUrl) {
  throw new Error("Android MainActivity.kt 파일을 찾지 못했습니다.");
}

const mainActivity = await readFile(mainActivityUrl, "utf8");
const packageName = mainActivity.match(/^package\s+([^\s]+)\s*$/m)?.[1];

if (!packageName) {
  throw new Error("Android MainActivity 패키지 이름을 찾지 못했습니다.");
}

const immersiveMainActivity = `package ${packageName}

import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import app.tauri.activity.TauriActivity

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    hideSystemBars()
  }

  override fun onResume() {
    super.onResume()
    hideSystemBars()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) hideSystemBars()
  }

  private fun hideSystemBars() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      window.setDecorFitsSystemWindows(false)
      window.insetsController?.apply {
        hide(WindowInsets.Type.systemBars())
        systemBarsBehavior =
          WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      }
    } else {
      @Suppress("DEPRECATION")
      window.decorView.systemUiVisibility =
        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
          View.SYSTEM_UI_FLAG_FULLSCREEN or
          View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
          View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
          View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
          View.SYSTEM_UI_FLAG_LAYOUT_STABLE
    }
  }
}
`;

await writeFile(mainActivityUrl, immersiveMainActivity);

const iconFiles = [
  "mipmap-anydpi-v26/ic_launcher.xml",
  "mipmap-mdpi/ic_launcher.png",
  "mipmap-mdpi/ic_launcher_foreground.png",
  "mipmap-mdpi/ic_launcher_round.png",
  "mipmap-hdpi/ic_launcher.png",
  "mipmap-hdpi/ic_launcher_foreground.png",
  "mipmap-hdpi/ic_launcher_round.png",
  "mipmap-xhdpi/ic_launcher.png",
  "mipmap-xhdpi/ic_launcher_foreground.png",
  "mipmap-xhdpi/ic_launcher_round.png",
  "mipmap-xxhdpi/ic_launcher.png",
  "mipmap-xxhdpi/ic_launcher_foreground.png",
  "mipmap-xxhdpi/ic_launcher_round.png",
  "mipmap-xxxhdpi/ic_launcher.png",
  "mipmap-xxxhdpi/ic_launcher_foreground.png",
  "mipmap-xxxhdpi/ic_launcher_round.png",
  "values/ic_launcher_background.xml",
];

for (const iconFile of iconFiles) {
  await mkdir(new URL(`${dirname(iconFile)}/`, androidResourcesUrl), {
    recursive: true,
  });
  await copyFile(
    new URL(iconFile, androidIconsUrl),
    new URL(iconFile, androidResourcesUrl),
  );
}
