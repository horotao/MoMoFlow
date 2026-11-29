import { useEffect, type RefObject } from 'react';

export function BackgroundRemovalScan({ canvasRef, finishing }: {
  canvasRef: RefObject<HTMLCanvasElement>;
  finishing: boolean;
}) {
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const fill = getComputedStyle(canvas).color;
    let width = 0;
    let height = 0;
    let visible = false;
    let frame = 0;
    let lastDraw = -Infinity;
    const started = performance.now();

    function draw(now: number) {
      if (!ctx || !canvas) return;
      const t = motion.matches ? 0 : (now - started) / 1000;
      ctx.clearRect(0, 0, width, height);
      // Keep the grid and backing bitmap bounded even for panoramic imports.
      const pitch = Math.max(14, Math.sqrt(width * height / 2200));
      const fieldScale = pitch * 9;
      for (let y = pitch / 2; y < height; y += pitch) {
        for (let x = pitch / 2; x < width; x += pitch) {
          const u = (x - width / 2) / fieldScale;
          const v = (y - height / 2) / fieldScale;
          const wave = (Math.sin(2.6 * u + .9 * t) + Math.sin(3.1 * v - 1.1 * t)
            + Math.sin(2.2 * (u + v) + .7 * t) + Math.sin(4.4 * Math.hypot(u, v) - 1.5 * t)) / 4;
          const level = Math.max(0, Math.min(1, .5 + wave * .9));
          const intensity = level * level * (3 - 2 * level);
          ctx.beginPath();
          ctx.arc(x, y, .65 + 2.05 * intensity, 0, Math.PI * 2);
          ctx.globalAlpha = .12 + .76 * intensity;
          ctx.fill();
        }
      }
    }

    function tick(now: number) {
      if (now - lastDraw >= 1000 / 30 - 1) {
        draw(now);
        lastDraw = now;
      }
      frame = requestAnimationFrame(tick);
    }

    function sync() {
      cancelAnimationFrame(frame);
      if (!visible || document.hidden || !width || !height) return;
      draw(performance.now());
      lastDraw = performance.now();
      if (!motion.matches) frame = requestAnimationFrame(tick);
    }

    const resize = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      const scale = Math.min(devicePixelRatio, 2, 2048 / Math.max(1, width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      ctx.setTransform(canvas.width / (width || 1), 0, 0, canvas.height / (height || 1), 0, 0);
      ctx.fillStyle = fill;
      sync();
    });
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    resize.observe(canvas);
    intersection.observe(canvas);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [canvasRef]);

  return <canvas ref={canvasRef} className="image-node-background-removal-scan" aria-hidden="true"
    data-finishing={finishing || undefined} />;
}
