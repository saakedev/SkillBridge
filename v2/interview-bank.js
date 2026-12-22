'use strict';

// Interview questions and the rules that pick them, exposed as
// window.SkillBridgeBank. No DOM access and no storage, so it also runs in Node.
// Questions are fixed text written for SkillBridge: nothing here is generated,
// and the same input always gives the same questions in the same order.
(() => {
  // Rows are [id, question, what a strong answer covers, follow-ups]. Ids are
  // meant to be saved with people's notes, so never change or reuse one.
  const behavioural = {
    ownership: ['Ownership', [
      ['own-start-to-finish', 'Tell me about something you owned from the first idea through to people using it. Where did your responsibility start and stop?',
        ['Which decisions were yours and which you took to someone else', 'How you knew it worked, beyond the fact that it shipped', 'What you did about it after release'],
        ['Who looks after it now, and what did you hand over?', 'What would have gone wrong if you had stopped at release?']],
      ['own-nobodys-job', 'Tell me about a problem that was nobody’s job until you picked it up.',
        ['How you noticed it and what it was costing', 'How you checked you were not stepping on anyone’s toes', 'How it was kept fixed once you moved on'],
        ['What did you put down to make time for it?', 'Did anyone tell you to leave it alone?']],
      ['own-built-less', 'Describe a time you built much less than you were asked for, or talked people out of building something at all.',
        ['The need behind the request', 'What you offered instead and how you made the case', 'Whether the smaller version turned out to be enough'],
        ['How did the person who asked for it react?']],
      ['own-unglamorous-work', 'What is the least glamorous work you have done to keep something healthy, and why was it worth doing?',
        ['The risk or the daily friction it removed', 'How you justified the time against new features', 'What was measurably better afterwards'],
        ['How did you decide it was done?', 'How did you stop it from needing doing again?']],
    ]],
    conflict: ['Disagreement', [
      ['conflict-did-not-win', 'Tell me about a technical disagreement where you did not get your way. What did you do next?',
        ['The other person’s position, put fairly', 'The evidence you each brought', 'How you worked with the decision once it was made'],
        ['Looking back, who was right, and how do you know?', 'What would have made you raise it again?']],
      ['conflict-changed-mind', 'When did a colleague last change your mind about something you felt strongly about?',
        ['What you believed at first, and why', 'The specific argument or evidence that moved you', 'What you did differently from then on'],
        ['How long did it take you to come round?']],
      ['conflict-said-no', 'Tell me about a time you told someone senior that their request was a bad idea, or could not be done in the time.',
        ['What you knew that they did not', 'The options you put in front of them, not only the refusal', 'What was agreed and whether it held'],
        ['How did you choose the moment to say it?', 'What would you have done if they had insisted?']],
      ['conflict-rough-start', 'Describe a working relationship that started badly. What did you change about how you worked with that person?',
        ['Your own part in the friction', 'A concrete change, such as agreeing how to review each other’s work', 'How it stood by the end, even if it was only workable'],
        ['What would they say about working with you?']],
    ]],
    failure: ['Mistakes and setbacks', [
      ['failure-broke-something', 'Tell me about something you broke. Start from the moment you realised.',
        ['Who you told, and how soon', 'What you did to limit the damage before finding the cause', 'The change that makes a repeat less likely'],
        ['What did you think was happening at first?', 'What would have caught it earlier?']],
      ['failure-wrong-call', 'What is a decision you made for good reasons that turned out to be wrong? When did you find out?',
        ['Why it looked right with what you knew then', 'The first sign that it was wrong', 'What it cost to change course'],
        ['Was there a sign you ignored?', 'What do you check now that you did not check then?']],
      ['failure-never-used', 'Tell me about work of yours that was cancelled, or that nobody ended up using.',
        ['Why it was stopped, without blaming someone who is not in the room', 'What could have shown it sooner and more cheaply', 'Anything that was worth keeping'],
        ['When did you first suspect it?']],
      ['failure-spoke-up-late', 'Tell me about a time you knew something was going wrong and raised it too late.',
        ['What you saw and when you saw it', 'An honest reason for the delay', 'How you raise problems now'],
        ['What did the delay cost the people relying on you?', 'What would have made it easier to say sooner?']],
    ]],
    ambiguity: ['Ambiguity', [
      ['ambiguity-vague-goal', 'Tell me about a time you were given a goal with almost no detail. What were the first three things you did?',
        ['The questions you asked, and who you asked', 'What you assumed and how you made that visible', 'The first small thing you put in front of someone'],
        ['Which of your assumptions turned out to be wrong?']],
      ['ambiguity-decided-early', 'Describe a decision you had to make before you had the information you wanted.',
        ['How costly the decision would have been to reverse', 'What you did find out in the time you had', 'What you watched for afterwards to know if it was wrong'],
        ['What would you have needed to see to wait?']],
      ['ambiguity-goal-moved', 'Tell me about a time the goal changed halfway through the work. What did you keep and what did you throw away?',
        ['How you found out what had really changed', 'How you chose what to salvage', 'How you reset expectations on dates and scope'],
        ['How did the rest of the team take it?', 'Could you have built it so that the change hurt less?']],
      ['ambiguity-first-estimate', 'How did you estimate the last piece of work that was unlike anything you had done before? How close were you?',
        ['How you broke it down or ran a short experiment first', 'A range or a confidence level, not a single date', 'The real figure, and why it was different'],
        ['Who was relying on the estimate, and when did you tell them it had moved?']],
    ]],
    deadlines: ['Deadlines and priorities', [
      ['deadline-missed', 'Tell me about a deadline you missed.',
        ['When you knew, compared with when you said so', 'What you offered instead of the original plan', 'What you changed about planning afterwards'],
        ['Who was affected, and how did they find out?']],
      ['deadline-what-to-drop', 'Describe a time you had to ship by a fixed date and could not fit everything in. How did you decide what to drop?',
        ['What the date was protecting', 'How you ranked the work, and who agreed', 'What you would not cut, such as tests or security, and why'],
        ['What happened to the things you dropped?', 'Did you regret any of the cuts?']],
      ['deadline-two-urgent-asks', 'Two people each tell you their request is the urgent one. Tell me about a time that happened.',
        ['How you compared the cost of delaying each one', 'How you got the two people to talk, or a decision from someone who could make it', 'What you told the person who had to wait'],
        ['How do you keep track of what you have promised?']],
      ['deadline-shortcut', 'Tell me about a shortcut you took on purpose to hit a date. What happened to it?',
        ['Why the shortcut was acceptable for a while', 'How you recorded it and contained the risk', 'Whether it was paid back, and what it cost in the meantime'],
        ['How did you explain the debt to people who do not write code?']],
    ]],
    feedback: ['Feedback', [
      ['feedback-hard-to-hear', 'What is the most useful piece of criticism you have been given at work? What did you do with it?',
        ['The feedback in plain words, including the uncomfortable part', 'Your first reaction, honestly', 'Something specific you do differently now'],
        ['How would someone who works with you notice the change?']],
      ['feedback-gave-difficult', 'Tell me about a time you had to tell a colleague something they did not want to hear.',
        ['Why it needed saying, and why by you', 'How you kept to what you had seen, not who they are', 'What happened between you afterwards'],
        ['What would you phrase differently now?']],
      ['feedback-code-review', 'Tell me about a code review that changed how you write code.',
        ['The code before the review and what the reviewer saw in it', 'Why the point went beyond that one change', 'How you review other people’s work as a result'],
        ['Do you ever push back on review comments? Give me an example.']],
      ['feedback-asked-for-it', 'When did you last go looking for feedback instead of waiting for it?',
        ['Who you asked and why their view mattered', 'A question narrow enough to get a real answer', 'What you changed, or chose not to change, because of it'],
        ['What do you do with feedback you disagree with?']],
    ]],
    collaboration: ['Working with others', [
      ['collab-other-discipline', 'Tell me about work you did closely with someone in a different discipline, such as a designer, an analyst or a product manager. Where did your views differ?',
        ['What each of you was trying to protect', 'How you brought them in early, not at sign-off', 'A result that neither of you would have reached alone'],
        ['What did you learn about how they work?']],
      ['collab-blocked-by-team', 'Describe a time your work depended on another team that had other priorities.',
        ['How early you spotted the dependency', 'What you did to make helping you easy', 'Your fallback if they could not deliver'],
        ['At what point would you have escalated it?', 'How do things stand with that team now?']],
      ['collab-explain-simply', 'Tell me about a technical problem you had to explain to someone who does not write code. How did you know they had understood?',
        ['What they needed to decide or do with the explanation', 'What you left out on purpose', 'How you checked understanding without quizzing them'],
        ['Explain it to me now, the way you explained it to them.']],
      ['collab-handover', 'Tell me about the best or worst handover you have been part of.',
        ['What the person picking it up needed on their first day', 'What was written down and what only lived in someone’s head', 'What you do when you hand over work now'],
        ['How long was it before they stopped needing you?']],
    ]],
    learning: ['Learning', [
      ['learning-under-pressure', 'Tell me about something you had to learn quickly because the work needed it. How did you go about it?',
        ['How you chose what to learn first and what to leave out', 'How you tested your understanding on something real', 'Where you were still weak when you delivered'],
        ['Who helped you, and how did you use their time well?', 'What would you do differently with the next new tool?']],
      ['learning-unfamiliar-code', 'Tell me about a time you had to change a large codebase you had never seen before. How did you find your way around?',
        ['Starting from something that runs, such as one request or a failing test', 'How you found the people or the history that explained it', 'How you kept your first change small and safe'],
        ['What did you misread at first?']],
      ['learning-dropped-habit', 'What is something you used to believe about writing software that you no longer believe?',
        ['A real belief, with the reason you once held it', 'The experience that changed it', 'Where the old view still makes sense'],
        ['How do you talk to someone who still holds the old view?']],
      ['learning-chose-not-to', 'Tell me about a new tool or technique you looked into and decided not to use.',
        ['What problem you hoped it would solve', 'How you tried it cheaply', 'What tipped the decision, including the cost to the rest of the team'],
        ['What would make you look at it again?']],
    ]],
    leadership: ['Leadership', [
      ['lead-without-title', 'Tell me about a time you led something without being anyone’s manager.',
        ['Why people had reason to follow, other than being told to', 'How you kept everyone clear on the goal and on who was doing what', 'Credit given to the right people'],
        ['Who was hardest to bring along, and why?']],
      ['lead-helped-someone-grow', 'Tell me about someone who got better at their job partly because of you. What did you do?',
        ['Where they were at the start', 'What you let them do themselves, even when it was slower', 'A sign that they no longer needed you for it'],
        ['What did you get wrong with them?', 'What did you learn from them?']],
      ['lead-unpopular-decision', 'Describe a decision you made or backed that the team did not like.',
        ['How you heard the objections before deciding', 'How you explained the reasons and what would change your mind', 'What happened, including what the critics got right'],
        ['How did you deal with the people who still disagreed?']],
      ['lead-let-go', 'Tell me about work you handed to someone else when you could have done it faster yourself.',
        ['Why it was right for them and for the team', 'What you made clear up front: the outcome, the limits and when to check in', 'How you handled it being done differently from your way'],
        ['When did you have to step back in, if at all?']],
    ]],
    'customer-impact': ['Customer impact', [
      ['customer-watched-someone', 'Tell me about a time you watched someone use what you built. What surprised you?',
        ['What you expected them to do, and what they did', 'The change you made because of it', 'How you checked the change helped'],
        ['How often do you get to see that, and how do you make it happen?']],
      ['customer-asked-for-wrong-thing', 'Describe a time a customer asked for one thing and needed another.',
        ['How you found out what they were trying to get done', 'How you put the alternative to them without dismissing the request', 'What they said once they had used it'],
        ['What if they had insisted on the original?']],
      ['customer-numbers-disagree', 'Tell me about a time the numbers said one thing and customers were telling you another.',
        ['What each source could and could not show', 'How you looked into the gap instead of picking a side', 'What you decided, and what you measured next'],
        ['Which one do you trust first now?']],
      ['customer-good-for-few', 'Tell me about a change that helped some users and made things worse for others. How did you decide?',
        ['Who lost out, and how many of them there were', 'What you did to soften it, such as a setting, notice or a migration path', 'How you followed up after release'],
        ['How would you have known that you had got it wrong?']],
    ]],
    incident: ['Incidents and debugging', [
      ['incident-first-ten-minutes', 'Take me through the first ten minutes of the last production problem you dealt with.',
        ['How you learned about it, and how you judged how bad it was', 'Reducing the harm before chasing the cause', 'Who you told and how often'],
        ['What did you rule out, and how?', 'What would you want on a dashboard next time?']],
      ['incident-hardest-bug', 'What is the hardest bug you have tracked down? How did you narrow it down?',
        ['How you made it repeatable, or worked without being able to', 'Theories you tested and dropped, in order', 'The real cause, not only the change that hid it'],
        ['What was the clue you should have noticed sooner?', 'How did you prove that it was fixed?']],
      ['incident-what-changed-after', 'Tell me about an incident review you took part in. What changed because of it?',
        ['The contributing causes, not the name of a person', 'Actions that had an owner and were finished', 'Whether anything similar happened again'],
        ['Which action never got done, and why?']],
      ['incident-near-miss', 'Tell me about a time you caught something just before it became an incident.',
        ['What made you look', 'What would have happened otherwise', 'How you turned luck into a check, an alert or a test'],
        ['Who did you tell about it?']],
    ]],
  };

  const opening = {
    introduction: ['Introductions', [
      ['open-about-yourself', 'Tell me about yourself.',
        ['Two minutes at most: where you are now, what led there and why this role is next', 'One or two pieces of work that match the job, with a result', 'An ending that gives the interviewer something to ask about'],
        ['Which part of that work did you enjoy most?', 'What have you been doing most recently?']],
      ['open-walk-through-project', 'Pick one project on your résumé and walk me through it.',
        ['Who it was for and what problem it solved, before any technology', 'Your own part, separate from the team’s', 'One decision with a real alternative, and the result'],
        ['What would you do differently if you started again today?', 'What is the weakest part of it?']],
      ['open-strength-with-proof', 'What would the people you have worked with say you are best at?',
        ['One strength that matters for this job', 'A short example they would recognise', 'An honest limit to go with it'],
        ['And what would they say you should work on?']],
    ]],
    motivation: ['Motivation', [
      ['open-why-this-role', 'Why this role, and why here?',
        ['Something specific about the product, the team or the problem', 'A link between that and what you have already done', 'What you want to get better at here'],
        ['What would make you turn it down?', 'What do you think will be hard about it?']],
      ['open-why-moving-on', 'Why are you looking for something new?',
        ['A reason that is true and forward-looking', 'No complaints about people', 'A plain sentence for any gap or short stay, then on to the work'],
        ['What would have made you stay?']],
      ['open-know-about-us', 'What do you understand about what we do, and what would you want to find out first?',
        ['Signs you have used or read about the product', 'A sensible guess at who pays and why', 'Questions about things you could not find out from outside'],
        ['If you could change one thing about the product, what would it be?']],
    ]],
  };

  const closing = {
    'wrapping-up': ['Wrapping up', [
      ['close-questions-for-us', 'What questions do you have for me?',
        ['Two or three prepared questions suited to the person in front of you', 'At least one that builds on something said in this interview', 'A question whose answer would affect your decision'],
        ['Is there anything about the role that worries you?']],
      ['close-anything-missed', 'Is there anything we have not asked about that you would like us to know?',
        ['One relevant strength or project that has not come up', 'A clearer version of an answer you were unhappy with, if there is one', 'Short: a minute, not a second introduction'],
        ['Why did you choose that one?']],
      ['close-first-three-months', 'If you started next month, what would you want to have done by the end of your first three months?',
        ['Learning first: the people, the system and how work gets released', 'One small improvement shipped early', 'How you would check with your manager that you are on track'],
        ['What would you need from us to get there?']],
      ['close-pay-expectations', 'What are your expectations on pay?',
        ['A range you have researched for this role and place, or a polite request for theirs', 'What else matters to you, such as hours, flexibility or learning', 'Nothing you would resent accepting'],
        ['How soon could you start?']],
    ]],
  };

  // Questions for the candidate to ask, so `covers` lists what to listen for.
  const asking = {
    'ask-recruiter': ['Recruiter', [
      ['ask-recruiter-process', 'What are the remaining steps, and what does each one look for?',
        ['Named steps with rough dates', 'Whether any stage is timed, unpaid or done at home', 'How and when you will hear back'],
        ['Who will I be meeting at each step?']],
      ['ask-recruiter-why-open', 'Why is this role open now?',
        ['Growth, a replacement or a reorganisation', 'How long it has been open', 'A straight answer, not a slogan'],
        ['What happened to the last person who did it?']],
      ['ask-recruiter-pay-and-place', 'What is the pay range, and how fixed are the days in the office?',
        ['A real range, and what decides where someone lands in it', 'What is written in the contract, not only the custom', 'Any changes already planned'],
        ['How often is pay reviewed?']],
    ]],
    'ask-hiring-manager': ['Hiring manager', [
      ['ask-manager-success', 'What would make you say, six months in, that hiring me was a good decision?',
        ['Concrete outcomes, not personality traits', 'Whether the outcomes match the job posting', 'Whether they can be reached with the time and people available'],
        ['What tends to get in the way of that here?']],
      ['ask-manager-priorities', 'What is the team not doing at the moment because there is not enough time?',
        ['What the work really looks like now', 'How priorities are set, and who can change them', 'Whether upkeep ever makes it onto the plan'],
        ['How was that decided?']],
      ['ask-manager-growth', 'Tell me about someone who has grown in this team. What changed for them?',
        ['A real person and a real change', 'What the manager did to help', 'Whether growth needs a vacancy to appear first'],
        ['How do you give feedback between reviews?']],
      ['ask-manager-hard-part', 'What is the hardest part of this job that the posting does not mention?',
        ['Whether you get a candid answer', 'Something you could live with', 'What has been tried so far'],
        ['How could I help with that early on?']],
    ]],
    'ask-peer': ['Future teammate', [
      ['ask-peer-change-to-production', 'What happened between your last change being written and users having it?',
        ['How long it took, and where it waited', 'Tests and reviews that people trust', 'How a bad release is undone'],
        ['Which part of that would you fix first?']],
      ['ask-peer-on-call', 'What does being on call look like, and what happened the last time someone was paged?',
        ['How often it comes round, the hours and the pay', 'Whether the cause was fixed or only silenced', 'How new people are eased in'],
        ['How often is someone woken up?']],
      ['ask-peer-disagreement', 'How did the team settle its last technical disagreement?',
        ['Whether a decision was made and written down', 'Whether quieter people were heard', 'Whether it was settled by evidence or by rank'],
        ['Would you have settled it the same way?']],
      ['ask-peer-surprise', 'What surprised you most after you joined?',
        ['The gap between the interview and the job', 'How they talk about their colleagues', 'Good surprises as well as bad'],
        ['What would make you leave?']],
    ]],
    'ask-leadership': ['Founder or senior leader', [
      ['ask-leader-bet', 'What does the company have to get right in the next year?',
        ['One or two clear bets, not ten priorities', 'How this team’s work links to them', 'What happens if they do not come off'],
        ['How will the team know if it is working?']],
      ['ask-leader-money', 'How does the company make money today, and how long can it run on what it has?',
        ['A clear answer about revenue or funding', 'Openness about risk', 'Whether hiring depends on something that has not happened yet'],
        ['What would make you slow down hiring?']],
      ['ask-leader-changed-mind', 'What have you changed your mind about in the past year?',
        ['A real example with a consequence', 'Whether people further down were able to influence it', 'How the change was explained'],
        ['Who changed your mind?']],
    ]],
  };

  // Whole-word patterns, bounded by hand because \b treats an accented letter as a
  // boundary. The same letters as in posting-match.js.
  const edge = '[\\w\\u00c0-\\u024f\\u0300-\\u052f]';
  const word = (source, flags = 'imu') => new RegExp('(?<!' + edge + ')(?:' + source + ')(?!' + edge + '|\\+\\+|#)', flags);
  const exact = source => word(source, 'mu');

  // key: [name, patterns that name the skill in one requirement, questions].
  // Names that are also ordinary words (Go, React, Spring) need their capital
  // letter and a neighbour that makes the meaning clear. posting-match.js has
  // the fuller rules for a whole posting; a unit test keeps the two in step.
  const technical = {
    html: ['HTML', [word('x?html5?|semantic markup')], [
      ['html-button-link-or-div', 'When does it matter whether you use a button, a link or a div with a click handler?',
        ['A link goes somewhere, a button does something on the page', 'Native elements bring focus, keyboard activation and a role without extra work', 'A div needs a role, tabindex and Enter and Space handling just to catch up'],
        ['What would a screen reader announce for each one?', 'When is ARIA still needed?']],
      ['html-form-field-errors', 'Write out the markup for a form field that has help text and can show a validation error. Why each part?',
        ['A label tied to the input with for and id', 'Help and error text linked with aria-describedby, and aria-invalid set when it fails', 'The right type, name and autocomplete so browsers and phones can help'],
        ['Where should focus go when the form is submitted with three errors?']],
      ['html-script-loading', 'What is the difference between a plain script tag, defer and async?',
        ['A plain script stops the parser while it downloads and runs', 'defer runs after parsing, in document order', 'async runs as soon as it arrives, so the order is not guaranteed'],
        ['What does type="module" do by default?', 'Which would you use for analytics, and why?']],
      ['html-page-jumps', 'A product page jumps around as it loads and the main image arrives late. What do you look for in the HTML?',
        ['width and height, or an aspect ratio, so the space is reserved', 'The main image not lazy loaded, and possibly marked fetchpriority="high"', 'srcset and sizes so that phones do not fetch a desktop file', 'Banners or ads inserted above the content'],
        ['Which measurements would you compare before and after?']],
      ['html-dialog-or-custom', 'You need a modal. Do you use the dialog element or build your own, and what do you have to handle either way?',
        ['showModal() makes the rest of the page inert and closes on Escape', 'Both need an accessible name and a sensible place for focus to land', 'A custom version has to trap focus, block the background and give focus back itself'],
        ['Does this need to be a modal at all? What else could it be?']],
    ]],
    css: ['CSS', [word('css3?|scss|sass')], [
      ['css-style-not-applied', 'You write a rule and nothing changes on the page. How do you find out why?',
        ['The browser inspector shows whether the rule matched and what beat it', 'The cascade in order: origin and importance, layers, specificity, then source order', 'Some properties do nothing in context, such as width on an inline element'],
        ['When is !important reasonable?']],
      ['css-grid-or-flexbox', 'How do you choose between grid and flexbox? Describe a screen where you would use both.',
        ['Grid sets rows and columns from the container', 'Flexbox shares out space along one line and lets the content decide', 'A concrete example, such as a grid page with a flex toolbar inside it'],
        ['How would you make a card grid respond to width without media queries?']],
      ['css-z-index-loses', 'A dropdown has z-index: 9999 and still appears behind the header. What is going on?',
        ['z-index only competes inside the same stacking context', 'transform, opacity below 1 and isolation all create a new context', 'The fix is to move the element or change the context, not to pick a bigger number', 'overflow: hidden on a parent can look like the same bug'],
        ['How would you stop this from happening across a whole app?']],
      ['css-sideways-scroll', 'A page scrolls sideways on a small phone. How do you track down the cause?',
        ['Find the element that is wider than the viewport, not the one that looks wrong', 'Usual causes: fixed widths, long unbroken text, 100vw, or flex and grid items that will not shrink', 'min-width: 0 and overflow-wrap fix it at the source, while hiding overflow on the body only hides it'],
        ['Why does a flex item refuse to shrink below its content by default?']],
      ['css-organise-for-team', 'How would you organise the CSS for an app that five people change every week?',
        ['Shared values for colour, spacing and type as custom properties', 'One agreed way to keep styles local, such as modules, a naming rule or cascade layers', 'How someone can tell that a rule is safe to delete'],
        ['What would you do first with a 6,000-line stylesheet nobody dares to touch?']],
    ]],
    javascript: ['JavaScript', [word('javascript|ecmascript|es6\\+?|es20\\d\\d\\+?'), exact('(?<!\\.)(?<!(?:Node|Vue|Next|Nuxt|Angular|Express|React|Nest|Three|Ember) )JS')], [
      ['js-event-loop-order', 'A function sets a zero-delay timer, resolves a promise with a callback, then logs a line. In what order do the three run, and why?',
        ['The rest of the current code runs first', 'Promise callbacks are microtasks, which run before the next task', 'The timer waits for a later turn, and zero means “no sooner than”'],
        ['What does the user see if one of those callbacks takes two seconds?']],
      ['js-closures', 'What is a closure, and when has one caught you out?',
        ['A function keeps access to the variables around it, not a copy of their values', 'Stale values in long-lived callbacks, or one var shared by every pass of a loop', 'It can keep large objects in memory for as long as the function lives'],
        ['How does let in a for loop change this?']],
      ['js-out-of-order-responses', 'A search box sends a request on every keystroke and sometimes shows results for an older query. How do you fix it?',
        ['Responses can arrive in a different order from the requests', 'Cancel the previous request with AbortController, or ignore any answer that is not for the latest query', 'Debouncing cuts the number of requests but does not fix the order'],
        ['What should the user see while it loads, and when it fails?']],
      ['js-tab-gets-slower', 'A single-page app gets slower the longer the tab stays open. How do you investigate?',
        ['Heap snapshots before and after repeating one action', 'Listeners, timers and subscriptions that are never removed', 'Detached DOM nodes still held by a variable, or a cache with no limit'],
        ['How would you stop it from coming back?']],
      ['js-async-errors', 'How do you handle errors in async code so that they are neither swallowed nor reported twice?',
        ['A promise nobody awaits or returns fails where no one is listening', 'fetch only rejects on network failure, so check response.ok', 'Catch where you can do something useful, and let the rest travel up to one place that reports it'],
        ['Three requests run together and one fails. What do you want to happen?']],
    ]],
    react: ['React', [word('react(?:\\.?js| js)|reactjs|jsx'), exact('React(?! ?-?Native)(?!(?<=(?:^|[.!?:;])\\s{0,8}(?:[-*•] ?)?React) (?:to|quickly|swiftly|fast|promptly|calmly) )'), exact('(?<=^|[,/(] ?)react(?= ?(?:[,/)]|$))')], [
      ['react-where-state-lives', 'How do you decide where a piece of state should live?',
        ['Work out what can be calculated instead of stored', 'Keep it in the closest component that everything using it shares', 'Filters and tabs often belong in the URL, so a link or a refresh keeps them', 'Server data is a cache with its own rules, not ordinary UI state'],
        ['When would you bring in a state library or context?']],
      ['react-without-effects', 'When do you not need useEffect?',
        ['Values that can be calculated while rendering', 'Work caused by a click or a submit, which belongs in the handler', 'Resetting a component when an ID changes, which a key does better', 'Effects are for syncing with something outside React'],
        ['What does the function returned from an effect do, and when does it run?']],
      ['react-wrong-row-after-delete', 'In an editable list, deleting one row leaves the wrong text in the others. What do you check first?',
        ['Whether the array index is used as the key', 'React keeps state with the key, so state stays at the position and not with the item', 'Use a stable ID from the data, created once and not on each render'],
        ['When is an index key fine?']],
      ['react-laggy-typing', 'Typing into a form has become laggy. How do you find the cause before you change anything?',
        ['Record a few keystrokes in the React profiler and check with a production build', 'See which components render on each key, and why', 'Move state closer to the input or split the component before reaching for memo', 'Long lists may need virtualising or a deferred value'],
        ['When does memoising make things worse?', 'How would you show that it is fixed?']],
      ['react-server-or-browser', 'What would make you render a page on the server and not only in the browser?',
        ['Content appears sooner on slow devices, and crawlers can read it', 'The page still has to hydrate, so it can look ready before it responds', 'Output that differs between server and browser causes mismatches', 'It adds a server to run, cache and pay for'],
        ['Which parts of a dashboard behind a login would gain from it?']],
    ]],
    typescript: ['TypeScript', [word('typescript'), exact('TS(?= ?/ ?JS)|(?<=JS ?/ ?)TS')], [
      ['ts-any-or-unknown', 'What is the difference between any and unknown, and where would you use each?',
        ['any switches checking off and spreads to whatever it touches', 'unknown accepts anything but must be narrowed before use', 'unknown suits caught errors and parsed JSON; any is a last resort to contain'],
        ['How would you find and remove the any types in an existing codebase?']],
      ['ts-types-lied', 'Your types say a field is always a string, but in production it is undefined. How did that happen, and what do you change?',
        ['Types are erased, so nothing checks the data at run time', 'Casting a response with as is a promise, not a check', 'Validate where data enters and derive the type from that check'],
        ['Where else does untrusted data enter a typical web app?', 'What does noUncheckedIndexedAccess catch?']],
      ['ts-impossible-states', 'How would you type a request that can be loading, failed or loaded, so that a mixture cannot be written?',
        ['A union of object types with one literal field that tells them apart', 'Narrowing on that field gives access to the data or the error', 'A never check makes the compiler complain when a new state is not handled'],
        ['What goes wrong with three optional fields and a boolean?']],
      ['ts-typed-pick', 'Type a function that takes an object and a list of its keys and returns just those fields.',
        ['A generic T for the object and K extends keyof T for the keys', 'A return type of Pick<T, K>, so callers get exact fields', 'Callers should not need to write any type arguments'],
        ['When do generic types stop being worth it?']],
      ['ts-strict-migration', 'You join a project with strict mode off, and switching it on gives 3,000 errors. What is your plan?',
        ['Stop new problems first, then work through the old ones', 'One flag at a time, or folder by folder, with strictNullChecks as the big one', 'Avoid silencing errors with any or !, which hides the bugs you came for', 'Start where bad data does the most harm'],
        ['How do you keep the team willing to carry on after the first week?']],
    ]],
    node: ['Node.js', [word('node[. -]?js'), exact('Node(?= ?(?:[,/;)]|$|and |or |backend|developer|services?|v?\\d))')], [
      ['node-one-slow-endpoint', 'One endpoint makes every other endpoint slow. How is that possible in Node.js, and how do you confirm it?',
        ['Your JavaScript runs on one thread, so long synchronous work blocks every request', 'Measure event loop delay and take a CPU profile under load', 'Break the work up, or move it to a worker thread or a queue', 'Rule out a shared limit such as an exhausted database pool'],
        ['Would adding more instances fix it?']],
      ['node-large-files', 'How would you let users upload a 2 GB file without the server running out of memory?',
        ['Stream it to storage and never hold the whole file', 'Use pipeline so that backpressure and errors are handled', 'Enforce a size limit while reading, not from the header alone', 'Consider letting the browser upload straight to object storage with a signed URL'],
        ['What happens when the connection drops at 90%?']],
      ['node-error-handling', 'How do you structure error handling in an HTTP service?',
        ['Separate expected failures, such as bad input, from bugs', 'Turn errors into status codes in one place', 'Log detail with a request ID and send the client only what helps them', 'After an uncaught exception, log it and restart, because the state is unknown'],
        ['How would you trace one failed request across two services?']],
      ['node-graceful-shutdown', 'What should your service do when it receives SIGTERM during a deploy?',
        ['Stop taking new work while requests in progress finish', 'Set a deadline shorter than the platform’s kill timeout', 'Close database pools, queue consumers and timers, then exit'],
        ['How would you test this before you rely on it?']],
      ['node-vulnerable-package', 'A package you depend on has a critical advisory and no fixed version. What do you do?',
        ['Work out whether your code can reach the vulnerable part', 'Reduce the risk now: block the input, turn the feature off, or override or patch the version', 'Record it and check back, so that the workaround does not become permanent'],
        ['How do you decide whether to add a dependency in the first place?']],
    ]],
    python: ['Python', [word('python(?: ?3(?:\\.\\d+)?)?')], [
      ['python-mutable-default', 'What goes wrong when you use an empty list as a default argument?',
        ['The default is created once, when the function is defined', 'Every call that relies on it shares the same list', 'Default to None and create the list inside'],
        ['Where else have you seen shared state surprise someone?']],
      ['python-generators', 'When would you write a generator and not return a list?',
        ['Items are produced one at a time, so memory stays flat on large input', 'It can be read only once and has no length', 'Errors appear while iterating, not when the function is called'],
        ['How would you use one to process a 50 GB log file?']],
      ['python-five-hundred-calls', 'A script calls 500 URLs one after another and takes ten minutes. How do you speed it up? What changes if the work is number crunching?',
        ['Waiting on the network suits threads or asyncio', 'Limit how many run at once, and set timeouts and retries', 'In standard CPython the GIL stops threads from speeding up pure Python maths, so use processes or a compiled library'],
        ['How do you handle 12 of the 500 failing?']],
      ['python-works-on-my-machine', 'Your project runs for you and fails for a colleague. How do you set up a Python project so that this is rare?',
        ['One virtual environment per project', 'The Python version declared and exact dependency versions locked', 'CI installs from scratch the same way a person would'],
        ['How do you upgrade dependencies without breaking things?']],
      ['python-suddenly-slow', 'A data script that took a minute now takes an hour. What do you do before rewriting anything?',
        ['Profile it, with cProfile or py-spy, to see where the time goes', 'Check whether the input grew', 'Look for work that grows with the square of the input, such as searching a list inside a loop', 'Look for one query or request per row'],
        ['The profile points at a library call. What next?']],
    ]],
    sql: ['SQL', [word('(?:t-|pl/|pg)?sql(?:ite)?(?: server)?|postgres(?:ql)?|mysql|mariadb|plpgsql|tsql')], [
      ['sql-total-doubled', 'Someone adds a join to a report and the revenue total doubles. What happened, and how do you fix it?',
        ['A one-to-many join repeats each order before the sum', 'Aggregate the many side first, or use EXISTS if you only need to filter', 'DISTINCT hides the problem and can drop genuine repeats', 'Compare row counts before and after the join'],
        ['How would you stop a wrong number like that reaching people again?']],
      ['sql-query-got-slow', 'A query that was fast last month is slow today. How do you find out why?',
        ['Read EXPLAIN ANALYZE and compare estimated rows with actual rows', 'The data grew or its statistics went stale, so the plan changed', 'A function or cast on a column can stop an index from being used', 'It may be waiting on a lock, not working'],
        ['It is only slow for one customer. What does that suggest?']],
      ['sql-which-indexes', 'How do you decide which indexes to add, and which to leave out?',
        ['Start from the real queries: what they filter, join and sort on', 'Column order matters: columns tested for equality usually go before ranges', 'Every index slows writes and takes space, so remove the ones nothing uses'],
        ['Why might the database ignore an index you added?']],
      ['sql-last-seat', 'Two people book the last seat at the same moment. How do you make sure that only one succeeds?',
        ['Checking and then inserting is a race, even inside a transaction at the usual default isolation level', 'Let the database decide: a unique constraint, or an update that only succeeds while seats remain', 'Row locks or serialisable isolation also work, at the cost of waiting or retrying'],
        ['What does the person who lost see?']],
      ['sql-rename-live-column', 'How would you rename a column on a busy table without downtime?',
        ['Old and new versions of the app run side by side during a deploy', 'Add the new column, write to both, copy old rows in batches, move reads, then drop the old one', 'Set a lock timeout so the change cannot queue behind a long query and block everyone', 'Each step before the drop can be undone on its own'],
        ['How do you know nothing still reads the old column?']],
    ]],
    api: ['API design', [word('restful|openapi|swagger|(?:rest|http|web) ?-?apis?|api[- ](?:design|development)|(?:design|build|develop|maintain|ship)(?:ing|s)?(?: [\\w-]+){0,2} apis?'), exact('REST(?! OF)')], [
      ['api-error-responses', 'What does a good error response from an API look like?',
        ['A status code that separates the caller’s mistake from yours', 'A stable machine-readable code and a message a person can act on', 'Every invalid field at once, not one per attempt', 'A request ID, and no stack traces'],
        ['When do you return 404 and not 403?']],
      ['api-pagination', 'A list changes constantly and clients page through it. Would you use offsets or cursors?',
        ['Offsets skip or repeat items when rows are added or removed', 'Large offsets get slow, because the database still walks past the skipped rows', 'A cursor needs a stable, unique sort order', 'Cursors cannot jump to page 40, which may or may not matter'],
        ['What goes into the cursor, and should clients be able to read it?']],
      ['api-charged-twice', 'A client times out while sending a payment and sends it again. How does your API avoid charging twice?',
        ['The client sends an idempotency key that stays the same across retries', 'The key and the first result are stored, and a repeat gets that result back', 'A unique constraint handles two copies that arrive together', 'The same key with a different body is an error'],
        ['Which HTTP methods should be safe to repeat anyway?', 'How long do you keep the keys?']],
      ['api-change-used-field', 'You need to change the type of a field that other teams already use. How do you go about it?',
        ['Add a new field next to the old one', 'Find out who still reads the old one from logs, not from memory', 'Announce an end date and help people move', 'Save a new version for changes that cannot be additive'],
        ['One team never moves. What do you do?']],
      ['api-other-customers-invoice', 'A user changes the ID in a URL and sees another customer’s invoice. What was missing, and how do you stop that kind of bug everywhere?',
        ['Being signed in is not the same as being allowed to see this record', 'Check ownership on the server for each object, ideally by scoping every query to the caller', 'Hard-to-guess IDs help a little but are not a permission check', 'Tests that sign in as a second user and expect to be refused'],
        ['What do you do about the invoices that were already seen?']],
    ]],
    docker: ['Docker', [word('docker(?:files?|[- ]compose)?|containeri[sz](?:e|ed|ing|ation)')], [
      ['docker-instruction-order', 'Why does the order of lines in a Dockerfile matter?',
        ['Each step is cached, and a change makes every later step run again', 'Copy the dependency list and install before copying the source', 'A file added in one step and deleted in the next is still in the image'],
        ['How would you pass a private token to the build without leaving it in the image?']],
      ['docker-huge-image', 'An image is 1.8 GB and deploys slowly. How do you bring it down?',
        ['Look at the size of each layer before guessing', 'Build in one stage and copy only the result into a small final one', 'Use a .dockerignore, and clean package caches in the step that fills them', 'Very small bases have a price: no shell to debug with, or a different C library'],
        ['What else gets better when the image is smaller?']],
      ['docker-localhost-database', 'An app works on your laptop, but inside a container it cannot reach the database on localhost. Why?',
        ['Inside the container, localhost is the container itself', 'Put both on one network and use the service name', 'To reach the host machine, use its special hostname or address', 'In the other direction, a server must listen on 0.0.0.0 to be reachable from outside'],
        ['The service name resolves but the connection is refused. What next?']],
      ['docker-exits-at-once', 'A container stops a second after it starts. How do you find out why?',
        ['Read its logs and exit code before changing anything', 'The container lives only as long as its main process', '137 means it was killed, often for memory; 127 means the command was not found', 'Start it with a shell as the entry point and run the command by hand'],
        ['It only happens in production. How does that change your approach?']],
      ['docker-before-production', 'What would you change in a tutorial Dockerfile before running it in production?',
        ['Run as a user other than root', 'Pin the base image, and rebuild regularly to pick up patches', 'Keep secrets out of layers and build arguments', 'Handle the stop signal, and give the platform a way to check health'],
        ['How would you know that a base image has a known vulnerability?']],
    ]],
    aws: ['AWS', [word('aws(?: lambda)?|amazon web services|cloudformation|cloudwatch'), exact('EC2|S3|ECS|RDS')], [
      ['aws-access-to-bucket', 'How should an app running on AWS get access to an S3 bucket?',
        ['A role attached to the compute, which gives out temporary credentials', 'No long-lived keys in code, images or environment variables', 'A policy limited to the actions and the bucket or prefix it needs'],
        ['Someone finds an old access key in a repository. What do you do first?']],
      ['aws-lambda-no-internet', 'A Lambda function attached to a VPC can no longer call an external API. What do you check?',
        ['Functions in a VPC get no public IP, so they need a private subnet that routes to a NAT gateway', 'Route tables, then security group and network ACL rules', 'Whether it needs the VPC at all, or only a VPC endpoint to reach an AWS service', 'The function timeout can hide the real network error'],
        ['How would you tell a blocked connection from a slow one?']],
      ['aws-choose-compute', 'Lambda, containers on ECS or an EC2 instance: which would you pick for a small API with uneven traffic, and what would change your mind?',
        ['Lambda scales to zero, but has cold starts, time limits and can open too many database connections', 'ECS on Fargate suits steady services, and you pay while they sit idle', 'EC2 gives control and leaves patching and scaling to you', 'What the team can already operate counts too'],
        ['How would you protect a small database from a sudden burst of Lambda calls?']],
      ['aws-bill-doubled', 'The AWS bill doubled this month. How do you find out why?',
        ['Group the cost by service, then by usage type, account and tag', 'Usual suspects: NAT and data transfer, log ingestion, forgotten instances and snapshots', 'Match the start date to a deploy or a change in traffic', 'Set a budget alert so that next time you hear on day two'],
        ['How would you explain the fix to someone who only sees the total?']],
      ['aws-zone-goes-down', 'What happens to your app if one Availability Zone goes down?',
        ['App instances in at least two zones behind a load balancer, with room to carry the load', 'A Multi-AZ database fails over, but connections drop and the app has to reconnect', 'Single-zone parts that are easy to miss, such as one NAT gateway or a cache', 'A failover nobody has tried is a guess'],
        ['When is a single zone the right choice?']],
    ]],
    pandas: ['Pandas', [word('pandas')], [
      ['pandas-edit-filtered-rows', 'You filter a DataFrame, change a column in the result, and the original stays the same. Is that what you would expect?',
        ['In older versions the result could be a view or a copy, which is what SettingWithCopyWarning was about', 'With copy-on-write, the default from pandas 3, the original is never changed this way', 'Use one .loc call with the filter and the column to change the original', 'Call .copy() when you mean to work on a separate table'],
        ['How would you check which behaviour a codebase relies on before upgrading?']],
      ['pandas-merge-adds-rows', 'After a merge you have more rows than you started with. How do you find out why, and how do you catch it next time?',
        ['Repeated keys on the side you thought was unique', 'Missing keys match each other in a pandas merge', 'validate="many_to_one" raises an error when the assumption is wrong', 'indicator=True shows which side each row came from'],
        ['Some rows did not match at all. What do you check?']],
      ['pandas-missing-values', 'How do you decide what to do with missing values?',
        ['Find out why they are missing, because the reason decides the treatment', 'Dropping, filling and flagging each change the result, so say which you used', 'A missing value turns an integer column into floats unless you use a nullable type', 'Report how many rows were affected'],
        ['When is filling with the average misleading?']],
      ['pandas-slow-apply', 'A step that uses apply on every row takes 20 minutes. How would you speed it up?',
        ['Replace row-by-row Python with operations on whole columns', 'Turn lookups into a map or a merge, and conditions into where or select', 'Compare both versions on a sample to show the answers match'],
        ['When would you move off pandas altogether?']],
      ['pandas-file-too-big', 'A 6 GB CSV does not fit in memory on your laptop. What are your options?',
        ['Read only the columns you need, with smaller types', 'Process it in chunks when the result can be combined', 'Convert it to Parquet, or query the file with a tool such as DuckDB', 'Work on a sample first, and say how it was taken'],
        ['Which calculations cannot simply be added up across chunks?']],
    ]],
    statistics: ['Statistics', [word('statistics|statistical (?:analysis|methods?|model+ing|tests?|testing|inference)|a/b[- ]test(?:s|ing)?|hypothesis testing|regression analysis')], [
      ['stats-explain-p-value', 'Explain a p-value to a product manager who has to make a decision with it.',
        ['How often you would see a gap at least this big if the change did nothing', 'It is not the chance that the change works', 'It says nothing about whether the effect is big enough to matter', 'A range for the effect is usually more useful'],
        ['They ask, “So are we 95% sure?” What do you say?']],
      ['stats-stop-test-early', 'An A/B test planned for two weeks is significant on day two, and someone wants to stop it. What do you say?',
        ['Checking repeatedly and stopping at the first good result produces many false wins', 'The length was set by the sample needed to see the effect', 'Two days miss weekly patterns and the novelty wearing off', 'If early stopping matters, plan for it with a sequential method'],
        ['When would you stop a test early?']],
      ['stats-average-misleads', 'Average order value rose 20%, but most customers spend the same as before. How can both be true?',
        ['A few very large orders can move an average', 'Show the median, percentiles or the whole distribution', 'The mix of customers may have changed while no group did', 'Check for data errors before looking for a story'],
        ['Which number would you put in the report?']],
      ['stats-feature-and-churn', 'Customers who use a feature cancel less. Should we push everyone to use it?',
        ['Keener customers may be more likely both to use it and to stay', 'It may work the other way: people planning to leave stop using things', 'A randomised nudge would test the claim', 'Comparing similar customers helps, but cannot rule out what you did not measure'],
        ['An experiment is not possible. What is the next best evidence?']],
      ['stats-no-difference-found', 'A test finds no significant difference. What can you conclude?',
        ['Not that the two versions are the same', 'The interval shows which effects are still plausible', 'A small sample may have had little chance of finding a useful effect', 'The decision can still rest on cost or simplicity'],
        ['How would you choose the sample size for the next one?']],
    ]],
    ml: ['Machine learning', [word('machine learning|scikit-learn|sklearn|predictive model(?:s|l?ing)?|xgboost'), exact('(?:AI ?/ ?)?ML(?! ?Ops)')], [
      ['ml-too-good-offline', 'A model scores 99% in testing and does badly in production. What do you suspect first?',
        ['A feature that is only known after the outcome has happened', 'Scaling or feature selection fitted on all the data before splitting', 'A random split where time or the same customer links both sides', 'Features calculated differently in training and in production'],
        ['How would you build the split for data that arrives over time?']],
      ['ml-rare-fraud', 'One transaction in 200 is fraud. How do you tell whether a fraud model is any good?',
        ['Always answering “not fraud” is 99.5% accurate, so accuracy is no use here', 'Precision and recall, and how they trade off as the threshold moves', 'The threshold comes from the cost of a missed fraud against a blocked customer', 'Compare with the rules already in place'],
        ['How many alerts can the team check in a day, and how does that change your answer?']],
      ['ml-overfit-or-underfit', 'How do you tell overfitting from underfitting, and what do you do about each?',
        ['Compare training and validation error: a wide gap suggests overfitting, both high suggests underfitting', 'For overfitting: more data, a simpler model, regularisation or stopping earlier', 'For underfitting: better features, a more flexible model or longer training', 'Keep one test set untouched until the end'],
        ['Your validation score improved after 200 tuning runs. How much do you trust it?']],
      ['ml-simpler-model', 'When would you ship the simpler model even though a complex one scores better?',
        ['The gain is within the noise, or too small to change a decision', 'People need to understand or challenge the result', 'Cost, speed and the number of parts that can break', 'A plain baseline gives the score its meaning'],
        ['When would you not use machine learning at all?']],
      ['ml-six-months-later', 'A model has been live for six months. How do you know it still works?',
        ['Watch the inputs and the predictions for shifts', 'The true outcome often arrives late, so plan how and when to join it back', 'Compare with a simple baseline or a small group left without the model', 'Agree in advance what triggers a retrain or a rollback'],
        ['The model affects which outcomes you get to see. Why is that a problem?']],
    ]],
    kotlin: ['Kotlin (Android)', [word('kotlin|jetpack compose|android(?! (?:app )?architecture)')], [
      ['kotlin-null-pointer-sources', 'Kotlin has null safety, so where can a null still crash your app?',
        ['The !! operator', 'Values from Java code with no nullability annotations', 'Properties read before they are set, for example by an open function called from a constructor'],
        ['What do you write instead of !!?', 'How does lateinit fail differently?']],
      ['kotlin-screen-closes', 'A screen closes while a network call is still running. What should happen, and how do coroutines help?',
        ['Work tied to the screen is cancelled with its scope, such as viewModelScope', 'Cancellation is cooperative, so long loops have to check for it', 'Work that must finish belongs in WorkManager or a longer-lived scope', 'Do not swallow CancellationException in a broad catch'],
        ['What about rotating the phone during the call?']],
      ['kotlin-stateflow-sharedflow', 'StateFlow or SharedFlow: which would you use for screen state, and which for a one-off message?',
        ['StateFlow always has a current value and skips repeats of an equal one', 'SharedFlow keeps no current value by default, so an event sent with nobody listening is lost', 'Treating the message as state that the screen marks as shown avoids losing it', 'Collect with the lifecycle so that nothing runs in the background'],
        ['How would you test a ViewModel that exposes a StateFlow?']],
      ['kotlin-compose-stutter', 'A Compose list stutters when you scroll. How do you find the cause?',
        ['Measure a release build, because debug builds are slower', 'Check which items recompose, and how often, in the Layout Inspector', 'Stable keys, and state read as late as possible', 'Move sorting, formatting and image decoding out of composition'],
        ['What makes a parameter unstable, and why does it matter?']],
      ['kotlin-unsent-note', 'Android kills your app while someone is writing a note offline. How do you make sure that they do not lose it?',
        ['Save to a local database as they type, not on exit', 'Saved instance state is for small bits of UI state', 'Queue the upload so that it runs when the network returns, even after a restart', 'The screen reads from the database, so there is one source of truth'],
        ['The same note was edited on another phone. What now?']],
    ]],
    swift: ['Swift (iOS)', [word('swiftui|uikit|(?<!cisco )ios'), exact('Swift(?! (?:response|resolution|action|communication|decision|delivery|Testing))')], [
      ['swift-struct-or-class', 'When do you choose a class over a struct?',
        ['Structs are copied, so two parts of the app cannot change each other’s value', 'A class fits something with identity that is shared on purpose', 'A struct that holds a class still shares that part', 'Some frameworks require a class'],
        ['How do Swift arrays avoid copying everything each time?']],
      ['swift-screen-never-released', 'A view controller stays in memory after you leave its screen. How do you find out why?',
        ['A log in deinit confirms it, and the memory graph shows what is holding it', 'A closure stored by self that captures self strongly', 'Timers, delegates and long-running tasks that keep a reference', 'weak when self may be gone, unowned only when it cannot be'],
        ['Does every closure need [weak self]?']],
      ['swift-optional-throw-result', 'When should a function return an optional, throw an error or return a Result?',
        ['An optional when “nothing” is a normal answer that needs no reason', 'Throw when the caller should know why it failed', 'A Result when the outcome has to be stored or passed on', 'try? throws the reason away, so use it on purpose'],
        ['When is a forced unwrap acceptable?']],
      ['swift-swiftui-state', 'In SwiftUI, how do you decide between @State, @Binding and an observable model?',
        ['@State for simple values that one view owns', '@Binding when a child has to change its parent’s value', 'An observable model for data that outlives a view or is shared', 'One owner per value: a copy goes out of date'],
        ['A view does not update when the model changes. What do you check?']],
      ['swift-release-only-crash', 'A crash affects a few users and only in the App Store build. How do you work on it?',
        ['Symbolicated reports, which need the matching dSYM files', 'Group by device, OS and app version to find what they share', 'Try a release build, since optimisation and timing differ from debug', 'Suspects such as forced unwraps, data races and missing data from an older version'],
        ['You cannot reproduce it. What do you ship to learn more?']],
    ]],
    'react-native': ['React Native', [word('react[- ]?native'), exact('Expo(?= ?(?:[,/)]|SDK|Router|EAS))')], [
      ['rn-long-list', 'A list with a thousand items scrolls badly. What do you change, and in what order?',
        ['Measure a release build on a modest Android phone first', 'Use a virtualised list with stable keys, not a ScrollView', 'Keep rows light: memoised, with images sized to fit', 'Tell the list the row height when it is fixed'],
        ['What does the user see when they scroll faster than rows can render?']],
      ['rn-animation-stutters', 'An animation stutters whenever data loads. Why, and what can you do about it?',
        ['The JavaScript thread is busy and the animation is waiting for it', 'Run the animation on the UI thread, with Reanimated or the native driver', 'The built-in native driver covers transforms and opacity, not layout', 'Break up or delay the heavy work as well'],
        ['How would you see which thread is dropping frames?']],
      ['rn-broken-on-android', 'A screen works on iOS and is broken on Android. How do you approach it?',
        ['Reproduce it on a real device and read the native log as well as the JavaScript one', 'Known differences: shadows, keyboard behaviour, the back button, fonts and permissions', 'Fix it in shared code if you can, and keep platform branches small', 'Add the case to what you check before release'],
        ['When is a separate file for each platform justified?']],
      ['rn-offline-edits', 'Users edit records offline on two devices. What happens when both reconnect?',
        ['Changes are queued locally with IDs created on the device, so that a retry is safe', 'A stated rule for conflicts: last write, merge by field or ask the user', 'Device clocks cannot be trusted to order events', 'The app shows what is saved here and what has reached the server'],
        ['How would you test it without walking into a lift?']],
      ['rn-over-the-air', 'Which changes can you send as an over-the-air update, and which need a store release?',
        ['JavaScript and assets can go over the air', 'New native code, permissions or a new native dependency need a new build', 'An update must match the native version it runs on', 'Roll it out gradually with a way back, and stay within store rules'],
        ['An update crashes on launch. How do users recover?']],
    ]],
    flutter: ['Flutter', [word('flutter'), exact('Dart')], [
      ['flutter-what-setstate-does', 'What happens when you call setState, and how do you avoid rebuilding a whole screen?',
        ['The widget’s element is marked, and its build method runs again on the next frame', 'Move the changing state into a smaller widget', 'const widgets are skipped', 'build can run often, so it should have no side effects or heavy work'],
        ['Is a rebuild always a performance problem?']],
      ['flutter-when-keys', 'When does a widget need a key?',
        ['Flutter matches widgets by type and position, so reordering stateful items mixes up their state', 'A ValueKey from the item’s own ID keeps state with the item', 'GlobalKey can reach a widget’s state from elsewhere, and is easy to overuse'],
        ['What would you see on screen if the key was missing?']],
      ['flutter-dropped-frames', 'Scrolling drops frames on an older phone. How do you find out why?',
        ['Profile mode on a real device, not debug mode or an emulator', 'See whether the UI thread or the raster thread is over its budget', 'Build rows lazily and decode images at the size shown', 'Move heavy parsing to another isolate'],
        ['What typically makes the raster thread slow?']],
      ['flutter-context-after-await', 'What can go wrong when you use context after an await?',
        ['The widget may have been removed while you were waiting', 'Check mounted before using it', 'Controllers, timers and subscriptions need closing in dispose', 'Moving the work out of the widget avoids much of this'],
        ['How would you write a test that catches it?']],
      ['flutter-choose-state', 'How do you choose a state management approach for a new Flutter app?',
        ['Separate state that belongs to one widget from state the app shares', 'Start with what the framework gives you, and add a package for a reason', 'How easily the logic can be tested without widgets', 'What the team knows matters more than which package is popular'],
        ['What would tell you that the choice was wrong?']],
    ]],
    shell: ['Shell scripting', [word('(?:shell|bash)[ -]?script(?:s|ing)?|bash|(?:unix|linux) shell|linux|unix|zsh')], [
      ['shell-safety-options', 'What do you put at the top of a Bash script to make it safer, and what does that not protect you from?',
        ['set -euo pipefail stops on many failures, unset variables and failed pipes', '-e is ignored inside conditions and before && or ||', 'local x=$(command) hides the command’s failure', 'A trap cleans up temporary files whichever way it ends'],
        ['How do you make a script safe to run twice?']],
      ['shell-file-with-spaces', 'A script fails on a file called “my report.txt”. Why, and what do you change?',
        ['Unquoted variables are split on spaces and expanded as patterns', 'Quote "$file" and "$@", and keep lists in arrays', 'Separate names with a null byte when passing find results along', 'ShellCheck catches most of this'],
        ['What could happen with a file whose name starts with a dash?']],
      ['shell-disk-full', 'A server says its disk is full, but the files you can see do not add up. What do you check?',
        ['Compare df with du for the same filesystem', 'Deleted files that a running process still holds open', 'Inodes can run out while space remains', 'Files hidden underneath a mount point'],
        ['How do you free the space without restarting the database?']],
      ['shell-fails-in-cron', 'A script works when you run it and fails from cron. What is different?',
        ['A short PATH and almost none of your environment', 'A different working directory, user and possibly shell', 'Use full paths and send all output to a log', 'Runs can overlap unless you take a lock'],
        ['How would you find out that it has not run for a week?']],
      ['shell-when-to-switch', 'At what point do you stop writing a shell script and use another language?',
        ['Shell is good at running programs and joining them together', 'Move on when you need data structures, real parsing or careful error handling', 'Tests and the next person to read it matter as well as length', 'The other language has to be installed where it runs'],
        ['Tell me about a script you should have replaced sooner.']],
    ]],
    ci: ['CI/CD', [word('ci ?[/-] ?cd|cicd|continuous (?:integration|delivery|deployment)|github actions|gitlab ci|jenkins|circleci|(?:build|deployment|release) pipelines?'), exact('CI')], [
      ['ci-slow-pipeline', 'The pipeline takes 40 minutes and people have stopped waiting for it. What do you do?',
        ['Find where the time goes before changing anything', 'Cache dependencies, run independent jobs together and split slow tests', 'Put quick checks first so that most failures show in minutes', 'Move checks that do not need to block a merge'],
        ['How fast is fast enough, and why?']],
      ['ci-passes-locally', 'A test passes on your machine and fails in CI. Where do you look?',
        ['CI starts from a clean checkout, so look for files or state only you have', 'Versions, time zone, locale and case-sensitive file names', 'Test order and tests that share data when run in parallel', 'Run the same container image locally'],
        ['It passes when you press retry. Do you merge?']],
      ['ci-secrets-and-forks', 'Your public repository accepts pull requests from strangers, and its pipeline deploys. How do you keep the secrets safe?',
        ['Jobs for forked pull requests run without secrets', 'Never run a contributor’s code in a workflow that has them, such as pull_request_target', 'Short-lived credentials from the cloud provider, not stored keys', 'Pin third-party actions to a commit, and require approval to deploy'],
        ['What do you do if a secret appears in a build log?']],
      ['ci-merge-to-users', 'Describe a path from merge to all users that you would trust on a Friday afternoon.',
        ['Build once, and move the same artefact through each environment', 'Release to a small share first and watch errors before going on', 'Undoing it is quick and has been practised', 'Database changes work with both the old and the new version'],
        ['What would you want before letting it deploy with no approval?']],
      ['ci-what-blocks-merge', 'What should stop a merge, and what should only warn?',
        ['Block on checks that are fast, reliable and nearly always right', 'A noisy check that blocks teaches people to ignore it', 'Warn on trends such as coverage or bundle size, and give someone the job of looking', 'An agreed and visible way to override in an emergency'],
        ['Which check would you remove from your last pipeline?']],
    ]],
    kubernetes: ['Kubernetes', [word('kubernetes|k8s|eks|gke|aks|helm charts?'), exact('(?<!the )Helm')], [
      ['k8s-crash-loop', 'A pod is in CrashLoopBackOff. What do you look at, in order?',
        ['kubectl describe for events, the last state and the exit code', 'The logs of the previous container, not only the current one', 'Missing config or secrets, a wrong command or a dependency that is not ready', 'A liveness probe that kills a slow start'],
        ['The logs are empty. What next?']],
      ['k8s-readiness-liveness', 'What is the difference between readiness and liveness probes, and what goes wrong if you use the same check for both?',
        ['Failing readiness takes the pod out of the service; failing liveness restarts the container', 'If liveness checks the database, a database problem restarts everything', 'A startup probe gives slow starters time'],
        ['What would your readiness endpoint check?']],
      ['k8s-requests-and-limits', 'What do resource requests and limits do, and how do you choose the numbers?',
        ['The scheduler places pods by their requests', 'Going over a CPU limit slows the container; going over a memory limit gets it killed', 'When a node runs short of memory, pods using more than they requested go first', 'Start from measured use under real load, then review it'],
        ['Why do some teams set no CPU limit?']],
      ['k8s-errors-on-deploy', 'Users see a handful of errors every time you deploy. Why, and how do you stop it?',
        ['A stopping pod can still be sent traffic for a moment, because removal takes time to spread', 'A short wait before shutdown, then finish the requests in progress', 'Readiness should pass only when the new pod can really serve', 'Keep enough old pods running during the rollout'],
        ['How would you prove that a deploy has no errors?']],
      ['k8s-is-it-needed', 'A team of four with two services asks whether they should move to Kubernetes. What do you ask them?',
        ['Which problem they have that their current platform does not solve', 'Who will handle upgrades, networking and being on call', 'Whether a managed container service would do', 'What would have to change for the answer to be yes'],
        ['What have you seen it make harder?']],
    ]],
    terraform: ['Terraform', [word('terraform|infrastructure[- ]as[- ]code|opentofu|hcl'), exact('IaC')], [
      ['terraform-state', 'What is Terraform state for, and where should a team keep it?',
        ['It links the resources in the code to the real ones', 'A shared remote store with locking, so that two applies cannot collide', 'It can hold secrets in plain text, so restrict and encrypt it', 'Change it with commands, never in an editor'],
        ['The state file is lost. What now?']],
      ['terraform-console-change', 'Someone changed a security group by hand in the console. What will the next plan show, and what do you do?',
        ['The plan offers to put it back to what the code says', 'Find out why it was changed before you undo it', 'Either write the change into the code or let the apply revert it', 'Limit console access, or run plans on a schedule, so that drift is noticed'],
        ['When would you use ignore_changes?']],
      ['terraform-replaces-database', 'A plan says it will destroy and recreate the production database. What do you do?',
        ['Stop, and find the attribute marked as forcing the replacement', 'If it is only a rename in the code, a moved block keeps the resource', 'Deletion protection and prevent_destroy as a safety net', 'Have a tested backup before any change that really does need it'],
        ['How would you make sure that a reviewer notices this in a long plan?']],
      ['terraform-environments', 'How do you lay out Terraform for staging and production?',
        ['Separate state, so that a mistake in one cannot reach the other', 'Shared modules at pinned versions, with small differences passed as variables', 'Changes reach staging first, through the same pipeline', 'Workspaces are easy to mix up, because the code looks the same in each'],
        ['Staging and production have drifted apart. How do you bring them back together?']],
      ['terraform-adopt-existing', 'You inherit an AWS account that was built by hand. How do you bring it under Terraform?',
        ['Start with a small slice, not everything', 'Import the existing resources, then edit the code until the plan shows no changes', 'Leave out what will be deleted soon', 'Agree when the console stops being the way to make changes'],
        ['How do you find out what is still in use?']],
    ]],
    pytorch: ['PyTorch', [word('py-?torch|deep learning|torchvision|neural networks?')], [
      ['pytorch-loss-will-not-fall', 'You start training and the loss does not go down. What do you check?',
        ['Whether the model can overfit one small batch, which separates bugs from hard data', 'The learning rate, and gradients that are missing, zero or not a number', 'Whether the loss expects raw scores: CrossEntropyLoss applies softmax itself', 'Look at the inputs and labels as they reach the model'],
        ['It learns one batch but not the full set. What does that tell you?']],
      ['pytorch-eval-and-no-grad', 'What do model.eval() and torch.no_grad() each do, and why do you want both for validation?',
        ['eval() changes how layers such as dropout and batch norm behave', 'no_grad() stops recording operations, which saves memory and time', 'Neither one does the other’s job', 'Switch back to train() afterwards'],
        ['What would your validation numbers look like without eval()?']],
      ['pytorch-out-of-memory', 'Training runs out of GPU memory after a few hundred steps, not at the start. What do you suspect?',
        ['Something keeps the graph alive, such as adding up loss tensors instead of loss.item()', 'Validation running without no_grad', 'A rare batch with much longer inputs', 'If it is simply too big: a smaller batch with gradient accumulation, or mixed precision'],
        ['How would you confirm which one it is?']],
      ['pytorch-idle-gpu', 'The GPU sits at 30% use during training. How do you find the bottleneck?',
        ['Time a run on one repeated batch to take data loading out of the picture', 'More loader workers, pinned memory and data prepared ahead of time', 'Small batches, or .item() on every step, keep the GPU waiting', 'Use the profiler before you change several things at once'],
        ['When is it not worth fixing?']],
      ['pytorch-reproduce-run', 'A colleague cannot get the result you reported. What should you have recorded?',
        ['Code version, data version, configuration and library versions', 'Seeds for Python, NumPy, PyTorch and the loader workers', 'Some GPU operations vary between runs unless told not to, which can be slower', 'Several seeds with the spread, not the best run'],
        ['How close is close enough?']],
    ]],
    mlflow: ['Experiment tracking', [word('mlflow|ml ?ops|experiment tracking|weights (?:&|and) biases|wandb|model registry')], [
      ['mlflow-what-to-record', 'What do you record for every training run, and why those things?',
        ['Parameters, metrics and the model file itself', 'The code commit and an exact reference to the data', 'The environment needed to load it again', 'A note on why you ran it, which nobody remembers later'],
        ['What do you choose not to log?']],
      ['mlflow-choose-between-runs', 'You have 80 runs and the best is ahead by 0.2%. How do you choose a model?',
        ['Check the gap against the spread between seeds or folds', 'Picking the best of many runs flatters the score, so confirm on data not used to choose', 'Compare runs on the same data version and split', 'Weigh in size, speed and weak groups, not one number'],
        ['How would you present the choice to someone who only sees the table?']],
      ['mlflow-promote-to-production', 'How does a model get from a tracked run to production in a way that you can undo?',
        ['A registry entry that points back to the run, the code and the data', 'Automatic checks against the current model before the switch', 'Serving looks the model up by an alias or a version, so that going back is a small change', 'A record of who approved it and when'],
        ['The new model is better overall and worse for one group. Do you promote it?']],
      ['mlflow-different-when-served', 'The served model gives different predictions from the notebook for the same customer. How do you find out why?',
        ['Take one record and compare the features on both sides, step by step', 'Preprocessing written twice instead of saved with the model', 'Different library versions, column order or data types', 'A signature or an input example logged with the model catches some of this'],
        ['How would you check this automatically from now on?']],
    ]],
    git: ['Git', [word('git(?:hub|lab)?(?! ?(?:actions|ci))|bitbucket|version control')], [
      ['git-merge-or-rebase', 'What is the difference between merging and rebasing, and when would you avoid a rebase?',
        ['Merge keeps both histories and joins them; rebase replays your commits as new ones', 'Rebasing commits that others have pulled makes them sort out the difference', 'Tidying your own branch before review is a good use', 'The team agreeing on one habit matters more than which one'],
        ['What does --force-with-lease protect you from?']],
      ['git-undo-pushed-commit', 'You pushed a bad commit to the main branch and others have already pulled it. How do you undo it?',
        ['git revert adds a new commit that undoes it, so nobody’s history breaks', 'reset and force-push rewrites what others already have', 'Reverting a merge needs care when the branch is merged again later'],
        ['How would it differ if the commit was only on your machine?']],
      ['git-find-the-breaking-commit', 'Something worked two weeks and 300 commits ago. How do you find the change that broke it?',
        ['git bisect halves the range each time, so it takes about eight or nine checks', 'A script that passes or fails makes it automatic', 'Small commits that each build are what make this work'],
        ['Some of the commits in between do not build. What then?']],
      ['git-committed-a-secret', 'You realise that an API key was committed and pushed an hour ago. What do you do, in order?',
        ['Revoke or replace the key first, because it has to be treated as known', 'Check whether it was used', 'Removing it from history helps, but copies and forks remain', 'Add a check that stops the next one'],
        ['Would your answer change for a private repository?']],
      ['git-lost-work', 'You reset the wrong branch and a day of commits has disappeared. Is the work gone?',
        ['Commits stay for a while even when no branch points to them', 'git reflog shows where the branch used to be, so you can put it back', 'Changes that were never committed or stashed are much harder to recover'],
        ['What do you do differently before a risky command?']],
    ]],
    testing: ['Automated testing', [word('(?:unit|integration|automated|regression|component|functional|contract)(?:(?: and | or | & | ?/ ?)[\\w-]+)?[ -]test(?:s|ing)?|test automation|test-driven(?: development)?|tdd|jest|vitest|pytest|junit|testing library|mocha|(?:writ(?:e|ing|ten)|maintain(?:ing)?) (?:[\\w-]+ ){0,3}tests'), word('(?<!(?:a/b|user|usability|hypothesis|penetration|pen|statistical|swift|drug|security|xcode)[ -])testing')], [
      ['testing-what-to-test', 'You have one day to add tests to a feature that has none. What do you test first?',
        ['The behaviour that would hurt most if it broke', 'Rules with many branches, and bugs that have happened before', 'What a user or caller sees, not how it works inside', 'What you left out, and why'],
        ['How would you know that the tests are worth having?']],
      ['testing-mocks', 'When do you mock something, and when do you use the real thing?',
        ['Replace what is slow, costly or outside your control, such as a payment provider', 'Mocking your own code too much tests the mocks', 'A real database in a container catches query mistakes that a mock cannot', 'A mock can drift from the service it stands for, so check it against the real one'],
        ['Tell me about a test that passed while the feature was broken.']],
      ['testing-coverage-missed-bug', 'Coverage is 90% and a serious bug still reached users. How is that possible?',
        ['Coverage shows which lines ran, not whether anything was checked', 'Missing code, such as an unhandled case, has no line to cover', 'The parts may work alone and fail together', 'Write the test that fails for this bug before you fix it'],
        ['Would you set a coverage target for a team?']],
      ['testing-legacy-code', 'You need to change a 900-line function with no tests. How do you go about it?',
        ['First capture what it does now, odd behaviour included', 'Make the smallest safe change that lets you test one piece', 'Keep refactoring and behaviour changes in separate commits', 'You do not have to cover all of it to change one part'],
        ['You find a bug that other code seems to rely on. What do you do?']],
      ['testing-dates-and-times', 'A test fails only in the last week of March. What is likely to be wrong with it?',
        ['It reads the real clock, so the result depends on the day', 'Clock changes, month ends and time zones break day arithmetic', 'Pass the time in, or freeze it in tests', 'The product code may have the same fault, so check both'],
        ['Which other hidden inputs make tests unreliable?']],
    ]],
    accessibility: ['Accessibility', [word('accessibility(?! (?:needs|accommodations?|adjustments))|a11y|wcag(?: ?2(?:\\.\\d)?)?|screen readers?|accessible (?:web|uis?|interfaces?|components?|products?|websites?)'), exact('ARIA')], [
      ['a11y-ten-minute-check', 'You have ten minutes with a page you have never seen. How do you check whether it is accessible?',
        ['Put the mouse away: reach and use everything with the keyboard, and see where focus is', 'Zoom to 400% and check that nothing is lost', 'Listen to the headings, form labels and buttons with a screen reader', 'Run an automated checker, knowing that it finds only some problems'],
        ['Which problem do you find most often?']],
      ['a11y-custom-dropdown', 'A designer wants a dropdown that a native select cannot be styled to match. What do you need to get right?',
        ['Ask what the native control is missing first, because it does a lot for free', 'Follow a published pattern for roles, arrow keys, Escape and typing to jump', 'Focus and the chosen option have to be announced', 'Test with real screen readers and on a phone'],
        ['How would you explain the cost of building it?']],
      ['a11y-content-that-updates', 'Search results update as someone types. How does a screen reader user know?',
        ['A live region that is already in the page announces a short message, such as the number of results', 'Polite, not assertive, and not on every keystroke', 'Leave focus where it is'],
        ['When should you move focus after a change on the page?']],
      ['a11y-passes-automated-checks', 'The automated checker reports no errors, and a user says that they cannot complete the form. How can both be true?',
        ['Tools check rules in the code, not whether the page makes sense', 'They cannot judge whether alt text, labels or error messages are useful', 'Keyboard traps, focus order and timing often need a person', 'Watch the user, or repeat their steps with the same technology'],
        ['How would you make sure that you hear about this sooner?']],
      ['a11y-contrast-pushback', 'The brand colour fails contrast on buttons, and marketing will not change it. What do you do?',
        ['State the requirement: 4.5 to 1 for normal text, 3 to 1 for large text and control outlines', 'Bring options, such as a darker shade for text or dark text on the brand colour', 'Show it in sunlight or on a poor screen, not only as a number', 'Name who decides, and record the risk if it stays'],
        ['How do you stop the same debate on the next page?']],
    ]],
    java: ['Java', [word('java(?: ?(?:se|ee|\\d+\\+?))?(?! ?script)')], [
      ['java-equals-and-hashcode', 'You put an object in a HashMap and cannot get it back out. What might be wrong with its class?',
        ['equals and hashCode must agree: equal objects need the same hash', 'A field used in the hash was changed after the object was added', 'Immutable keys avoid the second problem, and a record writes both methods for you'],
        ['What happens when many keys have the same hash?']],
      ['java-long-pauses', 'A service freezes for several seconds, a few times an hour. How do you find out whether garbage collection is to blame?',
        ['Line up the garbage collection log with the pauses', 'A heap that stays full after collection suggests a leak or too little memory', 'A heap dump shows what is holding on to it', 'If collection is not the cause, take thread dumps during a pause'],
        ['When is giving it more memory the wrong answer?']],
      ['java-shared-counter', 'Two threads add to the same counter and the total comes out too low. Why, and what are the fixes?',
        ['Reading, adding and writing are three steps, and threads can interleave', 'volatile makes changes visible but does not make the update atomic', 'Use an AtomicInteger, a LongAdder or a lock', 'Sharing less is often the better fix'],
        ['How would you write a test that shows the problem?']],
      ['java-virtual-threads', 'What do virtual threads change about how you write a Java service, and what do they not fix?',
        ['Blocking on I/O becomes cheap, so simple code can handle many requests', 'They do not make CPU-heavy work faster', 'The database still allows only so many connections, so limit access to it', 'Pooling them defeats the purpose'],
        ['How would you decide whether an existing service should move to them?']],
      ['java-checked-exceptions', 'How do you decide between a checked exception, an unchecked one and an Optional?',
        ['Optional as a return type when “not found” is a normal answer', 'Checked when the caller can reasonably recover', 'Unchecked for programming mistakes', 'Keep the original cause when you wrap one, and never catch and ignore'],
        ['What do you do with InterruptedException?']],
    ]],
    spring: ['Spring', [word('spring[- ]?boot|spring[- ](?:framework|mvc|cloud|data|security|webflux|batch)|(?<=java[ /])spring'), exact('(?<=^|[,/(&] ?|(?<!\\p{L})(?:with|and|or|using) )Spring(?= ?(?:[,/);.&]|$|and |or ))')], [
      ['spring-transaction-ignored', 'A method marked @Transactional throws, and the data is saved anyway. What do you check?',
        ['It was called from another method in the same class, so the proxy was bypassed', 'By default only unchecked exceptions and errors roll back', 'The exception was caught inside the method', 'The method is private, or the object was not created by Spring'],
        ['How would you write a test that proves the rollback?']],
      ['spring-too-many-queries', 'Loading 50 orders runs 51 queries. What is happening, and how do you fix it?',
        ['Each order’s lazy collection is loaded separately as it is touched', 'Fetch what this screen needs with a join fetch, an entity graph or a DTO query', 'Making it eager everywhere moves the cost to other pages', 'Log or count queries in a test so that it does not return'],
        ['Why does a join fetch on a collection cause trouble with paging?']],
      ['spring-singleton-state', 'A colleague stores the current user in a field of a service class. Why is that a problem?',
        ['Beans are singletons by default, shared by every request', 'One user’s data can be served to another under load', 'Pass it as a parameter or read it from the security context'],
        ['Why might this never show up in testing?']],
      ['spring-slow-tests', 'The test suite takes 25 minutes, mostly starting the application. How do you speed it up?',
        ['Test plain logic without starting Spring', 'Load only the layer you need with a slice such as @WebMvcTest or @DataJpaTest', 'Contexts are cached, but each different set of mocks or properties starts a new one', 'Keep a few full tests for the wiring'],
        ['What would you still want a full application test for?']],
      ['spring-startup-config', 'A setting is right in staging and wrong in production. How does Spring decide which value wins, and how do you find out?',
        ['Values come from several sources with a fixed order, and environment variables beat packaged files', 'The active profile decides which files are read', 'Actuator’s env endpoint can show the source, if it is protected', 'Bind settings to a validated class so that a bad value stops startup'],
        ['Where should the database password come from?']],
    ]],
    csharp: ['C#', [word('c[♯]|c[- ]?sharp|dotnet'), /(?<![\p{L}\p{M}\p{N}_])C#(?![\p{L}\p{N}_#])/iu, /(?<![\p{L}\p{M}\p{N}_])\.NET(?![\p{L}\p{M}_])/iu], [
      ['csharp-async-blocking', 'Someone calls .Result on an async method and the app hangs, but only sometimes. What is going on?',
        ['The thread blocks while the work it waits for needs that thread to finish', 'With a UI or classic ASP.NET context that is a deadlock', 'ASP.NET Core has no such context, but blocking can still use up the thread pool', 'Await all the way up'],
        ['When is ConfigureAwait(false) useful?']],
      ['csharp-ienumerable-iqueryable', 'What is the difference between IEnumerable and IQueryable, and how can mixing them up hurt you?',
        ['IQueryable builds a query for the database to run', 'Once it is treated as IEnumerable, the rest runs in memory on every row', 'Neither runs until you read it, and reading twice can run it twice'],
        ['How would you see what SQL is being sent?']],
      ['csharp-nullable-warnings', 'You turn on nullable reference types in an old project and get hundreds of warnings. What do they mean, and how do you work through them?',
        ['They mark places where a null could arrive unchecked', 'They only help at compile time: data from JSON or a database can still be null', 'Go project by project or file by file, and treat new warnings as errors', 'Adding ! everywhere hides the problem'],
        ['Where do you still check for null at run time?']],
      ['csharp-out-of-connections', 'After a few hours under load, a service can no longer open network connections. What do you suspect?',
        ['A new HttpClient for each request, which leaves sockets waiting to close', 'Share one, or use IHttpClientFactory', 'Connections or streams that are not disposed when an exception is thrown', 'using makes sure Dispose runs, so look for the places without it'],
        ['What can go wrong if one HttpClient lives for weeks?']],
      ['csharp-class-struct-record', 'When would you use a record, a class or a struct?',
        ['A record for data compared by its values and rarely changed', 'A class for things with identity and behaviour', 'A struct for small values, because it is copied when passed', 'A mutable struct is a common source of bugs'],
        ['What does “with” do on a record that holds a list?']],
    ]],
    aspnet: ['ASP.NET Core', [word('asp\\.?net(?: core| mvc)?|minimal apis?|entity framework(?: core)?|ef core')], [
      ['aspnet-middleware-order', 'Why does the order of middleware matter? Give me an example of getting it wrong.',
        ['A request passes through in the order they were added, and the response comes back the other way', 'Authentication has to run before authorisation', 'The exception handler goes early so that it catches what comes after it', 'Something that answers early, such as static files, skips the rest'],
        ['When would you write a filter instead?']],
      ['aspnet-service-lifetimes', 'You inject a DbContext into a singleton service. What goes wrong?',
        ['The context is meant to last one request and is not safe to share between threads', 'The singleton keeps it alive, with stale and growing tracked data', 'Create a scope or use a context factory when a singleton needs one', 'Scope validation in development catches this at startup'],
        ['How do you choose between scoped, transient and singleton?']],
      ['aspnet-slow-ef-page', 'A page that lists 200 records with Entity Framework takes four seconds. What do you look at?',
        ['The SQL and how many queries run', 'Related data loaded one record at a time', 'Select only the columns the page shows, and turn off tracking for reads', 'Then indexes and paging in the database'],
        ['When would you write the SQL by hand?']],
      ['aspnet-one-error-format', 'Clients complain that every endpoint reports errors differently. How do you fix that in one place?',
        ['One exception handler that returns problem details', 'Validation failures in the same shape, with every bad field listed', 'Expected failures returned as results, not thrown', 'No stack traces outside development, and an ID that links to the log'],
        ['Where should validation happen?']],
      ['aspnet-own-documents-only', 'Signed-in users may edit only their own documents. Where does that rule go?',
        ['[Authorize] can check who is signed in or their role, but not who owns this document', 'Check the loaded document in a policy handler, or filter the query by owner', 'Keep the rule in one place that every endpoint uses', 'Test it with a second user'],
        ['What do you return when someone is refused, and why?']],
    ]],
    go: ['Go', [word('golang'), exact('(?<=[,/(:;&•] ?|(?<!\\p{L})(?:in|with|using|of|and|or|know|like|write|modern|idiomatic|our) )(?<!Expo )Go(?! ?-|(?: (?:to[ -]market|live|beyond|above|the|further|ahead)))'), exact('(?<=^\\s{0,8})Go(?= ?(?:[,/;.)&]|$|and |or |is ))'), exact('Go(?= (?:services?|microservices?|developers?|engineers?|backend|programming|code|codebases?|experience|skills|knowledge|expertise|\\d))')], [
      ['go-goroutine-leak', 'Memory use climbs slowly, and the number of goroutines never goes down. How do you find the leak?',
        ['The goroutine profile from pprof shows where they are stuck', 'Usually one is waiting on a channel that nobody will write to or read from', 'Give each one a way to stop, normally a context', 'Whoever starts a goroutine should know how it ends'],
        ['How would you catch this in a test?']],
      ['go-error-handling', 'How do you handle errors in Go so that the caller can act on them and the log still makes sense?',
        ['Add context when you return one, and wrap it with %w', 'Callers check with errors.Is and errors.As, not by comparing text', 'Either handle it or return it, because logging at every level repeats it', 'panic is for bugs, not for expected failures'],
        ['What becomes part of your API once you export an error?']],
      ['go-nil-that-is-not-nil', 'A function returns a nil pointer as an error, and the caller’s err != nil check is true. Why?',
        ['An interface holds a type and a value, and is nil only when both are', 'A typed nil pointer still carries its type', 'Return a plain nil, and declare the return type as error'],
        ['Where else have you met this?']],
      ['go-context-use', 'What is context for, and how do people misuse it?',
        ['It carries cancellation and deadlines through a call chain', 'Pass it as the first argument, not in a struct', 'Always call cancel, or timers and child contexts stay around longer than they should', 'Values are for request data such as a trace ID, not for optional parameters'],
        ['The client disconnects halfway through. What should your handler do?']],
      ['go-channel-or-mutex', 'Several goroutines update one map and the program crashes. Do you reach for a mutex or a channel?',
        ['Maps are not safe for concurrent writes, and the race detector will show it', 'A mutex is simplest for guarding shared state', 'Channels suit handing work or ownership from one goroutine to another', 'Keep the lock next to the data and hold it briefly'],
        ['When would sync.Map be worth it?']],
    ]],
    airflow: ['Airflow', [word('apache airflow'), exact('Airflow')], [
      ['airflow-safe-to-rerun', 'A daily task failed halfway, and you need to run it again. What makes that safe?',
        ['It replaces that day’s data and does not add to it', 'It works from the run’s own date, not from today’s', 'It writes to a temporary place and swaps, so that nobody reads half a result'],
        ['How would you rerun the last 30 days after fixing a bug?']],
      ['airflow-green-but-wrong', 'Every task is green, but the numbers are wrong. How does that happen, and what do you add?',
        ['Success only means that the code did not raise an error', 'The source was late or empty when the task ran', 'Checks on row counts, freshness and key values that fail the run', 'Tell the people who use the data before they find out'],
        ['Which checks should stop the pipeline and which should only warn?']],
      ['airflow-unexpected-runs', 'You unpause a DAG and dozens of runs start. Why?',
        ['With catchup on, it creates a run for every interval since the start date', 'The start date should be fixed, not calculated from now', 'max_active_runs limits how many go together', 'A run for a data interval starts after that interval ends, which confuses many people at first'],
        ['When do you want catchup on?']],
      ['airflow-slow-scheduler', 'Airflow has become slow to pick up changes and start tasks as the number of DAGs grew. Where do you look?',
        ['Code at the top level of a DAG file runs every time the file is parsed', 'Move queries, API calls and heavy imports inside the tasks', 'Sensors that hold a worker slot while they wait: use deferrable ones or reschedule mode', 'Large values passed between tasks belong in storage, not in XCom'],
        ['How do you test a DAG before it reaches production?']],
      ['airflow-is-it-the-right-tool', 'When would you not use Airflow?',
        ['One or two simple jobs that a scheduler can already run', 'Work that has to react within seconds', 'Heavy processing inside Airflow’s own workers, when it should start the work elsewhere', 'The cost of running it against the visibility it gives you'],
        ['What would you miss most without it?']],
    ]],
    dbt: ['dbt', [exact('dbt'), exact('DBT(?! (?:therap|skills|group))')], [
      ['dbt-model-layers', 'How do you organise a dbt project so that a new analyst can find their way around?',
        ['One staging model per source table that only renames and tidies', 'Business rules defined once, further along', 'Final models named for what people ask about', 'ref and source everywhere, so that the lineage graph is complete'],
        ['Two teams define “active customer” differently. Where does that get settled?']],
      ['dbt-which-tests', 'Which tests do you add to a model first, and what do they miss?',
        ['unique and not_null on the key, which catches repeated rows from a bad join', 'relationships and accepted_values where a bad value would mislead', 'They do not show that the logic is right, so compare totals with a trusted source', 'Freshness checks on sources, because old data passes every other test'],
        ['Forty tests are failing and everyone ignores them. What do you do?']],
      ['dbt-incremental-gaps', 'An incremental model is missing some rows that arrived late. How did that happen, and how do you fix it?',
        ['The filter only takes rows newer than the latest one already loaded', 'Look back over a few extra days and use a unique key so that repeats are replaced', 'A full refresh repairs the past, if the table is small enough', 'Compare it with the source regularly to find out how late rows can be'],
        ['When is an incremental model not worth the trouble?']],
      ['dbt-dashboard-wrong', 'A dashboard number changed overnight and nobody touched the dashboard. How do you trace it?',
        ['Follow the lineage back from the dashboard to its models and sources', 'Check what was merged and what the last run did', 'Compare one day of data between the old and new versions', 'It may be a genuine correction, so find out before you roll back'],
        ['How would you warn people before a change like that?']],
      ['dbt-review-a-change', 'You review a pull request that changes a model used by twelve others. What do you want to see?',
        ['Which downstream models and reports are affected', 'Row counts and key totals before and after', 'The changed models and everything that depends on them built and tested in CI', 'A note to the people who use the numbers when a definition changes'],
        ['When would you add a second version of the model?']],
    ]],
    spark: ['Apache Spark', [word('apache spark|pyspark|spark (?:sql|streaming|jobs?|clusters?|pipelines?)'), exact('(?<=^|[,/(&] ?|(?<!\\p{L})(?:with|and|or|using|in) )Spark(?= ?(?:[,/);.&]|$|and |or ))')], [
      ['spark-nothing-happens', 'You call three transformations and nothing runs. Why, and when does that catch people out?',
        ['Transformations only build a plan, and an action runs it', 'Errors appear at the action, far from the line that caused them', 'Two actions on the same data do the work twice unless you cache it'],
        ['When does caching make things worse?']],
      ['spark-one-task-hangs', 'A job reaches 199 of 200 tasks in five minutes, and the last one takes an hour. What is wrong?',
        ['One key probably has far more rows than the others, so one task gets most of the data', 'Confirm it with task sizes in the Spark UI and a count per key', 'Look for nulls or a default value used as the key', 'Broadcast the small side, split the heavy key or let adaptive execution divide it'],
        ['Why does adding machines not help?']],
      ['spark-join-strategy', 'You join a 2 TB table to a 50 MB table. What do you want Spark to do?',
        ['Send the small table to every executor, so that the big one is not shuffled', 'Check the physical plan to see that it chose this', 'Poor size estimates can stop it, and a hint can ask for it', 'Filter and drop columns before the join'],
        ['What happens if the “small” table grows to 20 GB?']],
      ['spark-many-small-files', 'A job writes 40,000 tiny files. Why does that matter, and how do you prevent it?',
        ['Listing and opening files can cost more than reading them', 'Each task writes its own file for each partition value it holds', 'Partition by a column with few values, and reduce the tasks before writing', 'Compact existing files on a schedule'],
        ['How do you choose a partition column?']],
      ['spark-do-you-need-it', 'The data is 30 GB a day. Do you need Spark?',
        ['One large machine, or the warehouse you already have, may be enough', 'Growth, the size of joins and how fast it must finish', 'Clusters add cost, tuning and harder debugging', 'What the team can keep running'],
        ['What would change your answer?']],
    ]],
    e2e: ['End-to-end testing', [word('(?:end[- ]to[- ]end|e2e|browser)[ -]test(?:s|ing)?|cypress|selenium'), exact('Playwright'), exact('(?<=[,/(] ?)playwright(?= ?(?:[,/)]|$))')], [
      ['e2e-flaky-test', 'A browser test fails about one run in twenty. How do you deal with it?',
        ['Use the trace from the failed run to see the page at that moment', 'Replace fixed waits with assertions that retry until the page is ready', 'Look for data shared between tests that run in parallel', 'Retries keep people moving but hide the cause, so track how often they are used'],
        ['When would you delete the test?']],
      ['e2e-choosing-locators', 'How do you choose locators so that tests survive a redesign?',
        ['Find elements as a person would, by role and accessible name or by label', 'A test ID when nothing visible is stable', 'Avoid long CSS paths and positions in the page', 'If a role cannot be found, the page may have an accessibility problem'],
        ['The site is translated into five languages. Does your answer change?']],
      ['e2e-signed-in-tests', 'Two hundred tests need a signed-in user. How do you avoid signing in 200 times?',
        ['Sign in once, save the browser state and start each test from it', 'One account per parallel worker when tests change data', 'Keep one test that signs in through the page', 'Treat the saved state as a secret and keep it out of the repository'],
        ['What happens when the session expires halfway through?']],
      ['e2e-mock-network', 'Should browser tests call the real backend or a mocked one?',
        ['Mocks are fast, and make errors and empty states easy to show', 'Only a real backend shows that the two sides still agree', 'A few full journeys on the real thing, and the rest mocked', 'Third-party services are usually mocked, with a separate check'],
        ['How do you stop the mocks from going out of date?']],
      ['e2e-what-not-to-test', 'What should not be tested in a browser?',
        ['Rules and calculations that a unit test covers in milliseconds', 'Every combination of a form, when one good and one bad case show the wiring', 'Browser tests are for journeys that would cost you users if they broke', 'The price is time, upkeep and flakiness'],
        ['You may keep only ten browser tests. Which ones?']],
    ]],
    'web-security': ['Web security', [word('owasp|(?:web|application|app|api)[ -]security|appsec|xss|csrf|sql injection|secure coding|penetration testing|pen[ -]testing')], [
      ['websec-stored-comment-script', 'A comment on your site runs a script in other people’s browsers. How do you fix it, and what else do you put in place?',
        ['Encode on output for the place it lands: text, attribute, URL or script', 'Most frameworks do this until someone inserts raw HTML', 'If you must allow HTML, clean it with a maintained library', 'A content security policy limits the damage but is not the fix'],
        ['What could the script do to someone who is signed in?']],
      ['websec-csrf', 'How does a cross-site request forgery work, and does SameSite solve it?',
        ['The browser attaches cookies to a request that another site triggered', 'SameSite=Lax stops most cross-site posts, but not state changes made by GET', 'Other subdomains count as the same site', 'Tokens or an Origin check cover what is left'],
        ['Does an API that uses an Authorization header have this problem?']],
      ['websec-where-to-keep-session', 'Where would you keep a signed-in user’s session in a browser app, and why?',
        ['An HttpOnly, Secure cookie cannot be read by injected script', 'A token in localStorage can be stolen by any script on the page', 'Cookies need protection against cross-site requests', 'How you end a session matters, and self-contained tokens make that harder'],
        ['An account is taken over. How do you sign the attacker out?']],
      ['websec-fetch-user-url', 'Your app fetches a URL that the user types in to show a preview. What can go wrong?',
        ['The server can be pointed at internal services or the cloud metadata address', 'Check the address after DNS lookup, and again after each redirect', 'Allow only http and https, with limits on time and size', 'Run it somewhere with no access to anything private'],
        ['Why is a list of blocked hostnames not enough?']],
      ['websec-cors', 'A colleague fixes a CORS error by allowing every origin. What do you say?',
        ['CORS decides which sites may read a response in a browser; it does not protect the API from other callers', 'Reflecting any origin with credentials lets any site read a user’s data', 'List the origins that need it', 'A public API without cookies can allow everyone safely'],
        ['Does CORS stop the request from reaching your server?']],
    ]],
    'threat-modelling': ['Threat modelling', [word('threat[ -]model(?:s|l?ing)?|security (?:architecture|design) reviews?'), exact('STRIDE')], [
      ['threat-password-reset', 'You have an hour with a team to threat model a password reset flow. How do you spend it?',
        ['Draw the flow together, with where data crosses from one level of trust to another', 'Go through what could go wrong at each step, such as guessed tokens or leaked links', 'Agree what to do about each one, with an owner', 'Leave time to check that the answers were built'],
        ['Which three threats would you raise first?']],
      ['threat-trust-boundary', 'What is a trust boundary? Point one out in a system you have worked on.',
        ['A place where data or control passes between parts with different levels of trust', 'Everything that crosses it is checked on the more trusted side', 'Less obvious ones: queues, build pipelines, admin tools and third-party scripts', 'A real example, not only the public internet'],
        ['What was being checked there, and what was not?']],
      ['threat-which-first', 'The session produced 40 threats and the team has time for five. How do you choose?',
        ['How likely it is and how much harm it does, in terms the team agrees on', 'A fix that removes a whole class of problems beats one that removes a single case', 'What is already prevented or would be noticed', 'Record the rest as accepted for now, with a name and a date'],
        ['What do you say when someone wants to accept a risk that you would not?']],
      ['threat-already-built', 'You are asked to threat model a system two weeks before launch. What is still worth doing?',
        ['Focus on what would be hard to change later or serious on day one', 'Look for quick limits: turn features off, narrow permissions, add alerts', 'Be plain about what you did not look at', 'Agree a date for a proper review'],
        ['How would you get invited earlier next time?']],
      ['threat-insider', 'How do you account for someone inside the company misusing their access?',
        ['Think about mistakes and stolen accounts as well as bad intent', 'Give access for the task and the time needed', 'Two people for actions that cannot be undone', 'Logs that the person cannot edit and that someone reviews'],
        ['How do you do this without treating colleagues as suspects?']],
    ]],
    'security-scanning': ['Security scanning', [word('sast|dast|codeql|semgrep|snyk|devsecops|(?:secret|dependency|vulnerability|security|code)[ -]scan(?:s|ning|ners?)|software composition analysis')], [
      ['scan-what-each-finds', 'What do static analysis, dependency scanning and dynamic testing each find, and what do all three miss?',
        ['Static analysis reads the code for risky patterns and raises some false alarms', 'Dependency scanning matches versions against published advisories', 'Dynamic testing probes the running app from outside', 'Broken permissions and flawed business rules mostly need a person'],
        ['If you could start with only one, which would it be?']],
      ['scan-nine-hundred-findings', 'You switch on a code scanner and it reports 900 findings. What do you do in the first week?',
        ['Block nobody yet: record the existing findings as a baseline', 'Stop new serious findings in changed code', 'Group them by rule, and turn off rules that are wrong for this codebase', 'Start with what an attacker could reach'],
        ['How do you show progress without counting findings?']],
      ['scan-critical-but-unused', 'A scanner marks a dependency as critical, and the team says that the vulnerable code is never called. What do you do?',
        ['Ask how they know, and check the path yourself', 'Upgrading is often cheaper than the argument', 'If it stays, record the reason, an owner and a date to look again', 'A severity score does not know how you use the package'],
        ['What if the upgrade breaks the app?']],
      ['scan-old-live-key', 'Secret scanning finds a cloud key in a commit from two years ago, and it still works. What happens next?',
        ['Replace it, even if that breaks something, and find out what was using it', 'Look in the provider’s logs for use that you cannot explain', 'Rewriting history does not undo the exposure', 'Stop secrets before they are pushed, and move to short-lived credentials'],
        ['Who needs to be told?']],
      ['scan-checks-ignored', 'Developers have started to ignore the security checks on their pull requests. How do you win them back?',
        ['Measure the false alarms and remove the rules that cause them', 'Show each finding where they work, with why it matters and how to fix it', 'Make blocking rare and easy to justify', 'Ask what has wasted their time'],
        ['What would you automate so that nobody has to think about it?']],
    ]],
    'android-architecture': ['Android architecture', [word('android (?:app )?architecture(?: components?)?|mvvm|mvi|clean architecture')], [
      ['android-arch-rotation', 'What survives when the user rotates the phone, and what survives when the system kills the app in the background?',
        ['A ViewModel survives rotation but not the process being killed', 'Saved state survives both, but is meant for small values such as an ID or a query', 'Anything that matters goes in a database', 'Test it by having the system end the process, not by swiping the app away'],
        ['What do you put in SavedStateHandle?']],
      ['android-arch-layers', 'How do you divide an Android app into layers, and what is each one allowed to know about?',
        ['Screens show state and send events, and hold no business rules', 'ViewModels turn data into screen state, with no reference to views', 'Repositories decide between the network and local storage', 'A layer for shared rules only when there are rules to share'],
        ['Where does formatting a date belong?']],
      ['android-arch-single-source', 'A list and its detail screen show different values for the same item. How do you design that out?',
        ['Both observe one source, usually the local database', 'Network results are written there and not handed straight to a screen', 'Edits go through the same path', 'Decide what is shown while a change is waiting to be sent'],
        ['The server rejects the change. What does the user see?']],
      ['android-arch-modules', 'When is it worth splitting an app into modules, and how would you split it?',
        ['For build time, clear ownership and stopping features from reaching into each other', 'By feature, with a few small shared modules', 'A “common” module that everything uses grows until it cancels the benefit', 'Navigation between features needs a plan'],
        ['How would you measure whether it helped?']],
      ['android-arch-legacy-activity', 'You inherit a 3,000-line Activity. How do you improve it while still shipping features?',
        ['Put tests around the behaviour you are about to touch', 'Move one piece of state and logic at a time into a ViewModel', 'New screens follow the new structure, and old ones change when there is a reason', 'Keep each step releasable'],
        ['How do you explain to a product manager why this feature takes longer?']],
    ]],
    'swift-concurrency': ['Swift concurrency', [word('swift concurrency|swift async/?await')], [
      ['swift-async-from-callbacks', 'You are moving a networking layer from completion handlers to async/await. What do you watch out for?',
        ['UI updates belong on the main actor', 'A continuation that wraps old code must be resumed exactly once', 'Tasks should be cancelled when the screen goes away', 'Shared mutable state needs an actor or another form of isolation'],
        ['How would you run three requests together and wait for all of them?']],
      ['swift-async-search-field', 'Each letter typed into a search field starts a request. How do you handle that with Swift tasks?',
        ['Cancel the previous task when a new one starts', 'Cancelling is a request: the code has to check for it, or call something that does', 'A short sleep at the start of the task works as a delay, because cancelling ends it', 'A cancelled search is not an error to show'],
        ['How does the task(id:) modifier in SwiftUI help?']],
      ['swift-async-three-requests', 'A screen needs a profile, its posts and its settings from three endpoints. How do you load them?',
        ['async let or a task group runs them together', 'Decide whether one failure empties the screen or only its own part', 'Leaving the screen should cancel all three', 'A task group suits a number that is not known in advance'],
        ['How would you load 200 images, four at a time?']],
      ['swift-async-actor-downloads-twice', 'You protect an image cache with an actor, and it still downloads the same image twice. How?',
        ['An actor lets other work in while it waits at an await', 'Both callers found the cache empty before either download finished', 'Store the task in the cache, so that the second caller waits for the first', 'State can change across every await, so check it again'],
        ['How would you test for it?']],
      ['swift-async-not-sendable', 'The compiler says that a type is not Sendable. What is it warning you about, and what are your options?',
        ['The value could be used from two places at once while something changes it', 'Make it a value type, or a final class whose properties never change', 'Keep it on one actor', '@unchecked Sendable only when you protect it yourself and can explain how'],
        ['Why is it tempting to silence it, and what does that cost?']],
    ]],
    'xcode-testing': ['Testing in Xcode', [word('xctest|xcuitest|xcode (?:ui )?test(?:s|ing)?'), exact('Swift Testing')], [
      ['xcode-test-network-code', 'How do you unit test a view model that loads data from the network?',
        ['Put the network behind a protocol and pass in a fake', 'Cover success, failure and an empty result', 'Await the result directly instead of waiting a fixed time', 'Test the real request building separately, for example with a custom URLProtocol'],
        ['How would you test that a loading state appears first?']],
      ['xcode-flaky-ui-test', 'A UI test passes on your Mac and fails about once a day in CI. What do you check?',
        ['Read the result bundle: screenshots, video and logs from the failure', 'Wait for an element to exist, not for a number of seconds', 'Start from known data by passing launch arguments, and turn animations off', 'Find elements by accessibility identifier, not by text that changes'],
        ['How many UI tests would you keep, and for what?']],
      ['xcode-swift-testing-or-xctest', 'You are starting tests in a new project. Do you use Swift Testing or XCTest?',
        ['Swift Testing for new unit tests: clearer checks and one test run over many inputs', 'It runs tests in parallel by default, so shared state shows up quickly', 'XCTest is still needed for UI and performance tests', 'Both can live in one project, so there is no need to rewrite old tests'],
        ['How would you deal with old tests that rely on running in order?']],
      ['xcode-snapshot-tests', 'What are snapshot tests good for, and why do teams give up on them?',
        ['They catch layout changes nobody meant to make', 'They depend on the device, the OS version and the font size, so pin all three', 'They fail on every intended change, and people stop looking before they approve', 'Best on small shared components, not on whole screens'],
        ['What do they not tell you about a screen?']],
      ['xcode-hard-to-test-class', 'A class creates its own database, clock and network client. How do you get it under test?',
        ['Pass those in, with the current ones as defaults so that callers do not change', 'One dependency at a time, starting with what blocks the first useful test', 'Protocols where you need a fake, not for everything', 'Move pure logic into a type with no dependencies at all'],
        ['How do you know when you have gone too far with this?']],
    ]],
  };

  // The first practice question for a requirement. Wording and order match what
  // the interview view has always shown, and existing tests rely on both.
  const approaches = [
    {
      id: 'practice-incident-customers', theme: 'incident',
      terms: /^(?=.*\b(?:incidents?|outages?|disruptions?)\b)(?=.*\bcustomers?\b)/isu,
      question: 'Walk me through an incident you had to explain to customers. How did you decide what to tell them?',
      follow: 'What did you tell customers while the cause was unclear? What changed once you knew more?',
      covers: ['What customers were seeing, in their words', 'What you said while the cause was unknown, and what you held back', 'How often you updated them and who approved the wording'],
      byEvidence: [
        [/\b(?:postmortems?|retrospectives?|after(?:wards)?)\b/iu,
          'What would you tell customers while the cause was still unknown? How would your message change once you could confirm it?'],
      ],
    },
    {
      id: 'practice-incident-explained', theme: 'incident',
      terms: /^(?=.*\b(?:incidents?|outages?|disruptions?)\b)(?=.*\b(?:communication|communicat(?:e|ing)|explain(?:ing)?|stakeholders?|updates?)\b)/isu,
      question: 'Tell me about an incident you had to explain. Who needed to hear from you, and what did they need to know?',
      follow: 'How did you separate what you knew from what was still uncertain?',
      covers: ['Each audience and the decision they had to make', 'Facts kept apart from guesses', 'When the next update would come, and that it did'],
      byEvidence: [
        [/\b(?:postmortems?|retrospectives?)\b/iu, 'What did you include in the recap that you could not have said during the incident?'],
      ],
    },
    {
      id: 'practice-analysis-decision', theme: 'customer-impact',
      terms: /\b(report(?:s|ing)?|dashboard|analys[ie]s|analy[sz]e|metrics)\b/iu,
      question: 'Tell me about a time your reporting or analysis helped someone make a decision. What did you do, and what changed?',
      follow: 'How did you check the result, and what would you change next time?',
      covers: ['The decision and who had to make it', 'Where the data came from and how you checked it', 'What they did differently because of it'],
      byEvidence: [
        [/\b(?:quer(?:y|ies)|reconcil(?:e|ed|iation))\b/iu, 'How did you check that the query matched the source data?'],
        [/\b(?:dashboards?|visuali[sz]ations?)\b/iu, 'How did you choose what to show, and how did you check it was accurate?'],
      ],
    },
    {
      id: 'practice-found-problem', theme: 'incident',
      terms: /\b(validation|validate|verify|testing|test|quality|incident|debug|troubleshoot)\b/iu,
      question: 'Walk me through a time you found or prevented a problem. How did you find it, and how did you know your response worked?',
      follow: 'What did you check yourself, and what would have told you the approach was failing?',
      covers: ['How the problem came to light', 'What you ruled out on the way to the cause', 'The check that showed it was fixed'],
    },
    {
      id: 'practice-needed-input', theme: 'collaboration',
      terms: /\b(stakeholder|interviews?|collaborat(?:e|ion)|teamwork|coordinate|communication)\b/iu,
      question: 'Tell me about a time you needed input from other people to move something forward. How did you get it, and what did you do with it?',
      follow: 'What did you do when people had different needs or incomplete information?',
      covers: ['Who you needed and why they should care', 'How you asked, and how you made it easy to answer', 'What changed in the work because of what they said'],
    },
  ];
  const general = {
    id: 'practice-did-this', theme: 'ownership',
    question: 'Tell me about a time you did this.',
    follow: 'What did you own, and how did it turn out?',
    covers: ['The situation in a sentence or two', 'What you did yourself', 'The result, with a number if you have one'],
  };
  const gapFollowUp = 'What have you done in a similar situation? Where would you need support?';

  // Words in a requirement that point to a behavioural theme.
  const themeTerms = {
    incident: word('incidents?|outages?|on[- ]call|production (?:issues?|support|problems?)|post-?mortems?|troubleshoot\\w*|debug\\w*|root[- ]cause\\w*|reliability|resilien\\w+'),
    leadership: word('lead(?:s|ing|ership)?|mentor\\w*|coach\\w*|line manag\\w+|people manag\\w+|technical direction|manage a team'),
    'customer-impact': word('customers?|clients?|users?|user research|usability|product (?:sense|thinking|minded)|business impact'),
    collaboration: word('collaborat\\w+|cross[- ]functional\\w*|stakeholders?|teamwork|team player|partner(?:s|ing)? with|work(?:ing)? (?:closely )?with|communicat\\w+|coordinat\\w+|handovers?|designers?|product managers?'),
    ownership: word('own(?:s|ing|ership)?|end[- ]to[- ]end|autonom\\w+|independent(?:ly)?|initiative|accountab\\w+|self[- ]start\\w*|self[- ]directed|proactive\\w*'),
    ambiguity: word('ambigu\\w+|uncertain\\w*|undefined|unclear|greenfield|from scratch|changing (?:priorities|requirements)|start-?up'),
    deadlines: word('deadlines?|priorit\\w+|time management|on time|fast[- ]paced|under pressure|multiple projects|roadmaps?|deliver\\w* (?:projects|results)'),
    feedback: word('feedback|code reviews?|peer reviews?|pull requests?'),
    learning: word('learn\\w*|curio\\w+|new (?:technolog\\w+|tools|skills)|keep(?:ing)? up|growth mindset|adaptab\\w+'),
    conflict: word('disagree\\w*|conflicts?|negotiat\\w+|influenc\\w+|push(?:ing)? back|consensus|persua\\w+'),
    failure: word('mistakes?|failures?|setbacks?|lessons learned|continuous(?:ly)? improve\\w*'),
  };

  // ---- Catalogue ----------------------------------------------------------

  function build(groups, kind, field) {
    return Object.entries(groups).flatMap(([key, group]) => group[group.length - 1].map(([id, text, covers, followUps]) =>
      Object.freeze({ id, kind, [field]: key, text, covers: Object.freeze(covers), followUps: Object.freeze(followUps) })));
  }

  const askQuestions = build(asking, 'closing', 'theme');
  const technicalQuestions = build(technical, 'technical', 'skill');
  const behaviouralQuestions = build(behavioural, 'behavioural', 'theme');
  const openingQuestions = build(opening, 'opening', 'theme');
  const closingQuestions = build(closing, 'closing', 'theme');
  const questions = Object.freeze([
    ...openingQuestions, ...behaviouralQuestions, ...technicalQuestions, ...closingQuestions, ...askQuestions,
  ]);
  const names = groups => Object.fromEntries(Object.entries(groups).map(([key, group]) => [key, group[0]]));
  const skills = Object.freeze(names(technical));
  const themes = Object.freeze({ ...names(opening), ...names(behavioural), ...names(closing), ...names(asking) });
  const askInterviewer = Object.freeze(Object.entries(asking).map(([key, [label]]) =>
    Object.freeze({ key, label, questions: Object.freeze(askQuestions.filter(item => item.theme === key)) })));

  const ofSkill = key => technicalQuestions.filter(item => item.skill === key);
  const ofTheme = key => behaviouralQuestions.filter(item => item.theme === key);

  // ---- Choosing questions ---------------------------------------------------

  const asText = value => typeof value === 'string' ? value : '';

  function approachFor(quote) {
    return approaches.find(item => item.terms.test(quote)) || general;
  }

  function rehearse({ quote, attachment, gap } = {}) {
    const approach = approachFor(asText(quote));
    const cue = attachment && approach.byEvidence?.find(([pattern]) => pattern.test(attachment));
    return { question: approach.question, follow: gap ? gapFollowUp : cue?.[1] || approach.follow };
  }

  function practiceQuestion(row) {
    const { id, theme, covers } = approachFor(asText(row.quote));
    const { question, follow } = rehearse(row);
    return { id, kind: 'behavioural', theme, text: question, covers: [...covers], followUps: [follow] };
  }

  // Finds a saved question again by its id, including the practice ones.
  function find(id) {
    const approach = [...approaches, general].find(item => item.id === id);
    if (!approach) return questions.find(item => item.id === id) || null;
    return { id, kind: 'behavioural', theme: approach.theme, text: approach.question, covers: [...approach.covers], followUps: [approach.follow] };
  }

  // Keys in the order they are first named, so the main subject comes first.
  function named(patternsByKey, text) {
    return patternsByKey.map(([key, patterns]) => {
      const starts = patterns.map(pattern => text.search(pattern)).filter(index => index >= 0);
      return [key, starts.length ? Math.min(...starts) : -1];
    }).filter(([, start]) => start >= 0).sort((a, b) => a[1] - b[1]).map(([key]) => key);
  }

  const skillPatterns = Object.entries(technical).map(([key, group]) => [key, group[1]]);
  const themePatterns = Object.entries(themeTerms).map(([key, pattern]) => [key, [pattern]]);
  const skillsNamed = text => named(skillPatterns, text);
  const themesNamed = text => named(themePatterns, text);

  const fillers = new Set(('about ability able across applications apply based best build building code data develop developer ' +
    'development engineer engineering experience familiar familiarity from good have including into knowledge more other practices ' +
    'production proven similar skills software solid strong systems team teams that their this tools understanding using well what ' +
    'when with work working would write writing years your').split(' '));

  // Five letters are enough to join "performance" with "perform" and
  // "migrations" with "migrate" without a full stemmer.
  function stems(text) {
    const words = text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [];
    return new Set(words.filter(item => !fillers.has(item)).map(item => item.slice(0, 5)));
  }

  // Words postings use for what a question is about but does not say itself.
  const alsoAbout = {
    'own-start-to-finish': 'ownership end-to-end autonomous independent',
    'own-nobodys-job': 'initiative proactive self-starter',
    'conflict-said-no': 'stakeholders influence negotiate expectations senior',
    'conflict-did-not-win': 'consensus persuade opinions',
    'deadline-two-urgent-asks': 'prioritise prioritize priorities competing multiple projects',
    'deadline-what-to-drop': 'scope fast-paced roadmap trade-offs',
    'ambiguity-vague-goal': 'ambiguous greenfield scratch startup requirements',
    'ambiguity-goal-moved': 'changing priorities adapt',
    'feedback-code-review': 'reviews pull requests',
    'collab-other-discipline': 'cross-functional designers product managers design',
    'collab-explain-simply': 'communicate communication stakeholders non-technical written verbal present',
    'collab-blocked-by-team': 'coordinate partner dependencies',
    'collab-handover': 'documentation document handovers',
    'learning-under-pressure': 'learn quickly curious technologies',
    'learning-unfamiliar-code': 'legacy existing codebases maintain',
    'lead-without-title': 'lead technical direction',
    'lead-helped-someone-grow': 'mentor coach juniors onboard',
    'lead-let-go': 'delegate manage managing',
    'customer-watched-someone': 'usability research user-centred empathy',
    'customer-numbers-disagree': 'analytics metrics data-driven',
    'incident-first-ten-minutes': 'on-call outages incidents respond',
    'incident-hardest-bug': 'debug debugging troubleshoot troubleshooting',
    'incident-what-changed-after': 'postmortems post-mortems root-cause reliability',
    'failure-broke-something': 'mistakes accountability',
    'html-form-field-errors': 'forms accessible accessibility',
    'html-page-jumps': 'performance vitals',
    'css-sideways-scroll': 'responsive mobile',
    'css-organise-for-team': 'design systems maintainable architecture',
    'js-tab-gets-slower': 'performance memory optimise optimize',
    'js-out-of-order-responses': 'asynchronous requests',
    'react-laggy-typing': 'performance optimise optimize',
    'react-where-state-lives': 'state redux management architecture',
    'react-server-or-browser': 'server-side rendering next.js',
    'ts-strict-migration': 'migrate migration legacy',
    'node-one-slow-endpoint': 'performance scale scalable latency',
    'node-graceful-shutdown': 'reliable deploy',
    'python-suddenly-slow': 'performance optimise optimize',
    'python-five-hundred-calls': 'asyncio concurrency parallel',
    'sql-query-got-slow': 'performance tuning optimise optimize queries',
    'sql-rename-live-column': 'schema migrations',
    'sql-total-doubled': 'reporting reports analytics',
    'sql-last-seat': 'transactions concurrency',
    'api-other-customers-invoice': 'secure security authentication authorisation authorization',
    'api-change-used-field': 'versioning backwards compatible',
    'docker-before-production': 'secure security hardening',
    'docker-huge-image': 'optimise optimize',
    'aws-access-to-bucket': 'secure security',
    'aws-bill-doubled': 'costs optimise optimize',
    'aws-zone-goes-down': 'availability resilient reliability scalable',
    'pandas-slow-apply': 'performance optimise optimize large',
    'pandas-missing-values': 'cleaning quality wrangling',
    'stats-stop-test-early': 'experiments experimentation testing',
    'ml-six-months-later': 'monitor monitoring deploy deployed',
    'kotlin-compose-stutter': 'performance optimise optimize',
    'kotlin-unsent-note': 'offline storage',
    'swift-screen-never-released': 'memory leaks performance',
    'rn-long-list': 'performance optimise optimize',
    'flutter-dropped-frames': 'performance optimise optimize',
    'ci-secrets-and-forks': 'secure security',
    'ci-merge-to-users': 'deploy deployments release delivery',
    'k8s-errors-on-deploy': 'zero-downtime deployments',
    'k8s-crash-loop': 'troubleshoot debug',
    'terraform-environments': 'modules reusable',
    'testing-legacy-code': 'legacy refactor',
    'a11y-custom-dropdown': 'components design systems',
    'java-long-pauses': 'performance tuning latency',
    'java-shared-counter': 'concurrency multithreading multithreaded',
    'spring-too-many-queries': 'hibernate performance',
    'go-channel-or-mutex': 'concurrency concurrent',
    'aspnet-slow-ef-page': 'performance optimise optimize',
    'aspnet-own-documents-only': 'secure security authentication authorisation authorization',
    'spark-one-task-hangs': 'performance tuning optimise optimize',
  };

  // Moves questions that share words with the requirement to the front. The sort
  // is stable, so ties keep the order of the bank.
  function byRelevance(list, wanted) {
    const score = new Map(list.map(item => {
      const own = stems([item.text, ...item.covers, alsoAbout[item.id] ?? ''].join(' '));
      return [item, [...wanted].filter(stem => own.has(stem)).length];
    }));
    return [...list].sort((a, b) => score.get(b) - score.get(a));
  }

  // One from each list in turn: a1, b1, c1, a2, b2 …
  function interleave(lists) {
    const longest = Math.max(0, ...lists.map(list => list.length));
    return Array.from({ length: longest }, (_, index) => lists.map(list => list[index]).filter(Boolean)).flat();
  }

  function questionsFor({ quote, attachment, gap = false, limit = 5, exclude = [] } = {}) {
    const text = asText(quote);
    const total = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 5;
    const seen = new Set(exclude);
    const skillsHere = skillsNamed(text);
    const wanted = stems(text);
    // The skill's own name says nothing about which of its questions fits.
    for (const key of skillsHere) for (const stem of stems(key + ' ' + skills[key])) wanted.delete(stem);
    const fresh = list => byRelevance(list, wanted).filter(item => !seen.has(item.id));
    const themesHere = themesNamed(text);
    const technicalHere = interleave(skillsHere.map(key => fresh(ofSkill(key))));
    // Someone without the experience is asked how they would close the gap.
    if (gap && !themesHere.includes('learning')) themesHere.unshift('learning');
    if (!themesHere.length && !technicalHere.length) themesHere.push('ownership', 'learning');
    const behaviouralHere = interleave(themesHere.map(key => fresh(ofTheme(key))));
    const room = total - 1;
    // Keep a place for one behavioural question when a skill could fill the list.
    const kept = behaviouralHere.length && room > 1 ? 1 : 0;
    return [practiceQuestion({ quote: text, attachment, gap }), ...technicalHere.slice(0, room - kept), ...behaviouralHere].slice(0, total);
  }

  // ---- Practice session -----------------------------------------------------

  function hash(text) {
    let value = 2166136261;
    for (const char of text) value = Math.imul(value ^ char.codePointAt(0), 16777619);
    return value >>> 0;
  }

  // mulberry32: small, and the same seed gives the same session everywhere.
  function random(seed) {
    let state = hash(String(seed));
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

  const minSession = 3;
  const maxSession = 20;

  // requirements: strings or rows with a `quote`. skills: catalogue keys to
  // practise besides those the requirements name. Each question also carries the
  // requirement that led to it, or null.
  function mockInterview({ requirements = [], skills: extraSkills = [], count = 6, seed = 1 } = {}) {
    const next = random(seed);
    const quotes = requirements.map(item => asText(item?.quote ?? item)).filter(quote => quote.trim());
    const total = Math.min(maxSession, Math.max(minSession, Math.floor(Number(count)) || 6));
    const sourceOf = (key, namedIn) => quotes.find(quote => namedIn(quote).includes(key)) ?? null;
    const distinct = list => [...new Set(list)];

    const fromPosting = distinct(quotes.flatMap(skillsNamed));
    const others = distinct(extraSkills).filter(key => Object.hasOwn(technical, key) && !fromPosting.includes(key));
    const skillOrder = [...shuffled(fromPosting, next), ...shuffled(others, next)];
    const technicalPool = interleave(skillOrder.map(key => shuffled(ofSkill(key), next)));

    const postingThemes = distinct(quotes.flatMap(themesNamed));
    const otherThemes = Object.keys(behavioural).filter(key => !postingThemes.includes(key));
    const themeOrder = [...shuffled(postingThemes, next), ...shuffled(otherThemes, next)];
    const behaviouralPool = interleave(themeOrder.map(key => shuffled(ofTheme(key), next)));

    // Every session starts the way most interviews do; longer ones add why.
    const openers = [openingQuestions[0]];
    if (total >= 8) openers.push(shuffled(openingQuestions.slice(1), next)[0]);
    const middle = total - openers.length - 1;
    const technicalCount = Math.min(technicalPool.length, Math.ceil(middle / 2));
    const technicalPart = technicalPool.slice(0, technicalCount);
    const behaviouralPart = behaviouralPool.slice(0, middle - technicalPart.length);

    return [
      ...openers.map(item => ({ ...item, requirement: null })),
      ...technicalPart.map(item => ({ ...item, requirement: sourceOf(item.skill, skillsNamed) })),
      ...behaviouralPart.map(item => ({ ...item, requirement: sourceOf(item.theme, themesNamed) })),
      { ...shuffled(closingQuestions, next)[0], requirement: null },
    ];
  }

  // ---- Answer structure and checks ------------------------------------------

  // Shares of a two-minute answer. Most of the time belongs to what you did.
  const starPrompts = Object.freeze([
    ['situation', 'Situation', 'Where were you, and what was going on? Two sentences are enough.', 0.15],
    ['task', 'Task', 'What needed to happen, and which part was yours?', 0.1],
    ['action', 'Action', 'What did you do, step by step, and why that way?', 0.5],
    ['result', 'Result', 'What changed, how do you know, and what would you do differently?', 0.25],
  ].map(([key, label, prompt, share]) => Object.freeze({ key, label, prompt, share, seconds: Math.round(share * 120) })));

  const wordsPerMinute = 140;
  const answerChecksNote = 'These are rules of thumb that look for words in your notes, not a score. They read English only and cannot tell whether an answer is good or true.';

  const counted = 'ms|milliseconds?|secs?|seconds?|mins?|minutes?|hours?|hrs?|days?|weeks?|months?|points?|users?|customers?|clients?|people|' +
    'orders?|requests?|errors?|bugs?|tickets?|incidents?|calls?|queries|pages?|records?|rows?|files?|sites?|services?|teams?|k|m|gb|mb|tb';
  const spelled = '(?:two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty|forty|fifty|sixty|hundred|thousand|million)';
  const resultWords = word('reduc\\w*|cut|increas\\w*|improv\\w*|sav(?:ed|ing|es)|fell|fall|drop\\w*|grew|rose|raised|down|faster|slower|fewer|less|more|' +
    'result\\w*|within|under|now|serv(?:ed|es|ing)|handl\\w+|process(?:ed|es|ing)|reach\\w*|support(?:ed|s|ing)|migrated|fixed|closed|removed|shipped|instead of');
  // Enough on its own: a percentage, a multiple, money or "from 40 to 12".
  const clearResult = new RegExp('\\d[\\d,.]* ?(?:%|percent|per cent|times|x)(?![\\p{L}\\p{N}_])|[£$€₹] ?\\d|from (?:about |around |over )?\\S*\\d\\S*(?: \\S+){0,3} (?:down |up )?to ', 'iu');
  const spokenResult = word('halv(?:ed|ing)|doubl(?:ed|ing)|tripl(?:ed|ing)|(?:by|in) half|by a (?:third|quarter)|to zero');
  const plainNumber = new RegExp('(?<![\\p{L}\\p{N}_.])\\d|(?<!\\p{L})' + spelled + '[ -](?:' + counted + ')(?!\\p{L})', 'iu');
  // Numbers that are rarely the result: dates, versions, team size, experience.
  const notResults = new RegExp('(?<![\\d,.])(?:19|20)\\d\\d(?![\\d,.]?\\d| (?:' + counted + ')\\b)|\\b(?:python|java|php|angular|node(?:\\.js)?|ios|android|http|version|phase|step|sprint|team of|q) ?\\d[\\d.]*(?: people| engineers| developers)?|\\b\\d[\\d,.]* ?\\+?(?:years?|yrs?)\\b', 'giu');

  function hasNumericResult(text) {
    return text.replace(notResults, ' ').split(/[.!?](?=\s|$)|\n/u).some(sentence =>
      clearResult.test(sentence) || spokenResult.test(sentence) || (resultWords.test(sentence) && plainNumber.test(sentence)));
  }

  const singular = /(?<![\p{L}\p{N}_.])(?:I|i)(?![\p{L}\p{N}_/.])|(?<![\p{L}\p{N}_])(?:my|mine|me|myself)(?![\p{L}\p{N}_])/iu;
  const plural = word('we|our|ours|us');
  const methodTerms = word('a/b tests?|profil(?:er|ed|ing)|flame ?graph|benchmark\\w*|code reviews?|pull requests?|pair(?:ed|ing)?[- ]programm\\w+|feature flags?|' +
    'canary|roll(?:ed)? ?back|runbooks?|post-?mortems?|retrospectives?|root[- ]cause analysis|five whys|load tests?|unit tests?|integration tests?|smoke tests?|' +
    'test cases?|user interviews?|usability tests?|user research|surveys?|prototypes?|wireframes?|design docs?|decision records?|rfcs?|checklists?|' +
    'spreadsheets?|excel|power bi|tableau|looker|figma|jira|linear|notion|dashboards?|logging|logs|tracing|alerts?|metrics|grafana|prometheus|datadog|sentry|' +
    'cach(?:e|ed|ing)|index(?:es|ed|ing)?|queue|refactor\\w*|migrat\\w+|scripts?|cron|webhooks?|kanban|sprints?|scrum|redis|kafka|graphql|django|flask|rails|' +
    'laravel|php|ruby|rust|angular|vue|svelte|next\\.js|express|mongodb|firebase|azure|gcp|google cloud|snowflake|bigquery|wordpress|shopify');

  function answerChecks(notes) {
    const text = asText(notes);
    const words = (text.match(/[\p{L}\p{N}]+(?:[’'.-][\p{L}\p{N}]+)*/gu) || []).length;
    const seconds = Math.round(words / wordsPerMinute * 60);
    const spoken = seconds < 10 ? 'Less than 10 seconds' : 'About ' + (seconds < 60 ? seconds + ' seconds' :
      Math.floor(seconds / 60) + ' min' + (seconds % 60 ? ' ' + seconds % 60 + ' s' : ''));
    const lengthOk = seconds >= 60 && seconds <= 150;
    const lengthHint = !words ? 'Nothing to time yet. As a rule of thumb, aim for one to two and a half minutes, which is about 140 to 350 words.' :
      spoken + ' at ' + wordsPerMinute + ' words a minute. ' + (lengthOk ? 'Your own pace will differ, so say it aloud once and time it.' :
        seconds < 60 ? 'That is often too short for a full example, unless these are only prompts for you to talk around.' :
          'Many interviewers will want to ask something before then. See what you can leave for a follow-up.');
    const hasSingular = singular.test(text);
    const numeric = hasNumericResult(text);
    const method = skillsNamed(text).length > 0 || methodTerms.test(text);
    return [
      { id: 'result-number', ok: numeric, label: 'Gives a result with a number',
        hint: numeric ? 'Found a number that looks like a result. Be ready to say how it was measured.' :
          'No number that looks like a result. A count, a time or a before and after usually helps. If you do not have one, say what you saw change.' },
      { id: 'first-person', ok: hasSingular, label: 'Says what you did yourself',
        hint: hasSingular ? 'Found “I” or “my”. Check that it is attached to the important steps.' :
          plural.test(text) ? 'These notes only say “we”. Interviewers usually ask which part was yours, so name it.' :
            'No “I” or “my” yet. It usually helps to say which steps were yours.' },
      { id: 'length', ok: lengthOk, label: 'Takes about two minutes to say', hint: lengthHint },
      { id: 'method', ok: method, label: 'Names a tool or a method',
        hint: method ? 'Found a tool or a method. Expect to be asked why you chose it.' :
          'No tool or method that this check knows. If you used one, naming it gives the interviewer something to ask about.' },
    ];
  }

  window.SkillBridgeBank = Object.freeze({
    questions, skills, themes, askInterviewer, starPrompts, answerChecksNote,
    find, rehearse, questionsFor, mockInterview, answerChecks,
  });
})();
