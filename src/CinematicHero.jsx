import React, { useEffect, useMemo, useRef, useState } from 'react';

// small stroke icons for the player controls (no emoji)
const Icon = ({ d, fill }) => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
const PLAY = <Icon d="M4.5 3l8 5-8 5z" fill />;
const PAUSE = <Icon d="M5 3v10M11 3v10" />;
const MUTED = <Icon d="M2.5 6h2.5l3.5-3v10L5 10H2.5zM11 6l3.5 4M14.5 6L11 10" />;
const SOUND = <Icon d="M2.5 6h2.5l3.5-3v10L5 10H2.5zM11 5.5c1 1.3 1 3.7 0 5M12.8 3.8c2 2.3 2 6.1 0 8.4" />;

// Game page header that "plays" the game:
//  1. a Steam trailer, muted and looping, as soon as the page opens (like a store page);
//  2. otherwise a slow cross-fading slideshow of artwork and screenshots (Ken Burns);
//  3. a static picture when the user asked for reduced motion or is saving data.
// "Watch with sound" opens the best YouTube trailer in place.

const RANK = [/launch/i, /release/i, /gameplay/i, /official.*trailer|^trailer/i, /trailer/i];
const AVOID = /teaser|announce|tease|interview|dev ?diary|behind/i;
function bestOf(list, label) {
  const scored = list.map((v, i) => {
    const name = v[label] || '';
    const r = RANK.findIndex((re) => re.test(name));
    return { v, s: (r === -1 ? RANK.length : r) + (AVOID.test(name) ? 10 : 0) + i / 100 };
  });
  return scored.sort((a, b) => a.s - b.s)[0]?.v || null;
}

const lowData = () => {
  const c = typeof navigator !== 'undefined' ? navigator.connection : null;
  return !!(c && (c.saveData || /(^|-)2g|3g/.test(c.effectiveType || '')));
};
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const isHls = (src) => /\.m3u8(\?|$)/.test(src);

function TrailerVideo({ trailer, poster, onFail, muted, paused, onReady }) {
  const ref = useRef(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let hls = null;
    let cancelled = false;
    const src = trailer.hls || trailer.url;
    const skipIntro = () => {
      // trailers open with rating cards and logos: start a few seconds in
      if (video.duration > 40) video.currentTime = Math.min(8, video.duration * 0.1);
    };
    video.addEventListener('loadedmetadata', skipIntro, { once: true });
    const native = () => (video.canPlayType('application/vnd.apple.mpegurl') ? (video.src = src) : onFail());
    if (!isHls(src)) {
      video.src = src; // mp4/webm
    } else {
      // hls.js picks the rendition that fits the player (360p on a phone instead of 1080p at 5.8 Mbps);
      // native HLS (iPhone) is the fallback
      import('hls.js')
        .then(({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) return native();
          hls = new Hls({ maxBufferLength: 12, maxMaxBufferLength: 20 });
          hls.on(Hls.Events.ERROR, (_, data) => data.fatal && onFail());
          // cap the quality to the size of the header box (levels are sorted by bitrate)
          hls.on(Hls.Events.MANIFEST_PARSED, (_, { levels }) => {
            const box = video.parentElement?.getBoundingClientRect();
            const need = (box?.height || 360) * Math.min(window.devicePixelRatio || 1, 2);
            let cap = levels.findIndex((l) => l.height >= need);
            if (cap === -1) cap = levels.length - 1;
            hls.autoLevelCapping = cap;
            hls.startLevel = Math.min(cap, 1);
          });
          hls.loadSource(src);
          hls.attachMedia(video);
        })
        .catch(() => !cancelled && native());
    }
    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', skipIntro);
      hls?.destroy();
      video.removeAttribute('src');
      video.load();
    };
  }, [trailer, onFail]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = muted;
    if (paused) v.pause();
    else v.play().catch(() => null); // autoplay may need the muted flag first; it is muted by default
  }, [muted, paused]);

  return (
    <video
      ref={ref}
      className="hero-media hero-video"
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      onPlaying={onReady}
      onError={onFail}
      aria-label={trailer.name || 'Trailer'}
    />
  );
}

function Slideshow({ slides, paused }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (paused || slides.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % slides.length), 5500);
    return () => clearInterval(t);
  }, [paused, slides.length]);
  // the current picture and the next one (preloading it) are in the DOM, the rest are not
  return slides.map((src, n) =>
    n === i || n === (i + 1) % slides.length ? (
      <img key={src} src={src} alt="" className={`hero-media hero-slide ${n === i ? 'is-on' : ''} kb-${n % 3}`} decoding="async" />
    ) : null
  );
}

export default function CinematicHero({ entry, game }) {
  const videos = game?.videos || [];
  const trailer = useMemo(() => bestOf(videos.filter((v) => v.type === 'steam' && (v.hls || v.url)), 'name'), [videos]);
  const youtube = useMemo(() => bestOf(videos.filter((v) => v.type === 'youtube'), 'name'), [videos]);
  const poster = game?.images?.background || entry?.images?.background || entry?.image;
  const slides = useMemo(() => {
    const list = [poster, ...(game?.images?.artworks || []), ...(game?.images?.screenshots || [])].filter(Boolean);
    return [...new Set(list)].slice(0, 6);
  }, [poster, game]);

  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const [withSound, setWithSound] = useState(false);
  const [asked, setAsked] = useState(false); // user pressed play despite reduced motion / data saving
  const box = useRef(null);
  const calm = useMemo(() => reducedMotion() || lowData(), []);

  useEffect(() => {
    setFailed(false);
    setReady(false);
    setMuted(true);
    setPaused(calm);
    setWithSound(false);
    setAsked(false);
  }, [game?.id, calm]);

  // stop playing (and downloading) when scrolled out of view or the tab is hidden
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  if (!poster) return null;
  const mode = withSound && youtube ? 'youtube' : trailer && !failed && (!calm || asked) ? 'video' : slides.length > 1 && !calm ? 'slides' : 'still';
  const stopped = paused || !visible;

  return (
    <figure className={`modal-hero cinematic mode-${mode} ${ready ? 'is-ready' : ''}`} ref={box}>
      <img src={poster} alt="" className="hero-media hero-poster" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
      {mode === 'video' && (
        <TrailerVideo trailer={trailer} poster={poster} muted={muted} paused={stopped} onFail={() => setFailed(true)} onReady={() => setReady(true)} />
      )}
      {mode === 'slides' && <Slideshow slides={slides} paused={stopped} />}
      {mode === 'youtube' && (
        <iframe
          className="hero-media hero-yt"
          src={`https://www.youtube-nocookie.com/embed/${youtube.id}?autoplay=1&rel=0&playsinline=1`}
          title={youtube.name || 'Trailer'}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      )}
      {mode !== 'youtube' && <div className="hero-shade" aria-hidden="true" />}
      {mode === 'video' && !ready && !stopped && <span className="spinner hero-spinner" aria-label="Loading trailer" />}

      <figcaption className="hero-controls">
        {mode === 'video' && (
          <>
            <span className="hero-label">{trailer.name || 'Trailer'} · muted preview</span>
            <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'}>{paused ? PLAY : PAUSE}</button>
            <button type="button" onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'}>{muted ? MUTED : SOUND}</button>
          </>
        )}
        {mode === 'slides' && (
          <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play slideshow' : 'Pause slideshow'}>{paused ? PLAY : PAUSE}</button>
        )}
        {mode === 'still' && trailer && !failed && (
          <button type="button" className="hero-cta" onClick={() => { setAsked(true); setPaused(false); }}>{PLAY} Play trailer</button>
        )}
        {youtube && mode !== 'youtube' && (
          <>
            <button type="button" className="hero-cta" onClick={() => setWithSound(true)} aria-describedby="yt-note-hero">{PLAY} Watch trailer with sound</button>
            <span id="yt-note-hero" className="hero-yt-note">Plays from YouTube (Google), which may store data on your device · <a href="#/privacy">Privacy</a></span>
          </>
        )}
        {mode === 'youtube' && (
          <button type="button" onClick={() => setWithSound(false)} aria-label="Close trailer">✕ Close trailer</button>
        )}
      </figcaption>
    </figure>
  );
}
