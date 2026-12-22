'use strict';

// Study guides for every entry in careerSkills (career-data.js), by skill key.
// Each guide is { why, steps, resources }. A step's id is meant to be
// saved with a plan, so reword text freely but never rename an id. A step's share is its
// fraction of the skill's estimated hours, and the shares of a guide add up to 1.
const skillGuides = (() => {
  const step = (id, share, text) => ({ id, text, share });
  const docs = (label, url) => ({ label, url, kind: 'docs' });
  const course = (label, url) => ({ label, url, kind: 'course' });
  const practice = (label, url) => ({ label, url, kind: 'practice' });

  return {
    html: {
      why: 'Every web interface ends up as HTML, and teams notice when the markup breaks keyboard use, form autofill or screen readers.',
      steps: [
        step('outline', 0.25, 'Read the structuring content module, then sketch your page as landmarks only: header, nav, main and footer, with one h1 and headings that never skip a level.'),
        step('form', 0.35, 'Build the page with a real form: a label tied to every input, the right input types and autocomplete values, and a button element that submits it.'),
        step('check', 0.2, 'Run the page through the W3C checker and fix every error, then put the mouse away and complete the form with Tab, Space and Enter.'),
        step('document', 0.2, 'Write the keyboard walkthrough in the README: which keys you pressed, where the focus went and the heading order you confirmed.'),
      ],
      resources: [
        docs('MDN · How to structure a web form', 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/How_to_structure_a_web_form'),
        course('web.dev · Learn HTML', 'https://web.dev/learn/html/welcome'),
        practice('W3C · Nu HTML checker', 'https://validator.w3.org/nu/'),
      ],
    },
    css: {
      why: 'Layouts that survive long words, small screens and zoomed text are what separate a finished interface from a demo.',
      steps: [
        step('layout', 0.3, 'Learn flexbox and grid side by side, then decide for each part of your page which one fits: grid for areas in two dimensions, flexbox for a single row or column.'),
        step('build', 0.35, 'Build a card grid with repeat(auto-fit, minmax(min(100%, 16rem), 1fr)), so columns come and go with the space available and you need few media queries.'),
        step('stress', 0.2, 'Try a 60-character word, an empty card and 200% zoom at 320px wide. Fix overflow with min-width: 0, overflow-wrap or a smaller minimum, not by hiding it.'),
        step('document', 0.15, 'Add screenshots at 320px and a desktop width to the README, with one sentence on how the layout adapts between them.'),
      ],
      resources: [
        course('web.dev · Learn CSS', 'https://web.dev/learn/css'),
        practice('Grid Garden', 'https://cssgridgarden.com/'),
        practice('Flexbox Froggy', 'https://flexboxfroggy.com/'),
      ],
    },
    javascript: {
      why: 'Frontend and Node.js work both rest on it, and interviewers use it to see whether you understand data, events and asynchronous code beyond one framework.',
      steps: [
        step('basics', 0.3, 'Work through functions, arrays, objects and modules in the MDN guide, then promises and async/await, typing each example into the browser console.'),
        step('search-logic', 0.3, 'Write the search as a pure function that takes the items and a query and returns the matches. Test it with an empty query, different letter case and no matches.'),
        step('interface', 0.25, 'Call it from an input event, build the results as DOM nodes with textContent so that data can never run as markup, and show a message when nothing matches.'),
        step('document', 0.15, 'Show the initial, filtered and empty states in the README, with the command that runs the tests.'),
      ],
      resources: [
        course('The Modern JavaScript Tutorial', 'https://javascript.info/'),
        practice('Exercism · JavaScript track', 'https://exercism.org/tracks/javascript'),
        docs('Node.js · Using the test runner', 'https://nodejs.org/learn/test-runner/using-test-runner'),
      ],
    },
    react: {
      why: 'Many frontend teams build with React, and they want to see that you can decide where state lives, not only write JSX.',
      steps: [
        step('state-plan', 0.2, 'Follow Thinking in React with your own data: draw the component boxes, then list which values are state and which can be worked out while rendering.'),
        step('build', 0.3, 'Build the list, the filter input and the count. Keep the query in the nearest shared parent and compute the filtered list instead of storing it as a second piece of state.'),
        step('states', 0.2, 'Add loading, empty and error states for the data request, and ignore or abort an older response when a newer request has started.'),
        step('test', 0.2, 'Write a Testing Library test that finds the filter by its label, types into it and checks which items remain, then one for no results.'),
        step('document', 0.1, 'Put the test command in the README, with a short recording or two screenshots of the list before and after filtering.'),
      ],
      resources: [
        docs('React · Managing state', 'https://react.dev/learn/managing-state'),
        practice('React · Tic-tac-toe tutorial', 'https://react.dev/learn/tutorial-tic-tac-toe'),
        docs('Testing Library · React', 'https://testing-library.com/docs/react-testing-library/intro/'),
      ],
    },
    typescript: {
      why: 'Types let a team change a large codebase safely, and reviewers look for types that describe the real states of the data and avoid any.',
      steps: [
        step('basics', 0.25, 'Read the handbook chapters on everyday types, narrowing and object types, and try each idea in the TypeScript Playground with strict mode on.'),
        step('model', 0.2, 'Describe one request as a union of loading, loaded and failed shapes, so the compiler rejects code that reads the data before it has arrived.'),
        step('parse', 0.25, 'Treat incoming JSON as unknown and write a function that checks each field before returning your type. Types are erased when the code runs, so they cannot check data for you.'),
        step('strict', 0.2, 'Turn on strict and noUncheckedIndexedAccess in tsconfig.json, fix the errors without any or non-null assertions, and add a script that runs tsc --noEmit.'),
        step('document', 0.1, 'Document the type-check command in the README and show one malformed input next to the error your function returns.'),
      ],
      resources: [
        docs('TypeScript · Narrowing', 'https://www.typescriptlang.org/docs/handbook/2/narrowing.html'),
        docs('TypeScript · TSConfig reference', 'https://www.typescriptlang.org/tsconfig/'),
        practice('Type challenges', 'https://github.com/type-challenges/type-challenges'),
      ],
    },
    node: {
      why: 'Node.js lets a team use one language on both sides of the network, so employers check that you can handle bad input, errors and shutdown as well as return JSON.',
      steps: [
        step('basics', 0.2, 'Learn how the event loop, modules and npm scripts work, then serve one JSON route with node:http or Express and inspect it with curl -i.'),
        step('validate', 0.25, 'Add a create endpoint that answers a missing or wrongly typed field with status 400 and a body that names the field, and limit how large a request body can be.'),
        step('errors', 0.2, 'Send every failure through one error handler that logs the detail on the server and gives the caller a plain 500, and close the server cleanly on SIGTERM.'),
        step('test', 0.2, 'Start the app on port 0 in a node:test suite, which picks a free port, and check the status and body for a valid request, an invalid one and an unknown route.'),
        step('document', 0.15, 'Put one successful and one malformed curl request in the README, each with its status code and response body.'),
      ],
      resources: [
        docs('Node.js · Test runner', 'https://nodejs.org/api/test.html'),
        docs('Node.js · HTTP module', 'https://nodejs.org/api/http.html'),
        docs('Express · Error handling', 'https://expressjs.com/en/guide/error-handling/'),
      ],
    },
    python: {
      why: 'Python is widely used for data, automation and backend work, so clear and tested Python carries across several roles.',
      steps: [
        step('basics', 0.25, 'Work through the tutorial chapters on data structures, modules, errors and files, inside a virtual environment made with python -m venv.'),
        step('command', 0.3, 'Write the command with argparse: read a CSV file with the csv module, turn each row into a dataclass and print a summary.'),
        step('invalid-records', 0.15, 'Decide what makes a record invalid, report its line number on standard error, and exit with a non-zero code when no valid record is left.'),
        step('test', 0.2, 'Write pytest tests against a small fixture file with good rows, a missing field and a number that is not a number.'),
        step('document', 0.1, 'Commit the fixture and a pyproject.toml, and give the exact install, run and test commands in the README.'),
      ],
      resources: [
        course('Harvard · CS50’s Introduction to Programming with Python', 'https://cs50.harvard.edu/python/'),
        docs('pytest · Get started', 'https://docs.pytest.org/en/stable/getting-started.html'),
        practice('Exercism · Python track', 'https://exercism.org/tracks/python'),
      ],
    },
    sql: {
      why: 'Applications and reports both lean on relational databases, and a join with an aggregate is a common interview exercise.',
      steps: [
        step('basics', 0.3, 'Work through SELECT, WHERE, JOIN and GROUP BY in the PostgreSQL tutorial, and predict how many rows each query returns before you run it.'),
        step('schema', 0.25, 'Create two related tables with primary keys, a foreign key and NOT NULL and CHECK constraints, and a seed file that includes a parent row with no children.'),
        step('query', 0.2, 'Answer one project question with a LEFT JOIN and GROUP BY. Count the child’s key, not *, so that a parent with no children shows zero.'),
        step('plan', 0.1, 'Run EXPLAIN ANALYZE before and after adding an index on the foreign key and keep both plans, even if a small table shows no gain.'),
        step('document', 0.15, 'Commit the schema, seed data and query, and show the expected result as a table in the README.'),
      ],
      resources: [
        course('SQLBolt · Interactive lessons', 'https://sqlbolt.com/'),
        practice('PostgreSQL Exercises', 'https://pgexercises.com/gettingstarted.html'),
        docs('Use The Index, Luke', 'https://use-the-index-luke.com/'),
      ],
    },
    api: {
      why: 'Other teams build on an API for years, so employers look for predictable shapes, correct status codes and changes that do not break existing clients.',
      steps: [
        step('examples', 0.2, 'Before writing any code, write example requests and responses by hand for a list, one item, a missing item and invalid input.'),
        step('describe', 0.25, 'Describe them in an OpenAPI document with schemas, required fields, examples and one shared error format, such as the problem details in RFC 9457.'),
        step('list-rules', 0.15, 'Give the list endpoint a limit with a stated maximum, a stable sort order, a way to fetch the next page and at least one filter.'),
        step('verify', 0.25, 'Implement or mock both endpoints and check real responses against the document in a test, so that the two cannot drift apart.'),
        step('document', 0.15, 'Keep the document in the repository and show success, invalid input and missing record examples in the README.'),
      ],
      resources: [
        docs('OpenAPI Initiative · Learn OpenAPI', 'https://learn.openapis.org/introduction.html'),
        docs('Microsoft · Web API design best practices', 'https://learn.microsoft.com/en-us/azure/architecture/best-practices/api-design'),
        docs('RFC 9457 · Problem details for HTTP APIs', 'https://www.rfc-editor.org/info/rfc9457/'),
      ],
    },
    docker: {
      why: 'Containers are a standard way to ship a service, so a working image shows that your project runs outside your own machine.',
      steps: [
        step('basics', 0.25, 'Follow the Docker workshop until you can explain an image, a container and a volume, and why the order of layers changes how long a rebuild takes.'),
        step('image', 0.35, 'Write a multi-stage Dockerfile with a pinned base image, dependencies installed before the source is copied, a .dockerignore file and a user that is not root.'),
        step('compose', 0.2, 'Add a Compose file that starts the service with its database, passes settings as environment variables and defines a health check.'),
        step('document', 0.2, 'Clone the repository into an empty folder, run docker compose up --build, and write down the build, start and health check commands that worked.'),
      ],
      resources: [
        course('Docker · Workshop', 'https://docs.docker.com/get-started/workshop/'),
        docs('Docker · Building best practices', 'https://docs.docker.com/build/building/best-practices/'),
        practice('Docker · Building images lab', 'https://docs.docker.com/guides/lab-building-images/'),
      ],
    },
    aws: {
      why: 'Many teams run on AWS, and they want people who think about access, cost and clean-up before they create anything.',
      steps: [
        step('account', 0.2, 'Turn on multi-factor sign-in for the root user, use a separate identity for daily work and set a budget alert. Then learn what regions, VPCs and IAM roles are for.'),
        step('choose', 0.2, 'Pick a service for the UI, the API and the database, for example S3 with CloudFront, Lambda or ECS, and RDS, and write one sentence on why each suits a project this small.'),
        step('diagram', 0.25, 'Draw the architecture with an arrow for each request, and mark what is public, what is private and which IAM role each part uses.'),
        step('cost', 0.15, 'Estimate a small monthly load with the AWS pricing calculator, then list what still costs money when nobody visits, such as a database instance or a NAT gateway.'),
        step('document', 0.2, 'Commit the diagram with a README section on access, deployment, cost assumptions and the exact steps to delete everything.'),
      ],
      resources: [
        docs('AWS · Security best practices in IAM', 'https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html'),
        practice('AWS · Control your costs with budgets', 'https://aws.amazon.com/getting-started/hands-on/control-your-costs-free-tier-budgets/'),
        course('AWS · Skill Builder digital training', 'https://aws.amazon.com/training/digital/'),
      ],
    },
    pandas: {
      why: 'Much of an analyst’s time goes into turning messy files into tables people can trust, and pandas is a standard Python tool for that.',
      steps: [
        step('basics', 0.25, 'Learn loading, selecting with loc, column types and groupby from the tutorials, using the dataset you plan to clean.'),
        step('profile', 0.15, 'Profile the raw data with info(), isna().sum() and duplicated().sum(), and write down every problem before you change anything.'),
        step('clean', 0.3, 'Write each fix as a small function that takes and returns a DataFrame. Say why you dropped or filled missing values, and set the column types explicitly.'),
        step('summarise', 0.15, 'Summarise by group with named aggregations, and check that the groups add up to the total of the cleaned table.'),
        step('document', 0.15, 'Record the row count before and after each cleaning step in the README, next to the script or notebook that produces it.'),
      ],
      resources: [
        course('Kaggle Learn · Pandas', 'https://www.kaggle.com/learn/pandas'),
        docs('pandas · Working with missing data', 'https://pandas.pydata.org/docs/user_guide/missing_data.html'),
        docs('pandas · Group by', 'https://pandas.pydata.org/docs/user_guide/groupby.html'),
      ],
    },
    statistics: {
      why: 'Statistics lets you say how sure you are about a difference, which a team needs to know before it acts on a number.',
      steps: [
        step('basics', 0.3, 'Revise distributions, standard error and confidence intervals until you can say what 95% refers to: how often the method captures the true value, not the odds for one interval.'),
        step('question', 0.15, 'Write down the question, the measure and the two groups before looking at any result, then plot both distributions and check the group sizes and outliers.'),
        step('compare', 0.25, 'Estimate the difference with a confidence interval, using Welch’s t-test or a bootstrap, and report the size of the effect as well as the p-value.'),
        step('challenge', 0.15, 'List what could make the result wrong, such as how the sample was collected, repeated measurements from one person or many comparisons at once.'),
        step('document', 0.15, 'Publish the data source, method, result with its uncertainty and one limitation, with the script that reproduces the figures.'),
      ],
      resources: [
        course('Brown University · Seeing Theory', 'https://seeing-theory.brown.edu/'),
        course('OpenIntro · Introduction to Modern Statistics', 'https://www.openintro.org/book/ims/'),
        docs('SciPy · Statistics tutorial', 'https://docs.scipy.org/doc/scipy/tutorial/stats.html'),
      ],
    },
    ml: {
      why: 'Teams need people who can show that a model beats a simple rule on data it has not seen, before anyone depends on it.',
      steps: [
        step('basics', 0.25, 'Learn training, validation and test splits, overfitting, and how to choose a metric, for example recall when missing a case is costly.'),
        step('baseline', 0.15, 'Set the test data aside first, then score a DummyClassifier, a DummyRegressor or a one-line rule, so that later results have something to beat.'),
        step('model', 0.3, 'Put the preprocessing and one model in a scikit-learn Pipeline and tune it with cross-validation on the training data only, so that nothing leaks from the test set.'),
        step('errors', 0.15, 'Score the test set once, then read the examples the model got wrong and describe what they have in common.'),
        step('document', 0.15, 'Publish how you split the data, the metric for the baseline and the model side by side, and one example where the model fails.'),
      ],
      resources: [
        course('Google · Machine Learning Crash Course', 'https://developers.google.com/machine-learning/crash-course'),
        docs('scikit-learn · Common pitfalls', 'https://scikit-learn.org/stable/common_pitfalls.html'),
        practice('Kaggle Learn · Intro to Machine Learning', 'https://www.kaggle.com/learn/intro-to-machine-learning'),
      ],
    },
    kotlin: {
      why: 'Google recommends Kotlin for new Android apps, so employers expect you to be at ease with null safety, data classes and coroutines.',
      steps: [
        step('basics', 0.25, 'Practise null safety, data classes, sealed types and collection functions with the Kotlin Koans, then read the introduction to coroutines.'),
        step('screen', 0.25, 'Build one Jetpack Compose screen with a list and an add form, and keep its state in a ViewModel so that it survives rotation.'),
        step('storage', 0.25, 'Save the items in Room, expose them as a Flow and collect it in the screen, so that the list updates itself after each insert.'),
        step('test', 0.15, 'Test the storage layer against an in-memory Room database, on an emulator or with Robolectric: insert, read back and delete.'),
        step('document', 0.1, 'Record the screen while you add an item, force-stop the app and reopen it, then add the recording and the test command to the README.'),
      ],
      resources: [
        course('Android · Basics with Compose', 'https://developer.android.com/courses/android-basics-compose/course'),
        practice('Kotlin · Koans', 'https://kotlinlang.org/docs/koans.html'),
        docs('Android · Save data with Room', 'https://developer.android.com/training/data-storage/room'),
      ],
    },
    swift: {
      why: 'Native iOS teams work in Swift, and they look for clear use of optionals, value types and SwiftUI state.',
      steps: [
        step('basics', 0.25, 'Read the Swift book chapters on optionals, structures, enumerations and error handling, and try each one in a playground.'),
        step('screen', 0.3, 'Build the list in SwiftUI with the screen state as an enum of loading, empty, loaded and failed, so that it can never show two of them at once.'),
        step('inject', 0.2, 'Load the items through a protocol, so that previews and tests can supply items, an empty result or an error, and give the error state a retry button.'),
        step('test', 0.15, 'Add a unit test target and check that the list model reaches the right state for each of those three results.'),
        step('document', 0.1, 'Take a screenshot of each state for the README and say how to run the tests.'),
      ],
      resources: [
        docs('Swift · The Swift Programming Language', 'https://docs.swift.org/swift-book/documentation/the-swift-programming-language/'),
        course('Apple · SwiftUI tutorials', 'https://developer.apple.com/tutorials/swiftui'),
        docs('Apple · Adding tests to your Xcode project', 'https://developer.apple.com/documentation/xcode/adding-tests-to-your-xcode-project'),
      ],
    },
    'react-native': {
      why: 'It lets a small team ship one codebase to Android and iOS, so employers want to see that you have tested on both.',
      steps: [
        step('basics', 0.2, 'Follow the Expo tutorial on a real phone, and note where React Native differs from the web: FlatList for long lists, flexbox by default and safe areas.'),
        step('local-first', 0.3, 'Build the list screen so that it always reads from storage on the device, such as SQLite, and let the network only update that storage.'),
        step('sync', 0.25, 'Queue changes made offline, send them when the connection returns, and decide what happens when the same item has also changed on the server.'),
        step('test', 0.15, 'In flight mode, add and edit items, close the app and reopen it, then reconnect. Do it on Android and on iOS and note any difference.'),
        step('document', 0.1, 'Write the offline test steps in the README with a screenshot or recording from each platform.'),
      ],
      resources: [
        course('Expo · Tutorial', 'https://docs.expo.dev/tutorial/introduction/'),
        docs('Expo · SQLite', 'https://docs.expo.dev/versions/latest/sdk/sqlite/'),
        docs('React Native · Testing', 'https://reactnative.dev/docs/testing-overview'),
      ],
    },
    flutter: {
      why: 'Companies choose Flutter to reach several platforms from one codebase, so they look for small widgets, validated input and widget tests.',
      steps: [
        step('basics', 0.25, 'Learn Dart’s null safety and async functions, then build the first app in the learning pathway and note when a widget needs to be stateful.'),
        step('form', 0.3, 'Build the screen with a Form and a GlobalKey, give each TextFormField a validator with a helpful message, and block saving while any field is invalid.'),
        step('storage', 0.2, 'Save valid entries on the device, for example with sqflite or shared_preferences, and load them when the app starts.'),
        step('test', 0.15, 'Write a widget test that submits an empty field, pumps a frame and expects the message, then one for a valid entry.'),
        step('document', 0.1, 'Add screenshots from a small phone and a tablet to the README, with the flutter test command.'),
      ],
      resources: [
        course('Flutter · Learning pathway', 'https://docs.flutter.dev/learn/pathway'),
        docs('Flutter · Build a form with validation', 'https://docs.flutter.dev/cookbook/forms/validation'),
        docs('Flutter · Introduction to widget testing', 'https://docs.flutter.dev/cookbook/testing/widget/introduction'),
      ],
    },
    shell: {
      why: 'Servers, containers and build pipelines all run shell commands, so a small script that fails clearly is useful on any team.',
      steps: [
        step('basics', 0.3, 'Learn quoting, variables, pipes and exit codes, then what set -e, set -u and pipefail each change, and where set -e does not stop a script.'),
        step('script', 0.3, 'Write the health check with curl --fail and --max-time. Take the address as an argument, print problems to standard error and exit 1 when the check fails.'),
        step('test', 0.25, 'Run it against a working address, a closed port and a wrong path, checking $? each time, then fix everything ShellCheck reports.'),
        step('document', 0.15, 'Add a usage message for -h and for a missing argument, and show one passing and one failing run with their exit codes in the README.'),
      ],
      resources: [
        course('MIT · The Missing Semester, the shell', 'https://missing.csail.mit.edu/2026/course-shell/'),
        practice('OverTheWire · Bandit', 'https://overthewire.org/wargames/bandit/'),
        practice('ShellCheck', 'https://www.shellcheck.net/'),
      ],
    },
    ci: {
      why: 'Teams that merge often rely on automated checks to catch breakage, so a working pipeline shows that you are used to that way of working.',
      steps: [
        step('basics', 0.2, 'Follow the quickstart, then read the workflow file line by line until you can say what the trigger, job, runner and steps each do.'),
        step('workflow', 0.35, 'Add a workflow for pull requests that installs from the lock file with caching, then runs the linter, the tests and the build as separate steps.'),
        step('harden', 0.15, 'Set permissions to contents: read, pin third-party actions to a full commit hash and keep secrets away from code that comes from forks.'),
        step('prove', 0.15, 'Open a pull request with a test broken on purpose, confirm that the check fails, then fix it and watch it pass.'),
        step('document', 0.15, 'Add the status badge to the README and link the failing run and the passing run.'),
      ],
      resources: [
        practice('GitHub Skills · Hello GitHub Actions', 'https://github.com/skills/hello-github-actions'),
        docs('GitHub Actions · Workflow syntax', 'https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax'),
        docs('GitHub Actions · Secure use', 'https://docs.github.com/en/actions/reference/security/secure-use'),
      ],
    },
    kubernetes: {
      why: 'Larger platforms use it to run many services, and operations teams want people who can explain a failing pod as well as apply a manifest.',
      steps: [
        step('basics', 0.25, 'Do the Kubernetes basics tutorial on a local cluster such as minikube or kind, and explain a pod, a deployment and a service in your own words.'),
        step('manifests', 0.3, 'Write a Deployment with two replicas, resource requests and limits, and a readiness probe that calls a real health endpoint, with a Service in front of it.'),
        step('break', 0.2, 'Release an image tag that does not exist, then use kubectl get pods, describe and events to explain what failed and why the old pods kept serving.'),
        step('rollback', 0.1, 'Undo the release with kubectl rollout undo and note each command and what it printed.'),
        step('document', 0.15, 'Commit the manifests in a k8s folder and document apply, rollout and rollback, starting from an empty cluster.'),
      ],
      resources: [
        docs('Kubernetes · Liveness, readiness and startup probes', 'https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/'),
        practice('Kubernetes · Performing a rolling update', 'https://kubernetes.io/docs/tutorials/kubernetes-basics/update/update-intro/'),
        docs('kind · Quick start', 'https://kind.sigs.k8s.io/docs/user/quick-start/'),
      ],
    },
    terraform: {
      why: 'Teams keep infrastructure as code so that changes can be reviewed and repeated, and they need to trust that you read a plan before applying it.',
      steps: [
        step('basics', 0.25, 'Complete the get started tutorials and destroy what you create. Learn what a provider, resource, variable, output and the state file each hold.'),
        step('configure', 0.3, 'Describe your service with typed variables that have descriptions and validation, outputs for what other people need, and no secrets in the code.'),
        step('state', 0.15, 'Decide where the state will live, for example an S3 backend with locking and encryption, and write down why the state file must never be committed.'),
        step('plan', 0.15, 'Run terraform fmt, validate and plan. Read every line marked replace or destroy, then save the plan as text with account numbers and secrets removed.'),
        step('document', 0.15, 'Commit the configuration, the dependency lock file and the plan text, and document the apply and destroy commands.'),
      ],
      resources: [
        docs('Terraform · Style guide', 'https://developer.hashicorp.com/terraform/language/style'),
        docs('Terraform · S3 backend', 'https://developer.hashicorp.com/terraform/language/backend/s3'),
        practice('Terraform · Write Terraform tests', 'https://developer.hashicorp.com/terraform/tutorials/configuration-language/test'),
      ],
    },
    pytorch: {
      why: 'Many research and product teams build neural networks in PyTorch, and they expect you to explain a training loop without a wrapper library.',
      steps: [
        step('basics', 0.25, 'Go through the basics tutorials, then write the loop from memory: forward pass, loss, zero_grad, backward and step.'),
        step('overfit', 0.1, 'Train on one small batch until the loss is close to zero. If it will not get there, look for a mistake in the model, the loss or the labels before going on.'),
        step('train', 0.35, 'Train a small network on a public dataset such as Fashion-MNIST with a validation split. Use model.eval() and torch.no_grad() when you validate.'),
        step('reproduce', 0.15, 'Set the seeds, log the loss and metric for each epoch, save the state_dict and check that a new process loads it and gets the same score.'),
        step('document', 0.15, 'Publish the script, seed, hardware, metric and training time, and say how far the score moved between two runs.'),
      ],
      resources: [
        course('fast.ai · Practical Deep Learning for Coders', 'https://course.fast.ai/'),
        course('Dive into Deep Learning', 'https://d2l.ai/'),
        docs('PyTorch · Saving and loading models', 'https://docs.pytorch.org/tutorials/beginner/saving_loading_models.html'),
      ],
    },
    mlflow: {
      why: 'When several people train models, someone has to know which data and settings produced the one in use. Tracking is how a team answers that.',
      steps: [
        step('basics', 0.2, 'Run the tracking quickstart on your machine and learn what a run, a parameter, a metric and an artifact are and where each is stored.'),
        step('log', 0.3, 'Add logging to a training script you already have: the parameters, a version or hash of the data, the final metric and the model with an input example.'),
        step('compare', 0.2, 'Make at least two runs that change one thing at a time, and compare them in the MLflow UI on the same held-out metric.'),
        step('load', 0.15, 'Load the model you chose in a separate script, by its run or registry name, and score one record.'),
        step('document', 0.15, 'Document how to start the UI, compare the runs and load the model, and say why you chose that one.'),
      ],
      resources: [
        docs('MLflow · Tracking', 'https://mlflow.org/docs/latest/ml/tracking/'),
        docs('MLflow · Model registry workflows', 'https://mlflow.org/docs/latest/ml/model-registry/workflow/'),
        course('DataTalks.Club · MLOps Zoomcamp', 'https://github.com/DataTalksClub/mlops-zoomcamp'),
      ],
    },
    git: {
      why: 'Teams share work through version control, and your commits and pull requests show a reviewer how you work with other people.',
      steps: [
        step('basics', 0.3, 'Practise branching, merging, rebasing and undoing until you can predict the graph, and learn when to use revert, reset and reflog.'),
        step('commits', 0.25, 'Make one change on a branch in small commits that each do one thing and leave the project working. Say what changed in the subject and why in the body.'),
        step('review', 0.25, 'Open a pull request that states the problem, the approach and how to test it. Ask someone to review it, or review it yourself the next day, and push the fixes.'),
        step('document', 0.2, 'Write a short CONTRIBUTING.md with your branch, commit and review rules, and link the merged pull request from the README.'),
      ],
      resources: [
        practice('Learn Git Branching', 'https://learngitbranching.js.org/'),
        docs('GitHub · Helping others review your changes', 'https://docs.github.com/en/pull-requests/concepts/helping-others-review-your-changes'),
        docs('GitHub · Giving reviews', 'https://docs.github.com/en/pull-requests/concepts/giving-reviews'),
      ],
    },
    testing: {
      why: 'A team can release often only when its tests say quickly what broke, so employers look for tests that fail for the right reason.',
      steps: [
        step('basics', 0.2, 'Read about the test pyramid, then set up one runner for your language, such as Vitest, pytest, JUnit or xUnit, with a single command that runs everything.'),
        step('behaviour', 0.25, 'List what one module should do as plain sentences, then write one test for each, named after the sentence and laid out as arrange, act and assert.'),
        step('edges', 0.25, 'Cover empty input, limits, duplicates and a dependency that fails. Replace only the slow or unpredictable parts, such as the network and the clock, with fakes.'),
        step('break-it', 0.15, 'Break the code on purpose in three places and check that a test fails each time. Then write a test for a past bug that fails without its fix.'),
        step('document', 0.15, 'Put the test command in the README with the output of one failing test and a short note on what the tests do not cover.'),
      ],
      resources: [
        docs('Software Engineering at Google · Testing overview', 'https://abseil.io/resources/swe-book/html/ch11.html'),
        docs('Vitest · Getting started', 'https://vitest.dev/guide/'),
        practice('Exercism · Exercises with tests', 'https://exercism.org/'),
      ],
    },
    accessibility: {
      why: 'Accessible products reach more people and are required by law in many places, so teams need people who can test for it as well as fix it.',
      steps: [
        step('basics', 0.2, 'Learn the four WCAG principles and the problems that turn up most often: low contrast, missing names and labels, lost focus and small targets.'),
        step('scan', 0.15, 'Run an automated checker such as axe, Lighthouse or Accessibility Scanner. Treat it as a start, because it cannot judge focus order or whether a label makes sense.'),
        step('manual', 0.25, 'Complete the main task with only a keyboard, then with NVDA, VoiceOver or TalkBack, and note each point where you got stuck.'),
        step('fix', 0.25, 'Fix the causes with native controls first and add ARIA or accessibility labels only where none fits, then repeat the same pass.'),
        step('document', 0.15, 'Publish a table of issues with the WCAG criterion, the fix and the tool or screen reader version you tested with.'),
      ],
      resources: [
        course('web.dev · Learn Accessibility', 'https://web.dev/learn/accessibility'),
        docs('W3C · How to meet WCAG 2.2', 'https://www.w3.org/WAI/WCAG22/quickref/'),
        practice('W3C · Easy checks', 'https://www.w3.org/WAI/test-evaluate/preliminary/'),
      ],
    },
    'android-architecture': {
      why: 'Android can stop, rotate or disconnect an app at any moment, and teams need code that copes with that and can still be tested.',
      steps: [
        step('basics', 0.2, 'Read the guide to app architecture, then find the UI layer, the data layer and the single source of truth in the Now in Android sample.'),
        step('ui-state', 0.2, 'Expose one immutable UI state from the ViewModel as a StateFlow, and send user actions to it as function calls.'),
        step('repository', 0.3, 'Add a repository that reads from Room and refreshes it from the network, so that the screen shows saved data at once and works offline.'),
        step('test', 0.2, 'Pass the repository in through the constructor, then test the ViewModel with a fake one and a test dispatcher for loading, success and failure.'),
        step('document', 0.1, 'Draw the layers and the direction data flows between them, and describe in the README what people see when they are offline.'),
      ],
      resources: [
        docs('Android · Build an offline-first app', 'https://developer.android.com/topic/architecture/data-layer/offline-first'),
        docs('Android · Fundamentals of testing', 'https://developer.android.com/training/testing/fundamentals'),
        practice('Now in Android sample app', 'https://github.com/android/nowinandroid'),
      ],
    },
    'swift-concurrency': {
      why: 'Modern Swift code relies on async/await, and data races are hard to find by hand, so teams want people who understand what the compiler is checking.',
      steps: [
        step('basics', 0.25, 'Read the concurrency chapter and learn what a task, an actor and the main actor are, then build in the Swift 6 language mode so that the compiler reports data races.'),
        step('client', 0.25, 'Write an API client with URLSession that checks the status code, decodes with Codable and throws errors you can explain to the person using the app.'),
        step('cancel', 0.15, 'Load it from the task modifier, so that leaving the screen cancels the request, and treat cancellation as normal and not as an error to show.'),
        step('saved-copy', 0.15, 'Keep the last good response in an actor or on disk, and show it while a new one loads or when the network fails.'),
        step('document', 0.2, 'Test a slow, a cancelled and a failed request with a stand-in client, and describe in the README what the app does in each case.'),
      ],
      resources: [
        docs('Apple · URLSession', 'https://developer.apple.com/documentation/foundation/urlsession'),
        practice('Apple · Updating an app to use Swift concurrency', 'https://developer.apple.com/documentation/swift/updating-an-app-to-use-swift-concurrency'),
        docs('Swift · Swift 6 migration guide', 'https://www.swift.org/migration/documentation/migrationguide/'),
      ],
    },
    'xcode-testing': {
      why: 'A faulty App Store release cannot be rolled back, only replaced after another review, so iOS teams lean on tests to catch faults early.',
      steps: [
        step('basics', 0.2, 'Add a unit test target and write a first test with @Test and #expect from Swift Testing, then learn which tests still need XCTest, such as UI and performance tests.'),
        step('unit', 0.3, 'Pass the network client and the clock into the view model so that tests control them, then cover success, failure and an empty result.'),
        step('journey', 0.25, 'Write one UI test for the main journey. Find elements by accessibility identifier, and use a launch argument to start the app with fixed data.'),
        step('command', 0.1, 'Group the tests in a test plan and run them with xcodebuild test, first on your machine and then on each pull request.'),
        step('document', 0.15, 'Commit the test plan and put the xcodebuild command and a summary of the result in the README, with what is not covered.'),
      ],
      resources: [
        docs('Apple · Swift Testing', 'https://developer.apple.com/documentation/testing'),
        docs('Apple · XCUIAutomation', 'https://developer.apple.com/documentation/xcuiautomation'),
        docs('Swift Testing on GitHub', 'https://github.com/swiftlang/swift-testing'),
      ],
    },
    java: {
      why: 'Many large organisations run Java systems for years, so they value readable classes, sensible exceptions and tests.',
      steps: [
        step('basics', 0.3, 'Learn classes, records, interfaces, generics and the collections framework, using a long-term support release such as Java 21 or 25.'),
        step('project', 0.1, 'Create the project with Maven or Gradle and commit its wrapper, so that anyone with a JDK can build it without installing the build tool.'),
        step('command', 0.3, 'Open the file with try-with-resources, map each line to a record whose constructor rejects bad values, and summarise with streams where they stay easy to read.'),
        step('test', 0.2, 'Write JUnit tests for a valid record, an invalid one with assertThrows and an empty file.'),
        step('document', 0.1, 'Give the build, run and test commands in the README, with sample input, its output and the message for an invalid record.'),
      ],
      resources: [
        course('University of Helsinki · Java Programming', 'https://java-programming.mooc.fi/'),
        docs('JUnit · User guide', 'https://docs.junit.org/current/user-guide/'),
        practice('Exercism · Java track', 'https://exercism.org/tracks/java'),
      ],
    },
    spring: {
      why: 'Spring Boot is a common base for Java services, and teams want people who understand what its annotations set up for them.',
      steps: [
        step('basics', 0.2, 'Build the REST guide, then start the app with --debug and read the conditions report to see what auto-configuration added and why.'),
        step('resource', 0.25, 'Split the resource into a controller, a service and a Spring Data repository. Use constructor injection and return response records, not database entities.'),
        step('errors', 0.15, 'Validate requests with Bean Validation and turn every failure into problem details in one @RestControllerAdvice class.'),
        step('integration', 0.25, 'Create the schema with Flyway or Liquibase migrations and test the API against PostgreSQL in Testcontainers, including a duplicate and a missing record.'),
        step('document', 0.15, 'Add the run and test commands to the README, with sample requests that return 201, 400 and 404.'),
      ],
      resources: [
        docs('Spring Boot · Testcontainers', 'https://docs.spring.io/spring-boot/reference/testing/testcontainers.html'),
        practice('Testcontainers · Testing a Spring Boot REST API', 'https://testcontainers.com/guides/testing-spring-boot-rest-api-using-testcontainers/'),
        practice('Spring PetClinic sample app', 'https://github.com/spring-projects/spring-petclinic'),
      ],
    },
    csharp: {
      why: 'C# is the main language for .NET, from business systems to Unity games, and employers check that you use its type system with care.',
      steps: [
        step('basics', 0.3, 'Take the tour of C#, then practise records, LINQ, exceptions and async methods on a long-term support version of .NET.'),
        step('solution', 0.15, 'Create a solution with a class library for the rules, a small console project and a test project, so that the rules can be tested without the console.'),
        step('command', 0.25, 'Read the file one line at a time, turn each line into a record, collect the invalid ones with their line numbers and set a non-zero exit code when any fail.'),
        step('nullable', 0.1, 'Keep nullable reference types on and treat warnings as errors, then fix each warning in the design and not with the ! operator.'),
        step('test', 0.2, 'Write xUnit tests for valid, invalid and empty input, with a Theory for cases that differ only in data, and put the dotnet test command in the README.'),
      ],
      resources: [
        course('freeCodeCamp · Foundational C# with Microsoft', 'https://www.freecodecamp.org/learn/foundational-c-sharp-with-microsoft/'),
        docs('Microsoft Learn · Unit testing with xUnit', 'https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-csharp-with-xunit'),
        practice('Exercism · C# track', 'https://exercism.org/tracks/csharp'),
      ],
    },
    aspnet: {
      why: 'ASP.NET Core is how .NET teams build web services, and they look for clear use of dependency injection, configuration and data access.',
      steps: [
        step('basics', 0.2, 'Follow the minimal API tutorial, then explain the request pipeline: why the order of middleware matters, how a route is matched and how services are injected.'),
        step('data', 0.25, 'Add EF Core with a migration, return separate response records so that entities stay private, and pass the cancellation token to every database call.'),
        step('errors', 0.15, 'Validate input and return problem details for every failure, using AddProblemDetails and one exception handler.'),
        step('integration', 0.25, 'Test the API with WebApplicationFactory and a real database, covering a created, an invalid and a missing record.'),
        step('document', 0.15, 'Put the run, migrate and test commands in the README, with sample requests that return 201, 400 and 404.'),
      ],
      resources: [
        docs('Microsoft Learn · Integration tests in ASP.NET Core', 'https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests'),
        docs('Microsoft Learn · EF Core migrations', 'https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/'),
        practice('.NET eShop reference app', 'https://github.com/dotnet/eshop'),
      ],
    },
    airflow: {
      why: 'Data teams depend on scheduled jobs, and they need people who design them to fail clearly and be safe to run again.',
      steps: [
        step('basics', 0.25, 'Start Airflow with the official Docker Compose file and complete Airflow 101, then explain a DAG, a task and the logical date of a run.'),
        step('pipeline', 0.3, 'Write the pipeline with the TaskFlow API: one task fetches a day’s file, one loads it into a staging table and one publishes it.'),
        step('repeatable', 0.2, 'Replace the day’s rows instead of appending to them, and give the network task retries with a delay and a time limit.'),
        step('check', 0.15, 'Add a task that fails on zero rows or duplicate keys. Backfill a week twice and confirm that the row counts stay the same.'),
        step('document', 0.1, 'Document the schedule, the retries and the backfill command in the README, with a screenshot of the grid view after a successful run.'),
      ],
      resources: [
        docs('Apache Airflow · Best practices', 'https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html'),
        practice('Apache Airflow · Running in Docker', 'https://airflow.apache.org/docs/apache-airflow/stable/howto/docker-compose/index.html'),
        course('DataTalks.Club · Data Engineering Zoomcamp', 'https://github.com/DataTalksClub/data-engineering-zoomcamp'),
      ],
    },
    dbt: {
      why: 'dbt brings version control, tests and documentation to SQL, and many analytics teams use it to build the tables they report from.',
      steps: [
        step('basics', 0.25, 'Set up dbt Core with DuckDB or PostgreSQL, which costs nothing, and learn how ref and source build the dependency graph.'),
        step('models', 0.35, 'Write one staging model for each raw table that only renames, casts and removes duplicates, then one reporting table that answers a named question.'),
        step('tests', 0.2, 'Add unique, not_null and relationships tests to the keys and one test of your own for a business rule, then spoil a row to see a test fail.'),
        step('document', 0.2, 'Describe the models and columns in YAML, generate the docs, and add a picture of the lineage graph and the dbt build command to the README.'),
      ],
      resources: [
        docs('dbt · How we structure our projects', 'https://docs.getdbt.com/best-practices/how-we-structure/1-guide-overview'),
        docs('dbt · Data tests', 'https://docs.getdbt.com/docs/build/data-tests'),
        practice('dbt · Jaffle Shop sample project', 'https://github.com/dbt-labs/jaffle-shop'),
      ],
    },
    spark: {
      why: 'When data outgrows one machine, teams need people who understand partitions and shuffles as well as the DataFrame syntax.',
      steps: [
        step('basics', 0.25, 'Run PySpark on your machine and learn why transformations are lazy, what an action triggers and which operations cause a shuffle.'),
        step('job', 0.3, 'Load several months of a large public dataset, such as New York taxi trips, with an explicit schema. Join it to a small lookup table and aggregate it.'),
        step('tune', 0.2, 'Read the plan with explain() and the stages in the Spark UI, change one thing, such as an earlier filter or a broadcast join, and time it again.'),
        step('test', 0.1, 'Move the transformation into a function and test it on a DataFrame of a few rows with the PySpark testing helpers.'),
        step('document', 0.15, 'Write Parquet partitioned by a column with few distinct values, and publish the job, its plan and the run time before and after, with your hardware.'),
      ],
      resources: [
        docs('Apache Spark · Performance tuning', 'https://spark.apache.org/docs/latest/sql-performance-tuning.html'),
        docs('Apache Spark · Testing PySpark', 'https://spark.apache.org/docs/latest/api/python/getting_started/testing_pyspark.html'),
        course('DataTalks.Club · Data Engineering Zoomcamp', 'https://github.com/DataTalksClub/data-engineering-zoomcamp'),
      ],
    },
    e2e: {
      why: 'Teams want a few browser tests they can trust before a release, because people soon ignore a suite that fails at random.',
      steps: [
        step('basics', 0.2, 'Install Playwright and record one journey with codegen to see good locators, then write the test again by hand with getByRole and getByLabel.'),
        step('journeys', 0.15, 'Choose three journeys by what would hurt most if it broke, and have each test create its own data so that it can run alone or in parallel.'),
        step('write', 0.3, 'Write the tests with assertions that wait for the page, such as toBeVisible, and remove every fixed pause.'),
        step('stability', 0.15, 'Run the suite with --repeat-each=20 to find tests that fail at random, and fix the cause before you reach for retries.'),
        step('document', 0.2, 'Run it in CI with traces kept on failure, then link the passing run and explain one real failure from its trace in the README.'),
      ],
      resources: [
        docs('Playwright · Best practices', 'https://playwright.dev/docs/best-practices'),
        docs('Playwright · Trace viewer', 'https://playwright.dev/docs/trace-viewer'),
        docs('Playwright · Setting up CI', 'https://playwright.dev/docs/ci-intro'),
      ],
    },
    'web-security': {
      why: 'Security teams need people who can explain a weakness to a developer and help to fix it, not only run a scanner.',
      steps: [
        step('basics', 0.3, 'Read the OWASP Top 10, then do the Web Security Academy labs on access control, SQL injection and cross-site scripting.'),
        step('scope', 0.1, 'Test only what you own or have written permission to test. Run your own project or OWASP Juice Shop on your machine and map its inputs, roles and sensitive data.'),
        step('find', 0.25, 'Find two weaknesses, for example a record id you can change to read another person’s data, and write exact steps to reproduce each one.'),
        step('fix', 0.2, 'Fix the cause, such as a missing ownership check on the server or a query built from strings, and add a test that fails without the fix.'),
        step('document', 0.15, 'Write up each weakness with its cause, impact, fix and test, and link the write-up from the README.'),
      ],
      resources: [
        course('PortSwigger · Web Security Academy', 'https://portswigger.net/web-security'),
        docs('OWASP · Cheat sheets for the Top 10', 'https://cheatsheetseries.owasp.org/IndexTopTen.html'),
        practice('OWASP · Juice Shop', 'https://owasp.org/projects/juice-shop'),
      ],
    },
    'threat-modelling': {
      why: 'A design flaw is cheaper to fix on a diagram than after release, so product teams ask security engineers to help them look for it early.',
      steps: [
        step('basics', 0.2, 'Learn the four questions: what are we working on, what can go wrong, what are we going to do about it, and did we do a good enough job.'),
        step('diagram', 0.2, 'Draw the people, processes, data stores and data flows of one service, and mark each place where data crosses from one level of trust to another.'),
        step('threats', 0.25, 'Go through each crossing with STRIDE and write every threat as a sentence: who does what, through which part, and what they gain.'),
        step('decide', 0.2, 'Rank the threats by likelihood and impact, then give each one a mitigation or a written reason to accept it.'),
        step('document', 0.15, 'Commit the diagram and the table as a threat model document, and link one mitigation to the code or test that carries it out.'),
      ],
      resources: [
        docs('OWASP · Threat modeling cheat sheet', 'https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html'),
        docs('Threat Modeling Manifesto', 'https://www.threatmodelingmanifesto.org/'),
        course('Microsoft Learn · Threat modeling fundamentals', 'https://learn.microsoft.com/en-us/training/paths/tm-threat-modeling-fundamentals/'),
      ],
    },
    'security-scanning': {
      why: 'Teams want problems found before a release, and they need someone who can tell a real finding from noise.',
      steps: [
        step('basics', 0.2, 'Learn what each scan can see: static analysis reads your code, dependency scanning compares versions with known advisories, and secret scanning looks for keys.'),
        step('set-up', 0.2, 'Turn on CodeQL default setup, Dependabot alerts and secret scanning for a public repository, then run Semgrep on your machine and compare what each one finds.'),
        step('triage', 0.25, 'For each result ask whether an attacker can reach it, what they would gain and whether a fixed version exists, then record the decision in the tool.'),
        step('own-rule', 0.2, 'Write one Semgrep rule for a mistake specific to your code, with one example it must catch and one it must leave alone.'),
        step('document', 0.15, 'Describe in the README which scans run and when, one finding you fixed and one you dismissed, with the reason for each.'),
      ],
      resources: [
        docs('GitHub · Best practices for securing code', 'https://docs.github.com/en/code-security/tutorials/implement-supply-chain-best-practices/securing-code'),
        practice('Semgrep · Community Edition quickstart', 'https://docs.semgrep.dev/getting-started/quickstart-ce'),
        docs('Semgrep · Write rules', 'https://docs.semgrep.dev/writing-rules/overview'),
      ],
    },
  };
})();
