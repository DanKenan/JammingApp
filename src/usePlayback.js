import { useEffect, useRef, useState } from 'react';
import { clampSeek } from './services/player';
import { connectSpotify } from './services/sdk';

export function useDevice(user) {
  const device = useRef(null);
  useEffect(() => {
    if (user?.product !== 'premium') return;
    device.current = connectSpotify();
    return () => {
      device.current.close();
      device.current = null;
    };
  }, [user]);
  return device;
}

// Use a fresh media element on CORS failure: a MediaElementSource permanently
// routes its element through Web Audio, which silences opaque media.
function preview(url, rate, update, end, signal) {
  let audio,
    context,
    opaque = false;
  function dispose() {
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    context?.close().catch(() => {});
    context = null;
  }
  function load() {
    const el = (audio = new Audio());
    if (!opaque && window.AudioContext) el.crossOrigin = 'anonymous';
    const on = (event, callback) =>
      el.addEventListener(
        event,
        () => {
          if (el === audio) callback();
        },
        { signal },
      );
    const tick = () =>
      update({
        time: el.currentTime,
        duration: Number.isFinite(el.duration) ? el.duration : 0,
      });
    on('timeupdate', tick);
    on('durationchange', tick);
    on('playing', () => {
      update({ playing: true, loading: false });
      if (!el.crossOrigin || context) return;
      try {
        context = new AudioContext();
        if (context.state !== 'running') {
          context.close();
          context = null;
          return;
        }
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        context
          .createMediaElementSource(el)
          .connect(analyser)
          .connect(context.destination);
        update({ analyser });
      } catch {
        update({ analyser: null });
      }
    });
    on('pause', () => update({ playing: false }));
    on('ended', end);
    on('error', () => {
      if (el.crossOrigin) {
        opaque = true;
        dispose();
        update({ analyser: null });
        load();
      } else
        update({
          playing: false,
          loading: false,
          error: 'Preview unavailable',
        });
    });
    el.src = url;
    el.defaultPlaybackRate = rate.current;
    el.playbackRate = rate.current;
    el.play().catch((e) => {
      if (!signal.aborted && el === audio && e.name === 'NotAllowedError')
        update({ playing: false, loading: false });
    });
  }
  signal.addEventListener('abort', dispose, { once: true });
  load();
  return {
    toggle: () => {
      if (!audio.paused) return audio.pause();
      context?.resume();
      return audio.play();
    },
    seek: (seconds) => {
      audio.currentTime = seconds;
    },
    speed: (value) => {
      audio.playbackRate = value;
    },
  };
}

const initial = {
  time: 0,
  duration: 0,
  playing: false,
  loading: true,
  analyser: null,
  error: '',
};
export function usePlayback({ track, user, options, device, onEnd, report }) {
  const [state, set] = useState(initial);
  const [rate, setRate] = useState(1);
  const speed = useRef(1),
    controller = useRef(null),
    latest = useRef();
  latest.current = { options, onEnd };
  useEffect(() => {
    let active = true,
      timeout;
    const session = new AbortController();
    const sdk = new AbortController();
    const update = (patch) => {
      if (active) set((old) => ({ ...old, ...patch }));
    };
    function end() {
      if (active) {
        active = false;
        latest.current.onEnd();
      }
    }
    function fallback() {
      if (!active || sdk.signal.aborted) return;
      clearTimeout(timeout);
      sdk.abort();
      update({ ...initial, spotify: false });
      if (!track.preview_url) {
        update({
          loading: false,
          error: 'No preview · Connect Spotify Premium',
        });
        return;
      }
      if (device.current) report('Spotify unavailable. Playing preview.');
      controller.current = preview(
        track.preview_url,
        speed,
        update,
        end,
        session.signal,
      );
    }
    if (device.current) {
      set({ ...initial, spotify: true });
      timeout = setTimeout(fallback, 12000);
      device.current
        .start(
          track,
          user,
          latest.current.options,
          sdk.signal,
          update,
          end,
          fallback,
        )
        .then((controls) => {
          if (!active || sdk.signal.aborted) return;
          clearTimeout(timeout);
          controller.current = controls;
          update({ loading: false });
        })
        .catch(fallback);
    } else fallback();
    return () => {
      active = false;
      clearTimeout(timeout);
      session.abort();
      sdk.abort();
      controller.current = null;
    };
  }, [track, user, device, report]);
  function run(fn) {
    try {
      Promise.resolve(fn()).catch(() =>
        report('Playback unavailable. Try again.'),
      );
    } catch {
      report('Playback unavailable. Try again.');
    }
  }
  return {
    ...state,
    rate,
    toggle: () => run(() => controller.current?.toggle()),
    seek: (value) =>
      run(() => {
        const time = clampSeek(value, state.duration);
        set((old) => ({ ...old, time }));
        return controller.current?.seek(time);
      }),
    changeRate: (value) => {
      speed.current = value;
      setRate(value);
      controller.current?.speed?.(value);
    },
  };
}
