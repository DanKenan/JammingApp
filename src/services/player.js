export const speeds = [0.75, 1, 1.25, 1.5, 2];
export function nextSpeed(rate) {
  return speeds[(speeds.indexOf(rate) + 1) % speeds.length];
}
export function clampSeek(seconds, duration) {
  return Number.isFinite(duration) && Number.isFinite(seconds)
    ? Math.max(0, Math.min(duration, seconds))
    : 0;
}
export function clock(value) {
  const seconds = Math.floor(Math.max(0, value || 0));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export function parseLrc(input = '') {
  const result = [];
  const offset = Number(input.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  for (const line of input.split(/\r?\n/)) {
    const tag = /\[(\d+):([0-5]\d)(?:\.(\d+))?\]/g;
    const text = line.replace(tag, '').trim();
    if (!text) continue;
    for (const [, minutes, seconds, fraction] of line.matchAll(tag)) {
      result.push({
        time: Math.max(
          0,
          60 * Number(minutes) +
            Number(seconds) +
            Number('0.' + (fraction || 0)) +
            offset,
        ),
        text,
      });
    }
  }
  return result.sort((a, b) => a.time - b.time);
}

export function activeLine(lines, time) {
  let lo = 0,
    hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= time) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

// Spotify pauses and resets position to zero when the last item ends.
export function sdkEnded(previous, state) {
  return (
    !!previous &&
    !previous.paused &&
    state.paused &&
    state.duration > 0 &&
    (state.position >= state.duration - 250 ||
      (state.position === 0 && previous.position >= state.duration - 1500))
  );
}
