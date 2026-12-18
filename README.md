# ختمة — Khatma

Group Quran khatma: split the 30 juz between friends/family, track shared progress, daily wird and streaks.

- Static site (no build step): `index.html`, `app.css`, `app.js`, `data/quran.js`.
- Shared state: Google Firebase Firestore (free tier), collections `khatma` and `visits`.
- Quran data: juz/page/surah metadata from api.alquran.cloud `/v1/meta` (Tanzil-derived), cross-checked against api.quran.com `/v4/juzs` verse mapping (0 mismatches). No verse text is retyped by hand.
- No music, no sound effects, no ads, no tracking, no accounts.
