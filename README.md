# Labyrinth

Home of **Descent**, a hardcore endless dungeon crawler for Android.

| What | Where |
|---|---|
| Game (one self-contained HTML file) | `web/index.html` |
| Play in a browser | https://masterhastur1.github.io/labyrinth/ |
| Test app with live updates | https://github.com/masterhastur1/labyrinth/releases/download/test-apk/descent-live.apk |
| Android wrapper (Capacitor) | `android/`, `capacitor.config.json` |

## How updates reach your phone

There are two Android builds made from the same code:

1. **Descent Live** (test app, package `io.github.masterhastur1.descent.live`).
   It opens the hosted game at GitHub Pages. Every push that changes `web/`
   redeploys Pages (`pages.yml`), and the app shows the new version the next
   time it starts. No reinstall needed. It needs an internet connection; if it
   can't reach the page it shows a "Try again" screen.
   The APK is rebuilt (`android-test-apk.yml`) only when the Android wrapper
   changes, and is published to the `test-apk` release at a fixed link.

2. **Descent** (Play Store build, package `io.github.masterhastur1.descent`).
   The game files are bundled inside the app, so it plays offline and updates
   go out through Google Play. Build it from the Actions tab with
   **Android Play Store build (AAB)** > **Run workflow**, or push a tag like
   `v0.1.0`. The `.aab` is attached to the run.

The two apps install side by side. Saves are stored per app, so the test
app's saves don't carry into the Play build (or into a browser).

Both apps run fullscreen (system bars hidden, swipe from the edge to show
them), keep the screen awake, and rotate with the phone so the game's
landscape mode works.

## Installing the test app on your phone

1. On the phone, open the test-app link above. Chrome downloads
   `descent-live.apk`.
2. Open the download. Android asks you to allow installs from Chrome the first
   time: tap **Settings**, turn on **Allow from this source**, go back, then
   tap **Install**.
3. If Play Protect warns about an unknown app, tap **More details** >
   **Install anyway** (it's unknown because it isn't from the Play Store).
4. Open **Descent Live**.

A newer test APK installs over the old one and keeps saves, because every
build is signed with the same test key (`android/app/descent-test.keystore`,
password `android`). That key is only for test builds; it is not a secret
and is never used for Google Play.

## Setting up Google Play signing (when ready to publish)

Google Play needs the `.aab` signed with your own **upload key**. Create it
once on your computer and keep the file and passwords safe (losing it means
asking Google to reset it):

```sh
keytool -genkeypair -v -keystore descent-upload.keystore -alias descent \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 descent-upload.keystore > keystore.txt   # macOS: base64 -i descent-upload.keystore
```

Then in GitHub: **Settings > Secrets and variables > Actions > New repository
secret**, and add:

| Secret | Value |
|---|---|
| `DESCENT_KEYSTORE_BASE64` | contents of `keystore.txt` |
| `DESCENT_KEYSTORE_PASSWORD` | the keystore password |
| `DESCENT_KEY_ALIAS` | `descent` |
| `DESCENT_KEY_PASSWORD` | the key password |

Without these secrets the workflow still builds, but the `.aab` is unsigned
and Play will refuse it. The version code goes up automatically with each run.

## Working on it locally

Needs Node 24+, Java 21 and the Android SDK (or Android Studio).

```sh
npm ci
npx cap sync android          # copies web/ into the Android project
cd android && ./gradlew assembleDebug        # bundled build
cd android && ./gradlew assembleDebug -Plive # after adding "server" to capacitor.config.json
```
