'use strict';

// The prep packet: what to take along, on screen, on paper and as a text file.
(() => {
  const { byId, make, icon, button, download } = window.SkillBridgeDom;
  const interview = window.SkillBridgeInterview;
  const store = window.SkillBridgeInterviewStore;
  const bank = window.SkillBridgeBank;
  const { toast, announce } = window.SkillBridgeShell;
  const ui = Object.fromEntries(['packet', 'packet-title', 'packet-summary', 'packet-body', 'packet-side', 'ask-title', 'ask-form', 'ask-own', 'ask-list',
    'download', 'download-error', 'print'].map(id => [id, byId(id)]));
  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);
  let visible = false;
  // Which groups of questions are open; the first one to begin with.
  const openGroups = new Set([bank.askInterviewer[0]?.key]);

  // ---- What goes in ------------------------------------------------------------

  function entriesOf(prep) {
    return prep.rows.filter(row => !row.skipped).map(row => {
      const question = store.questionOf(row);
      return {
        row, question,
        proof: row.attachment === undefined ? undefined : store.withoutBullet(row.attachment),
        gap: row.attachment !== undefined ? '' : row.review ? 'Gap: evidence needs review' : row.gap ? 'Gap: marked during prep' : 'No evidence attached yet',
        written: store.writtenIn(store.answerOf(row)),
        rating: store.ratingOf(row),
        // Other questions for the same requirement that were worked on.
        others: Object.keys(row.answers).filter(id => id !== question.id).map(id => ({ question: bank.find(id), written: store.writtenIn(row.answers[id]) }))
          .filter(item => item.question && item.written),
      };
    });
  }

  const removedRows = prep => [...prep.archive.values()].filter(row => store.hasNotes(row) || row.nextStep?.trim());
  const writtenAnswers = row => Object.values(row.answers).map(store.writtenIn).filter(Boolean);

  function askedQuestions(prep) {
    const picked = prep.ask.picked.map(id => bank.find(id)?.text).filter(Boolean);
    return [...picked, ...prep.ask.own.filter(item => item.on).map(item => item.text)];
  }

  function summaryOf(entries) {
    const proof = entries.filter(entry => entry.proof !== undefined).length;
    const gaps = entries.filter(entry => entry.proof === undefined && entry.row.gap).length;
    const open = entries.length - proof - gaps;
    return [plural(proof, 'requirement') + ' with evidence', gaps && plural(gaps, 'gap'), open && open + ' still open'].filter(Boolean).join(', ') + '.';
  }

  // ---- On screen and on paper ------------------------------------------------------

  const label = text => make('p', 'packet-label', text);

  function writtenNodes(written) {
    if (written.parts) {
      return [make('dl', 'star-notes', ...written.parts.flatMap(part => [make('dt', '', part.label), make('dd', { dir: 'auto' }, part.text)]))];
    }
    return [make('p', { className: 'packet-notes', dir: 'auto' }, written.notes)];
  }

  const stone = state => make('span', { className: 'stone', 'aria-hidden': 'true', dataset: { state } });

  function glance(entries) {
    return make('section', { className: 'packet-glance', 'aria-label': 'At a glance' }, make('table', '',
      make('thead', '', make('tr', '', make('th', { scope: 'col' }, 'They ask for'), make('th', { scope: 'col' }, 'Your example'), make('th', { scope: 'col' }, 'How it feels'))),
      make('tbody', '', ...entries.map(({ row, proof, gap }) => {
        const [state, text] = store.statusOf(row);
        return make('tr', '', make('th', { scope: 'row', dir: 'auto' }, row.quote),
          make('td', { dir: 'auto', className: proof === undefined ? 'packet-gap' : '' }, make('span', 'packet-line', proof ?? gap)),
          make('td', '', make('span', 'packet-state', stone(state), text)));
      }))));
  }

  function entryNode(entry) {
    const { row, question, proof, gap, written, others } = entry;
    const story = make('div', 'packet-story');
    if (proof !== undefined) story.append(label('Your example'), make('blockquote', { dir: 'auto' }, proof));
    else story.append(label(gap));
    if (proof === undefined && row.nextStep?.trim()) story.append(label('Next step for this gap'), make('p', { className: 'packet-notes', dir: 'auto' }, row.nextStep));
    const answer = make('div', 'packet-answer', make('p', 'packet-question', question.text));
    if (question.followUps.length) answer.append(label('Follow-up'), ...question.followUps.map(text => make('p', '', text)));
    answer.append(label('Your answer notes'), ...written ? writtenNodes(written) : [make('p', 'packet-empty', 'No notes yet.'), make('div', { className: 'packet-lines', 'aria-hidden': 'true' }, make('span'), make('span'), make('span'))]);
    for (const other of others) {
      answer.append(label('Also prepared'), make('p', 'packet-question', other.question.text), ...writtenNodes(other.written));
    }
    return make('article', 'packet-item', make('h4', { className: 'packet-criterion', dir: 'auto' }, row.quote), story, answer);
  }

  function render() {
    const { prep } = interview;
    const entries = entriesOf(prep);
    const removed = removedRows(prep);
    const asked = askedQuestions(prep);
    const something = entries.length || removed.length;
    ui['packet-summary'].textContent = entries.length ? summaryOf(entries) : removed.length ? 'Answer notes from removed requirements.' : '';
    ui.download.disabled = ui.print.disabled = !something;
    ui['download-error'].hidden = true;
    ui['packet-side'].hidden = !something;
    ui['packet-body'].classList.toggle('empty-state', !something);
    ui['packet-body'].classList.toggle('panel', Boolean(something));
    if (!something) {
      ui['packet-body'].replaceChildren(make('h3', '', 'Nothing to pack yet'),
        make('p', '', 'Add the job posting first. Your evidence, answers and questions then come together here as pages to print.'),
        make('div', 'actions', button('Add the job posting', { className: 'button primary', onClick: () => interview.openView('sources', true) })));
      return;
    }
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const content = [make('header', 'packet-cover', make('h3', { dir: 'auto' }, store.nameOf(prep)),
      make('p', { dir: 'auto' }, prep.company && make('span', '', prep.company), make('span', 'help', 'Prepared ' + date)))];
    if (entries.length) content.push(glance(entries));
    content.push(make('section', 'packet-ask', make('h3', '', 'Ask them'), asked.length
      ? make('ul', '', ...asked.map(text => make('li', { dir: 'auto' }, text)))
      : make('p', 'packet-empty', 'Tick questions in the list to add them here.')));
    if (!asked.length) content.at(-1).classList.add('is-unset');
    if (entries.length) content.push(make('section', 'packet-items', make('h3', '', 'Requirement by requirement'), ...entries.map(entryNode)));
    if (removed.length) {
      content.push(make('section', 'packet-items', make('h3', '', 'Notes from removed requirements'), ...removed.map(row =>
        make('article', 'packet-item', make('h4', { className: 'packet-criterion', dir: 'auto' }, row.quote), make('div', 'packet-answer',
          ...writtenAnswers(row).flatMap(written => [label('Your answer notes'), ...writtenNodes(written)]),
          ...row.nextStep?.trim() ? [label('Next step for this gap'), make('p', { className: 'packet-notes', dir: 'auto' }, row.nextStep)] : [])))));
    }
    ui['packet-body'].replaceChildren(...content);
  }

  // ---- As a text file ------------------------------------------------------------------

  const plainNotes = written => written.parts ? written.parts.map(part => part.label + ': ' + part.text).join('\n') : written.notes;

  function packetText() {
    const { prep } = interview;
    const entries = entriesOf(prep);
    const removed = removedRows(prep);
    const asked = askedQuestions(prep);
    const sections = [['SkillBridge interview prep', [store.nameOf(prep), prep.company].filter(Boolean).join(', ')].join('\n')];
    if (entries.length) {
      sections.push('At a glance\n\n' + entries.map(({ row, gap }, index) =>
        (index + 1) + '. ' + row.quote.replace(/\s+/gu, ' ') + ': ' + (gap || 'evidence attached') + ', ' + store.statusOf(row)[1].toLowerCase()).join('\n'));
    }
    if (asked.length) sections.push('Questions to ask them\n\n' + asked.map(text => '- ' + text).join('\n'));
    entries.forEach(({ row, question, proof, gap, written, others }, index) => {
      sections.push([
        (index + 1) + '. Requirement\n' + row.source,
        proof === undefined ? gap : 'Attached evidence\n' + proof,
        proof === undefined && row.nextStep?.trim() ? 'Next step for this gap\n' + row.nextStep : '',
        'Practice question\n' + question.text,
        question.followUps.length && 'Follow-up\n' + question.followUps.join('\n'),
        'Your answer notes\n' + (written ? plainNotes(written) : 'No notes yet.'),
        ...others.map(other => 'Also prepared\n' + other.question.text + '\n' + plainNotes(other.written)),
      ].filter(Boolean).join('\n\n'));
    });
    if (removed.length) {
      sections.push('Notes from removed requirements\n\n' + removed.map(row => [row.source, ...writtenAnswers(row).map(plainNotes),
        row.nextStep?.trim() && 'Next step for this gap\n' + row.nextStep].filter(Boolean).join('\n\n')).join('\n\n'));
    }
    return sections.join('\n\n---\n\n') + '\n';
  }

  ui.download.addEventListener('click', () => {
    const ok = download('skillbridge-prep-packet.txt', packetText());
    ui['download-error'].textContent = ok ? '' : 'The packet could not be downloaded. Try again or print from this page.';
    ui['download-error'].hidden = ok;
  });
  ui.print.addEventListener('click', () => window.print());
  window.addEventListener('beforeprint', render);

  // ---- Questions to ask -------------------------------------------------------------------

  function askChanged() {
    render();
    interview.changed();
  }

  function tick(text, on, onChange, extra) {
    const input = make('input', { type: 'checkbox', checked: on });
    input.addEventListener('change', () => { onChange(input.checked); askChanged(); });
    return make('li', '', make('label', { className: 'ask-option', dir: 'auto' }, input, make('span', '', text)), extra);
  }

  function renderAsk() {
    const { ask } = interview.prep;
    const own = ask.own.length > 0 && make('ul', 'ask-group ask-own-list', ...ask.own.map((item, index) =>
      tick(item.text, item.on, on => { item.on = on; }, make('button', { type: 'button', className: 'icon-button', 'aria-label': 'Remove: ' + item.text, onclick: () => {
        ask.own.splice(index, 1);
        renderAsk();
        askChanged();
        ui['ask-own'].focus();
        toast('Question removed.', { action: 'Undo', onAction: () => {
          interview.prep.ask.own.splice(index, 0, item);
          renderAsk();
          askChanged();
        } });
      } }, icon('trash')))));
    ui['ask-list'].replaceChildren(...[own, ...bank.askInterviewer.map(group => {
      const picked = group.questions.filter(question => ask.picked.includes(question.id)).length;
      const count = make('span', 'help', picked ? picked + ' ticked' : '');
      const details = make('details', { className: 'ask-role', open: openGroups.has(group.key) }, make('summary', '', make('span', '', group.label), count),
        make('ul', 'ask-group', ...group.questions.map(question => tick(question.text, ask.picked.includes(question.id), on => {
          ask.picked = on ? [...ask.picked, question.id] : ask.picked.filter(id => id !== question.id);
          const ticked = group.questions.filter(item => ask.picked.includes(item.id)).length;
          count.textContent = ticked ? ticked + ' ticked' : '';
        }))));
      details.addEventListener('toggle', () => openGroups[details.open ? 'add' : 'delete'](group.key));
      return details;
    })].filter(Boolean));
  }

  ui['ask-form'].addEventListener('submit', event => {
    event.preventDefault();
    const text = ui['ask-own'].value.replace(/\s+/gu, ' ').trim();
    const { ask } = interview.prep;
    if (!text || ask.own.length >= store.limits.own) return;
    ask.own.push({ text, on: true });
    ui['ask-own'].value = '';
    renderAsk();
    askChanged();
    announce('Question added to your packet.');
  });

  function show() {
    render();
    renderAsk();
  }

  window.addEventListener('skillbridge:interview-tab', ({ detail }) => {
    visible = detail.tab === 'packet';
    if (visible) show();
  });
  interview.subscribe(() => { if (visible) show(); });
})();
