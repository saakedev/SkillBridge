'use strict';

/**
 * Deterministic career analysis for the SkillBridge V1 API.
 *
 * Everything here comes from public data the user can check: their public
 * GitHub repositories and recent public events, the skill list for their
 * target role, and the résumé text they paste. Nothing is scored by a
 * model and no number is invented; each result says where it came from.
 *
 * Role and skill data is copied from v2/career-data.js (adapted from the
 * original MCP role skill map), so V1 and V2 give the same advice. V1 adds a
 * few aliases for common GitHub topics (nextjs, express, tailwindcss...).
 */

const ROLES = {
  frontend: { title: 'Frontend developer', project: 'responsive project explorer', skills: ['html', 'css', 'javascript', 'react', 'typescript'] },
  backend: { title: 'Backend developer', project: 'catalog API', skills: ['node', 'python', 'sql', 'api', 'docker'] },
  fullstack: { title: 'Full-stack developer', project: 'searchable catalog with a web UI and API', skills: ['react', 'node', 'typescript', 'sql', 'aws'] },
  'data-science': { title: 'Data scientist', project: 'reproducible public dataset analysis', skills: ['python', 'sql', 'pandas', 'statistics', 'ml'] },
  mobile: { title: 'Mobile developer', project: 'offline-first notes app with sync', skills: ['kotlin', 'swift', 'react-native', 'flutter', 'api'] },
  devops: { title: 'DevOps / cloud engineer', project: 'containerised service with automated build and deploy', skills: ['shell', 'docker', 'ci', 'kubernetes', 'terraform', 'aws'] },
  'ml-engineer': { title: 'Machine learning engineer', project: 'trained model served behind an API', skills: ['python', 'ml', 'pytorch', 'mlflow', 'docker'] },
};

// key: [name, aliases, estimated hours, resource label, resource url, practice task, proof]
const SKILLS = {
  html: ['HTML', ['html', 'html5'], 2, 'MDN · Structuring content', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content',
    'Build a page with semantic landmarks and a labelled form.', 'Document a keyboard-only walkthrough and verify the heading order.'],
  css: ['CSS', ['css', 'css3', 'scss', 'sass', 'tailwindcss', 'tailwind'], 3, 'MDN · CSS layout', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout',
    'Build a responsive grid that works with long labels and narrow screens.', 'Add screenshots at 320px and a desktop width with no horizontal scrolling.'],
  javascript: ['JavaScript', ['javascript', 'js', 'ecmascript'], 4, 'MDN · JavaScript guide', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    'Add a search or filter interaction that handles empty results.', 'Demonstrate the initial, filtered and empty states in the README.'],
  react: ['React', ['react', 'reactjs', 'react-js', 'nextjs', 'next-js'], 5, 'React · Thinking in React', 'https://react.dev/learn/thinking-in-react',
    'Build a filterable list with reusable components and one source of state.', 'Show how the filter state changes the list and include a repeatable interaction check.'],
  typescript: ['TypeScript', ['typescript', 'ts'], 4, 'TypeScript · Handbook', 'https://www.typescriptlang.org/docs/handbook/intro.html',
    'Model incoming data and validate it before displaying or storing it.', 'Publish a strict type-check command and an example of rejected input.'],
  node: ['Node.js', ['nodejs', 'node-js', 'node.js', 'node', 'express', 'expressjs'], 4, 'Node.js · Getting started', 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
    'Build a server endpoint with input validation and structured errors.', 'Publish a successful request and a malformed request with their status codes.'],
  python: ['Python', ['python', 'python3', 'jupyter-notebook'], 4, 'Python · Tutorial', 'https://docs.python.org/3/tutorial/',
    'Write a Python command that reads records, validates fields and produces a summary.', 'Publish a small fixture, a run command and a test for invalid records.'],
  sql: ['SQL', ['sql', 'postgres', 'postgresql', 'sqlite', 'mysql', 'plpgsql', 'tsql'], 4, 'PostgreSQL · SQL tutorial', 'https://www.postgresql.org/docs/current/tutorial-sql.html',
    'Create two related tables and answer one project question with a join and aggregation.', 'Commit the schema, seed data and a query with its expected result.'],
  api: ['API design', ['api-design', 'rest-api', 'restful-api', 'openapi', 'api', 'rest'], 5, 'OpenAPI · Specification', 'https://spec.openapis.org/oas/latest.html',
    'Design list and detail endpoints with documented request and response shapes.', 'Include an OpenAPI document and examples of success, invalid input and missing records.'],
  docker: ['Docker', ['docker', 'dockerfile', 'docker-compose'], 3, 'Docker · Get started', 'https://docs.docker.com/get-started/',
    'Package the service in a container with a one-command local start.', 'Document the build, start and health check commands and verify on a clean checkout.'],
  aws: ['AWS', ['aws', 'amazon-web-services'], 5, 'AWS · Getting Started', 'https://aws.amazon.com/getting-started/',
    'Sketch an AWS deployment for the UI, API and database with a cleanup plan.', 'Commit an architecture diagram and document access, deployment and cost assumptions.'],
  pandas: ['Pandas', ['pandas'], 4, 'Pandas · Getting started tutorials', 'https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html',
    'Clean a dataset with missing and duplicate values and summarize it by group.', 'Include the cleaning script or notebook and before-and-after row counts.'],
  statistics: ['Statistics', ['statistics', 'statistical-analysis', 'r'], 4, 'NIST · Engineering Statistics Handbook', 'https://www.itl.nist.gov/div898/handbook/',
    'Compare two groups on one measure and describe the uncertainty in the result.', 'Publish the dataset source, method, result and one limitation.'],
  ml: ['Machine learning', ['machine-learning', 'scikit-learn', 'sklearn', 'ml', 'tensorflow'], 6, 'scikit-learn · Getting started', 'https://scikit-learn.org/stable/getting_started.html',
    'Compare a simple baseline and one model on a held-out dataset.', 'Publish the split, metric and one example where the model fails.'],
  kotlin: ['Kotlin (Android)', ['kotlin', 'android', 'jetpack-compose'], 5, 'Kotlin · Get started', 'https://kotlinlang.org/docs/getting-started.html',
    'Build an Android screen that lists saved items and keeps them after the app restarts.', 'Publish a screen recording of add, restart and reopen, and a unit test for the storage layer.'],
  swift: ['Swift (iOS)', ['swift', 'ios', 'swiftui'], 5, 'Swift.org · Getting started', 'https://www.swift.org/getting-started/',
    'Build an iOS view that lists items and handles an empty and an error state.', 'Include screenshots of all three states and the test target that covers the list model.'],
  'react-native': ['React Native', ['react-native', 'expo'], 5, 'React Native · Introduction', 'https://reactnative.dev/docs/getting-started',
    'Build a cross-platform list screen that works offline and syncs when the network returns.', 'Document how you tested offline mode and show it running on Android and iOS.'],
  flutter: ['Flutter', ['dart', 'flutter'], 5, 'Flutter · Get started', 'https://docs.flutter.dev/get-started',
    'Build a Flutter screen with a form that validates input and saves locally.', 'Publish a widget test for invalid input and screenshots on two screen sizes.'],
  shell: ['Shell scripting', ['shell', 'bash', 'shell-script', 'linux'], 3, 'GNU · Bash reference manual', 'https://www.gnu.org/software/bash/manual/bash.html',
    'Write a script that checks a service is healthy and exits non-zero when it is not.', 'Commit the script with usage notes and an example of a failing check.'],
  ci: ['CI/CD', ['github-actions', 'ci', 'ci-cd', 'continuous-integration'], 3, 'GitHub Actions · Quickstart', 'https://docs.github.com/en/actions/writing-workflows/quickstart',
    'Add a workflow that installs, tests and builds the project on every pull request.', 'Link a passing run and a run that failed on a broken test.'],
  kubernetes: ['Kubernetes', ['kubernetes', 'k8s', 'helm'], 6, 'Kubernetes · Learn Kubernetes basics', 'https://kubernetes.io/docs/tutorials/kubernetes-basics/',
    'Deploy the service to a local cluster with a readiness probe and two replicas.', 'Commit the manifests and document the apply, rollout and rollback commands.'],
  terraform: ['Terraform', ['terraform', 'hcl', 'infrastructure-as-code'], 5, 'Terraform · Get started on AWS', 'https://developer.hashicorp.com/terraform/tutorials/aws-get-started',
    'Describe the service infrastructure as code with variables and a remote-state plan.', 'Commit the configuration and a plan output, and document how to destroy it.'],
  pytorch: ['PyTorch', ['pytorch', 'torch', 'deep-learning'], 6, 'PyTorch · Learn the basics', 'https://docs.pytorch.org/tutorials/beginner/basics/intro.html',
    'Train a small network on a public dataset and save the trained weights.', 'Publish the training script, the evaluation metric and the seed used to reproduce it.'],
  mlflow: ['Experiment tracking', ['mlflow', 'mlops', 'experiment-tracking'], 4, 'MLflow · Documentation', 'https://mlflow.org/docs/latest/',
    'Track parameters, metrics and the model artifact for at least two training runs.', 'Document how to compare the runs and load the chosen model for serving.'],
};

const SUPPORTED_ROLE_NOTE = 'SkillBridge has skill maps for frontend, backend, full-stack, mobile, DevOps, data science and machine learning engineering roles.';

/** Map a stored target role ("frontend-developer", "Full Stack Developer", ...) to a skill map. */
const resolveRole = (targetRole) => {
  const value = String(targetRole || '').toLowerCase();
  if (/(machine[\s-]?learning|\bml\b)[\s-]?engineer/.test(value)) return { key: 'ml-engineer', exact: true };
  if (/data|scien|analyst/.test(value)) return { key: 'data-science', exact: true };
  if (/devops|cloud|sre|platform|infra/.test(value)) return { key: 'devops', exact: true };
  if (/mobile|android|ios/.test(value)) return { key: 'mobile', exact: true };
  if (/full[\s-]?stack/.test(value)) return { key: 'fullstack', exact: true };
  if (/front/.test(value)) return { key: 'frontend', exact: true };
  if (/back|api|server/.test(value)) return { key: 'backend', exact: true };
  return { key: 'fullstack', exact: false };
};

const roleInfo = (targetRole) => {
  const { key, exact } = resolveRole(targetRole);
  const role = ROLES[key];
  return {
    key,
    title: role.title,
    project: role.project,
    skills: role.skills,
    note: exact ? null : `${SUPPORTED_ROLE_NOTE} "${String(targetRole || 'No role').slice(0, 60)}" is not one of them, so this uses the full-stack map.`,
  };
};

const normalise = (value) => String(value || '').trim().toLowerCase();

/** Skill keys whose aliases match a free-text name such as a language or topic. */
const skillsForName = (name) => {
  const value = normalise(name);
  if (!value) return [];
  return Object.keys(SKILLS).filter((key) => key === value || SKILLS[key][1].includes(value));
};

const GITHUB_LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const REPO_SAMPLE = 100;
const RECENT_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Keep only the public, non-fork repositories the user owns, with the fields we use. */
const publicRepositories = (data, login) => {
  if (!Array.isArray(data)) return [];
  const owner = normalise(login);
  return data
    .filter((repo) => repo && repo.private === false && repo.fork === false &&
      normalise(repo.owner && repo.owner.login) === owner && typeof repo.name === 'string')
    .slice(0, REPO_SAMPLE)
    .map((repo) => ({
      name: repo.name.slice(0, 100),
      url: typeof repo.html_url === 'string' && repo.html_url.startsWith('https://github.com/') ? repo.html_url : `https://github.com/${login}/${encodeURIComponent(repo.name)}`,
      description: typeof repo.description === 'string' ? repo.description.slice(0, 300) : '',
      language: typeof repo.language === 'string' ? repo.language.slice(0, 60) : '',
      topics: Array.isArray(repo.topics) ? repo.topics.filter((t) => typeof t === 'string').slice(0, 20) : [],
      stars: Number.isFinite(repo.stargazers_count) ? repo.stargazers_count : 0,
      pushedAt: typeof repo.pushed_at === 'string' ? repo.pushed_at : null,
      archived: repo.archived === true,
    }));
};

/**
 * Summarise public repositories and events. Counts are exact counts of what
 * GitHub returned; nothing is estimated.
 */
const analyzeRepositories = (repos, events = [], now = Date.now()) => {
  const languageCounts = new Map();
  const evidence = new Map(); // skill key -> [{repo, url, source}]
  let recentlyPushed = 0;

  for (const repo of repos) {
    if (repo.language) languageCounts.set(repo.language, (languageCounts.get(repo.language) || 0) + 1);
    if (repo.pushedAt && now - Date.parse(repo.pushedAt) <= RECENT_DAYS * DAY_MS) recentlyPushed += 1;
    const sources = [[repo.language, 'primary language'], ...repo.topics.map((t) => [t, `topic "${t}"`])];
    for (const [name, source] of sources) {
      for (const key of skillsForName(name)) {
        const list = evidence.get(key) || [];
        if (!list.some((item) => item.repo === repo.name)) list.push({ repo: repo.name, url: repo.url, source });
        evidence.set(key, list);
      }
    }
  }

  const languages = [...languageCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, count]) => ({ name, repositories: count, share: repos.length ? Math.round((count / repos.length) * 100) : 0 }));

  const eventCounts = {};
  const activeDays = new Set();
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event.type !== 'string' || typeof event.created_at !== 'string') continue;
    eventCounts[event.type] = (eventCounts[event.type] || 0) + 1;
    activeDays.add(event.created_at.slice(0, 10));
  }

  return {
    totalRepos: repos.length,
    recentlyPushed,
    recentDays: RECENT_DAYS,
    totalStars: repos.reduce((sum, repo) => sum + repo.stars, 0),
    languages,
    skillsDetected: [...evidence.entries()].map(([key, items]) => ({
      key,
      name: SKILLS[key][0],
      repositories: items.length,
      evidence: items.slice(0, 5),
    })).sort((a, b) => b.repositories - a.repositories),
    activity: {
      events: Object.values(eventCounts).reduce((a, b) => a + b, 0),
      activeDays: activeDays.size,
      byType: eventCounts,
      note: 'GitHub returns at most the last 90 days and 300 public events.',
    },
  };
};

/**
 * Compare the role's skills with GitHub evidence and the skills the user
 * listed. Status is one of "evidenced", "declared" or "missing".
 */
const skillGap = ({ targetRole, analysis, declaredSkills = [] }) => {
  const role = roleInfo(targetRole);
  const detected = new Map((analysis ? analysis.skillsDetected : []).map((s) => [s.key, s]));
  const declared = new Set(declaredSkills.flatMap((name) => skillsForName(name)));

  const skills = role.skills.map((key, index) => {
    const [name, , hours, resourceLabel, resourceUrl, task, proof] = SKILLS[key];
    const found = detected.get(key);
    const status = found ? 'evidenced' : declared.has(key) ? 'declared' : 'missing';
    return {
      key,
      name,
      status,
      priority: status === 'evidenced' ? 'low' : index < 2 ? 'high' : 'medium',
      evidence: found ? found.evidence : [],
      estimatedHours: hours,
      resource: { title: resourceLabel, url: resourceUrl },
      task,
      proof,
    };
  });

  return {
    role,
    skills,
    summary: {
      evidenced: skills.filter((s) => s.status === 'evidenced').length,
      declared: skills.filter((s) => s.status === 'declared').length,
      missing: skills.filter((s) => s.status === 'missing').length,
      total: skills.length,
    },
    method: 'A skill counts as evidenced when a public, non-fork repository you own has it as its primary language or as a topic. Declared means you listed it in your profile but no public repository shows it yet.',
  };
};

const HOURS_PER_WEEK = {
  '1-2-hours': 2,
  '3-5-hours': 4,
  '6-10-hours': 8,
  '10-plus-hours': 12,
};

/** Weekly hours from the onboarding answer, or a number, defaulting to 4. */
const weeklyHours = (timeCommitment) => {
  if (typeof timeCommitment === 'number' && timeCommitment > 0) return Math.min(timeCommitment, 40);
  return HOURS_PER_WEEK[timeCommitment] || 4;
};

/**
 * Turn a skill gap into an ordered plan: skills without evidence first, each
 * with an official resource, a practice task and a proof to publish. Weeks
 * come from the skill's estimated hours and the user's weekly hours.
 */
const learningRoadmap = ({ gap, timeCommitment, completedSteps = [] }) => {
  const hours = weeklyHours(timeCommitment);
  const done = new Set(completedSteps);
  const ordered = [...gap.skills].sort((a, b) => {
    const rank = { missing: 0, declared: 1, evidenced: 2 };
    return rank[a.status] - rank[b.status];
  });

  let week = 1;
  const weeks = [];
  for (const skill of ordered) {
    if (skill.status === 'evidenced') continue;
    const span = Math.max(1, Math.ceil(skill.estimatedHours / hours));
    const learnId = `${gap.role.key}-${skill.key}-learn`;
    const buildId = `${gap.role.key}-${skill.key}-build`;
    weeks.push({
      week,
      theme: skill.name,
      weeksNeeded: span,
      items: [
        {
          id: learnId,
          title: skill.resource.title,
          type: 'article',
          provider: new URL(skill.resource.url).hostname.replace(/^www\./, ''),
          duration: `${Math.ceil(skill.estimatedHours / 2)} hours`,
          difficulty: 'beginner',
          status: done.has(learnId) ? 'completed' : 'not-started',
          progress: done.has(learnId) ? 100 : 0,
          skill: skill.name,
          priority: skill.priority,
          url: skill.resource.url,
        },
        {
          id: buildId,
          title: skill.task,
          type: 'project',
          provider: 'Your GitHub',
          duration: `${Math.floor(skill.estimatedHours / 2) || 1} hours`,
          difficulty: 'intermediate',
          status: done.has(buildId) ? 'completed' : 'not-started',
          progress: done.has(buildId) ? 100 : 0,
          skill: skill.name,
          priority: skill.priority,
          proof: skill.proof,
        },
      ],
    });
    week += span;
  }

  const totalHours = gap.skills.filter((s) => s.status !== 'evidenced').reduce((sum, s) => sum + s.estimatedHours, 0);
  return {
    title: `${gap.role.title} plan`,
    role: gap.role,
    hoursPerWeek: hours,
    totalHours,
    totalWeeks: Math.max(0, week - 1),
    weeks,
    evidencedSkills: gap.skills.filter((s) => s.status === 'evidenced').map((s) => ({ name: s.name, evidence: s.evidence })),
    capstone: `Combine the practice tasks into one ${gap.role.project} and link it from your GitHub profile.`,
  };
};

const SECTION_PATTERNS = {
  summary: /^\s*(summary|profile|about( me)?|objective)\b/im,
  experience: /^\s*(experience|work experience|employment|work history|professional experience)\b/im,
  projects: /^\s*(projects?|selected projects|personal projects)\b/im,
  skills: /^\s*(skills|technical skills|technologies|tech stack)\b/im,
  education: /^\s*(education|academic|qualifications)\b/im,
};

const ACTION_VERBS = /^(built|designed|developed|led|launched|created|implemented|improved|reduced|increased|migrated|automated|shipped|optimi[sz]ed|refactored|deployed|maintained|wrote|added|delivered|owned|mentored|cut|grew|scaled)\b/i;

/**
 * Score résumé text with a published rubric (100 points):
 *  - sections present (summary, experience, projects, skills, education): 25
 *  - share of bullets with a number (%, $, counts, time): 25
 *  - share of bullets starting with an action verb: 15
 *  - target-role skills mentioned: 25
 *  - contact links (email, GitHub or LinkedIn): 10
 * Every point is explained in the result.
 */
const scoreResume = ({ text, targetRole }) => {
  const resume = String(text || '').slice(0, 50000);
  const role = roleInfo(targetRole);
  const words = resume.split(/\s+/).filter(Boolean).length;

  const sections = Object.fromEntries(Object.entries(SECTION_PATTERNS).map(([name, re]) => [name, re.test(resume)]));
  const sectionCount = Object.values(sections).filter(Boolean).length;
  const sectionPoints = Math.round((sectionCount / 5) * 25);

  const bullets = resume.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^([-*•·▪–]|\d+[.)])\s+/.test(line))
    .map((line) => line.replace(/^([-*•·▪–]|\d+[.)])\s+/, ''));
  const quantified = bullets.filter((line) => /\d/.test(line));
  const actionLed = bullets.filter((line) => ACTION_VERBS.test(line));
  const quantPoints = bullets.length ? Math.round((quantified.length / bullets.length) * 25) : 0;
  const verbPoints = bullets.length ? Math.round((actionLed.length / bullets.length) * 15) : 0;

  const lower = resume.toLowerCase();
  const keywordHits = role.skills.map((key) => {
    const [name, aliases] = SKILLS[key];
    const terms = [name.toLowerCase(), ...aliases].filter((t) => t.length > 1);
    const present = terms.some((term) => new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(lower));
    return { skill: name, present };
  });
  const keywordPoints = Math.round((keywordHits.filter((k) => k.present).length / keywordHits.length) * 25);

  const contact = {
    email: /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(resume),
    github: /github\.com\/[a-z\d-]+/i.test(resume),
    linkedin: /linkedin\.com\/in\//i.test(resume),
  };
  const contactPoints = (contact.email ? 4 : 0) + (contact.github ? 3 : 0) + (contact.linkedin ? 3 : 0);

  const breakdown = [
    { criterion: 'Sections present', points: sectionPoints, max: 25, detail: `${sectionCount} of 5 found (${Object.entries(sections).filter(([, v]) => v).map(([k]) => k).join(', ') || 'none'})` },
    { criterion: 'Bullets with numbers', points: quantPoints, max: 25, detail: `${quantified.length} of ${bullets.length} bullets include a number` },
    { criterion: 'Bullets led by an action verb', points: verbPoints, max: 15, detail: `${actionLed.length} of ${bullets.length} bullets start with a verb such as built, led or reduced` },
    { criterion: `${role.title} skills mentioned`, points: keywordPoints, max: 25, detail: `${keywordHits.filter((k) => k.present).length} of ${keywordHits.length}: ${keywordHits.map((k) => `${k.skill} ${k.present ? 'yes' : 'no'}`).join(', ')}` },
    { criterion: 'Contact links', points: contactPoints, max: 10, detail: ['email', 'github', 'linkedin'].map((k) => `${k} ${contact[k] ? 'yes' : 'no'}`).join(', ') },
  ];
  const overallScore = breakdown.reduce((sum, item) => sum + item.points, 0);

  const improvements = [];
  for (const [name, present] of Object.entries(sections)) {
    if (!present) improvements.push(`Add a "${name[0].toUpperCase()}${name.slice(1)}" heading on its own line.`);
  }
  if (!bullets.length) improvements.push('Write experience and projects as bullet points (start lines with "-" or "•").');
  else if (quantified.length < bullets.length) improvements.push(`Add a number (size, time, %, count) to ${bullets.length - quantified.length} more bullet${bullets.length - quantified.length === 1 ? '' : 's'}.`);
  if (bullets.length && actionLed.length < bullets.length) improvements.push('Start each bullet with what you did: built, led, reduced, shipped.');
  for (const hit of keywordHits) if (!hit.present) improvements.push(`Mention ${hit.skill} where you actually used it, or plan a project that shows it.`);
  if (!contact.github) improvements.push('Add your GitHub profile link so reviewers can check your code.');
  if (!contact.email) improvements.push('Add an email address.');

  const strengths = breakdown.filter((item) => item.points >= item.max * 0.8).map((item) => `${item.criterion}: ${item.detail}`);

  return {
    overallScore,
    maxScore: 100,
    words,
    role: { key: role.key, title: role.title, note: role.note },
    breakdown,
    sections,
    bullets: { total: bullets.length, quantified: quantified.length, actionLed: actionLed.length },
    keywords: {
      present: keywordHits.filter((k) => k.present).map((k) => k.skill),
      missing: keywordHits.filter((k) => !k.present).map((k) => k.skill),
    },
    contact,
    strengths,
    improvements: improvements.slice(0, 10),
    method: 'Scored by a fixed rubric: sections 25, bullets with numbers 25, action verbs 15, role skills 25, contact links 10. No model is involved; the same text always gets the same score.',
  };
};

module.exports = {
  GITHUB_LOGIN,
  ROLES,
  SKILLS,
  analyzeRepositories,
  learningRoadmap,
  publicRepositories,
  resolveRole,
  roleInfo,
  scoreResume,
  skillGap,
  skillsForName,
  weeklyHours,
};
