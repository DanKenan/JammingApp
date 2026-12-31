# YiddisheVibes — Full Product & Codex Build Spec

**Repo:** `DanKenan/JammingApp` · **Base Branch:** `feat/finish-kosher-spotify-pkce` (PR #1)
**Goal:** Upgrade the working kosher Spotify MVP into **YiddisheVibes** — a modern, animated, Spotify-grade kosher Jewish music web app with zero wasted API spend.

## Already Prepared & Committed on This Branch (Use Directly!)
1. **Brand Logo & Favicon:** `public/logo.svg` & `public/favicon.svg` (midnight emerald + warm gold soundwave mark + **YiddisheVibes** wordmark).
2. **Pre-Warmed Shared Catalog Snapshot (`src/data/catalogSnapshot.json`):**
   - **25 top male Jewish artists**, **189 albums**, **753 tracks** with real cover artwork, release dates, and playable 30s audio preview URLs — served at **$0** directly from CDN edge across all users!
   - Pre-computed `carousels.trending` (25 tracks) and `carousels.new_releases` (18 tracks sorted by latest release date).
3. **Strict Kosher & Kol Isha Filter Engine (`src/services/kosherFilter.js` + `src/data/jewishArtists.json`):**
   - **917** curated male Jewish artists, **68** Hebrew↔English aliases, **98** female/mixed artists blocked by default in **Men-Only · Kol Isha Safe** mode (with toggle), strict multi-artist collab check, explicit-content block, custom Allow/Block overrides, and **7/7 passing tests** (`npm test`).
4. **Spotify OAuth 2.0 PKCE + Safe API Client + Live Public Search (`src/services/spotifyAuth.js`, `src/services/spotifyApi.js`).**
5. **2-Tier TTL Cache Service (`src/services/cacheService.js`):** 24h `localStorage` TTL cache + hook for shared Cloudflare Pages Function / Cache API (`/api/catalog?artist=...`) so User B reuses User A's cached artist/album fetches at $0.

---

## Exact Features for Codex to Build in One Clean PR on Top of `feat/finish-kosher-spotify-pkce`

### 1. Brand & Modern Animated Visual Design
- Rename site title, header, and splash branding to **YiddisheVibes** using `public/logo.svg` and `public/favicon.svg`.
- Comfortable, modern dark-gold aesthetic with subtle glassmorphism, smooth hover elevation on cards, skeleton shimmer while loading, smooth slide/fade transitions for carousels & drawers, and clean mobile-first responsive spacing (zero horizontal page overflow).

### 2. Home Screen — Horizontal Scrollable Card Carousels (NOT Long Vertical Lists!)
Build three sleek horizontal snap-scrolling rows (`display: flex; overflow-x: auto; scroll-snap-type: x mandatory;` with left/right arrow controls on desktop):
1. **Trending / Most Played** — from `catalogSnapshot.carousels.trending` (enriched with Spotify popularity when signed in).
2. **New Jewish Releases** — from `catalogSnapshot.carousels.new_releases` (sorted newest first, showing release year badge).
3. **Recommended For You** — when signed in to Spotify Premium: pulls `/me/top/tracks`, `/me/player/recently-played`, or Spotify artist-seed recommendations filtered strictly through `kosherFilter.js` (and cached via `cacheService.js`); when browsing without Spotify login: curated personalized mix based on recently played/queued artists in `localStorage`.
- Each card shows square album artwork, title, artist name (clickable → opens Artist Page!), quick `▶ Play`, `+ Queue`, and `+ Playlist` buttons.

### 3. Search Bar + Dedicated Spotify-Style **Artist Page**
- Searching or clicking any artist opens a dedicated **Artist Page** view (`view = 'artist'`, with Back button):
  - **Artist Header:** Hero gradient tinted from cover art, official rights-safe artwork thumbnail, artist name, kosher verified badge, *"Play Top Tracks"* and *"+ Queue All Top Tracks"* buttons.
  - **Must-Listen / Top Songs:** Clean numbered list (top 5–10 tracks) with `▶ Play`, `+ Queue`, `+ Playlist`.
  - **Albums Section:** Grid/list of the artist's albums (from `catalogSnapshot.json` instantly for top 25 artists, or fetched once & cached 24h via `cacheService.js` for any other Jewish artist!). Clicking an album expands its full tracklist, AND every album has **"+ Add Full Album to Queue"** and **"+ Add Full Album to Playlist"** buttons that append all tracks in order in one click!

### 4. Up-Next **Play Queue** + Floating Minimizable/Expandable **Walking List**
- **Real Play Queue (`queue[]`):** Tracks play sequentially — when one finishes (`audio.onended`), automatically advances to the next track in the Queue! Includes Next/Prev controls, drag/arrow reorder, Clear Queue, and one-click `×` remove.
- **Floating Walking List Widget (Persistent Across All Pages!):**
  - Follows the user at bottom-right (or floating pill above the player bar on mobile) showing live counts: e.g., **`Queue (4) · Playlist Draft (7)`**.
  - **Minimizable / Expandable** in one tap!
  - Inside the expanded walking list: clean 2-tab switcher (**Play Queue** | **Playlist Draft**), clear visible list of every added song, one-click remove (`×`), playlist name input, Public/Private toggle, **Save Locally** (always works!) and **Save to Spotify** (when connected to Spotify Premium).

### 5. Separate **Saved Playlists** Page
- Dedicated nav button/tab (**Saved Playlists**) showing:
  - **Your Saved Local Playlists** (persisted in `localStorage`, play whole playlist into Queue, export/copy tracklist, or push to Spotify when connected).
  - **Your Spotify Library (Filtered)** (when signed in to Spotify Premium — inspect kosher vs. filtered counts and **Save Kosher Copy**).

### 6. Cost-Effective Shared Caching (Zero Repeated Upstream Calls)
- Always resolve top 25 artists, albums, trending, and new releases from `src/data/catalogSnapshot.json` first (**$0 API calls**).
- Wrap all dynamic artist/album/search fetches in `cacheService.js` (24h browser TTL).
- Add an optional lightweight **Cloudflare Pages Function** (`functions/api/catalog.js`) using Cloudflare's built-in **Cache API (`caches.default`, `Cache-Control: public, max-age=86400`)** so if User A looks up an artist/album not in the static snapshot, User B hits Cloudflare's shared edge cache at **$0**.

### 7. Verification Requirements
- Keep `npm test` passing (add tests for Queue auto-advance / add-full-album deduplication / `cacheService` TTL expiry).
- Keep `npm run build` clean and compact (`dist/` well under 1.2 MB).
- Verify mobile (`390px`) and desktop (`1280px`) layouts have zero horizontal overflow.
