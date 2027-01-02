import { USUAL_LENGTH, type WordLength } from '../games/game.ts';
import type { Choice } from '../text.ts';
import { svg } from './dom.ts';
import { isStill } from './motion.ts';

/**
 * A small drawing of each game, in the thick strokes of the app's icon.
 *
 * `draw` takes a time from 0 to 1 and shows one moment of a short movement that explains how the
 * game works. At 1, everything is at rest.
 */
export class Art {
  readonly el: SVGSVGElement;
  private readonly draw: (time: number) => void;
  private frame = 0;

  /** `letters` is how long the hidden word is in Crack. */
  constructor(choice: Choice, letters: WordLength = USUAL_LENGTH) {
    const isWholeFace = choice === 'brawl' || choice === 'duel';
    this.el = svg('svg', {
      class: isWholeFace ? 'art whole' : 'art',
      viewBox: isWholeFace ? '0 0 100 100' : '0 0 179 118',
      preserveAspectRatio: isWholeFace ? 'none' : 'xMaxYMin meet',
      'aria-hidden': 'true',
    });
    this.draw = DRAWINGS[choice](this.el, letters);
    this.draw(1);
  }

  /** Plays the movement once. */
  play(): void {
    if (isStill() || this.frame) return;
    const start = performance.now();
    const step = (now: number) => {
      const time = Math.min(Math.max((now - start) / 1000, 0), 1);
      this.draw(time);
      this.frame = time < 1 && this.el.isConnected ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }
}

type Drawing = (into: SVGSVGElement, letters: WordLength) => (time: number) => void;

const ease = (time: number): number => time * time * (3 - 2 * time);
const clamp = (value: number): number => Math.min(Math.max(value, 0), 1);
const points = (...pairs: [number, number][]): string => pairs.map((pair) => pair.join()).join(' ');

/** How far along one part is, when parts follow each other. */
function part(time: number, index: number, count: number): number {
  const length = 1 / (1 + (count - 1) / 2);
  return clamp((time - (index * length) / 2) / length);
}

/** A line that draws itself. */
function line(into: SVGElement, d: string, name = 'stroke'): (time: number) => void {
  const path = svg('path', { d, class: name, pathLength: 1, 'stroke-dasharray': '1 2' });
  into.append(path);
  return (time) => path.setAttribute('stroke-dashoffset', String(1 - Math.max(0.001, time)));
}

const DRAWINGS: Record<Choice, Drawing> = {
  /** The icon's two strokes, dividing three colours. */
  brawl(into) {
    const left = svg('polygon', { class: 'mustard' }), right = svg('polygon', { class: 'coral' }), strokes = svg('polyline', { class: 'stroke fixed' });
    into.append(left, right, strokes);
    return (time) => {
      const t = ease(time);
      const from: [number, number] = [50 - 33 * t, -10], to: [number, number] = [72 + 17 * t, -10], foot: [number, number] = [70, 112];
      left.setAttribute('points', points([-20, -10], from, foot, [-20, 112]));
      right.setAttribute('points', points([130, -10], to, foot, [130, 112]));
      strokes.setAttribute('points', points(from, foot, to));
    };
  },

  /** Two colours push against each other. */
  duel(into) {
    const right = svg('polygon', { class: 'sage' }), stroke = svg('line', { class: 'stroke fixed', y1: -10, y2: 112 });
    const both = svg('g', {}, right, stroke);
    into.append(both);
    return (time) => {
      const push = Math.sin(time * Math.PI * 2) * 5 * (1 - time);
      const top = 65 + push, foot = 42 + push;
      right.setAttribute('points', points([top, -10], [foot, 112], [240, 112], [240, -10]));
      stroke.setAttribute('x1', String(top));
      stroke.setAttribute('x2', String(foot));
    };
  },

  /** A square for every letter turns over. Two are right, and one is out of place. */
  crack(into, letters) {
    const squares = Array.from({ length: letters }, () => svg('rect', { x: -8, y: -8, width: 16, height: 16, rx: 4, class: 'square' }));
    into.append(...squares);
    return (time) => squares.forEach((square, index) => {
      const t = part(time, index, letters);
      const tilt = index === 3 ? -14 * ease(t) : 0;
      square.setAttribute('transform', `translate(${158 - (letters - 1 - index) * 21} 31) rotate(${tilt}) scale(1 ${Math.max(0.04, Math.abs(Math.cos(Math.PI * t)))})`);
      square.classList.toggle('filled', t > 0.5 && (index === 0 || index === 2));
    });
  },

  /** Letters leave their places. */
  scramble(into) {
    const letters = ([['W', 119, 24, -14], ['O', 141, 43, 12], ['R', 101, 45, 8], ['D', 160, 22, 18]] as const)
      .map(([letter, x, y, angle], home) => ({ el: svg('text', { class: 'letter', dy: '0.35em' }, letter), x, y, angle, home: 92 + home * 22 }));
    into.append(...letters.map(({ el }) => el));
    return (time) => {
      const t = ease(time);
      for (const { el, x, y, angle, home } of letters) {
        el.setAttribute('transform', `translate(${home + (x - home) * t} ${33 + (y - 33) * t}) rotate(${angle * t})`);
      }
    };
  },

  /** A finger finds a word. */
  grid(into) {
    for (let dot = 0; dot < 12; dot++) into.append(svg('circle', { class: 'dot', cx: 104 + (dot % 4) * 20, cy: 22 + Math.floor(dot / 4) * 20, r: 4 }));
    const draw = line(into, 'M104 62 124 42 144 42 164 22', 'stroke mustard');
    return (time) => draw(ease(time));
  },

  ladder: (into) => line(into, 'M109 67h17v-16h17v-16h17v-16'),

  /** The spark runs along the fuse. */
  fuse(into) {
    const d = 'M84 68C102 68 94 34 114 36C134 38 126 56 144 44';
    const draw = line(into, d);
    const path = into.lastElementChild as SVGPathElement;
    const rays = [-95, -45, 5].map((angle) => svg('path', { class: 'ray', transform: `rotate(${angle})` }));
    const spark = svg('g', {}, svg('circle', { class: 'mustard', r: 9 }), ...rays);
    into.append(spark);
    return (time) => {
      const t = Math.max(0.02, ease(time));
      draw(t);
      const { x, y } = pointAlong(path, t);
      spark.setAttribute('transform', `translate(${x} ${y})`);
      const reach = 19 + 3 * Math.sin(time * Math.PI * 7);
      for (const ray of rays) ray.setAttribute('d', `M14 0H${reach}`);
    };
  },

  blitz(into) {
    const bolt = svg('path', { class: 'ink', d: 'M6-35-22 3H-2L-14 36 23-9H2Z' });
    into.append(bolt);
    return (time) => {
      const jolt = Math.sin(time * Math.PI * 3) * (1 - time);
      bolt.setAttribute('transform', `translate(144 43) scale(${1 + jolt * 0.16}) rotate(${jolt * 10})`);
    };
  },

  /** Four birds from all over find each other. */
  flock(into) {
    const birds = ([[140, 21, 162, 74, 24], [106, 31, 72, 6, -20], [153, 49, 180, 20, -16], [119, 59, 90, 88, 18]] as const)
      .map(([x, y, fromX, fromY, lean]) => ({ el: svg('path', { class: 'stroke' }), x, y, fromX, fromY, lean }));
    into.append(...birds.map(({ el }) => el));
    return (time) => birds.forEach(({ el, x, y, fromX, fromY, lean }, index) => {
      const away = 1 - ease(part(time, index, 4));
      // The wings go up and down on the way.
      const tip = -2 + 9 * Math.sin(time * Math.PI * 6 + index) * (1 - time);
      el.setAttribute('d', `M-14 ${tip}C-10 -9 -3 -8 0 2C3 -8 10 -9 14 ${tip}`);
      el.setAttribute('transform', `translate(${x + (fromX - x) * away} ${y + (fromY - y) * away}) rotate(${lean * away})`);
    });
  },
};

/** Works before the drawing is on the page, too, where browsers can't measure a path. */
function pointAlong(path: SVGPathElement, time: number): { x: number; y: number } {
  const length = path.getTotalLength();
  return length > 0 ? path.getPointAtLength(length * time) : { x: 144, y: 44 };
}
