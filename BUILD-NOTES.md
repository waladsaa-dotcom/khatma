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
