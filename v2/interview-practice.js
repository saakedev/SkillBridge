'use strict';

// Practice: a mock interview, one question at a time. The start screen, the
// running session and the summary share one deep panel, and the bridge in it
// grows with every answer. Recordings stay in memory and are never saved.
(() => {
  const { byId, make, icon, button } = window.SkillBridgeDom;
  const interview = window.SkillBridgeInterview;
  const store = window.SkillBridgeInterviewStore;
  const sessions = window.SkillBridgeSession;
  const bank = window.SkillBridgeBank;
  const { toast } = window.SkillBridgeShell;
  const stage = byId('stage');
  const below = byId('practice-below');
  const status = byId('practice-status');
  const focusNames = { job: 'This job', technical: 'Technical', behavioural: 'Behavioural' };
  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);

  const choice = { count: 5, focus: 'job' };
  // null on the start screen. entries: [{ question, key, requirement, rating, seconds, recording }]
  let session = null;
  let visible = false;

  // ---- The bridge ----------------------------------------------------------------

  const spanOf = rating => ({ ready: ['built', 1], getting: ['gap', .6], shaky: ['gap', .25] }[rating] ?? ['gap', 0]);

  function drawBridge(container, spans, label) {
    window.SkillBridgeBridge.render(container, spans.map((span, index) => {
      const [state, progress] = spanOf(span.rating);
      return { key: String(index), label: span.label, state, progress, detail: span.detail };
    }), { label });
    spans.forEach((span, index) => { if (span.now) container.querySelectorAll('.bridge-span')[index].dataset.next = ''; });
  }

  const detailOf = (entry, index) => entry.rating ? store.ratingLabel[entry.rating] : index < session.at ? 'Not rated' : index === session.at ? 'Now' : 'To come';

  // Changes the arches in place, so that a new rating is seen being built.
  function updateBridge() {
    stage.querySelectorAll('.bridge-span').forEach((span, index) => {
      const entry = session.entries[index];
      const [state, progress] = spanOf(entry.rating);
      span.dataset.state = state;
      if (index === session.at) span.dataset.next = '';
      else delete span.dataset.next;
      span.querySelector('.bridge-fill').style.clipPath = 'inset(0 ' + (100 - progress * 100) + '% 0 0)';
      span.querySelector('.bridge-detail').textContent = detailOf(entry, index);
    });
  }

  // ---- Start screen -----------------------------------------------------------------

  const planSkills = () => window.SkillBridgeStore?.roleOf?.()?.skills ?? [];
  const rows = () => interview.prep.rows;

  function choices(name, legend, options, value, onChange) {
    return make('fieldset', 'session-choice', make('legend', '', legend), make('div', 'session-options', ...options.map(([key, label, disabled]) => {
      const input = make('input', { type: 'radio', name, value: String(key), checked: key === value, disabled });
      input.addEventListener('change', () => onChange(key));
      return make('label', '', input, make('span', '', label));
    })));
  }

  function showStart(focus = false) {
    const included = rows().filter(row => !row.skipped);
    if (!included.length && choice.focus === 'job') choice.focus = 'behavioural';
    const heading = make('h2', { tabIndex: -1 }, 'Practise out loud');
    const source = make('p', 'session-note', '');
    const bridge = make('div', 'session-bridge');
    const describe = () => {
      source.textContent = sessions.sourceOf({ rows: rows(), focus: choice.focus, skills: planSkills() });
      const spans = Array.from({ length: choice.count }, (_, index) => ({ label: 'Question ' + (index + 1), detail: '', rating: null }));
      drawBridge(bridge, spans, 'Questions in this session');
    };
    stage.dataset.state = 'start';
    stage.replaceChildren(make('div', 'session-start', make('div', '', heading,
      make('p', 'session-note', 'Answer as if someone is listening, then rate yourself. About two minutes for each question.')),
    make('div', 'session-choices',
      choices('practice-count', 'How many questions?', sessions.lengths.map(count => [count, String(count)]), choice.count, count => { choice.count = count; describe(); }),
      choices('practice-focus', 'What about?', [['job', focusNames.job, !included.length], ['technical', focusNames.technical], ['behavioural', focusNames.behavioural]],
        choice.focus, value => { choice.focus = value; describe(); })),
    source,
    button('Start practice', { className: 'button session-go', id: 'practice-start', onClick: () => begin() })), bridge);
    describe();
    showHistory();
    if (focus) heading.focus();
  }

  // ---- History ---------------------------------------------------------------------------

  function when(at) {
    const date = new Date(at);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  }

  function historySection() {
    const past = interview.doc.sessions;
    if (!past.length) {
      return make('section', 'practice-history', make('h3', '', 'Your sessions'),
        make('p', 'help', 'Nothing here yet. Each session you finish is listed with your ratings, so you can see what changes.'));
    }
    const trend = sessions.progress(past);
    const clear = button('Clear history', { className: 'text-button', onClick: () => {
      const before = interview.doc.sessions;
      interview.commit(doc => { doc.sessions = []; });
      showHistory();
      toast('Practice history cleared.', { action: 'Undo', onAction: () => {
        interview.commit(doc => { doc.sessions = [...before, ...doc.sessions]; });
        showHistory();
      } });
    } });
    return make('section', 'practice-history', make('div', 'practice-history-head', make('h3', '', 'Your sessions'), clear),
      trend && make('p', 'practice-trend', 'Rated ready: ' + trend.before + '% of answers in your first ' + trend.size + ' sessions, ' + trend.now + '% in the last ' + trend.size + '.'),
      make('ol', 'session-list', ...past.slice(-8).reverse().map(item => {
        const order = [...store.ratingKeys].reverse();
        const ratings = item.items.map(entry => entry.rating).sort((a, b) => (order.indexOf(a) + 9) % 9 - (order.indexOf(b) + 9) % 9);
        return make('li', '', make('time', { dateTime: item.at }, when(item.at)),
          make('span', 'session-what', item.focus === 'job' ? item.title || focusNames.job : focusNames[item.focus]),
          make('span', { className: 'stones', 'aria-hidden': 'true' }, ...interview.stones(ratings.map(rating => rating ?? 'new'))),
          make('span', 'help', sessions.describe(sessions.tally(item.items))));
      })));
  }

  // On the start screen the history is all there is below the panel.
  function showHistory() {
    const old = below.querySelector('.practice-history');
    if (session?.done && old) old.replaceWith(historySection());
    else if (!session) below.replaceChildren(historySection());
  }

  // ---- A session -------------------------------------------------------------------------

  // only: entries to ask instead of planning a session. single: one question
  // from the workbench, which is no session to keep in the history.
  function begin(only, single = false) {
    dropRecordings();
    const asked = only ?? sessions.plan({ rows: rows(), focus: choice.focus, count: choice.count, skills: planSkills(),
      recent: sessions.recentQuestions(interview.doc.sessions), seed: Date.now() }).map(({ question, rowId, requirement }) => ({
      question, requirement, key: rows().find(row => row.id === rowId)?.key ?? '',
    }));
    session = { prepId: interview.prep.id, focus: choice.focus, single, at: 0, done: false, startedAt: 0, ticker: 0,
      entries: asked.map(entry => ({ question: entry.question, key: entry.key, requirement: entry.requirement, rating: null, seconds: 0, recording: null })) };
    markFocus();
    showQuestion();
  }

  const entryNow = () => session.entries[session.at];
  const elapsed = () => entryNow().seconds + (session.startedAt ? (performance.now() - session.startedAt) / 1000 : 0);
  const rowOf = entry => entry.key && session.prepId === interview.prep.id ? rows().find(row => row.key === entry.key) : undefined;
  let parts = {};

  function startTimer() {
    if (session.startedAt) return;
    session.startedAt = performance.now();
    session.ticker = setInterval(showTime, 250);
    showTime();
  }

  function stopTimer() {
    if (!session?.startedAt) return;
    entryNow().seconds = elapsed();
    session.startedAt = 0;
    clearInterval(session.ticker);
    showTime();
  }

  function showTime() {
    const seconds = elapsed();
    const running = Boolean(session.startedAt);
    parts.digits.textContent = sessions.clock(seconds);
    parts.fill.style.inlineSize = Math.min(100, seconds / sessions.targetSeconds * 100) + '%';
    const past = seconds >= sessions.targetSeconds;
    const message = past ? 'Past two minutes. Finish your point when you are ready.' : seconds || running ? 'Aim for about two minutes.' : 'Take a moment to think. The clock waits for you.';
    if (parts.message.textContent !== message) parts.message.textContent = message;
    if (parts.toggle.dataset.running !== String(running)) {
      parts.toggle.dataset.running = String(running);
      parts.toggle.replaceChildren(icon(running ? 'pause' : 'play'), running ? 'Pause' : seconds ? 'Continue' : 'Start answer');
    }
  }

  const toggleTimer = () => session.startedAt ? stopTimer() : startTimer();

  function contextOf(entry) {
    if (entry.requirement) return ['For the requirement', entry.requirement];
    const { question } = entry;
    return ['', question.kind === 'technical' ? bank.skills[question.skill] : bank.themes[question.theme] ?? 'Your experience'];
  }

  function showQuestion() {
    const entry = entryNow();
    const { question } = entry;
    const [about, context] = contextOf(entry);
    parts = {
      heading: make('h2', { className: 'session-question', tabIndex: -1 }, question.text),
      digits: make('span', { className: 'timer-digits', role: 'timer', 'aria-label': 'Time spent on this answer' }, '0:00'),
      fill: make('span', 'timer-fill'),
      message: make('p', 'session-note', ''),
      toggle: make('button', { type: 'button', className: 'button session-button', id: 'practice-timer' }),
      record: make('button', { type: 'button', className: 'button session-quiet', id: 'practice-record' }),
      recordNote: make('p', { className: 'session-note record-note', role: 'status' }),
      playback: make('div', 'playback'),
      rating: make('fieldset', 'rating-field'),
    };
    parts.toggle.addEventListener('click', event => {
      toggleTimer();
      // After a press with a pointer the keys below should work straight away.
      if (event.detail) parts.heading.focus({ preventScroll: true });
    });
    parts.record.addEventListener('click', () => recorder ? stopRecording() : record());
    const bridge = make('div', 'session-bridge');
    stage.dataset.state = 'question';
    stage.replaceChildren(
      make('div', 'session-top', make('p', '', 'Question ' + (session.at + 1) + ' of ' + session.entries.length),
        button('End practice', { className: 'button session-quiet', id: 'practice-end', onClick: () => finish() })),
      make('div', 'session-main',
        make('p', { className: 'session-context', dir: 'auto' }, about && make('span', '', about + ' '), context),
        parts.heading,
        make('div', 'timer', parts.digits, make('div', { className: 'timer-line', 'aria-hidden': 'true' }, parts.fill), parts.message),
        make('div', 'session-actions', parts.toggle, parts.record),
        parts.recordNote, parts.playback),
      bridge);
    drawBridge(bridge, session.entries.map((item, index) => ({ label: 'Question ' + (index + 1), rating: item.rating, now: index === session.at, detail: detailOf(item, index) })), 'Progress through this session');

    const last = session.at === session.entries.length - 1;
    below.replaceChildren(make('div', 'practice-after',
      make('div', 'practice-rate', parts.rating,
        button(last ? 'Finish' : 'Next question', { className: 'button primary', id: 'practice-next', onClick: next })),
      make('div', 'practice-reveals', ...reveals(entry))),
    make('p', 'practice-keys', make('kbd', '', 'Space'), ' starts and pauses. ', make('kbd', '', '1'), ' ', make('kbd', '', '2'), ' ', make('kbd', '', '3'),
      ' rate your answer. ', make('kbd', '', 'Enter'), ' or ', make('kbd', '', '→'), ' goes on.'));
    showRating();
    showTime();
    showRecorder();
    parts.heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  // Help stays closed until asked for, so that people try on their own first.
  function reveals(entry) {
    const row = rowOf(entry);
    const list = [];
    const panel = (summary, ...content) => list.push(make('details', 'reveal', make('summary', '', summary), ...content));
    const written = row && (store.writtenIn(store.answerOf(row, entry.question.id)) ?? store.writtenIn(store.answerOf(row)));
    if (written || row?.attachment !== undefined) {
      panel('Show my notes',
        row.attachment !== undefined && make('blockquote', { dir: 'auto' }, store.withoutBullet(row.attachment)),
        written && (written.parts
          ? make('dl', 'star-notes', ...written.parts.flatMap(part => [make('dt', '', part.label), make('dd', { dir: 'auto' }, part.text)]))
          : make('p', { className: 'written', dir: 'auto' }, written.notes)));
    }
    panel('What a strong answer covers', make('ul', '', ...entry.question.covers.map(text => make('li', '', text))));
    if (entry.question.followUps.length) panel('Follow-up questions', make('ul', '', ...entry.question.followUps.map(text => make('li', '', text))));
    return list;
  }

  function showRating() {
    const entry = entryNow();
    const inside = parts.rating.contains(document.activeElement);
    interview.ratingControl(parts.rating, { name: 'practice-rating', legend: 'How did that go?', value: entry.rating, onChange: rate });
    if (inside) (parts.rating.querySelector('input:checked') ?? parts.rating.querySelector('input')).focus();
  }

  // A rating also counts on the workbench, for the requirement behind the question.
  function rate(rating) {
    const entry = entryNow();
    stopTimer();
    stopRecording();
    entry.rating = rating;
    const row = rowOf(entry);
    if (row) {
      if (!row.question && !store.hasNotes(row)) row.question = entry.question.id;
      store.editAnswer(row, entry.question.id).rating = rating;
      interview.changed();
    }
    showRating();
    updateBridge();
  }

  function next() {
    stopTimer();
    stopRecording();
    if (session.at === session.entries.length - 1) finish();
    else {
      session.at += 1;
      showQuestion();
    }
  }

  function finish() {
    stopTimer();
    stopRecording();
    const answered = session.entries.filter(entry => entry.rating || entry.seconds >= 1);
    if (!answered.length) {
      if (session.single) backToWorkbench();
      else leave();
      return;
    }
    const previous = interview.doc.sessions.at(-1);
    session.done = true;
    session.entries = answered;
    if (!session.single) interview.commit(doc => {
      doc.sessions.push({ at: new Date().toISOString(), prepId: session.prepId, title: store.nameOf(interview.prep), focus: session.focus,
        items: answered.map(({ question, rating, seconds }) => ({ question: question.id, rating, seconds: Math.round(seconds) })) });
      doc.sessions = doc.sessions.slice(-store.limits.sessions);
    });
    markFocus();
    showSummary(previous);
  }

  function backToWorkbench() {
    const [entry] = session.entries;
    dropRecordings();
    session = null;
    markFocus();
    interview.openRow(entry.key, entry.question.id);
  }

  function leave() {
    dropRecordings();
    session = null;
    markFocus();
    showStart(true);
  }

  // ---- Summary ------------------------------------------------------------------------------

  function spokenTime(seconds) {
    if (seconds < 60) return seconds < 1 ? '' : 'You spoke for ' + plural(Math.round(seconds), 'second') + '.';
    return 'You spoke for about ' + plural(Math.round(seconds / 60), 'minute') + '.';
  }

  function showSummary(previous) {
    const total = sessions.tally(session.entries);
    const before = previous && sessions.tally(previous.items);
    const heading = make('h2', { tabIndex: -1 }, sessions.headline(total));
    const weak = session.entries.filter(entry => entry.rating !== 'ready');
    const bridge = make('div', 'session-bridge');
    const quiet = (text, onClick) => button(text, { className: 'button session-quiet', onClick });
    const actions = session.single
      ? [button('Back to the workbench', { className: 'button session-go', onClick: backToWorkbench }), quiet('Try it again', () => begin(session.entries, true))]
      : [button('Practise again', { className: 'button session-go', id: 'practice-again', onClick: () => begin() }),
        weak.length > 0 && weak.length < session.entries.length && quiet('Only the ones to improve', () => begin(weak)), quiet('Change the setup', leave)];
    stage.dataset.state = 'summary';
    stage.replaceChildren(make('div', 'session-start', make('div', '', heading,
      make('p', 'session-note', [spokenTime(total.seconds), !session.single && before && before.total - before.unrated > 0 && 'The session before had ' + before.ready + ' of ' + before.total + ' ready.'].filter(Boolean).join(' '))),
    make('div', 'session-actions', ...actions)), bridge);
    drawBridge(bridge, session.entries.map((entry, index) => ({ label: 'Question ' + (index + 1), rating: entry.rating, detail: entry.rating ? store.ratingLabel[entry.rating] : 'Not rated' })), 'How each answer went');
    const order = [...weak].sort((a, b) => (a.rating ? store.ratingKeys.indexOf(a.rating) : 1.5) - (b.rating ? store.ratingKeys.indexOf(b.rating) : 1.5));
    const ready = session.entries.filter(entry => entry.rating === 'ready');
    below.replaceChildren(make('div', 'practice-results',
      make('div', '',
        order.length > 0 && make('section', '', make('h3', '', 'Work on next'), make('ol', 'result-list', ...order.map(resultItem))),
        ready.length > 0 && make('section', '', make('h3', '', 'Ready'), make('ol', 'result-list', ...ready.map(resultItem)))),
      historySection()));
    status.textContent = sessions.headline(total) + '. ' + sessions.describe(total) + '.';
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function resultItem(entry) {
    const row = rowOf(entry);
    const facts = [entry.rating ? store.ratingLabel[entry.rating] : 'Not rated', entry.seconds >= 1 && sessions.clock(entry.seconds) + ' spoken'].filter(Boolean);
    return make('li', '', make('span', { className: 'stone', 'aria-hidden': 'true', dataset: { state: entry.rating ?? 'new' } }),
      make('div', '', row && make('p', { className: 'help', dir: 'auto' }, row.quote), make('p', 'result-question', entry.question.text), make('p', 'help', facts.join(', ')),
        entry.recording && player(entry.recording),
        row && entry.rating !== 'ready' && button('Open on the workbench', { className: 'text-button', 'aria-label': 'Open on the workbench: ' + row.quote, onClick: () => {
          interview.openRow(row.key, entry.question.id);
        } })));
  }

  // ---- Recording --------------------------------------------------------------------------------

  let recorder = null;
  let asking = false;
  let problem = '';

  const problems = {
    NotAllowedError: 'The microphone is blocked for this page. Allow it in your browser’s site settings, or carry on without recording.',
    NotFoundError: 'No microphone was found. You can carry on without recording.',
  };

  async function record() {
    problem = '';
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      problem = 'This browser cannot record here. You can carry on without recording.';
      showRecorder();
      return;
    }
    const entry = entryNow();
    asking = true;
    showRecorder();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      asking = false;
      // The answer to the permission question can come after people moved on.
      if (!visible || !session || session.done || entryNow() !== entry) throw new DOMException('', 'AbortError');
      const chunks = [];
      const current = new MediaRecorder(stream);
      current.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
      current.addEventListener('stop', () => {
        for (const track of stream.getTracks()) track.stop();
        if (chunks.length) keepRecording(entry, new Blob(chunks, { type: current.mimeType }));
        if (session && !session.done && entryNow() === entry) showRecorder();
      });
      current.start();
      recorder = current;
      startTimer();
    } catch (error) {
      asking = false;
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (error.name !== 'AbortError') problem = problems[error.name] ?? 'The recording could not start. You can carry on without it.';
    }
    if (session && !session.done && entryNow() === entry) showRecorder();
  }

  function stopRecording() {
    if (!recorder) return;
    const current = recorder;
    recorder = null;
    if (current.state !== 'inactive') current.stop();
    showRecorder();
  }

  function keepRecording(entry, blob) {
    if (entry.recording) URL.revokeObjectURL(entry.recording);
    entry.recording = URL.createObjectURL(blob);
    // The summary may already be on screen when the last recording is ready.
    if (session?.done && session.entries.includes(entry)) {
      const shown = [...below.querySelectorAll('.result-question')].find(node => node.textContent === entry.question.text);
      shown?.nextElementSibling.after(player(entry.recording));
    }
  }

  const player = url => make('audio', { controls: true, src: url, preload: 'metadata', 'aria-label': 'Your recorded answer' });

  function dropRecordings() {
    for (const entry of session?.entries ?? []) if (entry.recording) URL.revokeObjectURL(entry.recording);
  }

  function showRecorder() {
    if (!parts.record || !session || session.done) return;
    const { recording } = entryNow();
    parts.record.disabled = asking;
    parts.record.dataset.recording = String(Boolean(recorder));
    parts.record.replaceChildren(icon(recorder ? 'stop' : 'mic'), recorder ? 'Stop recording' : asking ? 'Waiting for permission' : recording ? 'Record again' : 'Record');
    parts.recordNote.textContent = problem || (recorder ? 'Recording. It stays in this tab and is gone when you close it.' : '');
    parts.recordNote.hidden = !parts.recordNote.textContent;
    parts.playback.replaceChildren(...recording && !recorder ? [player(recording)] : []);
  }

  window.addEventListener('pagehide', stopRecording);

  // ---- Keys and visibility ------------------------------------------------------------------------

  document.addEventListener('keydown', event => {
    if (!visible || !session || session.done || event.defaultPrevented || event.repeat || document.querySelector('dialog[open]') ||
      event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const { target } = event;
    const radio = target.matches?.('input[type="radio"]');
    if (!radio && target.closest?.('input, textarea, select, audio')) return;
    const control = target.closest?.('button, a, summary');
    const act = {
      ' ': !control && (!radio || target.checked) && toggleTimer,
      Enter: !control && next,
      ArrowRight: !radio && next,
      1: () => rate('shaky'), 2: () => rate('getting'), 3: () => rate('ready'),
    }[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  });

  // While a session runs, the page steps back and only the question is left.
  function markFocus() {
    const on = visible && Boolean(session) && !session.done;
    document.body.toggleAttribute('data-practising', on);
  }

  window.addEventListener('skillbridge:interview-tab', ({ detail }) => {
    const shown = detail.tab === 'practice';
    if (visible && !shown && session && !session.done) {
      stopTimer();
      stopRecording();
    }
    visible = shown;
    markFocus();
    if (shown && !session) showStart();
  });

  window.addEventListener('skillbridge:interview-practise', ({ detail }) => begin([detail], true));

  interview.subscribe(() => {
    if (session && session.prepId !== interview.prep.id) {
      stopTimer();
      stopRecording();
      dropRecordings();
      session = null;
      markFocus();
    }
    if (visible && !session) showStart();
  });
})();
