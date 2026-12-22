// Practice mode in Chrome: a session from start to summary with mouse and with
// keys, the clock, recording, the history and the way back to the workbench.
const assert = require('node:assert/strict');
const { suite, until } = require('./lib/harness.js');

const { scenario } = suite();
const key = 'skillbridge-interview-v2';
const saved = page => page.evaluate(name => JSON.parse(localStorage.getItem(name)), key);
const question = page => page.locator('.session-question');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const rating = (page, name) => page.locator('#practice').getByRole('radio', { name });

async function start(page, host, { count, focus } = {}) {
  await page.goto(host.url + '#/interview/practice');
  if (count) await page.getByRole('radio', { name: String(count), exact: true }).check({ force: true });
  if (focus) await page.getByRole('radio', { name: focus, exact: true }).check({ force: true });
  await button(page, 'Start practice').click();
}

// A microphone without hardware: silence from an audio graph.
const fakeMicrophone = () => {
  navigator.mediaDevices.getUserMedia = async () => {
    const audio = new AudioContext();
    const target = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.connect(target);
    tone.start();
    window.testStream = target.stream;
    return target.stream;
  };
};

scenario('a session runs from the start screen to a summary that leads back to the workbench', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await button(page, 'Practice').click();
  assert.equal(await page.evaluate(() => location.hash), '#/interview/practice');
  // The bridge shows one arch for each question to come.
  assert.equal(await page.locator('.session-bridge .bridge-span').count(), 5);
  await page.getByRole('radio', { name: '3', exact: true }).check({ force: true });
  assert.equal(await page.locator('.session-bridge .bridge-span').count(), 3);
  await button(page, 'Start practice').click();

  // Only the question is left on screen, and it has the focus.
  assert.equal(await page.locator('#interview-nav').isVisible(), false);
  assert.equal(await page.getByText('Question 1 of 3', { exact: true }).isVisible(), true);
  assert.equal(await question(page).evaluate(node => document.activeElement === node), true);
  const asked = [await question(page).innerText()];
  assert.equal(await page.locator('.reveal[open]').count(), 0);
  await page.locator('.reveal summary', { hasText: 'What a strong answer covers' }).click();
  assert.ok(await page.locator('.reveal[open] li').first().isVisible());

  await button(page, 'Start answer').click();
  await until(page, () => document.querySelector('.timer-digits').textContent !== '0:00');
  await rating(page, 'Shaky').check({ force: true });
  assert.equal(await page.locator('.bridge-span[data-next] .bridge-detail').innerText(), 'Shaky');
  // Rating an answer stops the clock.
  assert.equal(await button(page, 'Continue').isVisible(), true);
  await button(page, 'Next question').click();
  asked.push(await question(page).innerText());
  await rating(page, 'Ready').check({ force: true });
  await button(page, 'Next question').click();
  asked.push(await question(page).innerText());
  assert.equal(new Set(asked).size, 3);
  await button(page, 'Finish').click();

  // The third one was neither answered nor rated, so it does not count.
  assert.equal(await page.locator('#stage h2').innerText(), '1 of 2 rated ready');
  assert.equal(await page.locator('#interview-nav').isVisible(), true);
  const work = page.locator('section', { has: page.getByRole('heading', { name: 'Work on next' }) }).last();
  assert.match(await work.innerText(), new RegExp(asked[0].replace(/[?.()]/g, '\\$&')));
  assert.match(await page.locator('.session-list').innerText(), /Sample job[\s\S]*1 ready, 1 shaky/);
  const doc = await saved(page);
  assert.equal(doc.sessions.length, 1);
  assert.deepEqual(doc.sessions[0].items.map(item => item.rating), ['shaky', 'ready']);

  // The rating counts for the requirement, and the link opens it with that question.
  await work.getByRole('button', { name: /Open on the workbench/ }).click();
  assert.equal(await page.evaluate(() => location.hash), '#/interview');
  assert.equal(await page.locator('#practice-question').innerText(), asked[0]);
  assert.equal(await page.locator('#active-status').innerText(), 'Shaky');
  await page.reload();
  await button(page, 'Practice').click();
  assert.match(await page.locator('.session-list').innerText(), /1 ready, 1 shaky/);
});

scenario('the whole session works from the keyboard', async (page, host) => {
  await start(page, host, { count: 3, focus: 'Behavioural' });
  assert.match(await page.locator('.practice-keys').innerText(), /Space starts and pauses\. 1 2 3 rate your answer\. Enter or → goes on\./);
  await page.keyboard.press('Space');
  assert.equal(await button(page, 'Pause').isVisible(), true);
  await page.keyboard.press('Space');
  assert.equal(await button(page, 'Pause').count(), 0);
  await page.keyboard.press('3');
  assert.equal(await rating(page, 'Ready').isChecked(), true);
  await page.keyboard.press('ArrowRight');
  await page.getByText('Question 2 of 3', { exact: true }).waitFor();
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await page.getByText('Question 3 of 3', { exact: true }).waitFor();
  // Keys keep their own meaning on controls: Enter opens a disclosure, arrows move between ratings.
  await page.locator('.reveal summary').first().focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.reveal[open]').count(), 1);
  assert.equal(await page.getByText('Question 3 of 3', { exact: true }).isVisible(), true);
  await rating(page, 'Shaky').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  assert.equal(await rating(page, 'Getting there').isChecked(), true);
  assert.equal(await page.locator('#practice-status').innerText(), '');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#stage h2').innerText(), '1 of 3 rated ready');
  assert.equal(await page.locator('#stage h2').evaluate(node => document.activeElement === node), true);
});

scenario('the clock is calm past two minutes and stops when people leave the page', async (page, host) => {
  await page.addInitScript(() => {
    // Lets the test jump ahead without waiting.
    const real = performance.now.bind(performance);
    window.ahead = 0;
    performance.now = () => real() + window.ahead;
  });
  await start(page, host, { count: 3 });
  await button(page, 'Start answer').click();
  await page.evaluate(() => { window.ahead = 125000; });
  await page.getByText('Past two minutes. Finish your point when you are ready.').waitFor();
  assert.match(await page.locator('.timer-digits').innerText(), /^2:0\d$/);
  await page.getByRole('link', { name: 'Career plan', exact: true }).click();
  await page.evaluate(() => { window.ahead += 60000; });
  await page.goBack();
  await page.locator('#stage').waitFor();
  assert.match(await page.locator('.timer-digits').innerText(), /^2:\d\d$/);
  assert.equal(await button(page, 'Continue').isVisible(), true);
  // Leaving with nothing answered goes back to the start without a record.
  await button(page, 'End practice').click();
  assert.equal(await page.locator('#stage h2').innerText(), '1 question practised');
  await button(page, 'Practise again').click();
  await button(page, 'End practice').click();
  assert.equal(await page.locator('#stage h2').innerText(), 'Practise out loud');
  assert.equal((await saved(page)).sessions.length, 1);
});

scenario('a recording is asked for on a press, kept in memory and played back', async (page, host) => {
  await page.addInitScript(fakeMicrophone);
  await start(page, host, { count: 3 });
  assert.equal(await page.evaluate(() => window.testStream), undefined);
  await button(page, 'Record').click();
  await button(page, 'Stop recording').waitFor();
  // Recording starts the clock too.
  assert.equal(await button(page, 'Pause').isVisible(), true);
  await page.waitForTimeout(400);
  await button(page, 'Stop recording').click();
  const player = page.locator('.playback audio');
  await player.waitFor();
  assert.match(await player.getAttribute('src'), /^blob:/);
  // The page's own policy lets it play.
  assert.equal(await player.evaluate(async audio => { await audio.play(); return audio.error; }), null);
  assert.deepEqual(await page.evaluate(() => window.testStream.getTracks().map(track => track.readyState)), ['ended']);
  assert.equal(await button(page, 'Record again').isVisible(), true);

  await rating(page, 'Ready').check({ force: true });
  await button(page, 'Next question').click();
  assert.equal(await page.locator('.playback audio').count(), 0);
  // One that is still running when the session ends reaches the summary.
  await button(page, 'Record').click();
  await button(page, 'Stop recording').waitFor();
  await page.waitForTimeout(1100);
  await button(page, 'End practice').click();
  await until(page, () => document.querySelectorAll('.result-list audio').length === 2);
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /blob:|audio/);
});

scenario('without a microphone people are told and can carry on', async (page, host) => {
  await page.addInitScript(() => {
    window.answers = ['NotAllowedError', 'NotFoundError', 'NotReadableError'];
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Synthetic', window.answers.shift()); };
  });
  await start(page, host, { count: 3 });
  const note = page.locator('.record-note');
  await button(page, 'Record').click();
  await note.filter({ hasText: /microphone is blocked for this page/ }).waitFor();
  await button(page, 'Record').click();
  await note.filter({ hasText: /No microphone was found/ }).waitFor();
  await button(page, 'Record').click();
  await note.filter({ hasText: /could not start/ }).waitFor();
  await button(page, 'Next question').click();
  assert.equal(await note.isVisible(), true, 'the reason stays until the next try');
  await page.evaluate(() => { delete window.MediaRecorder; });
  await button(page, 'Record').click();
  await note.filter({ hasText: /This browser cannot record here/ }).waitFor();
});

scenario('one question can be practised from the workbench with the notes at hand', async (page, host) => {
  await page.goto(host.url + '#/interview');
  await page.getByLabel('Your answer notes').fill('My private plan for the answer');
  await button(page, 'Practise this out loud').click();
  assert.equal(await page.getByText('Question 1 of 1', { exact: true }).isVisible(), true);
  assert.match(await page.locator('.session-context').innerText(), /SQL reporting/);
  assert.equal(await page.getByText('My private plan for the answer').first().isVisible(), false);
  await page.getByText('Show my notes').click();
  assert.equal(await page.locator('.reveal .written').innerText(), 'My private plan for the answer');
  await rating(page, 'Getting there').check({ force: true });
  await button(page, 'Finish').click();
  assert.equal(await page.locator('#stage h2').innerText(), 'Getting there');
  await button(page, 'Back to the workbench').click();
  assert.equal(await page.locator('#active-status').innerText(), 'Getting there');
  assert.equal(await page.locator('#desk-rating').getByRole('radio', { name: 'Getting there' }).isChecked(), true);
  await until(page, name => localStorage.getItem(name)?.includes('"getting"'), key);
  // One question is no session, so it is not in the history.
  assert.deepEqual((await saved(page)).sessions, []);
});

scenario('the history shows change over time and can be cleared with an undo', async (page, host) => {
  await page.addInitScript(name => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const session = (day, ratings) => ({ at: '2026-11-0' + day + 'T10:00:00.000Z', prepId: 'x', title: 'Data analyst', focus: day % 2 ? 'job' : 'technical',
      items: ratings.map(rating => ({ question: 'sql-last-seat', rating, seconds: 60 })) });
    localStorage.setItem(name, JSON.stringify({ version: 2, active: null, preps: {}, sessions: [
      session(1, ['shaky', 'shaky', 'getting']), session(2, ['shaky', 'getting', 'getting']), session(3, ['ready', 'getting', 'getting']), session(4, ['ready', 'ready', 'getting'])] }));
  }, key);
  await page.goto(host.url + '#/interview/practice');
  assert.equal(await page.locator('.practice-trend').innerText(), 'Rated ready: 0% of answers in your first 2 sessions, 50% in the last 2.');
  assert.deepEqual(await page.locator('.session-list time').allInnerTexts(), ['4 Nov', '3 Nov', '2 Nov', '1 Nov']);
  await button(page, 'Clear history').click();
  assert.match(await page.locator('.practice-history').innerText(), /Nothing here yet/);
  assert.equal(await page.evaluate(name => localStorage.getItem(name), key), null);
  await button(page, 'Undo').click();
  assert.equal(await page.locator('.session-list li').count(), 4);
  assert.equal((await saved(page)).sessions.length, 4);
});

scenario('practice fits a small phone', async (page, host) => {
  await start(page, host, { count: 8 });
  for (const step of [0, 1, 2]) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'question ' + step);
    assert.equal(await page.evaluate(() => scrollY), 0);
    for (const box of await page.locator('#practice :is(button, .rating, summary)').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height))) assert.ok(box >= 44, String(box));
    await rating(page, 'Ready').check({ force: true });
    await button(page, 'Next question').click();
  }
  await button(page, 'End practice').click();
  assert.equal(await page.locator('#stage h2').innerText(), 'You rated all 3 ready');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}, { viewport: { width: 320, height: 640 } });
