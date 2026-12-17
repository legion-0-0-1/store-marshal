// The website as a building: one coloured storey per topic, and a lift that serves them.
// Visitors wait on the floors. The lift runs itself until someone takes over by picking a floor.
import { h, svg, calm } from './dom.js';
import { FLOORS } from './engine/checks.js';

const r = (x, y, w, hh, c = '', extra = {}) => svg('rect', { x, y, width: w, height: hh, class: c, ...extra });
const scene = (...kids) => svg('svg', { class: 'scene', viewBox: '0 0 240 120', 'aria-hidden': 'true' }, ...kids);

// One small moving picture per floor, showing what is inspected there.
const SCENES = {
  loading: () => scene([0, 1, 2, 3].map((i) => svg('g', { class: 'frame', vars: { '--i': i } },
    r(4 + i * 60, 12, 50, 96, 'line'), i > 0 && r(11 + i * 60, 20, 36, 8, 'ink'), i > 1 && r(11 + i * 60, 34, 36, 34, 'ink'), i > 2 && [r(11 + i * 60, 74, 24, 6, 'ink'), r(11 + i * 60, 86, 36, 14, 'ink')]))),
  vitals: () => scene(svg('path', { class: 'line thick', d: 'M40 104A80 80 0 0 1 200 104' }),
    [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 6) * Math.PI; return svg('line', { class: 'line', x1: 120 - Math.cos(a) * 80, y1: 104 - Math.sin(a) * 80, x2: 120 - Math.cos(a) * 68, y2: 104 - Math.sin(a) * 68 }); }),
    svg('path', { class: 'ink swing', d: 'M60 104L120 98V110Z' }), svg('circle', { class: 'ink', cx: 120, cy: 104, r: 8 })),
  visitors: () => scene(svg('path', { class: 'line', d: 'M8 8V110H232' }), svg('path', { class: 'line thick plotline', pathLength: 1, d: 'M14 78L50 82 86 74 122 80 150 50 186 36 226 28' }), svg('circle', { class: 'ink', cx: 226, cy: 28, r: 8 })),
  weight: () => scene(svg('g', { class: 'tip' }, r(30, 56, 180, 5, 'ink'), [[44, 34], [80, 22], [104, 22]].map(([x, s]) => r(x, 56 - s, s, s, 'ink')), r(148, 4, 52, 52, 'line')), svg('path', { class: 'ink', d: 'M120 61L140 108H100Z' })),
  access: () => scene(svg('path', { class: 'ink', d: 'M6 110H234V58Z' }), svg('g', { class: 'climb' }, svg('circle', { class: 'line wheel', cx: 60, cy: 76, r: 15 }), svg('path', { class: 'line wheel', d: 'M50 40V64H70L80 84' }), svg('circle', { class: 'ink', cx: 50, cy: 27, r: 8 }))),
  search: () => scene(r(6, 8, 228, 28, 'line', { rx: 14 }), svg('circle', { class: 'line', cx: 24, cy: 21, r: 5 }), svg('line', { class: 'line', x1: 28, y1: 25, x2: 32, y2: 29 }), r(42, 18, 90, 8, 'ink type'), r(6, 54, 150, 10, 'ink'), r(6, 72, 210, 6, 'ink faint'), r(6, 84, 180, 6, 'ink faint'), r(6, 96, 120, 6, 'ink faint')),
  trust: () => scene([0, 1, 2, 3].map((i) => [r(6 + i * 60, 10, 48, 100, 'line'), i === 2 ? null : svg('path', { class: 'line thick tick', vars: { '--i': i }, d: `M${18 + i * 60} 60l8 9 16-20` }), i === 2 && svg('circle', { class: 'ink', cx: 46 + i * 60, cy: 62, r: 3 })])),
};

const OUTFITS = ['M9 23h22l3 30h-6l-2 34H14l-2-34H6z', 'M12 23h16l9 44H26l-1 20H15l-1-20H3z', 'M8 23h24l1 28h-5l-1 36H13l-1-36H7z'];
// The marshal wears a peaked cap and a star.
export const marshal = () => svg('svg', { class: 'marshal', viewBox: '0 -4 40 92', 'aria-hidden': 'true' }, svg('circle', { cx: 20, cy: 11, r: 8 }), svg('path', { d: OUTFITS[0] }), svg('path', { d: 'M9 5C9-3 31-3 31 5L29 9H11Z' }), svg('path', { class: 'peak', d: 'M10 8.500H35' }), svg('path', { class: 'star', d: 'M21.0 29.6L22.5 33.0L26.1 33.3L23.4 35.8L24.2 39.4L21.0 37.5L17.8 39.4L18.6 35.8L15.9 33.3L19.5 33.0Z' }));
export const sceneFor = (id) => SCENES[id]();

const person = (cls, outfit = 0, bag = false) => svg('svg', { class: cls, viewBox: '0 0 46 90', 'aria-hidden': 'true' }, svg('circle', { cx: 20, cy: 11, r: 8 }), svg('path', { d: OUTFITS[outfit] }), bag && svg('path', { class: 'bag', d: 'M30 56h14v17H30zM33 56v-5h8v5' }));

const RIDE = 560, PATIENCE = 9000, CROWD = 5;

// onscore({ served, left, playing }) hears about every visitor. signal stops everything.
export function building({ signal, onscore = () => {}, onpick = () => {} } = {}) {
  const cab = h('div', { class: 'cab' }, marshal(), h('i', {}), h('i', {}));
  const car = h('div', { class: 'car', 'aria-hidden': 'true' }, cab);
  const rows = new Map(), waiting = [], score = { served: 0, left: 0, playing: false };
  let here = null, busy = false, next = null, onScreen = true, sinceSpawn = 900, sinceRide = 0;

  const floors = [...FLOORS].reverse().map((f) => {
    const queue = h('span', { class: 'queue', 'aria-hidden': 'true' });
    const el = h('button', { type: 'button', class: `storey floor-${f.id}`, 'aria-label': `Send the lift to floor ${f.n}, ${f.name}`, onclick: () => play(f.id) },
      h('span', { class: 'storey-n', 'aria-hidden': 'true' }, String(f.n)), h('span', { class: 'storey-text' }, h('strong', {}, f.name), h('span', { class: 'storey-sub' }, f.measures)), h('span', { class: 'storey-art' }, SCENES[f.id]()), queue);
    rows.set(f.id, { el, queue });
    return el;
  });
  // The sign on the roof explains the game, then keeps score.
  const sign = h('p', { class: 'roof' }, 'Pick a floor to give them a lift');
  const tally = () => {
    if (!score.playing) return;
    sign.replaceChildren(h('span', {}, 'Served ', h('b', {}, String(score.served))), h('span', {}, 'Walked out ', h('b', {}, String(score.left))));
  };
  const el = h('div', { class: 'building', vars: { '--floors': FLOORS.length } }, sign, h('div', { class: 'shaft' }, car), h('div', { class: 'storeys' }, floors));

  // The score starts from zero the moment someone takes over from the automatic lift.
  function play(id) {
    if (!score.playing) { Object.assign(score, { playing: true, served: 0, left: 0 }); tally(); }
    onpick(id);
    go(id);
  }
  function board() {
    const mine = waiting.filter((w) => w.floor === here);
    for (const w of mine) {
      waiting.splice(waiting.indexOf(w), 1);
      w.el.classList.add('boarding');
      setTimeout(() => w.el.remove(), 420);
      score.served++;
    }
    if (mine.length) { cab.classList.remove('hop'); void cab.offsetWidth; cab.classList.add('hop'); tally(); onscore({ ...score }); }
  }
  // The lift finishes one trip before starting the next, like a real one.
  function go(id) {
    if (busy) { next = id; return; }
    if (id === here) return board();
    here = id;
    busy = true;
    sinceRide = 0;
    el.style.setProperty('--level', FLOORS.findIndex((f) => f.id === id));
    cab.classList.remove('open');
    for (const [key, row] of rows) row.el.classList.toggle('on', key === id);
    setTimeout(() => {
      busy = false;
      cab.classList.add('open');
      board();
      if (next && next !== here) { const n = next; next = null; go(n); } else next = null;
    }, calm() ? 0 : RIDE);
  }
  function arrive() {
    const free = FLOORS.filter((f) => f.id !== here && waiting.filter((w) => w.floor === f.id).length < 2);
    if (!free.length || waiting.length >= CROWD) return;
    const floor = free[Math.floor(Math.random() * free.length)].id;
    const who = h('span', { class: 'guest', vars: { '--wait': `${PATIENCE}ms` } }, person('', Math.floor(Math.random() * OUTFITS.length), Math.random() > 0.5), h('i', {}));
    rows.get(floor).queue.append(who);
    waiting.push({ floor, el: who, age: 0 });
  }
  function leave(w) {
    waiting.splice(waiting.indexOf(w), 1);
    w.el.classList.add('leaving-hall');
    setTimeout(() => w.el.remove(), 700);
    score.left++;
    tally();
    onscore({ ...score });
  }

  // One slow clock runs the whole scene, and it stops when nobody can see it.
  const TICK = 200;
  const clock = setInterval(() => {
    if (!onScreen || document.hidden) return;
    sinceSpawn += TICK;
    sinceRide += TICK;
    if (sinceSpawn > (score.playing ? 1300 : 2100)) { sinceSpawn = 0; arrive(); }
    for (const w of [...waiting]) if ((w.age += TICK) > PATIENCE) leave(w);
    if (!score.playing && !busy && sinceRide > 2500) {
      const longest = waiting.toSorted((a, b) => b.age - a.age)[0];
      go(longest?.floor ?? FLOORS[(FLOORS.findIndex((f) => f.id === here) + 1) % FLOORS.length].id);
    }
  }, TICK);
  const watch = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; el.classList.toggle('paused', !onScreen); });
  watch.observe(el);
  // Number keys send the lift too.
  document.addEventListener('keydown', (e) => {
    if (!onScreen || e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const f = FLOORS.find((x) => String(x.n) === e.key);
    if (f) play(f.id);
  }, { signal });
  signal?.addEventListener('abort', () => { clearInterval(clock); watch.disconnect(); });
  go(FLOORS[0].id);

  return {
    el, go, score,
    mark(id, text, state) {
      const { el: row } = rows.get(id);
      row.querySelector('.storey-sub').textContent = text;
      row.dataset.state = state;
    },
  };
}
