import React, { useEffect, useMemo, useRef, useState } from 'react';
import demoTracks from './data/demoTracks.json';
import {
  filterTracks,
  getArtistStats,
  getCatalogLists,
  normalizeName,
} from './services/kosherFilter';
import {
  clearTokens,
  getClientId,
  getRedirectUri,
  getValidAccessToken,
  handleSpotifyCallback,
  setClientId,
  startSpotifyLogin,
} from './services/spotifyAuth';
import {
  fetchCurrentUser,
  fetchFilteredPlaylistTracks,
  fetchUserPlaylists,
  savePlaylistToSpotify,
  searchKosherTracks,
  searchPublicKosherTracks,
} from './services/spotifyApi';

const QUICK_ARTISTS = [
  'Avraham Fried',
  'Ishay Ribo',
  'Benny Friedman',
  'Yaakov Shwekey',
  'Mordechai Shapiro',
  'Shmueli Ungar',
  '8th Day',
  'Joey Newcomb',
  'Nissim Black',
  'Motty Steinmetz',
  'Mordechai Ben David',
  'Eli Marcus',
];

function fmtTime(ms) {
  const s = Math.floor((ms || 0) / 1000);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [tab, setTab] = useState('search'); // search | library | artists
  const [kolIshaSafe, setKolIshaSafe] = useState(() => loadJson('jamming_kol_isha', true));
  const [customAllowed, setCustomAllowed] = useState(() => loadJson('jamming_custom_allowed', []));
  const [customBlocked, setCustomBlocked] = useState(() => loadJson('jamming_custom_blocked', []));

  // Auth & Spotify state
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(() => getClientId());
  const [copiedUri, setCopiedUri] = useState(false);

  // Search state
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [rawSpotifyResults, setRawSpotifyResults] = useState(null);

  // Playlist builder state
  const [draftName, setDraftName] = useState('My Kosher Playlist');
  const [draftPublic, setDraftPublic] = useState(false);
  const [draftTracks, setDraftTracks] = useState([]);
  const [savingPl, setSavingPl] = useState(false);
  const [savedNotice, setSavedNotice] = useState(null);

  // Library state
  const [playlists, setPlaylists] = useState([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [expandedPl, setExpandedPl] = useState({});
  const [cloningId, setCloningId] = useState('');

  // Artist directory state
  const [artistQuery, setArtistQuery] = useState('');
  const [artistView, setArtistView] = useState('male'); // male | female | custom
  const [newArtistInput, setNewArtistInput] = useState('');

  // Player state
  const [nowPlaying, setNowPlaying] = useState(null);
  const audioRef = useRef(null);

  const filterOptions = useMemo(
    () => ({ kolIshaSafe, customAllowed, customBlocked, blockExplicit: true }),
    [kolIshaSafe, customAllowed, customBlocked]
  );

  const stats = useMemo(() => getArtistStats(), []);
  const catalog = useMemo(() => getCatalogLists(), []);

  useEffect(() => {
    localStorage.setItem('jamming_kol_isha', JSON.stringify(kolIshaSafe));
  }, [kolIshaSafe]);
  useEffect(() => {
    localStorage.setItem('jamming_custom_allowed', JSON.stringify(customAllowed));
  }, [customAllowed]);
  useEffect(() => {
    localStorage.setItem('jamming_custom_blocked', JSON.stringify(customBlocked));
  }, [customBlocked]);

  // Handle OAuth PKCE callback & restore session on load
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await handleSpotifyCallback();
        const token = await getValidAccessToken();
        if (token && active) {
          const me = await fetchCurrentUser();
          if (active) setUser(me);
        }
      } catch (err) {
        if (active) setAuthError(err.message || 'Spotify login failed');
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  // Load user's Spotify playlists when opening Library tab
  useEffect(() => {
    if (tab !== 'library' || !user) return;
    let active = true;
    setLoadingLibrary(true);
    fetchUserPlaylists()
      .then((list) => { if (active) setPlaylists(list); })
      .catch((err) => { if (active) setSearchError(err.message); })
      .finally(() => { if (active) setLoadingLibrary(false); });
    return () => { active = false; };
  }, [tab, user]);

  // Execute search (Spotify API when signed in; live public Jewish music catalog otherwise!)
  const runSearch = async (termOverride) => {
    const q = (termOverride !== undefined ? termOverride : query).trim();
    setSearchError('');
    if (!q) {
      setRawSpotifyResults(null);
      return;
    }
    setSearching(true);
    try {
      if (user) {
        const res = await searchKosherTracks(q, filterOptions);
        setRawSpotifyResults({ term: q, rawTracks: [...res.passed, ...res.blocked.map((b) => b.track)] });
      } else {
        const res = await searchPublicKosherTracks(q, filterOptions);
        setRawSpotifyResults({ term: q, rawTracks: res.rawTracks });
      }
    } catch (err) {
      setSearchError(err.message || 'Search failed');
    } finally {
      setSearching(false);
    }
  };

  // Filtered tracks for display (reacts INSTANTLY when Kol Isha toggle or custom allow/block changes!)
  const filteredView = useMemo(() => {
    if (rawSpotifyResults) {
      return filterTracks(rawSpotifyResults.rawTracks, filterOptions);
    }
    const qNorm = normalizeName(query);
    const subset = qNorm
      ? demoTracks.filter((t) =>
          normalizeName(`${t.name} ${t.artistDisplay} ${t.album}`).includes(qNorm)
        )
      : demoTracks;
    return filterTracks(subset, filterOptions);
  }, [user, rawSpotifyResults, query, filterOptions]);

  const toggleDraftTrack = (track) => {
    setSavedNotice(null);
    setDraftTracks((prev) =>
      prev.some((t) => t.id === track.id)
        ? prev.filter((t) => t.id !== track.id)
        : [...prev, track]
    );
  };

  const handleSavePlaylist = async () => {
    if (!user) {
      setSettingsOpen(true);
      return;
    }
    const realUris = draftTracks.filter((t) => !t.isDemo && t.uri?.startsWith('spotify:track:')).map((t) => t.uri);
    if (!realUris.length) {
      setSearchError('Search live Spotify tracks after connecting to save them to your Spotify account.');
      return;
    }
    setSavingPl(true);
    setSearchError('');
    try {
      const saved = await savePlaylistToSpotify({
        name: draftName,
        isPublic: draftPublic,
        trackUris: realUris,
      });
      setSavedNotice(saved);
      setDraftTracks([]);
    } catch (err) {
      setSearchError(err.message || 'Could not save playlist');
    } finally {
      setSavingPl(false);
    }
  };

  const handleInspectPlaylist = async (pl) => {
    if (expandedPl[pl.id]) {
      setExpandedPl((prev) => {
        const next = { ...prev };
        delete next[pl.id];
        return next;
      });
      return;
    }
    setExpandedPl((prev) => ({ ...prev, [pl.id]: { loading: true } }));
    try {
      const res = await fetchFilteredPlaylistTracks(pl.id, filterOptions);
      setExpandedPl((prev) => ({ ...prev, [pl.id]: { loading: false, ...res } }));
    } catch (err) {
      setExpandedPl((prev) => ({ ...prev, [pl.id]: { loading: false, error: err.message } }));
    }
  };

  const handleCloneKosherPlaylist = async (pl, passedTracks) => {
    if (!passedTracks.length) return;
    setCloningId(pl.id);
    try {
      const saved = await savePlaylistToSpotify({
        name: `${pl.name} (Kosher)`,
        description: `Kosher-filtered copy of "${pl.name}" created with Jamming`,
        isPublic: false,
        trackUris: passedTracks.map((t) => t.uri),
      });
      setSavedNotice(saved);
    } catch (err) {
      setSearchError(err.message);
    } finally {
      setCloningId('');
    }
  };

  const handleConnect = async () => {
    setAuthError('');
    try {
      await startSpotifyLogin();
    } catch (err) {
      setAuthError(err.message);
      setSettingsOpen(true);
    }
  };

  const handleLogout = () => {
    clearTokens();
    setUser(null);
    setRawSpotifyResults(null);
    setPlaylists([]);
  };

  const handleAddCustomArtist = (type) => {
    const clean = newArtistInput.trim();
    if (!clean) return;
    if (type === 'allow') {
      setCustomAllowed((p) => Array.from(new Set([...p, clean])));
      setCustomBlocked((p) => p.filter((x) => normalizeName(x) !== normalizeName(clean)));
    } else {
      setCustomBlocked((p) => Array.from(new Set([...p, clean])));
      setCustomAllowed((p) => p.filter((x) => normalizeName(x) !== normalizeName(clean)));
    }
    setNewArtistInput('');
  };

  const directoryItems = useMemo(() => {
    const q = normalizeName(artistQuery);
    const list =
      artistView === 'male'
        ? catalog.maleJewish
        : artistView === 'female'
          ? catalog.femaleOrMixed
          : [...customAllowed.map((n) => ({ name: n, kind: 'allow' })), ...customBlocked.map((n) => ({ name: n, kind: 'block' }))];
    if (!q) return list.slice(0, 120);
    return list
      .filter((item) => normalizeName(typeof item === 'string' ? item : item.name).includes(q))
      .slice(0, 120);
  }, [artistQuery, artistView, catalog, customAllowed, customBlocked]);

  const redirectUri = getRedirectUri();

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">♪</div>
          <div>
            <h1>Jamming <span className="gold">Kosher</span></h1>
            <p className="tagline">Find what you love · Protect what you believe</p>
          </div>
        </div>

        <div className="topbar-controls">
          <button
            type="button"
            className={`shield-toggle ${kolIshaSafe ? 'on' : 'off'}`}
            onClick={() => setKolIshaSafe((v) => !v)}
            title="Toggle Men-Only (Kol Isha Safe) filter"
          >
            <span className="dot" />
            {kolIshaSafe ? 'Men-Only · Kol Isha Safe' : 'All Jewish Artists'}
          </button>

          <button type="button" className="btn-ghost" onClick={() => setSettingsOpen(true)}>
            ⚙ Setup
          </button>

          {user ? (
            <div className="user-pill">
              {user.image && <img src={user.image} alt="" className="avatar" />}
              <span>{user.name}</span>
              <button type="button" className="btn-mini" onClick={handleLogout}>Sign out</button>
            </div>
          ) : (
            <button type="button" className="btn-spotify" onClick={handleConnect} disabled={authLoading}>
              {authLoading ? 'Checking…' : 'Connect Spotify'}
            </button>
          )}
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="tabs">
        <button type="button" className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>
          🔍 Search & Build
        </button>
        <button type="button" className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}>
          📚 My Filtered Library
        </button>
        <button type="button" className={tab === 'artists' ? 'active' : ''} onClick={() => setTab('artists')}>
          🎤 Kosher Artists ({stats.maleCount})
        </button>
      </nav>

      {/* Alerts */}
      {authError && (
        <div className="banner banner-err">
          <span>{authError}</span>
          <button type="button" className="btn-mini" onClick={() => setSettingsOpen(true)}>Check Redirect URI</button>
        </div>
      )}
      {searchError && (
        <div className="banner banner-err">
          <span>{searchError}</span>
          <button type="button" className="btn-mini" onClick={() => setSearchError('')}>Dismiss</button>
        </div>
      )}
      {savedNotice && (
        <div className="banner banner-ok">
          <span>
            Saved <strong>{savedNotice.name}</strong> ({savedNotice.trackCount} kosher tracks) to your Spotify!
          </span>
          <a href={savedNotice.url} target="_blank" rel="noreferrer" className="btn-mini">
            Open in Spotify ↗
          </a>
        </div>
      )}

      {/* Main Content */}
      <main className="main-grid">
        {tab === 'search' && (
          <>
            <section className="panel">
              {!user && (
                <div className="preview-note">
                  <div>
                    <strong>Live Kosher Search (No Login Needed):</strong> Search any Jewish singer or song right now, play 30s audio previews, and toggle <em>Kol Isha Safe</em>. Connect a Spotify Premium account to save playlists directly to Spotify.
                  </div>
                  <button type="button" className="btn-mini" onClick={() => setSettingsOpen(true)}>
                    Spotify Setup
                  </button>
                </div>
              )}

              <form
                className="search-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  runSearch();
                }}
              >
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Jewish songs or artists (e.g. Avraham Fried, Ishay Ribo, Chabad Niggunim)…"
                />
                <button type="submit" className="btn-primary" disabled={searching}>
                  {searching ? 'Searching…' : 'Search'}
                </button>
              </form>

              <div className="chips">
                {QUICK_ARTISTS.map((artist) => (
                  <button
                    key={artist}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setQuery(artist);
                      runSearch(artist);
                    }}
                  >
                    {artist}
                  </button>
                ))}
              </div>

              <div className="filter-bar">
                <span className="pill pill-ok">✓ {filteredView.passed.length} kosher tracks shown</span>
                <span className="pill pill-muted">
                  🛡 {filteredView.blocked.length} filtered out
                  {filteredView.counts.kol_isha_blocked ? ` (${filteredView.counts.kol_isha_blocked} Kol Isha)` : ''}
                  {filteredView.counts.not_in_jewish_allowlist ? ` (${filteredView.counts.not_in_jewish_allowlist} outside allowlist)` : ''}
                </span>
              </div>

              <ul className="track-list">
                {filteredView.passed.length === 0 ? (
                  <li className="empty">
                    No kosher tracks matched your search. Try another Jewish artist or switch artists from the chips above.
                  </li>
                ) : (
                  filteredView.passed.map((t) => {
                    const inDraft = draftTracks.some((d) => d.id === t.id);
                    const isPlaying = nowPlaying?.id === t.id;
                    return (
                      <li key={t.id} className={`track-row ${isPlaying ? 'playing' : ''}`}>
                        <button
                          type="button"
                          className="play-btn"
                          onClick={() => setNowPlaying(t)}
                          title="Play track"
                        >
                          {isPlaying ? '❚❚' : '▶'}
                        </button>
                        {t.image ? (
                          <img src={t.image} alt="" className="cover" />
                        ) : (
                          <div className="cover cover-fallback">♪</div>
                        )}
                        <div className="track-meta">
                          <div className="track-name">{t.name}</div>
                          <div className="track-sub">
                            {t.artistDisplay} {t.album ? `· ${t.album}` : ''}
                          </div>
                        </div>
                        <span className="dur">{fmtTime(t.duration_ms)}</span>
                        <button
                          type="button"
                          className={`add-btn ${inDraft ? 'added' : ''}`}
                          onClick={() => toggleDraftTrack(t)}
                        >
                          {inDraft ? '✓ Added' : '+ Add'}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </section>

            {/* Playlist Builder */}
            <aside className="panel builder-panel">
              <h2>Playlist Builder ({draftTracks.length})</h2>
              <label className="field">
                <span>Playlist Name</span>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Shabbos Afternoon / Driving Niggunim"
                />
              </label>

              <label className="check-row">
                <input
                  type="checkbox"
                  checked={draftPublic}
                  onChange={(e) => setDraftPublic(e.target.checked)}
                />
                <span>Make playlist public on Spotify</span>
              </label>

              <ul className="draft-list">
                {draftTracks.length === 0 ? (
                  <li className="empty-small">Click <strong>+ Add</strong> on any kosher track to build your playlist.</li>
                ) : (
                  draftTracks.map((t) => (
                    <li key={t.id} className="draft-row">
                      <div>
                        <div className="track-name">{t.name}</div>
                        <div className="track-sub">{t.artistDisplay}</div>
                      </div>
                      <button
                        type="button"
                        className="btn-mini"
                        onClick={() => toggleDraftTrack(t)}
                      >
                        Remove
                      </button>
                    </li>
                  ))
                )}
              </ul>

              <button
                type="button"
                className="btn-spotify full"
                onClick={handleSavePlaylist}
                disabled={savingPl || draftTracks.length === 0}
              >
                {savingPl ? 'Saving to Spotify…' : user ? 'Save Playlist to Spotify' : 'Connect Spotify to Save'}
              </button>
            </aside>
          </>
        )}

        {tab === 'library' && (
          <section className="panel full-span">
            <h2>Your Spotify Library — Filtered</h2>
            {!user ? (
              <div className="empty">
                <p>Connect your Spotify account to view your playlists through the Kosher filter and create 100% filtered copies in one click.</p>
                <button type="button" className="btn-spotify" onClick={handleConnect}>Connect Spotify</button>
              </div>
            ) : loadingLibrary ? (
              <div className="empty">Loading your Spotify playlists…</div>
            ) : playlists.length === 0 ? (
              <div className="empty">No Spotify playlists found on this account yet.</div>
            ) : (
              <div className="pl-grid">
                {playlists.map((pl) => {
                  const exp = expandedPl[pl.id];
                  return (
                    <div key={pl.id} className="pl-card">
                      <div className="pl-head">
                        {pl.image ? <img src={pl.image} alt="" className="cover" /> : <div className="cover cover-fallback">♪</div>}
                        <div className="track-meta">
                          <div className="track-name">{pl.name}</div>
                          <div className="track-sub">{pl.totalTracks} tracks · {pl.owner}</div>
                        </div>
                        <button type="button" className="btn-ghost" onClick={() => handleInspectPlaylist(pl)}>
                          {exp ? 'Hide' : 'Filter Tracks'}
                        </button>
                      </div>

                      {exp && (
                        <div className="pl-body">
                          {exp.loading ? (
                            <p className="track-sub">Filtering playlist…</p>
                          ) : exp.error ? (
                            <p className="err-txt">{exp.error}</p>
                          ) : (
                            <>
                              <div className="filter-bar">
                                <span className="pill pill-ok">✓ {exp.passed.length} kosher</span>
                                <span className="pill pill-muted">🛡 {exp.blocked.length} filtered out</span>
                                {exp.passed.length > 0 && (
                                  <button
                                    type="button"
                                    className="btn-mini"
                                    disabled={cloningId === pl.id}
                                    onClick={() => handleCloneKosherPlaylist(pl, exp.passed)}
                                  >
                                    {cloningId === pl.id ? 'Saving…' : 'Save Kosher Copy to Spotify'}
                                  </button>
                                )}
                              </div>
                              <ul className="track-list compact">
                                {exp.passed.slice(0, 25).map((t) => (
                                  <li key={t.id} className="track-row">
                                    <button type="button" className="play-btn" onClick={() => setNowPlaying(t)}>▶</button>
                                    <div className="track-meta">
                                      <div className="track-name">{t.name}</div>
                                      <div className="track-sub">{t.artistDisplay}</div>
                                    </div>
                                    <span className="dur">{fmtTime(t.duration_ms)}</span>
                                  </li>
                                ))}
                              </ul>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {tab === 'artists' && (
          <section className="panel full-span">
            <div className="dir-head">
              <div>
                <h2>Kosher Artist Allowlist</h2>
                <p className="track-sub">
                  {stats.maleCount} curated male Jewish artists · {stats.aliasCount} Hebrew/English aliases · {stats.femaleBlockedCount} female/mixed artists blocked in Kol Isha mode · {stats.droppedLegacyCount} non-artist entries cleaned from 2023 scrape.
                </p>
              </div>
              <div className="seg">
                <button type="button" className={artistView === 'male' ? 'active' : ''} onClick={() => setArtistView('male')}>
                  Allowed ({stats.maleCount})
                </button>
                <button type="button" className={artistView === 'female' ? 'active' : ''} onClick={() => setArtistView('female')}>
                  Kol Isha Blocked ({stats.femaleBlockedCount})
                </button>
                <button type="button" className={artistView === 'custom' ? 'active' : ''} onClick={() => setArtistView('custom')}>
                  Custom ({customAllowed.length + customBlocked.length})
                </button>
              </div>
            </div>

            <div className="search-row">
              <input
                type="text"
                value={artistQuery}
                onChange={(e) => setArtistQuery(e.target.value)}
                placeholder="Search artists in directory…"
              />
            </div>

            <div className="custom-row">
              <input
                type="text"
                value={newArtistInput}
                onChange={(e) => setNewArtistInput(e.target.value)}
                placeholder="Add custom artist override (e.g. local chazzan or singer)…"
              />
              <button type="button" className="btn-primary" onClick={() => handleAddCustomArtist('allow')}>
                + Allow Artist
              </button>
              <button type="button" className="btn-ghost" onClick={() => handleAddCustomArtist('block')}>
                Block Artist
              </button>
            </div>

            <div className="artist-grid">
              {directoryItems.map((item, idx) => {
                const name = typeof item === 'string' ? item : item.name;
                const kind = typeof item === 'string' ? artistView : item.kind;
                return (
                  <div key={`${name}-${idx}`} className={`artist-tag ${kind}`}>
                    <span>{name}</span>
                    {artistView === 'custom' && (
                      <button
                        type="button"
                        className="x-btn"
                        onClick={() => {
                          setCustomAllowed((p) => p.filter((x) => x !== name));
                          setCustomBlocked((p) => p.filter((x) => x !== name));
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Persistent Player Bar */}
      {nowPlaying && (
        <footer className="player-bar">
          {nowPlaying.isDemo ? (
            <div className="demo-player">
              {nowPlaying.image && <img src={nowPlaying.image} alt="" className="cover" />}
              <div className="track-meta">
                <div className="track-name">{nowPlaying.name}</div>
                <div className="track-sub">{nowPlaying.artistDisplay} · 30s Audio Preview</div>
              </div>
              {nowPlaying.preview_url ? (
                <audio ref={audioRef} key={nowPlaying.id} src={nowPlaying.preview_url} controls autoPlay className="audio-el" />
              ) : (
                <span className="track-sub">Filter demo track (connect Spotify for full streaming)</span>
              )}
              {nowPlaying.spotifySearchUrl && (<a href={nowPlaying.spotifySearchUrl} target="_blank" rel="noreferrer" className="btn-mini">Spotify ↗</a>)}
              <button type="button" className="btn-mini" onClick={() => setNowPlaying(null)}>✕</button>
            </div>
          ) : (
            <div className="embed-wrap">
              <iframe
                title={`Spotify player for ${nowPlaying.name}`}
                src={`https://open.spotify.com/embed/track/${encodeURIComponent(nowPlaying.id)}?utm_source=generator&theme=0`}
                width="100%"
                height="80"
                frameBorder="0"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
              />
              <button type="button" className="btn-mini close-embed" onClick={() => setNowPlaying(null)}>✕</button>
            </div>
          )}
        </footer>
      )}

      {/* Spotify Setup Modal */}
      {settingsOpen && (
        <div className="modal-bg" onClick={() => setSettingsOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Spotify PKCE Setup</h2>
            <p className="track-sub">
              Your recovered Client ID from commit <code>74a35d5</code> is prefilled. To sign in from this URL, add the Redirect URI below inside your{' '}
              <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
                Spotify Developer Dashboard
              </a>{' '}
              → App Settings → <strong>Redirect URIs</strong>.
            </p>

            <label className="field">
              <span>Redirect URI (add this in Spotify Dashboard)</span>
              <div className="copy-row">
                <input type="text" readOnly value={redirectUri} />
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    navigator.clipboard?.writeText(redirectUri);
                    setCopiedUri(true);
                    setTimeout(() => setCopiedUri(false), 1800);
                  }}
                >
                  {copiedUri ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </label>

            <label className="field">
              <span>Spotify Client ID</span>
              <input
                type="text"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="32-character Spotify Client ID"
              />
            </label>

            <div className="modal-actions">
              <button type="button" className="btn-ghost" onClick={() => setSettingsOpen(false)}>Close</button>
              <button
                type="button"
                className="btn-spotify"
                onClick={() => {
                  setClientId(clientIdInput);
                  setSettingsOpen(false);
                  handleConnect();
                }}
              >
                Save & Connect Spotify
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
