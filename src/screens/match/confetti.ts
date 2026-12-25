import { h } from '../../ui/dom.ts';

const COLORS = ['--mustard', '--sage', '--coral', '--cream'];
const SECONDS = 2.8;

/** Small tiles tumble down once, for the winner. */
export function confetti(): HTMLCanvasElement {
  const canvas = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
  const between = (from: number, to: number) => from + Math.random() * (to - from);
  const style = getComputedStyle(document.documentElement);
  const colors = COLORS.map((name) => style.getPropertyValue(name));
  const pieces = Array.from({ length: Math.min(90, 34 + innerWidth / 22) }, () => ({
    x: Math.random(), delay: between(0, 0.5), speed: between(0.75, 1.25), sway: between(-26, 26), spin: between(-5, 5), size: between(9, 17),
    color: colors[Math.floor(Math.random() * colors.length)]!,
  }));
  const start = performance.now();
  const draw = (now: number) => {
    const time = (now - start) / 1000;
    if (time > SECONDS || !canvas.isConnected) return canvas.remove();
    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    const context = canvas.getContext('2d');
    if (!context) return canvas.remove();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const { x, delay, speed, sway, spin, size, color } of pieces) {
      const t = (time - delay) * speed;
      const y = -30 + 130 * t + 330 * t * t;
      if (t <= 0 || y > height + 30) continue;
      context.setTransform(scale, 0, 0, scale, (x * width + Math.sin(t * 3) * sway) * scale, y * scale);
      context.rotate(spin * t);
      // Turning over as it falls.
      context.scale(1, Math.max(0.15, Math.abs(Math.cos(t * spin * 1.4))));
      context.fillStyle = color;
      context.beginPath();
      context.roundRect(-size / 2, -size / 2, size, size, size * 0.23);
      context.fill();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return canvas;
}
