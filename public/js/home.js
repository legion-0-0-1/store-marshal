import { building, sceneFor, marshal } from './building.js';
import { h } from './dom.js';
import { feelTheWait } from './feel.js';
import { trendPicker } from './trend.js';
import { readHistory } from './engine/audit.js';
import { sampleHistory } from './sample.js';
import { ad } from './ads.js';

export function mount(view, { signal }) {
  const $ = (id) => view.querySelector(`#${id}`);
  const house = building({ signal });
  house.el.classList.add('rising');
  $('building').append(house.el);

  const feel = feelTheWait(signal);
  $('feel-controls').append(feel.controls);
  $('feel-phone').append(feel.phone);

  // The line draws itself when it scrolls into view.
  const history = readHistory(sampleHistory());
  const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); $('trend').replaceChildren(trendPicker(history.phone, ['lcp', 'inp', 'cls'])); } }, { rootMargin: '0px 0px -20% 0px' });
  seen.observe($('trend'));
  signal.addEventListener('abort', () => seen.disconnect());

  const lift = h('div', { class: 'cab' }, marshal(), h('i', {}), h('i', {}));
  $('hire-lift').append(lift);
  const arrived = new IntersectionObserver(([e]) => lift.classList.toggle('open', e.isIntersecting), { threshold: 0.6 });
  arrived.observe(lift);
  signal.addEventListener('abort', () => arrived.disconnect());

  for (const leaf of view.querySelectorAll('.leaf')) leaf.querySelector('.leaf-n').after(sceneFor(leaf.dataset.floor));
  $('ad').append(ad('home') ?? '');
}
