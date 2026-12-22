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

  const progressOf = span => span.state === 'built' ? 1 : Math.min(1, Math.max(0, span.progress || 0));

  // Updating a drawing in place lets the masonry grow instead of jumping.
  function paint(picture, span) {
    picture.dataset.state = span.state;
    picture.toggleAttribute('data-next', Boolean(span.next));
    picture.querySelector('.bridge-fill').style.clipPath = 'inset(-1px ' + (100 - Math.round(progressOf(span) * 100)) + '% -1px 0)';
    return picture;
  }

  // One arch on its own, used as the mark of a milestone in the list.
  function arch(span) {
    const picture = svg('svg', { viewBox: '0 0 100 64', preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'bridge-arch' });
    picture.append(svg('path', { d: solid, class: 'bridge-ghost' }),
      svg('path', { d: lines, class: 'bridge-outline', 'vector-effect': 'non-scaling-stroke' }),
      svg('path', { d: solid, class: 'bridge-fill' }));
    return paint(picture, span);
  }

  function detailOf(span) {
    const progress = progressOf(span);
    if (span.detail !== undefined) return span.detail;
    const text = progress > 0 && progress < 1 ? Math.round(progress * 100) + '% of steps done' : stateText[span.state];
    if (!span.next) return text;
    return text === stateText.gap ? 'Next' : 'Next. ' + text;
  }

  function createSpan(span, onSelect) {
    const body = [arch(span), make('span', 'bridge-label', span.label), make('span', 'bridge-detail')];
    const item = make('li', { className: 'bridge-span', dataset: { key: span.key } });
    if (onSelect) {
      const control = make('button', { type: 'button', className: 'bridge-control' }, ...body);
      control.addEventListener('click', () => onSelect(span.key));
      item.append(control);
    } else item.append(make('div', 'bridge-control', ...body));
    return item;
  }

  // spans: [{ key, label, state: 'built'|'evidence'|'gap', progress: 0..1, next: bool, detail }]
  // onSelect(key) makes every arch a button; without it the bridge is a picture with a text list.
  function render(container, spans, { label = 'Plan progress', onSelect } = {}) {
    let list = container.querySelector(':scope > .bridge');
    const keys = spans.map(span => span.key).join();
    if (list?.dataset.keys !== keys) {
      list = make('ol', { className: 'bridge', dataset: { keys } }, spans.map(span => createSpan(span, onSelect)));
      list.style.setProperty('--spans', spans.length);
      // Narrow screens put more than six arches on two rows.
      list.style.setProperty('--columns', spans.length > 6 ? Math.ceil(spans.length / 2) : spans.length);
      list.toggleAttribute('data-dense', spans.length > 7);
      container.replaceChildren(list);
    }
    list.setAttribute('aria-label', label);
    spans.forEach((span, index) => {
      const item = list.children[index];
      item.dataset.state = span.state;
      item.toggleAttribute('data-next', Boolean(span.next));
      paint(item.querySelector('.bridge-arch'), span);
      item.querySelector('.bridge-detail').textContent = detailOf(span);
    });
  }

  return { render, arch, paint };
})();
