'use strict';

// Practice sessions without the page: which questions to ask and what the
// ratings add up to. Exposed as window.SkillBridgeSession. Needs
// interview-bank.js and interview-store.js. No DOM access and no storage.
window.SkillBridgeSession = (() => {
  const bank = window.SkillBridgeBank;
  const store = window.SkillBridgeInterviewStore;
  const targetSeconds = 120;
  const lengths = Object.freeze([3, 5, 8]);
  // Asked when neither the posting nor a career plan names a skill.
  const commonSkills = Object.freeze(['javascript', 'api', 'sql', 'git', 'testing'].filter(key => Object.hasOwn(bank.skills, key)));

  // The same seed gives the same session, which keeps the tests honest.
  function random(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(list, next) {
    const items = [...list];
    for (let index = items.length - 1; index > 0; index--) {
      const other = Math.floor(next() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    return items;
  }

  // Weakest first: what was rated shaky, then what has not been tried yet.
  const urgency = { shaky: 0, getting: 1, drafted: 2, evidence: 2, notes: 2, review: 2, new: 3, gap: 3, ready: 4 };

  function byUrgency(rows, next) {
    return shuffled(rows, next).map(row => [urgency[store.statusOf(row)[0]] ?? 3, row])
      .sort((a, b) => a[0] - b[0]).map(([, row]) => row);
  }

  const item = (question, row) => ({ question, rowId: row?.id ?? null, requirement: row?.quote ?? '' });

  // "Tell me about a time you did this." It needs the requirement next to it, so
  // it is a different question for each one.
  const openEnded = 'practice-did-this';
  const sameAs = ({ question, rowId }) => question.id + (question.id === openEnded ? ' ' + rowId : '');

  // The question chosen on the workbench when the person worked on it. Otherwise
  // the first one about the subject. The bank falls back on ownership and
  // learning when a requirement names no subject; then the open one fits better.
  function deskQuestions(row) {
    const list = store.questionsOf(row, 6);
    const chosen = row.question || Object.keys(row.answers).length ? store.questionOf(row) : null;
    const rest = list.filter(question => question.id !== chosen?.id);
    const open = rest.filter(question => question.id === openEnded);
    const others = rest.filter(question => question.id !== openEnded);
    const vague = others.every(question => question.theme === 'ownership' || question.theme === 'learning');
    return [...chosen ? [chosen] : [], ...vague ? [...open, ...others] : [...others, ...open]];
  }

  // One from each requirement in turn, then a second one from each.
  function* inTurn(lists) {
    for (let index = 0; lists.some(list => index < list.length); index++) {
      for (const list of lists) if (index < list.length) yield list[index];
    }
  }

  function take(candidates, count, recent) {
    const seen = new Set();
    const distinct = [];
    for (const candidate of candidates) {
      if (seen.has(sameAs(candidate))) continue;
      seen.add(sameAs(candidate));
      distinct.push(candidate);
    }
    // Questions from the last sessions only come back when nothing else is left.
    return [...distinct.filter(({ question }) => !recent.has(question.id)), ...distinct.filter(({ question }) => recent.has(question.id))].slice(0, count);
  }

  // rows: the requirements of the current job. skills: keys of the career plan.
  // recent: ids of questions asked lately. Returns [{ question, rowId, requirement }].
  function plan({ rows = [], focus = 'job', count = 5, skills = [], recent = [], seed = 1 } = {}) {
    const next = random(seed);
    const wanted = lengths.includes(count) ? count : 5;
    const ordered = byUrgency(rows.filter(row => !row.skipped), next);
    const lately = new Set(recent);

    if (focus === 'job' && ordered.length) {
      const find = id => item(bank.find(id));
      const first = wanted >= 5 ? [find('open-about-yourself')] : [];
      const last = wanted >= 8 ? [find('close-questions-for-us')] : [];
      const room = wanted - first.length - last.length;
      // A weak answer should come back until it is ready, so nothing is held back as recent.
      const middle = take(inTurn(ordered.map(row => deskQuestions(row).map(question => item(question, row)))), room, new Set());
      return [...first, ...middle, ...last];
    }

    const kind = focus === 'technical' ? 'technical' : 'behavioural';
    const fromPosting = ordered.map(row => bank.questionsFor({ quote: row.quote, attachment: row.attachment, gap: row.gap, limit: 60 })
      .filter(question => question.kind === kind && question.id !== openEnded).map(question => item(question, row)));
    const named = fromPosting.some(list => list.length);
    const others = kind === 'technical' && !skills.length && !named ? commonSkills : skills;
    // The longest session of the bank holds enough of each kind for ours.
    const general = bank.mockInterview({ skills: others, count: 20, seed }).filter(question => question.kind === kind).map(question => item(question));
    return take([...inTurn(fromPosting), ...general], wanted, lately);
  }

  // What a session would draw on, in words, for the start screen.
  function sourceOf({ rows = [], focus = 'job', skills = [] } = {}) {
    const included = rows.filter(row => !row.skipped);
    if (focus === 'job') return included.length ? 'Starts with the requirements you rated lowest or have not tried.' : 'Add a job posting to practise for one job.';
    if (focus === 'behavioural') return 'Stories about how you work: ownership, disagreement, mistakes, deadlines.';
    const named = [...new Set(included.flatMap(row => bank.questionsFor({ quote: row.quote, limit: 60 }).filter(question => question.kind === 'technical').map(question => question.skill)))];
    const keys = named.length ? named : skills.filter(key => Object.hasOwn(bank.skills, key));
    const names = (keys.length ? keys : commonSkills).map(key => bank.skills[key]);
    const list = names.length > 4 ? names.slice(0, 3).join(', ') + ' and ' + (names.length - 3) + ' more' : names.join(', ').replace(/, ([^,]*)$/, ' and $1');
    return list + (named.length ? ', as named in the posting.' : keys.length ? ', from your career plan.' : '. Add a posting or a career plan for a closer match.');
  }

  // items: [{ rating, seconds }]
  function tally(items) {
    const count = rating => items.filter(entry => entry.rating === rating).length;
    return { total: items.length, ready: count('ready'), getting: count('getting'), shaky: count('shaky'), unrated: count(null),
      seconds: items.reduce((sum, entry) => sum + (entry.seconds || 0), 0) };
  }

  const plural = (count, one, many = one + 's') => count + ' ' + (count === 1 ? one : many);

  function headline({ total, ready, getting, shaky, unrated }) {
    if (total === 1 && !unrated) return ready ? 'You rated it ready' : getting ? 'Getting there' : 'Still shaky';
    if (unrated === total) return plural(total, 'question') + ' practised';
    if (ready === total) return 'You rated all ' + total + ' ready';
    if (ready) return ready + ' of ' + total + ' rated ready';
    return getting ? 'None ready yet, ' + getting + ' getting there' : shaky + ' of ' + total + ' felt shaky';
  }

  const describe = ({ ready, getting, shaky, unrated }) => [
    ready && ready + ' ready', getting && getting + ' getting there', shaky && shaky + ' shaky', unrated && unrated + ' not rated',
  ].filter(Boolean).join(', ');

  function clock(seconds) {
    const whole = Math.max(0, Math.floor(seconds));
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
  }

  // The share rated ready, first against latest sessions. Null until there is
  // enough to compare, or when nothing changed for the better.
  function progress(sessions) {
    const rated = sessions.filter(session => session.items.some(entry => entry.rating));
    if (rated.length < 4) return null;
    const share = list => {
      const items = list.flatMap(session => session.items);
      return Math.round(tally(items).ready / items.length * 100);
    };
    const size = Math.min(3, Math.floor(rated.length / 2));
    const before = share(rated.slice(0, size));
    const now = share(rated.slice(-size));
    return { before, now, size };
  }

  // Ids asked in the last two sessions.
  const recentQuestions = sessions => sessions.slice(-2).flatMap(session => session.items.map(entry => entry.question)).filter(Boolean);

  return Object.freeze({ targetSeconds, lengths, plan, sourceOf, tally, headline, describe, clock, progress, recentQuestions });
})();
