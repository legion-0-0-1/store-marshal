// "Feel the wait": a small made-up shop that really is as slow, as laggy or as jumpy as the slider says.
import { h, svg, calm } from './dom.js';
import { METRICS } from './engine/checks.js';
import { metricDial, moveDial, badge } from './dial.js';

const DEMOS = {
  lcp: { tab: 'Waiting', ask: 'How long until the main picture shows?', start: 4200, min: 400, max: 8000, step: 100, again: 'Load the shop again' },
  inp: { tab: 'Tapping', ask: 'How long until a tap does something?', start: 620, min: 20, max: 1500, step: 10, again: 'Empty the bag' },
  cls: { tab: 'Jumping', ask: 'How far does the page move while it loads?', start: 0.28, min: 0, max: 0.6, step: 0.01, again: 'Load the shop again' },
};
const SAY = {
  lcp: ['The picture is there before anyone gets bored.', 'Long enough to notice, and to wonder if it’s broken.', 'Plenty of time to go back and pick another shop.'],
  inp: ['Taps feel instant.', 'Taps feel a little late.', 'People tap again, or think the button is broken.'],
  cls: ['Everything stays where it should.', 'Things shift just as you reach for them.', 'You aim for one button and hit another.'],
};

const bagPicture = () => svg('svg', { viewBox: '0 0 200 190', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' },
  svg('rect', { width: 200, height: 190, fill: '#FF9EC6' }), svg('path', { d: 'M0 150H200V190H0Z', fill: '#F6D93B' }),
  svg('path', { d: 'M66 74C66 30 134 30 134 74', fill: 'none', stroke: '#22122B', 'stroke-width': 7 }),
  svg('path', { d: 'M44 72H156L168 162H32Z', fill: '#2A4BE8' }), svg('path', { d: 'M44 72H156L159 96H41Z', fill: '#22122B' }), svg('rect', { x: 90, y: 88, width: 20, height: 18, fill: '#F6D93B' }));

export function feelTheWait(signal) {
  let key = 'lcp', value = DEMOS.lcp.start, timers = [], count = 0, early = 0, dial;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const stopTimers = () => { timers.forEach(clearTimeout); timers = []; clearInterval(ticking); };
  let ticking = 0;
  signal?.addEventListener('abort', stopTimers);

  // The phone
  const bag = h('span', { class: 'shop-bag' }, 'Bag 0');
  const add = h('button', { type: 'button', class: 'shop-add' }, 'Add to bag');
  const wrap = h('button', { type: 'button', class: 'shop-wrap' }, 'Add gift wrap');
  const shop = h('div', { class: 'shop' }, h('div', { class: 'shop-top' }, h('strong', {}, 'Little Bag Shop'), bag),
    h('div', { class: 'shop-picture' }, bagPicture()), h('div', { class: 'shop-text' }, h('strong', {}, 'Blue day bag'), h('span', {}, '$64')), wrap, add);
  const says = h('p', { class: 'feel-says', role: 'status' });

  // The controls
  const tabs = h('div', { class: 'feel-tabs', role: 'group', 'aria-label': 'What to try' }, Object.entries(DEMOS).map(([id, d]) => h('button', { type: 'button', 'data-key': id, onclick: () => choose(id) }, d.tab, h('small', {}, METRICS[id].short))));
  const ask = h('h3', {}), dialBox = h('div', { class: 'feel-dial' }), output = h('output', {}), state = h('span', {}), about = h('p', { class: 'feel-about' });
  const range = h('input', { type: 'range', oninput: () => set(Number(range.value)), onchange: () => play() });
  const again = h('button', { type: 'button', class: 'button quiet', onclick: () => play() });

  function set(v) {
    value = v;
    const rating = moveDial(dial, key, v), text = METRICS[key].format(v);
    output.textContent = text;
    range.setAttribute('aria-valuetext', text);
    state.replaceChildren(badge(rating));
    about.textContent = SAY[key][['good', 'fair', 'poor'].indexOf(rating)];
  }
  function choose(id) {
    key = id;
    const d = DEMOS[id];
    for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.key === id));
    for (const [k, v] of Object.entries({ min: d.min, max: d.max, step: d.step })) range.setAttribute(k, v);
    range.setAttribute('aria-label', d.ask);
    range.value = d.start;
    ask.textContent = d.ask;
    again.textContent = d.again;
    dial = metricDial(id, d.start);
    dialBox.replaceChildren(dial);
    set(d.start);
    play();
  }

  // Puts the shop back to the start and runs the chosen problem in real time.
  function play() {
    stopTimers();
    count = early = 0;
    bag.textContent = 'Bag 0';
    shop.className = `shop try-${key}`;
    shop.style.setProperty('--jump', '0px');
    if (key === 'inp') { says.textContent = 'Tap “Add to bag”.'; return; }
    if (key === 'cls') {
      says.textContent = 'Quick, tap “Add to bag”.';
      later(shove, 1100);
      return;
    }
    const began = performance.now(), wait = value;
    shop.classList.add('no-text', 'no-picture');
    ticking = setInterval(() => { says.textContent = `Loading, ${((performance.now() - began) / 1000).toFixed(1)} s`; }, calm() ? 1000 : 100);
    later(() => shop.classList.remove('no-text'), Math.min(wait * 0.4, 1800));
    later(() => { clearInterval(ticking); shop.classList.remove('no-picture'); says.textContent = `Loaded after ${METRICS.lcp.format(wait)}. Would you have waited?`; }, wait);
  }
  let shoved = false;
  function shove() { shoved = true; shop.style.setProperty('--jump', `${Math.round(value * 190)}px`); }

  add.addEventListener('pointerenter', () => { if (key === 'cls' && !shoved) shove(); });
  add.addEventListener('click', () => {
    if (key === 'inp') {
      early++;
      if (early > 1) { says.textContent = `You tapped ${early} times. Nothing has happened yet.`; return; }
      later(() => { count++; bag.textContent = `Bag ${count}`; says.textContent = early > 1 ? `One bag added, after ${early} taps and ${METRICS.inp.format(value)}.` : `Added after ${METRICS.inp.format(value)}. Tap again.`; early = 0; }, value);
      return;
    }
    bag.textContent = `Bag ${++count}`;
    says.textContent = key === 'cls' ? 'You hit the right button. Try a bigger jump.' : 'Added to the bag.';
  });
  wrap.addEventListener('click', () => { says.textContent = 'You just bought gift wrap. The page moved under your finger.'; });
  again.addEventListener('click', () => { shoved = false; });
  range.addEventListener('change', () => { shoved = false; });
  tabs.addEventListener('click', () => { shoved = false; });

  const controls = h('div', { class: 'feel-controls' }, tabs, ask, h('div', { class: 'feel-read' }, dialBox, h('div', {}, output, state)), about, range, again);
  const phone = h('div', { class: 'feel-phone' }, h('div', { class: 'feel-case' }, shop), says);
  choose('lcp');
  stopTimers();
  // Starts the first time it can be seen, so nobody misses the wait.
  const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); play(); } }, { threshold: 0.45 });
  seen.observe(phone);
  signal?.addEventListener('abort', () => seen.disconnect());
  return { controls, phone };
}
