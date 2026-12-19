import React, { useRef, useEffect } from 'react';

/** Neon / Cyberpunk Bg Animation Canvas: Floating Particles & Lines */
export default function AnimatedBg() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let dpr = window.devicePixelRatio || 1;
    let width = window.innerWidth, height = window.innerHeight, running = true;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const palette = [
      '#18ede5','#ff40fd','#ffd803','#0fd0f9','#be13fa'
    ];
    function randomColor() { return palette[Math.floor(Math.random() * palette.length)]; }

    class Dot {
      constructor() {
        this.reset();
        this.color = randomColor();
        this.radius = 2.4 + Math.random() * 2;
      }
      reset() {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        this.vx = -0.6 + Math.random() * 1.2;
        this.vy = -0.4 + Math.random() * 1.1;
        this.alpha = 0.23 + Math.random() * 0.23;
      }
      move() {
        this.x += this.vx; this.y += this.vy;
        if(this.x < 0 || this.x > width || this.y < 0 || this.y > height) this.reset();
      }
      draw() {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.shadowColor = this.color;
        ctx.shadowBlur = 28;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, 2 * Math.PI);
        ctx.fill();
        ctx.restore();
      }
    }
    const dots = Array(72).fill().map(() => new Dot());

    function animate() {
      if (!running) return;
      ctx.clearRect(0, 0, width, height);
      dots.forEach(dot => {
        dot.move();
        dot.draw();
      });
      requestAnimationFrame(animate);
    }
    animate();
    return () => { running = false; };
  }, []);

  return (
    <canvas ref={canvasRef} className="animated-bg-canvas" style={{position:'fixed',top:0,left:0,zIndex:0,width:'100vw',height:'100vh', pointerEvents:'none'}}/>
  );
}
