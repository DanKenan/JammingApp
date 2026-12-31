export function append(list, tracks) {
  const seen = new Map(list.map((t) => [t.id, t]));
  for (const t of tracks) if (!seen.has(t.id)) seen.set(t.id, t);
  return [...seen.values()];
}

export function advance(queue, current, step = 1) {
  return queue[queue.findIndex((t) => t.id === current?.id) + step] ?? null;
}
