'use strict';

// Adapted from the original MCP role skill map and roadmap project phases.
const careerRoles = {
  frontend: { title: 'Frontend developer', project: 'responsive project explorer', skills: ['html', 'css', 'javascript', 'react', 'typescript'] },
  backend: { title: 'Backend developer', project: 'catalog API', skills: ['node', 'python', 'sql', 'api', 'docker'] },
  fullstack: { title: 'Full-stack developer', project: 'searchable catalog with a web UI and API', skills: ['react', 'node', 'typescript', 'sql', 'aws'] },
  'data-science': { title: 'Data scientist', project: 'reproducible public dataset analysis', skills: ['python', 'sql', 'pandas', 'statistics', 'ml'] },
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
    return [{
      name: repo.name,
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
    response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(10000) });
  } catch {
    throw new Error('Could not reach GitHub. Check your connection and try again.');
  }
  if (response.status === 403 || response.status === 429) {
    throw new Error('GitHub is limiting this request. If you reached the public rate limit, wait before trying again.');
  }
  if (response.status === 404) throw new Error('GitHub username not found. Check the spelling and save the plan again.');
  if (!response.ok) throw new Error('GitHub is temporarily unavailable. Try again later.');
  return {
    repos: publicRepositories(await response.json(), username),
    fetchedAt: new Date().toISOString(),
  };
}
