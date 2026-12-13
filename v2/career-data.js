'use strict';

// Adapted from the original MCP role skill map and roadmap project phases.
const careerRoles = {
  frontend: { title: 'Frontend developer', project: 'responsive project explorer', skills: ['html', 'css', 'javascript', 'react', 'typescript'] },
  backend: { title: 'Backend developer', project: 'catalog API', skills: ['node', 'python', 'sql', 'api', 'docker'] },
  fullstack: { title: 'Full-stack developer', project: 'searchable catalog with a web UI and API', skills: ['react', 'node', 'typescript', 'sql', 'aws'] },
  'data-science': { title: 'Data scientist', project: 'reproducible public dataset analysis', skills: ['python', 'sql', 'pandas', 'statistics', 'ml'] },
  mobile: { title: 'Mobile developer', project: 'offline-first notes app with sync', skills: ['kotlin', 'swift', 'react-native', 'flutter', 'api'] },
  devops: { title: 'DevOps / cloud engineer', project: 'containerised service with automated build and deploy', skills: ['shell', 'docker', 'ci', 'kubernetes', 'terraform', 'aws'] },
  'ml-engineer': { title: 'Machine learning engineer', project: 'trained model served behind an API', skills: ['python', 'ml', 'pytorch', 'mlflow', 'docker'] },
};

const careerSkills = {
  html: ['HTML', ['html', 'html5'], 2, 'MDN · Structuring content', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content',
    'Build a page with semantic landmarks and a labelled form.', 'Document a keyboard-only walkthrough and verify the heading order.'],
  css: ['CSS', ['css', 'css3'], 3, 'MDN · CSS layout', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/CSS_layout',
    'Build a responsive grid that works with long labels and narrow screens.', 'Add screenshots at 320px and a desktop width with no horizontal scrolling.'],
  javascript: ['JavaScript', ['javascript', 'js', 'ecmascript'], 4, 'MDN · JavaScript guide', 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide',
    'Add a search or filter interaction that handles empty results.', 'Demonstrate the initial, filtered and empty states in the README.'],
  react: ['React', ['react', 'reactjs', 'react-js'], 5, 'React · Thinking in React', 'https://react.dev/learn/thinking-in-react',
    'Build a filterable list with reusable components and one source of state.', 'Show how the filter state changes the list and include a repeatable interaction check.'],
  typescript: ['TypeScript', ['typescript'], 4, 'TypeScript · Handbook', 'https://www.typescriptlang.org/docs/handbook/intro.html',
    'Model incoming data and validate it before displaying or storing it.', 'Publish a strict type-check command and an example of rejected input.'],
  node: ['Node.js', ['nodejs', 'node-js', 'node.js'], 4, 'Node.js · Getting started', 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
    'Build a server endpoint with input validation and structured errors.', 'Publish a successful request and a malformed request with their status codes.'],
  python: ['Python', ['python', 'python3'], 4, 'Python · Tutorial', 'https://docs.python.org/3/tutorial/',
    'Write a Python command that reads records, validates fields and produces a summary.', 'Publish a small fixture, a run command and a test for invalid records.'],
  sql: ['SQL', ['sql', 'postgres', 'postgresql', 'sqlite', 'mysql', 'plpgsql', 'tsql'], 4, 'PostgreSQL · SQL tutorial', 'https://www.postgresql.org/docs/current/tutorial-sql.html',
    'Create two related tables and answer one project question with a join and aggregation.', 'Commit the schema, seed data and a query with its expected result.'],
  api: ['API design', ['api-design', 'rest-api', 'restful-api', 'openapi'], 5, 'OpenAPI · Specification', 'https://spec.openapis.org/oas/latest.html',
    'Design list and detail endpoints with documented request and response shapes.', 'Include an OpenAPI document and examples of success, invalid input and missing records.'],
  docker: ['Docker', ['docker', 'dockerfile', 'docker-compose'], 3, 'Docker · Get started', 'https://docs.docker.com/get-started/',
    'Package the service in a container with a one-command local start.', 'Document the build, start and health check commands and verify on a clean checkout.'],
  aws: ['AWS', ['aws', 'amazon-web-services'], 5, 'AWS · Getting Started', 'https://aws.amazon.com/getting-started/',
    'Sketch an AWS deployment for the UI, API and database with a cleanup plan.', 'Commit an architecture diagram and document access, deployment and cost assumptions.'],
  pandas: ['Pandas', ['pandas'], 4, 'Pandas · Getting started tutorials', 'https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html',
    'Clean a dataset with missing and duplicate values and summarize it by group.', 'Include the cleaning script or notebook and before-and-after row counts.'],
  statistics: ['Statistics', ['statistics', 'statistical-analysis'], 4, 'NIST · Engineering Statistics Handbook', 'https://www.itl.nist.gov/div898/handbook/',
    'Compare two groups on one measure and describe the uncertainty in the result.', 'Publish the dataset source, method, result and one limitation.'],
  ml: ['Machine learning', ['machine-learning', 'scikit-learn', 'sklearn'], 6, 'scikit-learn · Getting started', 'https://scikit-learn.org/stable/getting_started.html',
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

const githubName = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const repoName = /^(?!\.{1,2}$)[a-z\d_.-]{1,100}$/i;
const sampleLimit = 50;

function publicRepositories(data, username) {
  if (!Array.isArray(data)) throw new Error('GitHub returned an unexpected response. Try again later.');
  const seen = new Set();
  return data.slice(0, sampleLimit).flatMap(repo => {
    if (repo?.private !== false || repo.fork !== false || repo.is_template === true ||
        repo.owner?.login?.toLowerCase?.() !== username || typeof repo.name !== 'string' ||
        !repoName.test(repo.name) || seen.has(repo.name.toLowerCase())) return [];
    seen.add(repo.name.toLowerCase());
    const pushed = repo.pushed_at ?? repo.pushedAt;
    return [{
      name: repo.name,
      pushedAt: typeof pushed === 'string' && Number.isFinite(Date.parse(pushed)) ? new Date(pushed).toISOString() : '',
      language: typeof repo.language === 'string' ? repo.language.slice(0, 60) : '',
      topics: Array.isArray(repo.topics) ? repo.topics.filter(topic =>
        typeof topic === 'string' && /^[a-z\d-]{1,50}$/.test(topic)).slice(0, 20) : [],
    }];
  });
}

function repoLink(username, repo) {
  return 'https://github.com/' + username + '/' + encodeURIComponent(repo.name);
}

function evidenceFor(repo, skill) {
  const [, aliases] = careerSkills[skill];
  if (aliases.includes(repo.language.toLowerCase())) return 'GitHub primary language';
  const topic = repo.topics.find(value => aliases.includes(value));
  return topic ? 'GitHub topic · ' + topic : '';
}

async function fetchPublicEvidence(username) {
  const url = new URL('/users/' + username + '/repos', 'https://api.github.com');
  url.search = new URLSearchParams({ type: 'owner', sort: 'pushed', per_page: sampleLimit });
  let response;
  try {
    response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000) });
  } catch {
    throw new Error('Could not reach GitHub. Check your connection and try again.');
  }
  if (response.status === 403 || response.status === 429) {
    throw new Error('GitHub is limiting this request. If you reached the public rate limit, wait before trying again.');
  }
  if (response.status === 404) return { status: 'not-found' };
  if (!response.ok) throw new Error('GitHub is temporarily unavailable. Try again later.');
  return {
    status: 'snapshot',
    repos: publicRepositories(await response.json(), username),
    fetchedAt: new Date().toISOString(),
  };
}

// ---- Proof checks ---------------------------------------------------------
// Each skill's "done when" criterion is broken into signals that can be read
// from a public repository: top-level file and folder names, README text and
// GitHub's language breakdown. A signal is found when any of its tests match;
// the criterion is met when one repository shows every signal. These are
// automated hints for a reviewer, not a judgement of quality or authorship.
const proofChecks = {
  html: [['HTML in the project', { languages: ['html'], files: [/\.html?$/i] }],
    ['README describes keyboard or accessibility checks', { readme: [/keyboard|accessib|a11y|screen reader|heading order/i] }]],
  css: [['CSS in the project', { languages: ['css', 'scss', 'sass', 'less'], files: [/\.(s?css|less)$/i] }],
    ['README shows responsive layouts', { readme: [/responsive|breakpoint|mobile|narrow screen|\b320 ?px|screenshot/i] }]],
  javascript: [['JavaScript in the project', { languages: ['javascript'], files: [/\.m?js$/i, /^package\.json$/i] }],
    ['README documents search, filter or empty states', { readme: [/search|filter|empty state|no results/i] }]],
  react: [['React project setup', { files: [/^package\.json$/i], readme: [/\breact\b/i] }],
    ['Interaction or component tests', { files: [/^(tests?|__tests__|cypress|e2e|playwright\.config\.[jt]s|vitest\.config\.[jt]s|jest\.config\.[jt]s)$/i], readme: [/npm (run )?test|vitest|jest|testing library|playwright/i] }]],
  typescript: [['TypeScript configuration', { files: [/^tsconfig(\.[\w-]+)?\.json$/i] }],
    ['Strict type checking documented', { readme: [/\btsc\b|type-?check|strict mode|"strict"/i] }]],
  node: [['Node.js package', { files: [/^package\.json$/i] }],
    ['README shows status codes or validation errors', { readme: [/status code|\b(400|404|422|500)\b|validation|error response/i] }]],
  python: [['Python in the project', { languages: ['python'], files: [/\.py$/i, /^pyproject\.toml$/i] }],
    ['Tests for the command', { files: [/^(tests?|pytest\.ini|tox\.ini|conftest\.py)$/i], readme: [/pytest|unittest|python -m test/i] }]],
  sql: [['Schema or query files', { languages: ['plpgsql', 'tsql', 'plsql'], files: [/\.sql$/i, /^(migrations|schema|db|sql|seeds?)$/i] }],
    ['README explains the query and its result', { readme: [/\bjoin\b|group by|schema|seed data|query/i] }]],
  api: [['API description document', { files: [/^(openapi|swagger)\.(ya?ml|json)$/i, /^(openapi|api-docs)$/i], readme: [/openapi|swagger/i] }],
    ['README lists endpoints and responses', { readme: [/\b(GET|POST|PUT|PATCH|DELETE) \/|endpoint/i] }]],
  docker: [['Dockerfile or Compose file', { files: [/^(dockerfile|containerfile|docker-compose\.ya?ml|compose\.ya?ml)$/i] }],
    ['README documents build, start and health check', { readme: [/docker (build|run|compose)|docker-compose up|health ?check/i] }]],
  aws: [['Infrastructure or deployment files', { files: [/^(template\.ya?ml|serverless\.ya?ml|cdk\.json|samconfig\.toml|infra|infrastructure|terraform)$/i, /\.tf$/i] }],
    ['README covers architecture, access or cost', { readme: [/architecture|diagram|\biam\b|cost|clean ?up/i] }]],
  pandas: [['Python or notebook analysis', { languages: ['python', 'jupyter notebook'], files: [/\.(ipynb|py)$/i] }],
    ['README describes cleaning and row counts', { readme: [/pandas|clean|missing values|duplicates?|row count/i] }]],
  statistics: [['Data or analysis files', { languages: ['jupyter notebook', 'r'], files: [/\.(ipynb|r|rmd|csv)$/i, /^data$/i] }],
    ['README states method, result and a limitation', { readme: [/confidence interval|p-value|uncertainty|standard error|hypothesis|limitation/i] }]],
  ml: [['Model training code or notebook', { languages: ['jupyter notebook', 'python'], files: [/\.ipynb$/i, /^(notebooks|models?|train\.py)$/i] }],
    ['README reports a held-out metric against a baseline', { readme: [/baseline|accuracy|\bf1\b|precision|recall|\bauc\b|rmse|held-out|test set/i] }]],
  kotlin: [['Kotlin Android project', { languages: ['kotlin'], files: [/^(build|settings)\.gradle(\.kts)?$/i] }],
    ['README shows a recording, screenshots or tests', { readme: [/screenshot|recording|\.gif|unit test|instrumented test|gradlew test/i] }]],
  swift: [['Swift project', { languages: ['swift'], files: [/\.xcodeproj$/i, /^package\.swift$/i] }],
    ['README shows screenshots or tests', { readme: [/screenshot|xctest|unit test|swift test/i] }]],
  'react-native': [['React Native app setup', { files: [/^(app\.json|metro\.config\.js|app\.config\.[jt]s)$/i], readme: [/react native|expo/i] }],
    ['README explains offline testing', { readme: [/offline|airplane|no network|sync/i] }]],
  flutter: [['Flutter project', { languages: ['dart'], files: [/^pubspec\.yaml$/i] }],
    ['Widget tests or screenshots', { files: [/^(test|integration_test)$/i], readme: [/flutter test|widget test|screenshot/i] }]],
  shell: [['Shell scripts', { languages: ['shell'], files: [/\.(sh|bash)$/i, /^(scripts|bin)$/i] }],
    ['README explains usage and failure exit codes', { readme: [/usage|exit (code|status)|non-zero|health/i] }]],
  ci: [['CI workflow configuration', { files: [/^(\.github|\.gitlab-ci\.yml|\.circleci|azure-pipelines\.yml|jenkinsfile)$/i] }],
    ['README links a CI run or badge', { readme: [/actions\/workflows|badge\.svg|\bci\b|continuous integration/i] }]],
  kubernetes: [['Kubernetes manifests or chart', { files: [/^(k8s|kubernetes|manifests|helm|charts?|deploy(ment)?s?|kustomization\.ya?ml)$/i] }],
    ['README documents apply, rollout and rollback', { readme: [/kubectl|helm (install|upgrade)|rollout|rollback|readiness/i] }]],
  terraform: [['Terraform configuration', { languages: ['hcl'], files: [/\.tf$/i, /^(terraform|infra|infrastructure)$/i] }],
    ['README shows plan and destroy steps', { readme: [/terraform (plan|apply|destroy)/i] }]],
  pytorch: [['PyTorch dependency or code', { readme: [/pytorch|\btorch\b/i], files: [/^(requirements\.txt|pyproject\.toml|environment\.ya?ml)$/i] }],
    ['README records the training metric and seed', { readme: [/seed|epoch|accuracy|loss/i] }]],
  mlflow: [['Experiment tracking setup', { files: [/^(mlruns|mlflow|mlproject)$/i], readme: [/mlflow|weights & biases|wandb|experiment tracking/i] }],
    ['README explains how to compare runs and load the model', { readme: [/compare (the )?runs|load(ing)? the model|model registry|artifact/i] }]],
};

const proofRepoLimit = 5;

function proofSignals(skill, facts) {
  const files = Array.isArray(facts?.files) ? facts.files : [];
  const readme = typeof facts?.readme === 'string' ? facts.readme : '';
  const languages = facts?.languages && typeof facts.languages === 'object' ? facts.languages : {};
  const languageNames = Object.keys(languages).map(name => name.toLowerCase());
  return (proofChecks[skill] ?? []).map(([label, tests]) => {
    const language = tests.languages?.find(name => languageNames.includes(name));
    if (language) {
      const name = Object.keys(languages).find(key => key.toLowerCase() === language);
      return { label, found: true, kind: 'language', detail: name };
    }
    const file = files.find(entry => tests.files?.some(pattern => pattern.test(entry.name)));
    if (file) return { label, found: true, kind: 'file', detail: file.name, path: file.name, type: file.type };
    const match = readme && tests.readme?.map(pattern => pattern.exec(readme)).find(Boolean);
    if (match) return { label, found: true, kind: 'readme', detail: match[0].trim().slice(0, 40) };
    return { label, found: false };
  });
}

// Picks the checked repository that shows the most signals for a skill.
function proofFor(skill, factsByRepo) {
  let best = null;
  for (const [name, facts] of Object.entries(factsByRepo ?? {})) {
    const signals = proofSignals(skill, facts);
    const found = signals.filter(signal => signal.found).length;
    if (!best || found > best.found) best = { repo: name, facts, signals, found };
  }
  if (!best) return null;
  const total = best.signals.length;
  return { ...best, total, status: !total ? 'none' : best.found === total ? 'met' : best.found ? 'partial' : 'none' };
}

class GitHubLimitError extends Error {
  constructor(resetAt) {
    super('GitHub is limiting requests.');
    this.resetAt = resetAt;
  }
}

function limitReset(response) {
  const reset = Number(response.headers.get('x-ratelimit-reset'));
  return Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toISOString() : '';
}

async function githubJson(path) {
  let response;
  try {
    response = await fetch(new URL(path, 'https://api.github.com'), {
      credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(8000),
      headers: { Accept: 'application/vnd.github+json' },
    });
  } catch {
    throw new Error('Could not reach GitHub. Check your connection and try again.');
  }
  const remaining = Number(response.headers.get('x-ratelimit-remaining'));
  if (response.status === 429 || (response.status === 403 && remaining === 0)) throw new GitHubLimitError(limitReset(response));
  if (response.status === 404) return { data: null, remaining };
  if (!response.ok) throw new Error('GitHub is temporarily unavailable. Try again later.');
  return { data: await response.json(), remaining, reset: limitReset(response) };
}

function decodeBase64Text(value) {
  const binary = atob(value.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary.slice(0, 120000), char => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

// Reads one repository's top-level entries, README and language bytes
// (three requests). Returns null for a repository that disappeared.
async function fetchRepositoryFacts(username, repo) {
  const base = '/repos/' + username + '/' + encodeURIComponent(repo.name);
  const [contents, readme, languages] = await Promise.all([
    githubJson(base + '/contents/'), githubJson(base + '/readme'), githubJson(base + '/languages'),
  ]);
  if (!Array.isArray(contents.data) && contents.data !== null) throw new Error('GitHub returned an unexpected response. Try again later.');
  const files = (contents.data ?? []).filter(entry => typeof entry?.name === 'string' && entry.name.length <= 200 &&
    (entry.type === 'file' || entry.type === 'dir')).slice(0, 200).map(entry => ({ name: entry.name, type: entry.type }));
  let readmeText = '';
  let readmePath = '';
  if (readme.data && typeof readme.data.content === 'string' && readme.data.encoding === 'base64' &&
      typeof readme.data.path === 'string' && !readme.data.path.includes('..')) {
    try {
      readmeText = decodeBase64Text(readme.data.content).slice(0, 30000);
      readmePath = readme.data.path.slice(0, 200);
    } catch {
      readmeText = '';
    }
  }
  const languageBytes = {};
  if (languages.data && typeof languages.data === 'object' && !Array.isArray(languages.data)) {
    for (const [name, bytes] of Object.entries(languages.data).slice(0, 30)) {
      if (typeof name === 'string' && name.length <= 60 && Number.isFinite(bytes)) languageBytes[name] = bytes;
    }
  }
  return {
    pushedAt: repo.pushedAt,
    files, readme: readmeText, readmePath, languages: languageBytes,
    remaining: Math.min(...[contents, readme, languages].map(result => result.remaining).filter(Number.isFinite)),
  };
}
