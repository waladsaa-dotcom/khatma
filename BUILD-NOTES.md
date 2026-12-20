# Build notes (continuity)

## Live
- Site: https://waladsaa-dotcom.github.io/khatma/ (GitHub Pages, repo `waladsaa-dotcom/khatma`, branch main, root).
- Push: `T=$(cat /home/sandbox/.vault/github-pat-2-21c3cd/password); git push https://x-access-token:$T@github.com/waladsaa-dotcom/khatma.git main`
  (token minted with `tools vault write-file --name='GitHub PAT 2' --key=password --return-channel telegram`; delete the file when the work is done).

## Backend (pending)
- Firestore in existing Firebase project `no-zero-days-1c890` (Spark). Web API key in `config.js` (public by design).
- Needs a rules block published in the console (Firebase console on config-b, Google account waladsaa@gmail.com; console takes ~50s to render, use execute-js on `.cm-content`'s CodeMirror view to set the whole doc, verify, then Publish).
- Collections the app uses:
  - `khatma/{CODE}` fields: name(str), pace(int), created(ts), start(ts), closed(bool), members(map<deviceId,{name,at}>), juz(map<"1".."30",{d,n,at,done}>)
  - `visits/{deviceId}` fields: at(ts)  -> counted with a count aggregation for the honest "devices opened" number.
- Rules block to add inside `match /databases/{database}/documents`:

```
  // ---- khatma (group Quran khatma app) ----
  match /khatma/{code} {
    allow read: if true;
    allow create: if request.resource.data.name is string
      && request.resource.data.name.size() <= 60
      && request.resource.data.pace is int
      && request.resource.data.pace >= 5 && request.resource.data.pace <= 120;
    allow update: if request.resource.data.name is string
      && request.resource.data.name.size() <= 60
      && request.resource.data.members is map
      && request.resource.data.juz is map
      && request.resource.data.juz.size() <= 30;
    allow delete: if false;
  }
  match /visits/{device} {
    allow read: if true;
    allow create: if request.resource.data.at is timestamp;
    allow update, delete: if false;
  }
```

## Quran data
- `data/quran.js` generated from api.alquran.cloud `/v1/meta` (Tanzil-derived), cross-checked against api.quran.com `/v4/juzs` (0 mismatches): 30 juz, 604 pages, 6236 ayahs. No verse text retyped by hand.

## Next
- APK (WebView wrapper) for Amazon Appstore: needs Android cmdline-tools + build-tools + platform android.jar in the workspace box, then javac + d8 + aapt2 + apksigner. Amazon dev account is free.
- Google Play: listing + privacy policy + assets + AAB ready, submission only after Ziad pays US$25 and verifies ID on his own account.

## Android APK (built, signed)
- Toolchain in /downloads/android: sdk/build-tools/34.0.0, sdk/platforms/android-33/android.jar, jdk-17.0.21.1+2.
- Project: /downloads/khatma-android (AndroidManifest.xml, src/com/waladsaa/khatma/MainActivity.java, res/).
- Build:
```
cd /downloads/khatma-android && export JAVA_HOME=/downloads/android/jdk-17.0.21.1+2 && PATH=$JAVA_HOME/bin:$PATH
BT=/downloads/android/sdk/build-tools/34.0.0; PLAT=/downloads/android/sdk/platforms/android-33/android.jar
$BT/aapt2 compile --dir res -o build/res.zip && $BT/aapt2 link -o build/base.apk -I $PLAT --manifest AndroidManifest.xml -R build/res.zip --java build/gen --auto-add-overlay
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath $PLAT -classpath $PLAT -d build/obj $(find build/gen src -name '*.java')
$BT/d8 --lib $PLAT --min-api 21 --output build/dex $(find build/obj -name '*.class')
cp build/base.apk build/app.apk && (cd build/dex && zip -q ../app.apk classes.dex)
$BT/zipalign -f 4 build/app.apk build/app-aligned.apk
$BT/apksigner sign --ks keystore.jks --ks-pass pass:$(cat keystore.pass) --key-pass pass:$(cat keystore.pass) --out khatma-1.0.apk build/app-aligned.apk
```
- Keystore: /downloads/khatma-android/keystore.jks (alias khatma, password in keystore.pass, chmod 600). KEEP SAFE, needed for updates; move into the vault when convenient.
- APK: package com.waladsaa.khatma, versionCode 1, minSdk 21, targetSdk 33, INTERNET only, WebView -> https://waladsaa-dotcom.github.io/khatma/
- NOT device-tested yet.

## Firestore REST details (verified against the live project)
- CORS is fine from a browser (`type: "cors"`, readable 403 while rules are closed).
- Create: `POST .../documents/khatma?documentId=CODE&key=API_KEY` with `{fields:{...}}` typed values.
- Patch: `PATCH .../documents/khatma/CODE?updateMask.fieldPaths=...&key=API_KEY`, and **numeric field segments must be backticked**: `juz.%601%60` (= juz.`1`). A plain `juz.1` returns INVALID_ARGUMENT. The body uses the nested map form.
- Count: `POST .../documents:runAggregationQuery` with a `count` aggregation over `visits`.

## AAB (Play) — status: not done
- aapt2 `--proto-format` produces the proto manifest + resources.pb; the bundle needs `base/manifest/AndroidManifest.xml`, `base/resources.pb`, `base/res/...`, `base/dex/classes.dex`, plus a root `BundleConfig.pb`, zipped with no directory entries.
- bundletool 1.15.6 is at /downloads/khatma-android/bundletool.jar. It rejects my hand-written BundleConfig.pb ("Version ... found ''"), so the bundle is not yet valid.
- Fastest fix next time: build with Gradle + AGP (download Gradle 8.x) instead of hand-assembling, or find the exact BundleConfig proto (message `com.android.bundle.Config$BundleConfig`, field 1 `bundletool` -> `version`). Amazon only needs the APK, so this blocks Play prep only.

## App features as of 22:43 EET
- create / join by code / open shared khatma (code OPEN01, anyone can take a juz)
- 30-juz board, claim + done, shared progress, member counts
- daily wird (juz + mushaf page range) and streak, stored on the device
- local fallback when the backend is unreachable (honest note in the room)
- share app link, share khatma code, OG image, PWA + service worker, APK

## AAB — DONE (valid)
- /downloads/khatma-android/khatma-1.0.aab passes `bundletool validate` and `build-apks --mode=universal` (signed universal APK built from it).
- Key detail: in BundleConfig.pb, `BundleConfig.bundletool` is field 1 and `Bundletool.version` is **field 2** (not 1). Bytes: `0a 08 12 06 "1.15.6"`. Zip: BundleConfig.pb STORED first, then base/** files, no directory entries.
- Rebuild steps: aapt2 link --proto-format → base/manifest/AndroidManifest.xml + base/resources.pb + base/res/**; add base/dex/classes.dex; zip as above.
