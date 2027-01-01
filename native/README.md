# Haul Yeah for Android

This folder wraps the Haul Yeah PWA as a sideloadable Android app. The GitHub Pages site at the repo root is unchanged.

The APK bundles the HTML, JS, icons, fonts, and Magic Man cartoons, so the app opens offline. Gemini, Drive, drop box, and Firebase still need a network when those features are used.

## Requirements

- JDK 21
- Android SDK with platform 36 and build-tools 36
- Node.js 22+

```bash
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
export ANDROID_HOME=$HOME/android-sdk
```

## Build a signed release APK

```bash
cd native
npm install
bash scripts/create-keystore.sh   # once; keep the keystore for later updates
bash scripts/build-apk.sh
```

The APK is written to `native/dist/HaulYeah-1.2.1-release.apk`.

The signing key lives in `~/.haul-yeah-signing/` by default. Future APKs must be signed with the **same** keystore or Android will refuse to install them over the old app.

## Google Drive sign-in

Google blocks its web OAuth page inside an Android WebView. This app uses native Google authorization instead. Drive sign-in works only after an **Android OAuth client** is added in the same Google Cloud project as the existing web client, with:

- Package name: `com.shootngo.haulyeah`
- SHA-1 of the release keystore: `00:94:D2:C3:92:C7:66:DF:FD:E9:BA:DF:17:49:1F:15:B7:6F:73:F7`
- SHA-256: `45:55:B1:43:E2:30:9E:4C:ED:99:79:C5:37:BD:80:07:2B:35:4B:69:11:D1:A1:96:3D:83:1B:05:12:45:7E:E9`

Until that client exists, trip paperwork, camera, Gemini, drop box, and local storage still work. Cloud Sync / Drive needs the console step.

## iOS

The same Capacitor project can add iOS later (`npx cap add ios`) on a Mac with Xcode, an Apple Developer account, and TestFlight for distribution. That work is not part of this Android build.
