import React, { useEffect, useRef } from 'react';

let ready;
function iframeApi() {
  if (!ready)
    ready = new Promise((resolve, reject) => {
      window.onSpotifyIframeApiReady = resolve;
      const script = document.createElement('script');
      script.src = 'https://open.spotify.com/embed/iframe-api/v1';
      script.onerror = () => {
        ready = null;
        reject(Error('Could not load Spotify player'));
      };
      document.head.appendChild(script);
    });
  return ready;
}

export default function SpotifyPlayer({ track, onEnd, report }) {
  const container = useRef(null);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    let disposed = false,
      controller,
      finished = false;
    const mount = document.createElement('div');
    container.current.replaceChildren(mount);
    iframeApi()
      .then((api) => {
        if (disposed) return;
        api.createController(
          mount,
          { uri: track.uri, height: 80, width: '100%' },
          (player) => {
            if (disposed) return player.destroy();
            controller = player;
            player.addListener('ready', () => player.play());
            player.addListener('playback_update', ({ data }) => {
              if (
                !disposed &&
                !finished &&
                data.duration > 0 &&
                data.position >= data.duration - 250
              ) {
                finished = true;
                end.current();
              }
            });
          },
        );
      })
      .catch((e) => report(e.message));
    return () => {
      disposed = true;
      controller?.destroy();
    };
  }, [track.id]);
  return <div className="embed" ref={container} />;
}
