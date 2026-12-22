'use strict';

// Adapted from the original MCP role skill map and roadmap project phases.
const careerRoles = {
  frontend: { title: 'Frontend developer', project: 'responsive project explorer', skills: ['html', 'css', 'javascript', 'react', 'typescript'],
    summary: 'You turn designs into web pages people can use on any device, and handle their input, loading and error states.' },
  backend: { title: 'Backend developer', project: 'catalog API', skills: ['node', 'python', 'sql', 'api', 'docker'],
    summary: 'You build the services and databases behind an app, and look after how they validate data, fail and scale.' },
  fullstack: { title: 'Full-stack developer', project: 'searchable catalog with a web UI and API', skills: ['react', 'node', 'typescript', 'sql', 'aws'],
    summary: 'You take a feature from the screen to the database and back, and make the trade-offs between the two.' },
  'data-science': { title: 'Data scientist', project: 'reproducible public dataset analysis', skills: ['python', 'sql', 'pandas', 'statistics', 'ml'],
    summary: 'You turn a vague question into data, test what the data can support and explain the result with its limits.' },
  mobile: { title: 'Mobile developer', project: 'notes app that works offline and syncs', skills: ['kotlin', 'swift', 'react-native', 'flutter', 'api'],
    summary: 'You build apps for Android and iOS that cope with small screens, lost connections and store reviews.' },
  devops: { title: 'DevOps / cloud engineer', project: 'containerised service with automated build and deploy', skills: ['shell', 'docker', 'ci', 'kubernetes', 'terraform', 'aws'],
    summary: 'You automate how software is built, released and run, and help teams find out why something is down.' },
  'ml-engineer': { title: 'Machine learning engineer', project: 'trained model served behind an API', skills: ['python', 'ml', 'pytorch', 'mlflow', 'docker'],
    summary: 'You take models from a notebook to a service, and keep the data, training runs and predictions traceable.' },
  android: { title: 'Android developer', project: 'reading list app that works offline', skills: ['kotlin', 'android-architecture', 'testing', 'accessibility', 'git', 'ci'],
    summary: 'You build and maintain Android apps in Kotlin, and keep them working across many devices, screen sizes and system versions.' },
  ios: { title: 'iOS developer', project: 'recipe browser backed by a public API', skills: ['swift', 'swift-concurrency', 'xcode-testing', 'accessibility', 'git', 'ci'],
    summary: 'You build iPhone and iPad apps in Swift, from the interface to networking and storage, and prepare each App Store release.' },
  java: { title: 'Java backend developer', project: 'booking API with a database', skills: ['java', 'spring', 'sql', 'api', 'testing', 'docker'],
    summary: 'You build and maintain Java services, often long-lived business systems, and change them without breaking the teams that depend on them.' },
  dotnet: { title: '.NET backend developer', project: 'stock control API with a database', skills: ['csharp', 'aspnet', 'sql', 'api', 'testing', 'docker'],
    summary: 'You build web services and business systems in C#, and look after their data access, tests and releases.' },
  'data-engineer': { title: 'Data engineer', project: 'daily pipeline from a public dataset to tested tables', skills: ['python', 'sql', 'airflow', 'dbt', 'spark', 'docker'],
    summary: 'You build the pipelines that move and reshape data, and make sure analysts get complete tables on time.' },
  qa: { title: 'Test automation / QA engineer', project: 'regression suite for a demo shop', skills: ['javascript', 'testing', 'e2e', 'accessibility', 'git', 'ci'],
    summary: 'You decide what is risky in a release, automate the checks worth repeating and report faults so that others can reproduce them.' },
  security: { title: 'Application security engineer', project: 'security review of a small web service', skills: ['python', 'api', 'web-security', 'threat-modelling', 'security-scanning', 'ci'],
    summary: 'You review designs and code for weaknesses, help developers fix them and add checks that stop them coming back.' },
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
  node: ['Node.js', ['nodejs', 'node-js', 'node.js'], 4, 'Node.js · Getting started', 'https://nodejs.org/learn/getting-started/introduction-to-nodejs',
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
  ci: ['CI/CD', ['github-actions', 'ci', 'ci-cd', 'continuous-integration'], 3, 'GitHub Actions · Quickstart', 'https://docs.github.com/en/actions/get-started/quickstart',
    'Add a workflow that installs, tests and builds the project on every pull request.', 'Link a passing run and a run that failed on a broken test.'],
  kubernetes: ['Kubernetes', ['kubernetes', 'k8s', 'helm'], 6, 'Kubernetes · Learn Kubernetes basics', 'https://kubernetes.io/docs/tutorials/kubernetes-basics/',
    'Deploy the service to a local cluster with a readiness probe and two replicas.', 'Commit the manifests and document the apply, rollout and rollback commands.'],
  terraform: ['Terraform', ['terraform', 'hcl', 'infrastructure-as-code'], 5, 'Terraform · Get started on AWS', 'https://developer.hashicorp.com/terraform/tutorials/aws-get-started',
    'Describe the service infrastructure as code with variables and a remote-state plan.', 'Commit the configuration and a plan output, and document how to destroy it.'],
  pytorch: ['PyTorch', ['pytorch', 'torch', 'deep-learning'], 6, 'PyTorch · Learn the basics', 'https://docs.pytorch.org/tutorials/beginner/basics/intro.html',
    'Train a small network on a public dataset and save the trained weights.', 'Publish the training script, the evaluation metric and the seed used to reproduce it.'],
  mlflow: ['Experiment tracking', ['mlflow', 'mlops', 'experiment-tracking'], 4, 'MLflow · Tracking quickstart', 'https://mlflow.org/docs/latest/ml/tracking/quickstart/',
    'Track parameters, metrics and the model artifact for at least two training runs.', 'Document how to compare the runs and load the chosen model for serving.'],
  git: ['Git and code review', ['git', 'git-workflow', 'gitflow'], 3, 'Git · Pro Git book', 'https://git-scm.com/book/en/v2',
    'Take one change from a branch to a merged pull request with small commits and a clear description.', 'Publish a contributing guide and link a merged pull request that changed after review.'],
  testing: ['Test automation', ['testing', 'unit-testing', 'test-automation', 'automated-testing', 'tdd', 'test-driven-development'], 5, 'Martin Fowler · The practical test pyramid', 'https://martinfowler.com/articles/practical-test-pyramid.html',
    'Add automated tests for one module that cover normal use, edge cases and one past bug.', 'Document the test command and show a test that fails when the behaviour breaks.'],
  accessibility: ['Accessibility', ['accessibility', 'a11y', 'wcag', 'aria', 'screen-reader'], 4, 'W3C · Introduction to web accessibility', 'https://www.w3.org/WAI/fundamentals/accessibility-intro/',
    'Audit one screen or page with an automated checker, a keyboard and a screen reader, then fix what you find.', 'Publish the issues found, the fix for each and what you tested with.'],
  'android-architecture': ['Android app architecture', ['android-architecture', 'android-architecture-components', 'android-jetpack', 'mvvm-android', 'room-persistence-library', 'hilt-android'], 5, 'Android · Guide to app architecture', 'https://developer.android.com/topic/architecture',
    'Split one feature into UI, ViewModel and data layers, with the local database as the source of truth.', 'Publish a diagram of the layers and a ViewModel test that uses a fake repository.'],
  'swift-concurrency': ['Swift concurrency', ['swift-concurrency', 'swift-async-await', 'urlsession'], 4, 'Swift · Concurrency', 'https://docs.swift.org/swift-book/documentation/the-swift-programming-language/concurrency/',
    'Load data from a public API with async/await, handling cancellation, errors and a saved copy.', 'Document how the app behaves when a request is slow, cancelled or fails, with a test for each.'],
  'xcode-testing': ['iOS testing', ['xctest', 'xcuitest', 'swift-testing', 'ios-testing'], 4, 'Apple · Testing in Xcode', 'https://developer.apple.com/documentation/xcode/testing',
    'Add unit tests for a view model and one UI test for the main journey.', 'Publish the test plan, the xcodebuild test command and a summary of the result.'],
  java: ['Java', ['java', 'openjdk'], 5, 'Dev.java · Learn Java', 'https://dev.java/learn/',
    'Write a command-line tool that reads records into typed objects, validates them and prints a summary.', 'Publish the build file, the test command and a test for an invalid record.'],
  spring: ['Spring Boot', ['spring', 'spring-boot', 'springboot', 'spring-mvc', 'spring-framework'], 6, 'Spring · Building a RESTful web service', 'https://spring.io/guides/gs/rest-service',
    'Build a REST resource with validation, a database and one error format for every failure.', 'Publish an integration test that uses a real database, and sample requests with their status codes.'],
  csharp: ['C#', ['c#', 'csharp', 'c-sharp', 'dotnet', 'dotnet-core'], 5, 'Microsoft Learn · A tour of C#', 'https://learn.microsoft.com/en-us/dotnet/csharp/tour-of-csharp/',
    'Write a .NET command-line tool that reads records, validates them and prints a summary.', 'Publish the solution, the dotnet test command and a test for an invalid record.'],
  aspnet: ['ASP.NET Core', ['aspnetcore', 'aspnet-core', 'asp-net-core', 'aspnet', 'minimal-api', 'entity-framework-core', 'efcore'], 6, 'Microsoft Learn · Create a minimal API', 'https://learn.microsoft.com/en-us/aspnet/core/tutorials/min-web-api',
    'Build a minimal API with validation, database migrations and one error format for every failure.', 'Publish an integration test that calls the running API, and sample requests with their status codes.'],
  airflow: ['Apache Airflow', ['airflow', 'apache-airflow'], 5, 'Apache Airflow · Airflow 101', 'https://airflow.apache.org/docs/apache-airflow/stable/tutorial/fundamentals.html',
    'Build a daily pipeline that fetches, loads and checks a public dataset and is safe to run twice.', 'Document the schedule, retries and how to backfill, with a screenshot of a successful run.'],
  dbt: ['dbt', ['dbt', 'dbt-core', 'analytics-engineering'], 4, 'dbt · What is dbt?', 'https://docs.getdbt.com/docs/introduction',
    'Turn raw tables into staging models and one reporting table, with tests and documentation.', 'Publish the project with passing data tests and a picture of the lineage graph.'],
  spark: ['Apache Spark', ['spark', 'apache-spark', 'pyspark', 'spark-sql'], 6, 'Apache Spark · Spark SQL getting started', 'https://spark.apache.org/docs/latest/sql-getting-started.html',
    'Join and aggregate a dataset of several million rows and write the result as partitioned Parquet.', 'Publish the job, its query plan and the run time before and after one change.'],
  e2e: ['End-to-end testing', ['playwright', 'e2e', 'e2e-testing', 'e2e-tests', 'end-to-end-testing', 'cypress', 'selenium'], 5, 'Playwright · Installation', 'https://playwright.dev/docs/intro',
    'Automate the three journeys that matter most in a web app, such as sign in, search and checkout.', 'Publish the suite with a passing CI run and a trace or report from one failure.'],
  'web-security': ['Web application security', ['web-security', 'websecurity', 'application-security', 'appsec', 'owasp', 'owasp-top-10'], 6, 'OWASP · Top 10', 'https://owasp.org/Top10/2025/',
    'Find, explain and fix two weaknesses from the OWASP Top 10 in your own project or a training app.', 'Publish a write-up of each weakness with its cause, the fix and a test that proves it.'],
  'threat-modelling': ['Threat modelling', ['threat-modeling', 'threat-modelling', 'threat-model', 'threat-models'], 4, 'OWASP · Threat modeling', 'https://owasp.org/www-community/Threat_Modeling',
    'Draw a data flow diagram for one service and list what could go wrong at each trust boundary.', 'Publish the model with ranked threats, a mitigation for each and the risks you accept.'],
  'security-scanning': ['Security scanning', ['sast', 'codeql', 'semgrep', 'devsecops', 'secret-scanning', 'dependency-scanning'], 4, 'GitHub · Code scanning', 'https://docs.github.com/en/code-security/concepts/code-scanning/code-scanning',
    'Add code, dependency and secret scanning to a repository and decide what to do about each result.', 'Document one finding you fixed and one you dismissed, with the reason for each.'],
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
      // Shown in the portfolio preview, which checks them again before use.
      description: typeof repo.description === 'string' ? repo.description.slice(0, 350) : '',
      homepage: typeof repo.homepage === 'string' ? repo.homepage.slice(0, 200) : '',
      stars: Number.isSafeInteger(repo.stargazers_count ?? repo.stars) ? repo.stargazers_count ?? repo.stars : 0,
      licence: String(repo.license?.spdx_id ?? repo.licence ?? '').slice(0, 40),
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
    throw Object.assign(new Error('Could not reach GitHub. Check your connection and try again.'), { reason: 'offline' });
  }
  if (response.status === 403 || response.status === 429) throw new GitHubLimitError(limitReset(response));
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
  git: [['Contributing guide or change log', { files: [/^(contributing|changelog)(\.(md|rst|txt))?$/i] }],
    ['README links a pull request', { readme: [/\/pull\/\d+|pull request/i] }]],
  testing: [['Test files or a test runner', { files: [/^(tests?|specs?|__tests__)$/i, /[._-](test|spec)\.\w+$/i, /\.tests?$/i, /^(jest|vitest|karma)\.config\.\w+$/i, /^(pytest\.ini|tox\.ini|conftest\.py|phpunit\.xml)$/i], readme: [/junit|xunit|nunit|vitest|\bjest\b|pytest|go test/i] }],
    ['README gives the test command', { readme: [/npm (run )?test|pytest|dotnet test|(gradlew?|mvnw?)\b[^\n]{0,80}\b(test|check|verify)|go test|cargo test|swift test/i] }]],
  accessibility: [['Accessibility checks or notes', { files: [/^(accessibility|a11y)(\.md)?$/i, /^\.pa11yci/i], readme: [/\baxe\b|pa11y|lighthouse|wcag|accessibility (scanner|inspector|insights)/i] }],
    ['README records a keyboard or screen reader pass', { readme: [/screen reader|\bnvda\b|voiceover|talkback|keyboard/i] }]],
  'android-architecture': [['Android project with a Gradle build', { files: [/^(build|settings)\.gradle(\.kts)?$/i, /^gradlew$/i] }],
    ['README describes the layers or offline data', { readme: [/view ?model|repository (pattern|layer)|data layer|source of truth|offline/i] }]],
  'swift-concurrency': [['Swift project', { languages: ['swift'], files: [/\.(xcodeproj|xcworkspace)$/i, /^package\.swift$/i] }],
    ['README explains slow, cancelled or failed requests', { readme: [/async\s?\/\s?await|\basync\b|\bactors?\b|cancel|time-?out|failed request|request fails/i] }]],
  'xcode-testing': [['Test target or test plan', { files: [/tests$/i, /\.xctestplan$/i], readme: [/xctest|xcuitest|xcuiautomation|swift testing/i] }],
    ['README gives the test command or result', { readme: [/xcodebuild[\s\S]{0,300}?\btest\b|swift test\b|fastlane (scan|test)|test plan/i] }]],
  java: [['Java project with a build file', { files: [/^pom\.xml$/i, /^build\.gradle(\.kts)?$/i], languages: ['java'] }],
    ['README gives the test command', { readme: [/(gradlew?|mvnw?)\b[^\n]{0,80}\b(test|check|verify)|junit/i] }]],
  spring: [['README names Spring Boot', { readme: [/spring[ -]?boot/i] }],
    ['README shows status codes or integration tests', { readme: [/integration tests?|testcontainers|mockmvc|problem ?details?|status codes?|\b(400|404|409|422)\b/i] }]],
  csharp: [['C# project or solution', { languages: ['c#'], files: [/\.(slnx?|csproj)$/i] }],
    ['Tests or the test command', { files: [/\.(\w+)?tests?$/i], readme: [/dotnet test|xunit|nunit|mstest/i] }]],
  aspnet: [['ASP.NET Core service', { files: [/^appsettings(\.\w+)?\.json$/i], readme: [/asp\.?net core|minimal api/i] }],
    ['README shows migrations, status codes or integration tests', { readme: [/dotnet ef|migrations?|integration tests?|problem ?details?|status codes?|\b(400|404|409|422)\b/i] }]],
  airflow: [['Airflow pipeline folder or notes', { files: [/^(dags?|airflow|airflow\.cfg|airflow_settings\.ya?ml)$/i], readme: [/\bairflow\b/i] }],
    ['README explains retries, schedule or backfill', { readme: [/backfill|catch-?up|\bretr(y|ies)\b|idempoten|schedule/i] }]],
  dbt: [['dbt project', { files: [/^dbt_project\.ya?ml$/i, /^dbt([_-]\w+)?$/i] }],
    ['README documents the tests or lineage', { readme: [/dbt (build|test|run|docs)|lineage|data tests?/i] }]],
  spark: [['Spark job', { files: [/^spark([_-]?\w+)?$/i], readme: [/pyspark|apache spark|spark sql|spark-submit/i] }],
    ['README explains the query plan or run time', { readme: [/query plan|physical plan|explain\(|shuffle|partition|broadcast|run ?time/i] }]],
  e2e: [['End-to-end test set-up', { files: [/^(playwright|cypress|wdio)(\.conf)?(\.config)?\.[cm]?[jt]s$/i, /^(e2e|cypress)$/i], readme: [/playwright|cypress|selenium|webdriver/i] }],
    ['README explains how to run it or read a failure', { readme: [/playwright (test|show-report|show-trace)|cypress (run|open)|\be2e\b|traces?\b|test report/i] }]],
  'web-security': [['Security write-up or policy', { files: [/^(security|write-?ups?|findings)(\.md)?$/i], readme: [/\bowasp\b|\bcwe-\d+/i] }],
    ['README explains a weakness and its fix', { readme: [/injection|\bxss\b|cross-site|\bcsrf\b|\bssrf\b|\bidor\b|access control|vulnerabilit/i] }]],
  'threat-modelling': [['Threat model document', { files: [/threat[-_ ]?model/i], readme: [/threat model/i] }],
    ['README lists trust boundaries or mitigations', { readme: [/trust boundar|mitigat|\bstride\b|data[ -]flow diagram|accepted risk/i] }]],
  'security-scanning': [['Scanner set-up or rules', { files: [/^\.?semgrep(\.ya?ml|ignore)?$/i, /^\.gitleaks\.toml$/i, /^\.trivyignore$/i, /^\.snyk$/i], readme: [/codeql|semgrep|gitleaks|trivy|dependabot|secret scanning/i] }],
    ['README explains what you fixed or dismissed', { readme: [/false positive|dismiss|triage|remediat|accepted risk|suppress/i] }]],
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
    super('GitHub’s public rate limit is used up for now. It allows 60 requests an hour without sign-in.');
    this.reason = 'limited';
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
