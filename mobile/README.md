# W3Map mobile (Expo + MapLibre React Native)

The phone app for the same backend as the website: map, news, events, articles, and the admin tools.

## Setup

```bash
cp .env.example .env   # set EXPO_PUBLIC_API_URL (the backend, e.g. https://api.example.com) and EXPO_PUBLIC_MAPTILER_KEY
npm install
```

MapLibre uses native code, so the app does **not** run in Expo Go. Build a development app instead:

```bash
npx expo run:android      # or: npx expo run:ios (macOS + Xcode)
```

or with EAS: `npx eas build --profile development`.

## Notes

- The backend needs `backend/sql/articles.sql` run once (articles tables).
- Article text is HTML on the backend (the website uses a rich editor). In the app, admins edit it as simple Markdown; it is turned to HTML when saved.
- Drawing frontlines by hand is only on the website. In the app, frontlines come from KML / KMZ upload (Admin → Frontlines or Import map).
- `npm run typecheck` checks the types.
