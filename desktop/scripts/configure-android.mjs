import { readFile, writeFile } from "node:fs/promises";

const manifestUrl = new URL(
  "../src-tauri/gen/android/app/src/main/AndroidManifest.xml",
  import.meta.url,
);
const activityPattern =
  /<activity\b(?=[^>]*android:name="[^"]*MainActivity")[^>]*>/;

const manifest = await readFile(manifestUrl, "utf8");
const activity = manifest.match(activityPattern)?.[0];

if (!activity) {
  throw new Error("Android MainActivity 설정을 찾지 못했습니다.");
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

await writeFile(manifestUrl, manifest.replace(activity, configuredActivity));
