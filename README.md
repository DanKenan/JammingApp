# Jamming · Kosher Jewish Music for Spotify

Search Spotify strictly filtered to Jewish music and **Men-Only (Kol Isha safe)** artists, play tracks directly in-app, inspect/filter your existing Spotify library, and save kosher playlists back to your Spotify account.

## What Was Upgraded & Finished
- **Modern Spotify OAuth 2.0 PKCE (`src/services/spotifyAuth.js`):** Replaced Spotify's deprecated 2023 Implicit Grant (`response_type=token`) with Authorization Code + PKCE (`S256`) and automatic token refresh.
- **Strict Kosher Filter Engine (`src/services/kosherFilter.js` + `src/data/jewishArtists.json`):**
  - Cleaned & deduplicated the original `src/py/names.json` into **917** curated male Jewish/Chassidic/Yeshiva/Cantorial/Chabad artists, **68** Hebrew↔English aliases, and **89** separately tagged female/mixed artists (blocked by default in **Men-Only · Kol Isha Safe** mode, with an explicit toggle).
  - Removed **140** non-artist junk entries from the legacy scrape (e.g. `BBC`, `All Star`, `Alumni`).
  - Enforces **strict multi-artist collab checking** (`every` credited artist must pass) and explicit-content blocking, plus personal `localStorage` Allow/Block overrides.
- **Full Workflow:** Search & quick artist chips, Playlist Builder & Save to Spotify, Filtered Spotify Library + one-click *"Save Kosher Copy"*, persistent embedded Spotify player + instant Preview Mode (real 30s audio previews).
- **Modern Vite + React 18 Build & Automated Tests:** Fast `npm run build` and `npm test` (`node --test`).

## Spotify Developer Dashboard Setup
1. Open [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and select your app.
2. Add your app URL (e.g. `http://localhost:3000/` for local dev, or your hosted HTTPS URL ending with `/`) under **Settings → Redirect URIs** and click **Save**.
3. Run locally:
   ```bash
   npm install
   npm run dev
   ```
   Or run tests & production build:
   ```bash
   npm test
   npm run build
   ```
