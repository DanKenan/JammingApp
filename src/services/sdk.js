import { getValidAccessToken } from './spotifyAuth';
import { matchSpotify, playOnDevice } from './spotifyApi';
import { sdkEnded } from './player';

let scriptReady;
function loadSdk() {
  if (window.Spotify?.Player) return Promise.resolve();
  if (!scriptReady)
    scriptReady = new Promise((resolve, reject) => {
      window.onSpotifyWebPlaybackSDKReady = resolve;
      const script = document.createElement('script');
      script.src = 'https://sdk.scdn.co/spotify-player.js';
      script.onerror = () => {
        scriptReady = null;
        reject(Error('Spotify SDK unavailable'));
      };
      document.head.appendChild(script);
    });
  return scriptReady;
}

// Keep a single Connect device across track changes. Activate on the user's
// play gesture so mobile browsers can unlock the SDK before a search resolves.
export function connectSpotify() {
  let player,
    device,
    disposed = false;
  const ready = loadSdk().then(
    () =>
      new Promise((resolve, reject) => {
        if (disposed) return reject(Error('Disconnected'));
        player = new window.Spotify.Player({
          name: 'YiddisheVibes',
          getOAuthToken: (cb) => getValidAccessToken().then(cb).catch(reject),
        });
        player.addListener('ready', ({ device_id }) => {
          device = device_id;
          resolve();
        });
        player.addListener('not_ready', () => {
          device = null;
        });
        for (const event of [
          'initialization_error',
          'authentication_error',
          'account_error',
        ]) {
          player.addListener(event, ({ message }) => reject(Error(message)));
        }
        player
          .connect()
          .then((ok) => {
            if (!ok) reject(Error('Spotify device unavailable'));
          })
          .catch(reject);
      }),
  );
  ready.catch(() => {}); // surface connection errors on the first playback request
  return {
    activate() {
      player?.activateElement?.().catch(() => {});
    },
    close() {
      disposed = true;
      player?.disconnect();
    },
    async start(track, user, options, signal, update, end, fail) {
      const [, match] = await Promise.all([
        ready,
        matchSpotify(track, user, options),
      ]);
      if (signal.aborted) return;
      if (!device || !match?.uri) throw Error('No Spotify playback match');
      let last,
        finished = false;
      const stateChanged = (state) => {
        if (
          !state ||
          signal.aborted ||
          finished ||
          state.track_window.current_track?.uri !== match.uri
        )
          return;
        if (sdkEnded(last, state)) {
          finished = true;
          end();
          return;
        }
        last = state;
        update({
          playing: !state.paused,
          time: state.position / 1000,
          duration: state.duration / 1000,
        });
      };
      const error = () => fail();
      const blocked = () => update({ playing: false });
      player.addListener('player_state_changed', stateChanged);
      player.addListener('playback_error', error);
      player.addListener('autoplay_failed', blocked);
      let timer;
      signal.addEventListener(
        'abort',
        () => {
          clearInterval(timer);
          player.removeListener('player_state_changed', stateChanged);
          player.removeListener('playback_error', error);
          player.removeListener('autoplay_failed', blocked);
          if (!finished) player.pause().catch(() => {});
        },
        { once: true },
      );
      await playOnDevice(device, match.uri, signal);
      if (signal.aborted) return;
      timer = setInterval(
        () => player.getCurrentState().then(stateChanged).catch(error),
        500,
      );
      return {
        toggle: () => player.togglePlay(),
        seek: (seconds) => player.seek(Math.round(seconds * 1000)),
      };
    },
  };
}
