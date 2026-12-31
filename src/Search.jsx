import React, { useEffect, useMemo, useState } from 'react';
import { modes, ranked } from './services/search';
import { filterTracks, normalizeName } from './services/kosherFilter';
import { searchPublic } from './services/discography';
import { spotifySearch } from './services/spotifyApi';
import { append } from './services/queue';

function Pills({ mode, select }) {
  return (
    <div className="pills" role="group" aria-label="Search filters">
      {modes.map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => select(m)}
        >
          {m}
        </button>
      ))}
    </div>
  );
}
function useMatches({ index, options, user, mode }, term) {
  const local = useMemo(() => ranked(index, term, mode), [index, term, mode]);
  const [remote, setRemote] = useState(null);
  const need =
    mode !== 'Artists' &&
    normalizeName(term).length >= 2 &&
    !local.Songs.length &&
    !local.Albums.length &&
    !local.Artists.length;
  useEffect(() => {
    if (!need) return;
    let live = true;
    const sources = [searchPublic(term)];
    if (user && mode !== 'Albums') sources.push(spotifySearch(term, user));
    Promise.allSettled(sources).then((parts) => {
      if (live)
        setRemote({
          term,
          user,
          tracks: append(
            [],
            parts.flatMap((p) => p.value || []),
          ),
          failed: parts.every((p) => p.status === 'rejected'),
        });
    });
    return () => {
      live = false;
    };
  }, [need, term, user, mode]);
  if (!need) return { groups: local };
  if (remote?.term !== term || remote.user !== user)
    return { groups: local, loading: true };
  const tracks = filterTracks(remote.tracks, options).passed;
  const albums = new Map();
  const q = normalizeName(term);
  for (const t of tracks) {
    if (t.albumId && normalizeName(t.album).includes(q))
      albums.set(t.albumId, {
        id: t.albumId,
        name: t.album,
        artist: t.artists[0].name,
        image: t.image,
      });
  }
  return {
    groups: {
      Artists: [],
      Albums: mode === 'Songs' ? [] : [...albums.values()],
      Songs: mode === 'Albums' ? [] : tracks,
    },
    failed: remote.failed,
  };
}
function Status({ groups, loading, failed }) {
  if (loading) return <div className="loading" aria-label="Searching" />;
  if (Object.values(groups).some((items) => items.length)) return null;
  return (
    <p role="status">
      {failed ? 'Search unavailable. Please try again.' : 'No matches found.'}
    </p>
  );
}

export function SearchBox({ onSearch, onArtist, ...props }) {
  const [query, setQuery] = useState(''),
    [term, setTerm] = useState(''),
    [open, setOpen] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 180);
    return () => clearTimeout(timer);
  }, [query]);
  const visible = open && !!normalizeName(query);
  const matches = useMatches(
    props,
    visible && query.trim() === term ? term : '',
  );
  function submit(e) {
    e.preventDefault();
    if (!normalizeName(query)) return;
    setOpen(false);
    onSearch(query.trim());
  }
  return (
    <form
      role="search"
      onSubmit={submit}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false);
      }}
    >
      <input
        type="search"
        autoComplete="off"
        placeholder="Search artists, albums, songs"
        aria-label="Search"
        aria-expanded={visible}
        value={query}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
      />
      <button aria-label="Submit search">⌕</button>
      {visible && (
        <div className="suggestions" onMouseDown={(e) => e.preventDefault()}>
          <Pills {...props} />
          {term === query.trim() && (
            <>
              <Status {...matches} />
              {Object.entries(matches.groups).flatMap(([type, items]) =>
                items.slice(0, props.mode === 'All' ? 4 : 10).map((item) => (
                  <button
                    type="button"
                    className="match"
                    key={type + item.id}
                    onClick={() => {
                      setOpen(false);
                      if (type === 'Artists') onArtist(item.name);
                      else onSearch(query.trim(), { type, item });
                    }}
                  >
                    <img src={item.image || './favicon.svg'} alt="" />
                    <span>
                      <strong dir="auto">{item.name}</strong>
                      {type.slice(0, -1)}
                      {type !== 'Artists' &&
                        ' · ' +
                          (item.artist ||
                            item.artists.map((a) => a.name).join(', '))}
                    </span>
                  </button>
                )),
              )}
            </>
          )}
          <button className="see-all">Show results for “{query}” →</button>
        </div>
      )}
    </form>
  );
}

export function SearchResults({ term, selected, link, rows, album, ...props }) {
  const matches = useMatches(props, selected ? '' : term);
  const groups = selected
    ? { [selected.type]: [selected.item] }
    : matches.groups;
  return (
    <>
      <h2>Results for “{term}”</h2>
      <Pills {...props} />
      <Status {...matches} groups={groups} />
      {Object.entries(groups).map(
        ([type, items]) =>
          items.length > 0 && (
            <section key={type}>
              <h2>{type}</h2>
              {type === 'Artists' ? (
                <div className="artist-results">
                  {items.map((a) => link(a.name))}
                </div>
              ) : type === 'Albums' ? (
                items.map((a) => album(a, !!selected))
              ) : (
                rows(items)
              )}
            </section>
          ),
      )}
    </>
  );
}
