import React, { useRef, useEffect } from 'react';

/**
 * Neon floating particles. Cheap by design: each glow is pre-rendered once to
 * a sprite (no per-frame shadowBlur), ~30 fps, fewer dots on small screens,
 * paused when the tab is hidden, static for prefers-reduced-motion.
 */
export default function AnimatedBg() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const palette = ['#18ede5', '#ff40fd', '#ffd803', '#0fd0f9', '#be13fa'];
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let width = 0, height = 0, raf = 0, last = 0, dots = [];

    const sprites = palette.map((color) => {
      const s = document.createElement('canvas');
      s.width = s.height = 48;
      const c = s.getContext('2d');
      const g = c.createRadialGradient(24, 24, 0, 24, 24, 24);
      g.addColorStop(0, color);
      g.addColorStop(0.18, color);
      g.addColorStop(0.45, color + '55');
      g.addColorStop(1, color + '00');
      c.fillStyle = g;
      c.fillRect(0, 0, 48, 48);
      return s;
    });

    const spawn = () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: -0.5 + Math.random(),
      vy: -0.35 + Math.random() * 0.9,
      a: 0.25 + Math.random() * 0.25,
      r: 14 + Math.random() * 10,
      s: sprites[Math.floor(Math.random() * sprites.length)]
    });

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(70, (width * height) / 22000));
      while (dots.length < target) dots.push(spawn());
      dots.length = target;
      draw();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      for (const d of dots) {
        ctx.globalAlpha = d.a;
        ctx.drawImage(d.s, d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
      }
      ctx.globalAlpha = 1;
    }

    function frame(t) {
      raf = requestAnimationFrame(frame);
      if (t - last < 33) return; // ~30 fps is plenty for a background
      const step = Math.min((t - last) / 16.7, 3);
      last = t;
      for (const d of dots) {
        d.x += d.vx * step;
        d.y += d.vy * step;
        if (d.x < -30 || d.x > width + 30 || d.y < -30 || d.y > height + 30) Object.assign(d, spawn());
      }
      draw();
    }

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduced) raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    if (!reduced) raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className="animated-bg-canvas" aria-hidden="true" />;
}
