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
- Drawing frontlines by hand (the map editor) is only on the website. In the app, frontlines come from KML / KMZ upload (Admin → Frontlines or Import map):
  for a new layer, every folder of the file becomes its own layer; a layer's side is optional.
- The admin screen shows each team member only their tools, as on the website: writers get News and Articles, editors and admins also the map tools.
- `npm run typecheck` checks the types.

## Building an APK in the cloud (no Android Studio)

The builds run on Expo's servers (EAS). You need a free account at https://expo.dev.

```bash
npm install -g eas-cli
eas login
eas init                       # once: links this folder to a project on expo.dev
eas env:create --name EXPO_PUBLIC_MAPTILER_KEY --value <the key> --environment preview --environment development --environment production --visibility plaintext
eas build -p android --profile preview
```

When the build ends, EAS shows a link and a QR code: open it on the phone, download the APK and install it
(Android asks to allow installing from this source once).

The profiles in `eas.json`:

- `preview`: a normal APK to install and share with testers. Use this one to try the app.
- `development`: an APK with the developer menu; run `npx expo start` on your computer and it loads the code from there (changes show at once).
- `production`: an `.aab` for Google Play (`eas submit -p android` sends it).

`EXPO_PUBLIC_API_URL` is set in `eas.json` (`https://api.w3map.net`); change it there if the backend moves.
`.env` is not sent to the build servers (it is in `.gitignore`), so keys go in with `eas env:create` as above.
