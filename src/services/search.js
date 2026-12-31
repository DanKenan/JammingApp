import {
  evaluateArtist,
  filterTracks,
  getCatalogLists,
  normalizeName,
  resolveCanonical as key,
} from './kosherFilter.js';

export const modes = ['All', 'Artists', 'Songs', 'Albums'];
export function buildIndex(artists, releases, songs, options = {}) {
  const { maleJewish, femaleOrMixed, aliases } = getCatalogLists();
  const names = new Map();
  for (const artist of [
    ...artists,
    ...[
      ...maleJewish,
      ...femaleOrMixed,
      ...Object.values(aliases),
      ...(options.customAllowed ?? []),
    ].map((name) => ({ name })),
  ]) {
    const id = key(artist.name);
    if (!names.has(id) && evaluateArtist(artist.name, options).allowed)
      names.set(id, { id, name: artist.name, image: artist.image });
  }
  const index = (items) =>
    items.map((item) => ({
      item,
      terms: [normalizeName(item.name)],
      credits:
        item.artists?.map((a) => key(a.name)) ??
        (item.artist ? [key(item.artist)] : []),
    }));
  const Artists = index([...names.values()]);
  const byId = new Map(Artists.map((entry) => [entry.item.id, entry]));
  for (const [alias, name] of Object.entries(aliases))
    byId.get(key(name))?.terms.push(normalizeName(alias));
  return {
    Artists,
    Albums: index(
      releases.filter((a) => evaluateArtist(a.artist, options).allowed),
    ),
    Songs: index(filterTracks(songs, options).passed),
  };
}
export function ranked(index, query, mode = 'All') {
  const term = normalizeName(query);
  const canonical = key(query);
  const groups = {};
  for (const type of ['Artists', 'Albums', 'Songs']) {
    const buckets = [[], [], [], []];
    if (term && (mode === 'All' || mode === type)) {
      for (const { item, terms, credits } of index[type]) {
        let rank = 3;
        for (const text of terms) {
          if (text === term) {
            rank = 0;
            break;
          }
          if (text.startsWith(term)) rank = Math.min(rank, 1);
          else if (text.includes(term)) rank = Math.min(rank, 2);
        }
        if (rank < 3 || credits.includes(canonical)) buckets[rank].push(item);
      }
    }
    groups[type] = buckets.flat();
  }
  return groups;
}
