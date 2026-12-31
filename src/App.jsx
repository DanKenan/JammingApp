import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  evaluateArtist,
  filterTracks,
  resolveCanonical as key,
  getCatalogLists,
} from './services/kosherFilter';
import {
  getStoredToken,
  getRefreshToken,
  startSpotifyLogin,
  handleSpotifyCallback,
  clearTokens,
} from './services/spotifyAuth';
import * as spotify from './services/spotifyApi';
import SpotifyPlayer from './SpotifyPlayer';
import {
  carousels,
  artists,
  all,
  byArtist,
  artistPage,
  albumTracks,
  searchPublic,
} from './services/catalog';
import { advance, append } from './services/queue';

const session = handleSpotifyCallback().then(() =>
  getStoredToken() || getRefreshToken() ? spotify.fetchCurrentUser() : null,
);
const artist = (t) => t.artists[0].name;
function read(name, fallback = []) {
  try {
    return JSON.parse(localStorage.getItem(name)) ?? fallback;
  } catch {
    return fallback;
  }
}
function Cover({ item }) {
  return (
    <img
      loading="lazy"
      alt=""
      src={item.image || './favicon.svg'}
      onError={(e) => {
        e.currentTarget.src = './favicon.svg';
      }}
    />
  );
}
function Carousel({ title, children }) {
  const row = useRef();
  return (
    <section>
      <div className="heading">
        <h2>{title}</h2>
        {[-1, 1].map((dir) => (
          <button
            key={dir}
            aria-label={dir < 0 ? 'Scroll left' : 'Scroll right'}
            onClick={() =>
              row.current.scrollBy({
                left: dir * row.current.clientWidth * 0.85,
                behavior: 'smooth',
              })
            }
          >
            {dir < 0 ? '‹' : '›'}
          </button>
        ))}
      </div>
      <div className="rail" ref={row}>
        {children}
      </div>
    </section>
  );
}
function Album({ album, safe, add, rows, report }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  async function load(target) {
    if (!target && list) return setList(null);
    setBusy(true);
    try {
      const tracks = safe(await albumTracks(album));
      if (!tracks.length) throw Error('No eligible tracks on this album');
      if (target) add(tracks, target);
      else setList(tracks);
    } catch (e) {
      report(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article>
      <div className="line">
        <Cover item={album} />
        <button
          className="label"
          disabled={busy}
          onClick={() => load()}
          aria-expanded={!!list}
        >
          {album.name} {list ? '⌃' : '⌄'}
        </button>
        {['Queue', 'Playlist'].map((target) => (
          <button disabled={busy} key={target} onClick={() => load(target)}>
            + Add Full Album to {target}
          </button>
        ))}
      </div>
      {busy ? <div className="loading" /> : list && rows(list)}
    </article>
  );
}
function Library({ options, push, report }) {
  const [library, setLibrary] = useState(null),
    [inspected, inspect] = useState({});
  useEffect(() => {
    let live = true;
    spotify
      .fetchUserPlaylists()
      .then((data) => live && setLibrary(data))
      .catch((e) => {
        setLibrary([]);
        report(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <h2>Your Spotify Library (Filtered)</h2>
      {!library ? (
        <div className="loading" />
      ) : (
        library.map((p) => {
          const result = inspected[p.id];
          return (
            <article className="line" key={p.id}>
              <b>{p.name}</b>
              {result ? (
                <>
                  <span>
                    {result.passed.length} kosher · {result.blocked.length}{' '}
                    filtered
                  </span>
                  <button
                    disabled={!result.passed.length}
                    onClick={() =>
                      push({
                        name: p.name + ' · Kosher',
                        tracks: result.passed,
                      })
                    }
                  >
                    Save Kosher Copy
                  </button>
                </>
              ) : (
                <button
                  onClick={() =>
                    spotify
                      .fetchFilteredPlaylistTracks(p.id, options)
                      .then((r) => inspect((old) => ({ ...old, [p.id]: r })))
                      .catch((e) => report(e.message))
                  }
                >
                  Inspect
                </button>
              )}
            </article>
          );
        })
      )}
    </>
  );
}

export default function App() {
  const [page, go] = useState('Home'),
    [query, setQuery] = useState(''),
    [search, setSearch] = useState('');
  const [profile, setProfile] = useState(null),
    [results, setResults] = useState(null);
  const [user, setUser] = useState(null),
    [top, setTop] = useState([]);
  const premium = user?.product === 'premium';
  const [settings, toggle] = useState(false);
  const [options, setOptions] = useState(() => ({
    kolIshaSafe: read('jamming_kol_isha', true),
    customAllowed: read('jamming_custom_allowed'),
    customBlocked: read('jamming_custom_blocked'),
  }));
  const safe = (list) => filterTracks(list, options).passed;
  const [queue, setQueue] = useState([]),
    [current, setCurrent] = useState(null);
  const [draft, setDraft] = useState(() => safe(read('yv_draft'))),
    [saved, setSaved] = useState(() => read('yv_saved'));
  const [recent, setRecent] = useState(() => read('yv_recent'));
  const [open, expand] = useState(false),
    [tab, switchTab] = useState('Queue');
  const [name, rename] = useState(() => read('yv_name', '')),
    [isPublic, publish] = useState(() => read('yv_public', false));
  const [notice, report] = useState(''),
    [saving, setSaving] = useState(false);
  const audio = useRef();
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => report(''), 4200);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  useEffect(() => {
    session.then(setUser).catch((e) => report(e.message));
  }, []);
  useEffect(() => {
    let live = true;
    if (user)
      spotify
        .favorites(user)
        .then((data) => live && setTop(data))
        .catch((e) => report(e.message));
    return () => {
      live = false;
    };
  }, [user]);
  useEffect(() => {
    try {
      localStorage.setItem('yv_name', JSON.stringify(name));
      localStorage.setItem('yv_public', JSON.stringify(isPublic));
      localStorage.setItem('yv_draft', JSON.stringify(draft));
      localStorage.setItem('yv_recent', JSON.stringify(recent));
    } catch {
      report('Browser storage full');
    }
  }, [draft, recent, name, isPublic]);
  useEffect(() => {
    window.scrollTo(0, 0);
    expand(false);
    let live = true;
    const fail = (e) => {
      if (live) {
        report(e.message);
        setResults([]);
        setProfile({ name: page.artist, topTracks: [], albums: [] });
      }
    };
    if (page.artist) {
      if (!evaluateArtist(page.artist, options).allowed) {
        go('Home');
        return;
      }
      setProfile(null);
      artistPage(page.artist, options)
        .then((data) => live && setProfile(data))
        .catch(fail);
    } else if (page === 'Search') {
      setResults(null);
      const local = all.filter((t) =>
        [t.name, t.album, ...t.artists.map((a) => a.name)].some((s) =>
          key(s).includes(key(search)),
        ),
      );
      if (local.length) setResults(local);
      else
        Promise.allSettled([
          searchPublic(search),
          ...(user ? [spotify.spotifySearch(search, user)] : []),
        ]).then((res) => {
          if (!live) return;
          if (res.every((x) => x.status === 'rejected'))
            return fail(res[0].reason);
          setResults(
            append(
              [],
              res.flatMap((x) => x.value || []),
            ),
          );
        });
    }
    return () => {
      live = false;
    };
  }, [page, search, options, user]);

  function change(next) {
    setOptions(next);
    const clean = (list) => filterTracks(list, next).passed;
    setQueue(clean);
    setDraft(clean);
    if (current && !clean([current]).length) setCurrent(null);
    localStorage.setItem('jamming_kol_isha', JSON.stringify(next.kolIshaSafe));
    localStorage.setItem(
      'jamming_custom_allowed',
      JSON.stringify(next.customAllowed),
    );
    localStorage.setItem(
      'jamming_custom_blocked',
      JSON.stringify(next.customBlocked),
    );
  }
  function remember(list) {
    setRecent((old) =>
      [...new Set([...list.map(artist), ...old])].slice(0, 12),
    );
  }
  function add(list, target) {
    const tracks = safe(list);
    if (target === 'Queue') {
      setQueue((q) => append(q, tracks));
      remember(tracks);
    } else setDraft((d) => append(d, tracks));
    switchTab(target);
    report(target + ' updated');
  }
  function play(track) {
    if (!track) return setCurrent(null);
    remember([track]);
    if (current === track && audio.current) {
      audio.current.currentTime = 0;
      audio.current.play().catch((e) => report(e.message));
    }
    setCurrent(track);
  }
  function start(list) {
    const tracks = append([], safe(list));
    setQueue(tracks);
    play(tracks[0]);
  }
  function remove(t) {
    if (tab === 'Playlist') setDraft((d) => d.filter((x) => x.id !== t.id));
    else {
      if (current?.id === t.id) play(advance(queue, current));
      setQueue(queue.filter((x) => x.id !== t.id));
    }
  }
  function move(i, step) {
    const copy = queue.slice();
    copy.splice(i + step, 0, ...copy.splice(i, 1));
    setQueue(copy);
  }
  const playlist = { name: name.trim(), tracks: draft, isPublic };
  function save() {
    const next = [playlist, ...saved];
    try {
      localStorage.setItem('yv_saved', JSON.stringify(next));
      setSaved(next);
      report('Saved locally');
    } catch {
      report('Storage full. Free some space and try again.');
    }
  }
  async function push(p) {
    if (saving) return;
    setSaving(true);
    try {
      const uris = [];
      for (const t of safe(p.tracks)) {
        const match = await spotify.matchSpotify(t, user, options);
        if (!match) throw Error('No verified Spotify match for ' + t.name);
        uris.push(match.uri);
      }
      await spotify.savePlaylistToSpotify({ ...p, trackUris: uris });
      report('Saved to Spotify');
    } catch (e) {
      report(e.message);
    } finally {
      setSaving(false);
    }
  }
  const link = (n) => (
    <button
      className="artist"
      key={n}
      onClick={() => go({ artist: n, back: page })}
    >
      {n}
    </button>
  );
  const info = (t) => (
    <div className="info">
      <strong dir="auto" title={t.name}>
        {t.name}
      </strong>
      {t.artists.map((a) => link(a.name))}
    </div>
  );
  const actions = (t) => (
    <div className="actions">
      <button
        title="Play"
        aria-label={'Play ' + t.name}
        onClick={() => play(t)}
      >
        ▶
      </button>
      {['Queue', 'Playlist'].map((target) => (
        <button key={target} onClick={() => add([t], target)}>
          + {target}
        </button>
      ))}
    </div>
  );
  const rows = (list) =>
    list.map((t, i) => (
      <div className="line song" key={t.id}>
        <small>{i + 1}</small>
        <Cover item={t} />
        {info(t)}
        {actions(t)}
      </div>
    ));
  const rail = (title, list, year) => (
    <Carousel title={title}>
      {list.map((t) => (
        <div className="card" key={t.id}>
          <div className="art">
            <Cover item={t} />
            {year && <small>{t.releaseDate?.slice(0, 4)}</small>}
          </div>
          {info(t)}
          {actions(t)}
        </div>
      ))}
    </Carousel>
  );
  const recommendations = useMemo(() => {
    const rank = (t) =>
      recent.indexOf(artist(t)) < 0 ? 99 : recent.indexOf(artist(t));
    const mix = all
      .filter(
        (t) => t.preview_url && !carousels.trending.some((x) => x.id === t.id),
      )
      .sort((a, b) => rank(a) - rank(b));
    const picks = new Map();
    for (const t of mix) if (!picks.has(artist(t))) picks.set(artist(t), t);
    const personal = premium ? safe(top) : [];
    return personal.length ? personal : safe([...picks.values()]);
  }, [recent, top, options, premium]);
  const popularity = (t) =>
    top.find(
      (x) => key(x.name) === key(t.name) && key(artist(x)) === key(artist(t)),
    )?.popularity || 0;
  const featuredArtists = new Set(carousels.trending.map(artist));
  const trending = safe([
    ...carousels.trending,
    ...artists
      .filter((a) => !featuredArtists.has(a.name))
      .map((a) => a.topTracks[0]),
  ]).sort((a, b) => popularity(b) - popularity(a));
  const featured = trending[0];
  const songs = profile?.topTracks.slice(0, 10);
  const selected = tab === 'Queue' ? queue : draft;
  const lists = getCatalogLists();
  function submit(e) {
    e.preventDefault();
    const term = query.trim();
    if (!key(term)) return;
    const match =
      byArtist(term)?.name ||
      [
        ...lists.maleJewish,
        ...lists.femaleOrMixed,
        ...options.customAllowed,
      ].find((n) => key(n) === key(term));
    if (match && evaluateArtist(match, options).allowed)
      go({ artist: match, back: 'Home' });
    else {
      setSearch(term);
      go('Search');
    }
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="logo" onClick={() => go('Home')}>
            <img src="./logo.svg" alt="YiddisheVibes" />
          </button>
          <nav>
            {['Home', 'Saved Playlists'].map((n) => (
              <button
                key={n}
                className={page === n ? 'active' : ''}
                onClick={() => go(n)}
              >
                {n}
              </button>
            ))}
          </nav>
          <form onSubmit={submit}>
            <input
              type="search"
              placeholder="Search artists, albums, songs"
              aria-label="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button aria-label="Submit search">⌕</button>
          </form>
          <button
            aria-label="Filter settings"
            onClick={() => toggle(!settings)}
          >
            ⚙
          </button>
          <button
            className="gold"
            onClick={() =>
              user
                ? (clearTokens(), setUser(null), setTop([]))
                : startSpotifyLogin().catch((e) => report(e.message))
            }
          >
            {user ? 'Disconnect' : 'Connect Spotify'}
          </button>
        </div>
      </header>
      <main className="wrap">
        {settings && (
          <article>
            <label>
              <input
                type="checkbox"
                checked={options.kolIshaSafe}
                onChange={() =>
                  change({ ...options, kolIshaSafe: !options.kolIshaSafe })
                }
              />{' '}
              Men-Only · Kol Isha Safe
            </label>
            {['customAllowed', 'customBlocked'].map((field, i) => (
              <label key={field}>
                {i ? 'Block' : 'Allow'} artists (comma separated)
                <input
                  defaultValue={options[field].join(', ')}
                  onBlur={(e) =>
                    change({
                      ...options,
                      [field]: e.target.value
                        .split(',')
                        .map((n) => n.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </label>
            ))}
          </article>
        )}
        {page === 'Home' && (
          <>
            {featured && (
              <div className="hero">
                <div>
                  <small>✦ &nbsp; SPOTLIGHT</small>
                  <h1 dir="auto">{featured.name}</h1>
                  {link(artist(featured))}
                  <div className="group">
                    <button className="gold" onClick={() => play(featured)}>
                      ▶ &nbsp; Play now
                    </button>
                    <button
                      onClick={() =>
                        go({ artist: artist(featured), back: page })
                      }
                    >
                      View artist ↗
                    </button>
                  </div>
                </div>
                <div className="record">
                  <Cover item={featured} />
                </div>
              </div>
            )}
            {rail('Trending / Most Played', trending)}
            {rail(
              'New Jewish Releases',
              safe(carousels.new_releases).sort((a, b) =>
                b.releaseDate.localeCompare(a.releaseDate),
              ),
              true,
            )}
            {rail('Recommended For You', recommendations)}
          </>
        )}
        {page === 'Search' && (
          <>
            <h2>Results for “{search}”</h2>
            {!results ? (
              <div className="loading" />
            ) : safe(results).length ? (
              rows(safe(results))
            ) : (
              <p>No matching kosher tracks found.</p>
            )}
          </>
        )}
        {page.artist && (
          <>
            <button onClick={() => go(page.back)}>← Back</button>
            {!profile ? (
              <div className="loading" />
            ) : (
              <>
                <div
                  className="hero profile"
                  style={{
                    backgroundImage:
                      'linear-gradient(90deg,#08171566,#081715),url("' +
                      profile.image +
                      '")',
                  }}
                >
                  <Cover item={profile} />
                  <div>
                    <small>✓ KOSHER VERIFIED</small>
                    <h1>{profile.name}</h1>
                    {!!songs.length && (
                      <div className="group">
                        <button className="gold" onClick={() => start(songs)}>
                          ▶ Play Top Tracks
                        </button>
                        <button onClick={() => add(songs, 'Queue')}>
                          + Queue All Top Tracks
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                <h2>Must-Listen</h2>
                {songs.length ? rows(songs) : <p>No eligible songs found.</p>}
                <h2>Albums</h2>
                {profile.albums.map((a) => (
                  <Album
                    key={a.id}
                    album={a}
                    safe={safe}
                    add={add}
                    rows={rows}
                    report={report}
                  />
                ))}
              </>
            )}
          </>
        )}
        {page === 'Saved Playlists' && (
          <>
            <h2>Your Saved Local Playlists</h2>
            {!saved.length && <p>Save a Playlist Draft to see it here.</p>}
            {saved.map((p, i) => {
              const tracks = safe(p.tracks);
              return (
                <article key={i}>
                  <div className="line">
                    <b>
                      {p.name} · {tracks.length}
                    </b>
                    <button
                      disabled={!tracks.length}
                      onClick={() => start(tracks)}
                    >
                      ▶ Play playlist
                    </button>
                    <button
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            tracks
                              .map((t) => t.name + ' — ' + artist(t))
                              .join('\n'),
                          );
                          report('Copied tracklist');
                        } catch {
                          report('Clipboard unavailable');
                        }
                      }}
                    >
                      Copy tracklist
                    </button>
                    {premium && (
                      <button disabled={saving} onClick={() => push(p)}>
                        Save to Spotify
                      </button>
                    )}
                  </div>
                  <details>
                    <summary>Tracks</summary>
                    {rows(tracks)}
                  </details>
                </article>
              );
            })}
            {premium ? (
              <Library
                key={JSON.stringify(options)}
                options={options}
                push={push}
                report={report}
              />
            ) : (
              <p>Connect Spotify Premium to inspect your library.</p>
            )}
          </>
        )}
      </main>
      <aside className={current ? 'playing' : ''}>
        {open && (
          <div className="drawer">
            <div className="group">
              {['Queue', 'Playlist'].map((n) => (
                <button
                  key={n}
                  className={tab === n ? 'active' : ''}
                  onClick={() => switchTab(n)}
                >
                  {n === 'Queue' ? 'Play Queue' : 'Playlist Draft'}
                </button>
              ))}
            </div>
            <div className="scroll">
              {!selected.length && <p>Add songs using + {tab}</p>}
              {selected.map((t, i) => (
                <div className="line" key={t.id}>
                  <button onClick={() => play(t)}>▶</button>
                  {info(t)}
                  {tab === 'Queue' && (
                    <>
                      <button disabled={!i} onClick={() => move(i, -1)}>
                        ↑
                      </button>
                      <button
                        disabled={i === queue.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        ↓
                      </button>
                    </>
                  )}
                  <button
                    aria-label={'Remove ' + t.name}
                    onClick={() => remove(t)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            {tab === 'Queue' ? (
              <button
                onClick={() => {
                  setQueue([]);
                  setCurrent(null);
                }}
              >
                Clear Queue
              </button>
            ) : (
              <>
                <input
                  placeholder="Playlist name"
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={() => publish(!isPublic)}
                  />
                  {isPublic ? 'Public' : 'Private'}
                </label>
                <button
                  disabled={!playlist.name || !draft.length}
                  onClick={save}
                >
                  Save Locally
                </button>
                {premium && (
                  <button
                    disabled={!playlist.name || !draft.length || saving}
                    onClick={() => push(playlist)}
                  >
                    Save to Spotify
                  </button>
                )}
              </>
            )}
          </div>
        )}
        <button
          className="pill"
          aria-expanded={open}
          onClick={() => expand(!open)}
        >
          ☷ &nbsp; Queue ({queue.length}) · Playlist Draft ({draft.length})
          &nbsp; {open ? '⌄' : '⌃'}
        </button>
      </aside>
      {current && (
        <footer>
          <Cover item={current} />
          {info(current)}
          <button
            aria-label="Previous"
            disabled={!advance(queue, current, -1)}
            onClick={() => play(advance(queue, current, -1))}
          >
            ❮
          </button>
          {current.preview_url ? (
            <audio
              key={current.id}
              controls
              autoPlay
              ref={audio}
              src={current.preview_url}
              onEnded={() => play(advance(queue, current))}
              onError={() => report('Preview unavailable. Try Next.')}
            />
          ) : current.uri ? (
            <SpotifyPlayer
              track={current}
              report={report}
              onEnd={() => play(advance(queue, current))}
            />
          ) : (
            <span>No preview available</span>
          )}
          <button
            aria-label="Next"
            onClick={() => play(advance(queue, current))}
          >
            ❯
          </button>
          <button aria-label="Close player" onClick={() => setCurrent(null)}>
            ×
          </button>
        </footer>
      )}
      {notice && <output>{notice}</output>}
    </>
  );
}
