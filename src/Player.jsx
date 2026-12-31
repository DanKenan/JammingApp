import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  activeLine,
  clock,
  parseLrc,
  speeds,
  nextSpeed,
} from './services/player';
import { lyricsFor } from './services/lyrics';
import { advance } from './services/queue';
import { usePlayback } from './usePlayback';
import './player.css';

function Wave({ playing, analyser, time, rate }) {
  const levels = useRef(new Float32Array(55));
  const canvas = useRef(),
    clockRef = useRef(time);
  clockRef.current = time;
  useEffect(() => {
    const c = canvas.current,
      ctx = c.getContext('2d');
    const values = levels.current,
      bars = values.length;
    const bins = analyser && new Uint8Array(analyser.frequencyBinCount);
    const gradient = ctx.createLinearGradient(0, 0, c.width, 0);
    ['#be8441', '#ffeab0', '#eab050'].forEach((color, i) =>
      gradient.addColorStop(i / 2, color),
    );
    ctx.fillStyle = gradient;
    let frame,
      level = playing ? 0 : 1,
      phase = clockRef.current,
      prev = performance.now();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function draw(now) {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      level = playing
        ? Math.min(1, level + dt * 4)
        : Math.max(0, level - dt * 4);
      phase += dt * rate;
      if (Math.abs(phase - clockRef.current) > 0.6) phase = clockRef.current;
      if (analyser) analyser.getByteFrequencyData(bins);
      ctx.clearRect(0, 0, c.width, c.height);
      for (let i = 0; i < bars; i++) {
        const x = i / (bars - 1),
          pulse = phase * Math.PI * 3.6;
        const fluid =
          0.46 +
          0.21 * Math.sin(pulse + i * 0.57) +
          0.17 * Math.cos(pulse * 0.5 - i * 0.81) +
          0.14 * Math.sin(pulse * 2 + i * 0.21);
        const energy = bins ? bins[Math.floor(x * 85) + 1] / 255 : fluid;
        const target =
          (0.18 + 0.82 * Math.sin(x * Math.PI)) *
          (0.12 + level * (0.7 * energy + 0.18 * fluid));
        values[i] += (target - values[i]) * 0.32;
        const height = 5 + values[i] * 88;
        ctx.beginPath();
        ctx.roundRect(3 + i * 12, (100 - height) / 2, 6, height, 3);
        ctx.fill();
      }
      if (!reduced && (playing || level > 0))
        frame = requestAnimationFrame(draw);
    }
    draw(prev);
    return () => cancelAnimationFrame(frame);
  }, [playing, analyser, rate]);
  return (
    <canvas
      ref={canvas}
      className="wave"
      width="660"
      height="100"
      aria-hidden="true"
    />
  );
}

function Lyrics({ track, time }) {
  const [result, set] = useState(null);
  const current = useRef();
  useEffect(() => {
    let live = true;
    lyricsFor(track)
      .then((data) => live && set(data))
      .catch(() => live && set({}));
    return () => {
      live = false;
    };
  }, [track]);
  const lines = useMemo(() => parseLrc(result?.synced || ''), [result]);
  const active = activeLine(lines, time);
  useEffect(() => {
    current.current?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
      block: 'center',
    });
  }, [active]);
  const query = encodeURIComponent(
    track.name + ' ' + track.artists[0].name + ' lyrics',
  );
  return (
    <div className="lyric-sheet">
      {!result ? (
        <div className="loading" />
      ) : lines.length ? (
        lines.map((line, i) => (
          <p
            dir="auto"
            key={i}
            aria-current={i === active}
            ref={i === active ? current : null}
          >
            {line.text}
          </p>
        ))
      ) : result.plain ? (
        <div className="plain" dir="auto">
          {result.plain}
        </div>
      ) : (
        <a
          href={'https://www.google.com/search?q=' + query}
          target="_blank"
          rel="noreferrer"
        >
          Search Lyrics ↗
        </a>
      )}
    </div>
  );
}

const icons = {
  Previous: 'M6 5v14M19 5L8 12l11 7Z',
  Next: 'M18 5v14M5 5l11 7-11 7Z',
  Play: 'M6 4l14 8-14 8Z',
  Pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  Minimize: 'M5 9l7 7 7-7',
  Close: 'M6 6l12 12M6 18L18 6',
};
function Icon({ name }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={icons[name]}
        fill={['Minimize', 'Close'].includes(name) ? 'none' : 'currentColor'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
function Transport({ p, previous, next }) {
  const [drag, setDrag] = useState(null);
  const position = drag ?? p.time;
  const action = p.playing ? 'Pause' : 'Play';
  return (
    <>
      <div className="timeline">
        <time>{clock(position)}</time>
        <input
          type="range"
          min="0"
          max={p.duration || 0}
          step=".01"
          disabled={!p.duration}
          value={Math.min(position, p.duration)}
          aria-label="Seek"
          aria-valuetext={clock(position) + ' of ' + clock(p.duration)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(position);
          }}
          onPointerUp={(e) => {
            p.seek(+e.currentTarget.value);
            setDrag(null);
          }}
          onPointerCancel={() => setDrag(null)}
          onChange={(e) =>
            drag === null ? p.seek(+e.target.value) : setDrag(+e.target.value)
          }
          style={{
            '--played': (p.duration ? (position / p.duration) * 100 : 0) + '%',
          }}
        />
        <time>{clock(p.duration)}</time>
      </div>
      <div className="transport">
        <button aria-label="Previous" disabled={!previous} onClick={previous}>
          <Icon name="Previous" />
        </button>
        <button
          aria-label="Back 10 seconds"
          disabled={!p.duration}
          onClick={() => p.seek(p.time - 10)}
        >
          −10s
        </button>
        <button
          className="toggle"
          disabled={p.loading || !!p.error}
          aria-label={action}
          onClick={p.toggle}
        >
          {p.loading ? '…' : <Icon name={action} />}
        </button>
        <button
          aria-label="Forward 10 seconds"
          disabled={!p.duration}
          onClick={() => p.seek(p.time + 10)}
        >
          +10s
        </button>
        <button aria-label="Next" disabled={!next} onClick={next}>
          <Icon name="Next" />
        </button>
      </div>
      <select
        aria-label="Playback speed"
        title="Playback speed · press R to cycle"
        onKeyDown={(e) => {
          if (
            e.key.toLowerCase() === 'r' &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
          ) {
            e.preventDefault();
            p.changeRate(nextSpeed(p.rate));
          }
        }}
        disabled={p.spotify}
        className="speed"
        value={p.spotify ? 1 : p.rate}
        onChange={(e) => p.changeRate(+e.target.value)}
      >
        {p.spotify ? (
          <option value={1}>1× on Spotify</option>
        ) : (
          speeds.map((rate) => (
            <option key={rate} value={rate}>
              {rate}×
            </option>
          ))
        )}
      </select>
    </>
  );
}

export default function Player({
  track,
  queue,
  play,
  close,
  add,
  full,
  setFull,
  notice,
  ...props
}) {
  const [tab, setTab] = useState('Artwork');
  const dialog = useRef();
  const prior = advance(queue, track, -1),
    next = advance(queue, track);
  const p = usePlayback({ ...props, track, onEnd: () => play(next, false) });
  useEffect(() => {
    const el = dialog.current;
    if (full) {
      el.showModal();
      return () => el.close();
    }
  }, [full]);
  const cover = track.image || './logo512.png';
  const art = (
    <img
      src={cover}
      alt=""
      onError={(e) => {
        e.currentTarget.src = './logo512.png';
      }}
    />
  );
  const title = (
    <span className="now-title">
      <strong dir="auto">{track.name}</strong>
      <span>{track.artists.map((a) => a.name).join(', ')}</span>
    </span>
  );
  const controls = (
    <Transport
      key={track.id}
      p={p}
      previous={prior ? () => play(prior, false) : undefined}
      next={next ? () => play(next, false) : undefined}
    />
  );
  const status = p.error || (p.spotify ? 'Spotify Premium' : 'Preview');
  return (
    <>
      {!full && (
        <footer className="mini">
          <button
            className="open-player"
            aria-label="Open Now Playing"
            onClick={() => setFull(true)}
          >
            {art}
            {title}
          </button>
          {controls}
          <button aria-label="Close player" onClick={close}>
            <Icon name="Close" />
          </button>
          {p.error && <span className="mini-error">{p.error}</span>}
        </footer>
      )}
      {full && (
        <dialog
          ref={dialog}
          aria-label="Now Playing"
          onCancel={(e) => {
            e.preventDefault();
            setFull(false);
          }}
        >
          <div
            className="ambient"
            style={{ backgroundImage: 'url("' + cover + '")' }}
          />
          <div className="now">
            <div className="now-head">
              <button aria-label="Minimize" onClick={() => setFull(false)}>
                <Icon name="Minimize" />
              </button>
              <div>
                NOW PLAYING<span>{status}</span>
              </div>
              <button aria-label="Close player" onClick={close}>
                <Icon name="Close" />
              </button>
            </div>
            <div className="now-tabs">
              {['Artwork', 'Lyrics', 'Up Next'].map((name) => (
                <button
                  key={name}
                  aria-pressed={tab === name}
                  onClick={() => setTab(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="stage">
              {tab === 'Artwork' ? (
                <div className={'sleeve ' + (p.playing ? 'spinning' : '')}>
                  {art}
                </div>
              ) : tab === 'Lyrics' ? (
                <Lyrics key={track.id} track={track} time={p.time} />
              ) : (
                <div className="up-next">
                  {!next && <p>No tracks up next. Add songs with + Queue.</p>}
                  {queue
                    .slice(queue.findIndex((t) => t.id === track.id) + 1)
                    .map((t) => (
                      <button key={t.id} onClick={() => play(t, false)}>
                        <img src={t.image || './favicon.png'} alt="" />
                        <span>
                          <strong dir="auto">{t.name}</strong>
                          {t.artists[0].name}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>
            <Wave
              rate={p.spotify ? 1 : p.rate}
              playing={p.playing}
              analyser={p.analyser}
              time={p.time}
            />
            {title}
            {controls}
            <div className="player-add">
              {['Queue', 'Playlist'].map((target) => (
                <button key={target} onClick={() => add([track], target)}>
                  + {target}
                </button>
              ))}
            </div>
          </div>
          {notice && <output>{notice}</output>}
        </dialog>
      )}
    </>
  );
}
