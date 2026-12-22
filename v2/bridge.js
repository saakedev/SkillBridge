'use strict';

// The plan drawn as a viaduct: one arch per skill. An arch stands when its
// milestone is done, is shaded when public work already hints at the skill, fills
// up as steps are ticked and stays a dashed outline while nothing is there yet.
window.SkillBridgeBridge = (() => {
  const { make } = window.SkillBridgeDom;
  const svgNamespace = 'http://www.w3.org/2000/svg';
  // The whole masonry of one span, and only the lines that suggest it.
  const solid = 'M0 6H100V64H93C93 37 75 20 50 20S7 37 7 64H0Z';
  const lines = 'M0 6H100M7 64C7 37 25 20 50 20S93 37 93 64';
  const stateText = { built: 'Built', evidence: 'Seen in public work', gap: 'Not started' };

  function svg(tag, attributes) {
    const node = document.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  function drawing(progress) {
    const picture = svg('svg', { viewBox: '0 0 100 64', preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'bridge-arch' });
    picture.append(svg('path', { d: solid, class: 'bridge-ghost' }),
      svg('path', { d: lines, class: 'bridge-outline', 'vector-effect': 'non-scaling-stroke' }));
    const fill = svg('path', { d: solid, class: 'bridge-fill' });
    fill.style.clipPath = 'inset(0 ' + (100 - Math.round(progress * 100)) + '% 0 0)';
    picture.append(fill);
    return picture;
  }

  // spans: [{ key, label, state: 'built'|'evidence'|'gap', progress: 0..1, next: bool, detail }]
  // onSelect(key) makes every arch a button; without it the bridge is a picture with a text list.
  function render(container, spans, { label = 'Plan progress', onSelect } = {}) {
    const list = make('ol', { className: 'bridge', 'aria-label': label });
    list.style.setProperty('--spans', spans.length);
    spans.forEach((span, index) => {
      const progress = span.state === 'built' ? 1 : Math.min(1, Math.max(0, span.progress || 0));
      const detail = span.detail ?? (progress > 0 && progress < 1 ? Math.round(progress * 100) + '% of steps done' : stateText[span.state]);
      const body = [
        drawing(progress),
        make('span', 'bridge-label', span.label),
        make('span', 'bridge-detail', (span.next ? 'Next. ' : '') + detail),
      ];
      const item = make('li', { className: 'bridge-span', dataset: { state: span.state } });
      if (span.next) item.dataset.next = '';
      item.style.setProperty('--index', index);
      if (onSelect) {
        const control = make('button', { type: 'button', className: 'bridge-control' }, ...body);
        control.addEventListener('click', () => onSelect(span.key));
        item.append(control);
      } else item.append(make('div', 'bridge-control', ...body));
      list.append(item);
    });
    container.replaceChildren(list);
  }

  return { render };
})();
