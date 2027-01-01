// keep-sound.js (v1.42.0) - keeps the beeps going with the phone locked or another tab or app in front. Cameron, Dec 31
// 2026: "sound doesnt seem to he working when im on a different tab or locked my screen - fix".
//
// Why they stopped: a page nobody sees only keeps its clock and its sound while it is making sound. Chrome slows a
// quiet page's timers and then freezes it, and since Android 17 the phone mutes any app that is not on screen unless it
// is running a media player. So from Start to the end of a workout two things play, both far too quiet to hear:
//   the hum   a 40 Hz tone at -60 dB on the beeps' own AudioContext. Chrome counts the page as playing, so its timers
//             stay on time and the speaker stays open. It mixes with music from other apps.
//   the clip  the same tone as a looping media element (settings cues.background). Chrome shows the workout as a media
//             player, which is what lets it be heard with the screen off. Android gives one player at a time the
//             sound, so starting it pauses a music app; music started after that pauses the clip, and it stays paused
//             (the workout never fights the music for the speaker).

const HUM_HZ = 40;
const HUM_LEVEL = 0.001 * Math.SQRT2;   // -60 dB RMS: Chrome calls a page silent under -72 dB
const CLIP_SECONDS = 10;                // a clip under 5 s is not a media player to Chrome
const RATE = 8000;
let current = null;   // the one whose name is on the lock screen

/** The clip as a WAV file: whole waves only, so it loops without a click. */
export function quietWav() {
  const n = RATE * CLIP_SECONDS;
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); word(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  word(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(32767 * HUM_LEVEL * Math.sin(2 * Math.PI * HUM_HZ * i / RATE)), true);
  return v.buffer;
}

/**
 * ctx: the AudioContext the beeps play on (or null). clip: also play as a media player (cues.background).
 * title: what the lock screen calls it. onPause / onPlay: its pause and play buttons (and a headset's).
 */
export function keepSound({ ctx, clip = true, title = '', onPause, onPlay } = {}) {
  let hum = null, audio = null, url = null, on = false, ended = false, ours = false;
  const ms = typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
  const handle = (name, fn) => { try { ms.setActionHandler(name, fn); } catch (e) { /* not on this browser */ } };
  const wake = () => { if (on && ctx && ctx.state !== 'running' && ctx.state !== 'closed') { try { const p = ctx.resume(); if (p) p.catch(() => {}); } catch (e) { /* ignore */ } } };
  if (ctx && ctx.addEventListener) ctx.addEventListener('statechange', wake);

  function startHum() {
    if (hum || !ctx) return;
    try {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = HUM_HZ; g.gain.value = HUM_LEVEL;
      o.connect(g); g.connect(ctx.destination); o.start();
      hum = o;
    } catch (e) { hum = null; }
  }
  function stopHum() { if (hum) { try { hum.stop(); hum.disconnect(); } catch (e) { /* ignore */ } hum = null; } }

  function startClip() {
    if (!clip || typeof Audio === 'undefined') return;
    try {
      if (!audio) {
        url = URL.createObjectURL(new Blob([quietWav()], { type: 'audio/wav' }));
        audio = new Audio(url); audio.loop = true;
        if (ms) {
          if (typeof MediaMetadata !== 'undefined') ms.metadata = new MediaMetadata({ title, artist: 'Cam\'s Training Tracker', artwork: [{ src: new URL('icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }] });
          handle('pause', () => { if (onPause) onPause(); });
          handle('play', () => { if (onPlay) onPlay(); });
        }
      }
      ours = false;
      const p = audio.play(); if (p) p.catch(() => {});
      if (ms) ms.playbackState = 'playing';
    } catch (e) { audio = null; }
  }

  const api = {
    /** Start, or go on after pause(). */
    play() { if (ended || on) return; on = true; current = api; startHum(); startClip(); wake(); },
    /** The workout is paused: nothing has to sound, so the phone may sleep and music may play. */
    pause() { if (!on) return; on = false; stopHum(); if (audio) { ours = true; audio.pause(); if (ms) ms.playbackState = 'paused'; } },
    /** True while the clip is playing: the beeps are heard whatever is on screen. */
    heard() { return !!(on && audio && !audio.paused); },
    /** True when another app took the sound while the workout ran. */
    lost() { return !!(on && audio && audio.paused && !ours); },
    /** The workout is over. lingerMs lets a last tune finish first. */
    stop(lingerMs = 0) {
      if (ended) return;
      ended = true;
      const end = () => {
        on = false; stopHum();
        if (ctx && ctx.removeEventListener) ctx.removeEventListener('statechange', wake);
        if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; URL.revokeObjectURL(url); }
        // a workout started in the meantime has its own player on the lock screen by now
        if (clip && ms && current === api) { ms.metadata = null; ms.playbackState = 'none'; handle('pause', null); handle('play', null); }
      };
      if (lingerMs > 0) setTimeout(end, lingerMs); else end();
    }
  };
  return api;
}
