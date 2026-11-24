<!doctype html>
<html lang="en" @if(!empty($allowControls)) class="allow-controls" @endif>
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
    />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <title>Live Stream</title>
    <script>
      (function () {
        var params = new URLSearchParams(window.location.search);
        if (params.get('rotate') === '1') {
          document.documentElement.classList.add('immersive-rotate');
        }
      })();
    </script>
    <style>
      html,
      body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: #000;
        overflow: hidden;
      }

      #player,
      #player iframe {
        background: #000;
      }

      #player-rotate-wrap {
        position: absolute;
        inset: 0;
        overflow: hidden;
      }

      html.immersive-rotate #player-rotate-wrap {
        position: fixed;
        top: 50%;
        left: 50%;
        overflow: hidden;
        transform: translate(-50%, -50%) rotate(90deg);
      }

      #player {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
      }

      #player iframe {
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        border: 0;
      }

      /* Live: block taps so React chrome above the underlay receives them. VOD: omit/remove. */
      #touch-shield {
        position: fixed;
        inset: 0;
        z-index: 10;
        background: transparent;
        touch-action: none;
        -webkit-user-select: none;
        user-select: none;
      }

      html.allow-controls #touch-shield {
        display: none !important;
        pointer-events: none !important;
      }
    </style>
  </head>
  <body>
    <div id="player-rotate-wrap">
      <div id="player"></div>
    </div>
    @if(empty($allowControls))
      <div id="touch-shield" aria-hidden="true"></div>
    @endif
    <script src="https://www.youtube.com/iframe_api"></script>
    <script>
      (function () {
        var rawSrc = @json($embedSrc);
        // YouTube `origin` MUST match the page that hosts the iframe (Error 153 otherwise).
        // This proxy is served from the API host, so always use location.origin — not the
        // Public Website URL (e.g. dev.tapeya.com vs dev-api.tapeya.com).
        var pageOrigin = window.location.origin;
        var urlParams = new URLSearchParams(window.location.search);
        var allowControls =
          @json(!empty($allowControls)) ||
          urlParams.get('controls') === '1';

        var videoId = null;
        try {
          var match = rawSrc.match(/\/embed\/([^?/]+)/);
          if (match) {
            videoId = match[1];
          }
        } catch (e) {}

        if (!videoId) {
          return;
        }

        var playerVars = {
          autoplay: 1,
          rel: 0,
          modestbranding: 1,
          controls: 0,
          disablekb: 1,
          playsinline: 1,
          fs: 0,
          iv_load_policy: 3,
          cc_load_policy: 0,
          enablejsapi: 1,
        };

        // Highlights / VOD — YouTube chrome + scrubbing.
        // Mute for Capacitor: parent Play tap is not a gesture inside this iframe,
        // so unmuted autoplay is blocked (second YouTube Play button).
        if (allowControls) {
          document.documentElement.classList.add('allow-controls');
          playerVars.controls = 1;
          playerVars.disablekb = 0;
          playerVars.fs = 1;
          playerVars.mute = 1;
          var shield = document.getElementById('touch-shield');
          if (shield && shield.parentNode) {
            shield.parentNode.removeChild(shield);
          }
        }

        if (pageOrigin) {
          playerVars.origin = pageOrigin;
        }

        // Live watch mutes the stream under a mid-roll break: `mute=1` on the nested src
        // (iOS native overlay reload) or a parent postMessage command (Android / web iframe).
        var hostMuted = false;
        try {
          hostMuted = new URL(rawSrc).searchParams.get('mute') === '1';
        } catch (e) {}
        if (hostMuted) {
          playerVars.mute = 1;
        }

        function applyHostMute() {
          if (!player) {
            return;
          }
          try {
            if (hostMuted && typeof player.mute === 'function') {
              player.mute();
            } else if (!hostMuted && typeof player.unMute === 'function') {
              player.unMute();
            }
          } catch (e) {}
        }

        window.addEventListener('message', function (event) {
          if (event.source !== window.parent) {
            return;
          }
          var data = event.data;
          if (typeof data === 'string') {
            try {
              data = JSON.parse(data);
            } catch (e) {
              return;
            }
          }
          if (!data || data.event !== 'command' || (data.func !== 'mute' && data.func !== 'unMute')) {
            return;
          }
          hostMuted = data.func === 'mute';
          applyHostMute();
        });

        var player = null;
        var playerInitStarted = false;
        var hostReadySent = false;
        var hostPlayingSent = false;
        var playRetryTimers = [];

        function readEmbedFlags() {
          return {
            coverMode: urlParams.get('cover') === '1',
            rotateMode: urlParams.get('rotate') === '1',
          };
        }

        /** Pixel-size the rotate wrap — 100vh/vw is unreliable inside iOS WKWebView. */
        function applyRotateLayout() {
          var flags = readEmbedFlags();
          var wrap = document.getElementById('player-rotate-wrap');
          if (!wrap) {
            return flags;
          }

          if (flags.rotateMode) {
            document.documentElement.classList.add('immersive-rotate');
            var w = window.innerWidth || document.documentElement.clientWidth;
            var h = window.innerHeight || document.documentElement.clientHeight;
            wrap.style.width = h + 'px';
            wrap.style.height = w + 'px';
          } else {
            document.documentElement.classList.remove('immersive-rotate');
            wrap.style.width = '';
            wrap.style.height = '';
          }

          return flags;
        }

        window.applyRotateLayout = applyRotateLayout;

        function layoutViewport() {
          var flags = readEmbedFlags();
          var iw = window.innerWidth || document.documentElement.clientWidth;
          var ih = window.innerHeight || document.documentElement.clientHeight;
          if (flags.rotateMode) {
            return { cw: ih, ch: iw };
          }
          return { cw: iw, ch: ih };
        }

        function fitPlayerCover() {
          var flags = readEmbedFlags();
          if (!flags.coverMode) {
            return;
          }

          var viewport = layoutViewport();
          var cw = viewport.cw;
          var ch = viewport.ch;
          if (cw <= 0 || ch <= 0) {
            return;
          }

          var scale = Math.max(cw / 16, ch / 9);
          var frameW = 16 * scale;
          var frameH = 9 * scale;
          var el = document.getElementById('player');
          var iframe = el && el.querySelector('iframe');

          if (iframe) {
            iframe.style.width = frameW + 'px';
            iframe.style.height = frameH + 'px';
          }

          if (player && typeof player.setSize === 'function') {
            try {
              player.setSize(Math.ceil(frameW), Math.ceil(frameH));
            } catch (e) {}
          }
        }

        window.fitPlayerCover = fitPlayerCover;

        /** Keep YT pixel size in sync with the iframe viewport (portrait / non-cover). */
        function fitPlayerToViewport() {
          var flags = readEmbedFlags();
          if (flags.coverMode) {
            fitPlayerCover();
            return;
          }

          var viewport = layoutViewport();
          var cw = viewport.cw;
          var ch = viewport.ch;
          if (cw <= 0 || ch <= 0) {
            return;
          }

          var el = document.getElementById('player');
          var iframe = el && el.querySelector('iframe');
          if (iframe) {
            iframe.style.width = cw + 'px';
            iframe.style.height = ch + 'px';
          }

          if (player && typeof player.setSize === 'function') {
            try {
              player.setSize(Math.ceil(cw), Math.ceil(ch));
            } catch (e) {}
          }
        }

        window.fitPlayerToViewport = fitPlayerToViewport;

        function clearPlayRetries() {
          for (var i = 0; i < playRetryTimers.length; i++) {
            window.clearTimeout(playRetryTimers[i]);
          }
          playRetryTimers = [];
        }

        function startPlayback() {
          if (!player || typeof player.playVideo !== 'function') {
            return;
          }

          // Do not call mute() here — playerVars.mute handles the initial mute.
          try {
            player.playVideo();
          } catch (e) {}
        }

        // iOS native host calls this after the WKWebView is unhidden. YouTube will not
        // enter PLAYING while the overlay webview is still hidden.
        window.tapeyaStartPlayback = startPlayback;

        function notifyHost(event) {
          if (event === 'ready' && hostReadySent) {
            return;
          }
          if (event === 'ready') {
            hostReadySent = true;
          }
          if (event === 'playing' && hostPlayingSent) {
            return;
          }
          if (event === 'playing') {
            hostPlayingSent = true;
          }

          try {
            if (
              window.webkit &&
              window.webkit.messageHandlers &&
              window.webkit.messageHandlers.tapeyaStream
            ) {
              window.webkit.messageHandlers.tapeyaStream.postMessage(event);
            }
          } catch (e) {}

          // Parent iframe (Android Capacitor / web proxy) — ready alone is not playback.
          var parentMessageType =
            event === 'ready'
              ? 'tapeya-youtube-ready'
              : event === 'playing'
                ? 'tapeya-youtube-playing'
                : event === 'error'
                  ? 'tapeya-youtube-error'
                  : null;
          if (parentMessageType) {
            try {
              if (window.parent && window.parent !== window) {
                window.parent.postMessage({ type: parentMessageType }, '*');
              }
            } catch (e) {}
          }
        }

        function notifyHostReady() {
          notifyHost('ready');
        }

        function initPlayer() {
          if (playerInitStarted) {
            return;
          }

          playerInitStarted = true;
          var flags = applyRotateLayout();
          var viewport = layoutViewport();

          player = new YT.Player('player', {
            videoId: videoId,
            host: 'https://www.youtube.com',
            width: viewport.cw,
            height: viewport.ch,
            playerVars: playerVars,
            events: {
              onReady: function () {
                applyRotateLayout();
                if (hostMuted) {
                  applyHostMute();
                }
                // Tell the native host first so it can unhide, then play.
                // iOS also re-invokes tapeyaStartPlayback after reveal (authoritative).
                notifyHostReady();
                startPlayback();
                playRetryTimers.push(window.setTimeout(startPlayback, 350));
                playRetryTimers.push(window.setTimeout(startPlayback, 1200));
                if (flags.coverMode) {
                  fitPlayerCover();
                  window.setTimeout(fitPlayerCover, 250);
                  window.setTimeout(fitPlayerCover, 1000);
                } else {
                  fitPlayerToViewport();
                  window.setTimeout(fitPlayerToViewport, 250);
                  window.setTimeout(fitPlayerToViewport, 1000);
                }
              },
              onStateChange: function (event) {
                if (event.data === YT.PlayerState.PLAYING) {
                  clearPlayRetries();
                  // Unmute once after muted autoplay — not on every PLAYING (pause/resume/buffer).
                  if (allowControls && player && !hostPlayingSent && !hostMuted) {
                    try {
                      if (typeof player.unMute === 'function') {
                        player.unMute();
                      }
                      if (typeof player.setVolume === 'function') {
                        player.setVolume(100);
                      }
                    } catch (e) {}
                  }
                  notifyHost('playing');
                }
              },
              onError: function () {
                notifyHost('error');
              },
            },
          });

          var onViewportChange = function () {
            applyRotateLayout();
            fitPlayerToViewport();
          };
          window.addEventListener('resize', onViewportChange);
          window.addEventListener('orientationchange', onViewportChange);
          if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', onViewportChange);
          }
        }

        applyRotateLayout();

        if (window.YT && window.YT.Player) {
          initPlayer();
        } else {
          window.onYouTubeIframeAPIReady = initPlayer;
        }
      })();
    </script>
  </body>
</html>
