'use strict';

// Reads a pasted job posting: which catalogue skills it names, which well-known
// tools SkillBridge has no plan for, the closest role, and a few basic facts.
// Exposed as window.SkillBridgePosting. Plain text rules, no network and no DOM.
// Every result points at words in the posting so people can check it, and
// anything unclear comes back as null, not as a guess.
(() => {
  const maxChars = 60000;
  // Enough for any real posting; keeps a pasted log file from slowing the page.
  const maxMentions = 100;
  const nearby = 300;
  const asText = value => typeof value === 'string' ? value.slice(0, maxChars) : '';

  // \b treats an accented letter as a boundary, so words are bounded by hand with
  // Latin, Greek and Cyrillic letters. Chinese and Japanese are left out because
  // they put no space around a name. (\p{L} here made the first run take 0.4 s.)
  // The end also refuses "+" and "#", so "C" is not found in "C++" or "C#".
  const edge = '[\\w\\u00c0-\\u024f\\u0300-\\u052f]';
  const bounded = (source, flags) => new RegExp('(?<!' + edge + ')(?:' + source + ')(?!' + edge + '|\\+\\+|#)', flags);
  const word = source => bounded(source, 'gimu');
  const exact = source => bounded(source, 'gmu');

  // ---- Names that are also ordinary words -------------------------------------

  // A neighbour that shows a word is being listed or used as a technology.
  const listed = '(?<=^\\s{0,8}|[,/|(\\[:;&•*–+-]\\s?|(?<!\\p{L})(?:in|with|using|of|and|or|know|like|write|writing|modern|idiomatic|our|either|plus|as) )';
  const listGoesOn = '(?=\\s?(?:[,/|)\\];:.&+]|$|and |or |is |\\())';
  const startsSentence = name => '(?<=(?:^|[.!?:;])\\s{0,8}(?:[-*•] ?)?' + name + ')';

  const goPatterns = [
    word('golang'),
    exact('(?<=[,/|(\\[:;&•*–-]\\s?|(?<!\\p{L})(?:in|with|using|of|and|or|know|like|write|writing|modern|idiomatic|our|either) )(?<!Expo )Go(?! ?-|(?: (?:to[ -]market|live|beyond|above|the|further|ahead)))'),
    exact('(?<=^\\s{0,8})Go(?= ?(?:[,/|;.)&]|$|and |or |is ))'),
    exact('Go(?= (?:services?|microservices?|developers?|engineers?|backend|programming|code|codebases?|experience|skills|knowledge|expertise|\\d))'),
    exact('(?<=[,/] ?)go(?= ?[,/])'),
  ];
  const rPatterns = [
    // Not R&D, "R & D", "Acme(R)", initials or "Toys R Us".
    exact('(?<!\\p{L}\\()' + listed + '(?<!& ?)R(?! ?&|[’\'.]\\p{L}|-| and D(?!\\p{L}))' +
      '(?=\\s?(?:[,/|)\\];:.]|$|and |or |is |for |\\(|programming|language|scripts?|packages?|Shiny|Studio|Markdown))'),
    exact('R(?= (?:programming|language|scripts?|packages?|Shiny|Markdown))'),
    word('rstudio|tidyverse|ggplot2?'),
  ];
  const guarded = {
    go: goPatterns,
    golang: goPatterns,
    r: rPatterns,
    c: [exact('C(?=/C\\+\\+| programming| language)'), exact('(?<=[,/(] ?)C(?= ?[,/)])')],
    react: [
      word('react(?:\\.?js| js)|reactjs|react-js'),
      exact('React(?! ?-?Native)(?!' + startsSentence('React') + ' (?:to|quickly|swiftly|fast|promptly|calmly) )'),
      exact('(?<=^\\s{0,8}|[,/|(] ?)react(?= ?(?:[,/|)]|$))'),
    ],
    swift: [
      exact('(?<!Taylor )(?:' + listed + 'Swift(?! (?:response|resolution|action|communication|decision|delivery|Testing))|' +
        'Swift(?=' + listGoesOn.slice(3, -1) + '| (?:\\d|developers?|engineers?|code|programming|language|concurrency|packages?|skills|knowledge|experience|projects?)))'),
      exact('(?<=^\\s{0,8}|[,;:/|(] ?)swift(?= ?[,/|)])'),
    ],
    dart: [exact('Dart')],
    expo: [exact('Expo(?= ?(?:[,/)]|SDK|Router|EAS|Go))'), exact('(?<=React Native (?:with|and|or|using) )Expo')],
    spring: [
      word('spring[- ]?boot|spring[- ](?:framework|mvc|cloud|data|security|webflux|batch)|(?<=java[ /])spring'),
      exact('(?<=^\\s{0,8}|[,/|(&] ?|(?<!\\p{L})(?:with|and|or|using) )Spring(?= ?(?:[,/|);.&]|$|and |or ))'),
    ],
    spark: [
      word('apache spark|pyspark|spark (?:sql|streaming|jobs?|clusters?|pipelines?)'),
      exact('(?<=^\\s{0,8}|[,/|(&] ?|(?<!\\p{L})(?:with|and|or|using|in) )Spark(?= ?(?:[,/|);.&]|$|and |or ))'),
    ],
    airflow: [word('apache airflow'), exact('Airflow'), exact('(?<=[,/|(] ?)airflow(?= ?(?:[,/|)]|$))')],
    dbt: [exact('dbt'), exact('DBT(?! (?:therap|skills|group))')],
    playwright: [exact('Playwright'), exact('(?<=[,/|(] ?)playwright(?= ?(?:[,/|)]|$))')],
    helm: [word('helm charts?'), exact('(?<!the )Helm')],
    torch: [exact('(?<!the )torch(?= ?(?:[,/)]|$))')],
    js: [exact('(?<![.-])(?<!(?:Node|Vue|Next|Nuxt|Angular|Express|React|Nest|Three|Ember) )JS')],
    ts: [exact('TS(?= ?/ ?JS)|(?<=JS ?/ ?)TS')],
    ci: [exact('CI'), word('ci ?[/-] ?cd|cicd')],
    shell: [word('(?:shell|bash)[ -]?script(?:s|ing)?|(?:unix|linux|bash)[ /]*shell'), exact('(?<=[,/|(] ?)[Ss]hell(?= ?[,/|)])')],
    ios: [word('(?<!cisco )ios')],
    ml: [exact('(?:AI ?/ ?)?ML(?! ?Ops)')],
    aria: [exact('ARIA')],
    stride: [exact('STRIDE')],
    rest: [exact('REST(?! OF)')],
    test: [],
    tests: [],
    testing: [word('(?<!(?:a/b|user|usability|hypothesis|penetration|pen|statistical|swift|drug|security|xcode)[ -])testing')],
    security: [word('(?:application|app|web|api|product|software)[ -]security|security (?:testing|vulnerabilit\\w+|best practices)')],
    accessibility: [word('accessibility(?! (?:needs|accommodations?|adjustments|requirements or))')],
    architecture: [],
    mobile: [],
  };

  // ---- Extra names for catalogue skills ---------------------------------------

  // Used on top of the display name and aliases in career-data.js, whose aliases
  // are GitHub topics and so miss how postings spell things. Keys the catalogue
  // does not have yet are harmless here.
  const synonyms = {
    html: [word('x?html5?|semantic markup')],
    css: [word('css3?|scss|sass')],
    javascript: [word('javascript|ecmascript|es6\\+?|es20\\d\\d\\+?'), ...guarded.js],
    react: [word('jsx')],
    typescript: [...guarded.ts],
    node: [word('node[. -]?js'), exact('Node(?= ?(?:[,/|;)]|$|and |or |backend|developer|services?|v?\\d))')],
    python: [word('python(?: ?3(?:\\.\\d+)?)?')],
    sql: [word('(?:t-|pl/|pg)?sql(?:ite)?(?: server)?|postgres(?:ql)?|postgre sql|mysql|mariadb')],
    api: [
      word('restful|openapi|swagger|(?:rest|http|web) ?-?apis?|api[- ](?:design|development)|(?:design|build|develop|maintain|ship)(?:ing|s)?(?: [\\w-]+){0,2} apis?'),
      ...guarded.rest,
    ],
    docker: [word('docker(?:files?|[- ]compose)?|containeri[sz](?:e|ed|ing|ation)')],
    aws: [word('aws(?: lambda)?|amazon web services|cloudformation|cloudwatch'), exact('EC2|S3|ECS|RDS')],
    statistics: [word('statistical (?:analysis|methods?|model+ing|tests?|testing|inference)|a/b[- ]test(?:s|ing)?|hypothesis testing|regression analysis')],
    ml: [word('scikit[- ]?learn|sklearn|predictive model(?:s|l?ing)?|xgboost'), ...guarded.ml],
    kotlin: [word('kotlin|jetpack compose|android')],
    swift: [word('swiftui|uikit')],
    flutter: [...guarded.dart],
    shell: [...guarded.shell, word('bash|linux|unix|zsh')],
    ci: [...guarded.ci, word('continuous (?:integration|delivery|deployment)|github actions|gitlab ci|jenkins|circleci|(?:build|deployment|release) pipelines?')],
    kubernetes: [word('kubernetes|k8s|eks|gke|aks'), ...guarded.helm],
    terraform: [word('infrastructure[- ]as[- ]code|opentofu'), exact('IaC')],
    pytorch: [word('py-?torch|deep learning|torchvision|neural networks?')],
    mlflow: [word('mlflow|ml ?ops|weights (?:&|and) biases|wandb|model registry')],
    git: [word('git(?:hub|lab)?(?! ?(?:actions|ci))|bitbucket|version control')],
    testing: [
      word('(?:unit|integration|automated|regression|component|functional|contract)(?:(?: and | or | & | ?/ ?)[\\w-]+)?[ -]test(?:s|ing)?|' +
        'test automation|test-driven(?: development)?|tdd|jest|vitest|pytest|junit|testing library|mocha|(?:writ(?:e|ing|ten)|maintain(?:ing)?) (?:[\\w-]+ ){0,3}tests'),
      ...guarded.testing,
    ],
    accessibility: [word('a11y|wcag(?: ?2(?:\\.\\d)?)?|screen readers?|accessible (?:web|uis?|interfaces?|components?|products?|websites?)'), ...guarded.accessibility, ...guarded.aria],
    java: [word('java(?: ?(?:se|ee|\\d+\\+?))?(?! ?script)')],
    spring: [...guarded.spring],
    csharp: [
      new RegExp('(?<!' + edge + ')(?:C[#♯]|c-sharp|c sharp)(?!' + edge + '|#)', 'giu'),
      // The dot is part of the name, so a letter before it means a web address.
      new RegExp('(?<!' + edge + ')\\.NET(?: (?:Core|Framework|MAUI))?(?![\\p{L}\\p{M}_])', 'giu'),
      word('dotnet'),
    ],
    aspnet: [word('asp\\.?net(?: core| mvc)?|minimal apis?|entity framework(?: core)?|ef core')],
    go: goPatterns,
    airflow: [...guarded.airflow],
    dbt: [...guarded.dbt],
    spark: [...guarded.spark],
    e2e: [word('(?:end[- ]to[- ]end|e2e|browser)[ -]test(?:s|ing)?|cypress|selenium'), ...guarded.playwright],
    'web-security': [word('owasp|(?:web|application|app|api)[ -]security|appsec|xss|csrf|sql injection|secure coding|penetration testing|pen[ -]testing')],
    'threat-modelling': [word('threat[ -]model(?:s|l?ing)?|security (?:architecture|design) reviews?'), ...guarded.stride],
    'security-scanning': [word('sast|dast|codeql|semgrep|snyk|devsecops|(?:secret|dependency|vulnerability|security|code)[ -]scan(?:s|ning|ners?)|software composition analysis')],
    'swift-concurrency': [word('swift concurrency|swift async/?await')],
    'android-architecture': [word('android (?:app )?architecture(?: components?)?|mvvm|mvi|clean architecture')],
    'xcode-testing': [word('xctest|xcuitest|xcode (?:ui )?test(?:s|ing)?'), exact('Swift Testing')],
  };

  // How to name a skill above when the catalogue in use does not have it.
  const laterSkills = {
    git: 'Git', testing: 'Test automation', accessibility: 'Accessibility', java: 'Java', spring: 'Spring', csharp: 'C# / .NET', aspnet: 'ASP.NET Core',
    go: 'Go', airflow: 'Airflow', dbt: 'dbt', spark: 'Apache Spark', e2e: 'End-to-end testing', 'web-security': 'Web security',
    'threat-modelling': 'Threat modelling', 'security-scanning': 'Security scanning', 'android-architecture': 'Android architecture',
    'swift-concurrency': 'Swift concurrency', 'xcode-testing': 'Testing in Xcode',
  };

  // ---- Well-known tools outside the catalogue ---------------------------------

  // A string is matched as a whole word in any case; patterns are for names that
  // are also everyday words, or that are spelt in several ways.
  const others = [
    ['Redis'], ['Kafka', word('(?:apache )?kafka')], ['RabbitMQ'], ['GraphQL'], ['gRPC'], ['WebSockets', word('web ?sockets?')],
    ['Vue', exact('Vue(?:\\.?js| ?\\d)?(?! d[’\']| de )'), word('vue\\.?js')], ['Nuxt', word('nuxt(?:\\.?js)?')],
    ['Angular', exact('Angular(?:JS)?'), word('angular ?js')], ['Svelte', word('svelte(?:kit)?')], ['Next.js', word('next\\.?js')],
    ['Express', word('express\\.?js'), exact('(?<=(?:Node(?:\\.?js)?|[,/(]) ?/? ?)Express(?= ?(?:[,/);.]|$|and |or ))')],
    ['NestJS', word('nest\\.?js')], ['Redux'], ['Tailwind CSS', word('tailwind(?: ?css)?')], ['Bootstrap', exact('Bootstrap')],
    ['jQuery'], ['Webpack'], ['Vite', exact('Vite')], ['Three.js', word('three\\.?js')], ['WebAssembly', word('webassembly|wasm')],
    ['Storybook'], ['Figma'], ['Electron', exact('Electron')], ['Ionic', exact('Ionic')], ['Xamarin'],
    ['Django'], ['Flask', exact('Flask')], ['FastAPI'], ['Celery', exact('Celery')],
    ['Ruby on Rails', word('ruby on rails|(?<=ruby ?/ ?)rails|ror')], ['Ruby', exact('Ruby(?! on Rails)')], ['PHP'], ['Laravel'], ['Symfony'],
    ['WordPress'], ['Drupal'], ['Shopify'], ['Salesforce'], ['SAP', exact('SAP')],
    ['Rust', exact('Rust')], ['C++', new RegExp('(?<!' + edge + ')C\\+\\+(?:\\d\\d)?(?!' + edge + ')', 'giu')], ['C', ...guarded.c],
    ['Objective-C', word('objective-?c')], ['Scala', exact('Scala')], ['Elixir', exact('Elixir')], ['Erlang'], ['Haskell'], ['Clojure'],
    ['Perl', exact('Perl')], ['Lua', exact('Lua')], ['Solidity', exact('Solidity')], ['MATLAB'], ['R', ...rPatterns],
    ['Groovy', exact('Groovy')], ['PowerShell'], ['COBOL'],
    ['NoSQL'], ['MongoDB', word('mongo ?db|mongo')], ['DynamoDB'], ['Cassandra', exact('Cassandra')], ['Elasticsearch', word('elastic ?search|opensearch')],
    ['Neo4j'], ['Oracle Database', word('oracle (?:db|database)')], ['Supabase'], ['Firebase'],
    ['Snowflake', exact('Snowflake')], ['BigQuery', word('big ?query')], ['Redshift'], ['Databricks'], ['Hadoop'], ['Flink'],
    ['Tableau', exact('Tableau')], ['Power BI', word('power ?bi')], ['Looker', exact('Looker')], ['Excel', exact('Excel(?! (?:in|at|as) )')],
    ['SAS', exact('(?<=[,/(] ?|or |and )SAS(?= ?(?:[,/);.]|$|and |or ))')], ['SPSS'],
    ['NumPy'], ['TensorFlow'], ['Keras'], ['Hugging Face', word('hugging ?face')], ['LangChain'],
    ['LLMs', word('llms?|large language models?')], ['Computer vision', word('computer vision|opencv')], ['NLP', exact('NLP'), word('natural language processing')],
    ['Azure', word('(?:microsoft )?azure(?: devops)?')], ['Google Cloud', word('google cloud(?: platform)?'), exact('GCP')],
    ['Cloudflare'], ['Vercel'], ['Heroku'], ['Ansible'], ['Puppet', exact('Puppet')], ['Pulumi'], ['Argo CD', word('argo ?cd')], ['Istio'],
    ['HashiCorp Vault', word('hashicorp vault')], ['Prometheus'], ['Grafana'], ['Datadog'], ['Splunk'], ['New Relic'], ['OpenTelemetry'], ['Nginx'],
    ['Appium'], ['Postman', exact('Postman')],
    ['Unity', exact('Unity(?= ?(?:3D|engine|[,/)]|and C#))')], ['Unreal Engine', word('unreal(?: engine)?(?= ?(?:\\d|[,/);.]|engine|$))')],
    ['Hibernate', exact('Hibernate')], ['Jira'],
  ].map(([name, ...patterns]) => [name, patterns.length ? patterns : [word(escape(name))]]);

  function escape(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // ---- Finding names ----------------------------------------------------------

  // Web and mail addresses name companies, not skills. Blanking them keeps every
  // other position in the text unchanged.
  const addresses = /https?:\/\/\S+|\bwww\.\S+|(?<!\S)[^\s@]{1,64}@[^\s@]{1,190}|(?<![\p{L}\p{N}.-])(?:[a-z\d-]{1,63}\.){1,5}(?:com|org|io|co|dev|ai|eu|uk|de|fr|app|jobs)(?![\p{L}\p{N}])(?:\/\S*)?/gu;
  const withoutAddresses = text => text.replace(addresses, match => ' '.repeat(match.length));

  // "ci-cd" is written "CI/CD", "CI-CD" or "CI CD", "react-native" with or
  // without the hyphen.
  function phrase(term) {
    return word(term.split(/[\s-]+/u).filter(Boolean).map(escape).join('(?:[ \\t\\u00a0]?[-‐‑–/][ \\t\\u00a0]?|[ \\t\\u00a0]|)'));
  }

  const compiled = new WeakMap();
  function patternsFor(careerSkills) {
    if (compiled.has(careerSkills)) return compiled.get(careerSkills);
    const list = Object.entries(careerSkills).map(([key, entry]) => {
      const name = String(entry[0]);
      const terms = [name.replace(/\([^)]*\)/gu, ' ').trim(), ...(Array.isArray(entry[1]) ? entry[1] : [])]
        .map(term => String(term).trim().toLowerCase()).filter(Boolean);
      const patterns = [...new Set(terms)].flatMap(term => Object.hasOwn(guarded, term) ? guarded[term] : [phrase(term)]);
      return { key, name, patterns: [...patterns, ...(Object.hasOwn(synonyms, key) ? synonyms[key] : [])] };
    });
    compiled.set(careerSkills, list);
    return list;
  }

  // Every place one entry is named, longest first where two patterns overlap.
  function rangesOf(text, patterns) {
    const found = patterns.flatMap(pattern => Array.from(text.matchAll(pattern), match =>
      ({ start: match.index, end: match.index + match[0].length }))).filter(range => range.end > range.start);
    found.sort((a, b) => a.start - b.start || b.end - a.end);
    const kept = [];
    for (const range of found) {
      const last = kept[kept.length - 1];
      if (!last || range.start >= last.end) kept.push(range);
      else if (range.end - range.start > last.end - last.start) kept[kept.length - 1] = range;
    }
    return kept.slice(0, maxMentions);
  }

  const inside = (range, other) => other.start <= range.start && other.end >= range.end &&
    other.end - other.start > range.end - range.start;

  function summary(entry, ranges, text, needAt) {
    const needs = ranges.map(range => needAt(range));
    const [first] = ranges;
    return {
      ...entry,
      count: ranges.length,
      first: { ...first, text: text.slice(first.start, first.end) },
      // One firm "required" settles it, whatever is said elsewhere.
      required: needs.includes(true) ? true : needs.includes(false) ? false : null,
    };
  }

  const byPosition = (a, b) => a.first.start - b.first.start;

  function skillsIn(value, careerSkills) {
    const text = asText(value);
    if (!text.trim() || !careerSkills || typeof careerSkills !== 'object') return [];
    const searched = withoutAddresses(text);
    const hits = patternsFor(careerSkills).map(({ key, name, patterns }) => ({ key, name, ranges: rangesOf(searched, patterns) }));
    const all = hits.flatMap(hit => hit.ranges.map(range => ({ ...range, key: hit.key })));
    const needAt = needReader(text);
    return hits.map(({ key, name, ranges }) => {
      // "React Native" is not also React, and "GitHub Actions" is not also Git.
      const own = ranges.filter(range => !all.some(other => other.key !== key && inside(range, other)));
      return own.length ? summary({ key, name }, own, text, needAt) : null;
    }).filter(Boolean).sort(byPosition);
  }

  // careerSkills is optional. With it, a name the catalogue already covers is left
  // out, and a skill known to this file but missing from the catalogue is added.
  function otherTerms(value, careerSkills) {
    const text = asText(value);
    if (!text.trim()) return [];
    const searched = withoutAddresses(text);
    const needAt = needReader(text);
    const catalogue = careerSkills && typeof careerSkills === 'object' ? careerSkills : null;
    const missing = catalogue ? Object.entries(laterSkills).filter(([key]) => !Object.hasOwn(catalogue, key))
      .map(([key, name]) => [name, synonyms[key]]) : [];
    const taken = catalogue ? patternsFor(catalogue).flatMap(({ patterns }) => rangesOf(searched, patterns)) : [];
    return [...others, ...missing].map(([name, patterns]) => {
      const ranges = rangesOf(searched, patterns).filter(range =>
        !taken.some(other => other.start <= range.start && other.end >= range.end));
      return ranges.length ? summary({ name }, ranges, text, needAt) : null;
    }).filter(Boolean).sort(byPosition);
  }

  // ---- Required or nice to have -----------------------------------------------

  const bulletMark = /^\s*(?:[-*•▪◦‣·–—✓✔✅➤►]|\d+[.)])\s*/u;
  const apostrophe = '[’\']?';
  const full = source => new RegExp('^(?:' + source + ')$', 'iu');
  const headings = [
    [false, '(?:nice|good|great)[- ]to[- ]haves?|bonus(?: points| skills| if you have| points if| points for)?|(?:preferred|desired|desirable|additional|optional|bonus)' +
      '(?: (?:skills?|experience|qualifications|requirements|criteria|knowledge)(?: (?:and|&) (?:skills?|experience|qualifications))?)?|pluses|a plus|extra credit|brownie points|' +
      'it' + apostrophe + 's a (?:plus|bonus) if(?: you(?: have)?)?|(?:it )?would be (?:nice|great)(?: if)?|' +
      'wünschenswert|von vorteil|(?:serait|ce serait) un plus|les plus|(?:conocimientos )?deseables?|se valorará|valorable'],
    [true, '(?:(?:job|role|key|core|basic|minimum|technical|general|position|essential|required|mandatory|our|your|the) )*(?:requirements?|qualifications)(?: (?:and|&) (?:skills?|experience))?|' +
      '(?:required|essential|must[- ]have|mandatory)(?: (?:skills?|experience|criteria|knowledge)(?: (?:and|&) (?:skills?|experience|qualifications))?)?|must[- ]haves?|' +
      'what (?:you' + apostrophe + '(?:ll| will)? ?(?:need|bring|have)|you should (?:have|bring)|we' + apostrophe + '(?:re| are) looking for|we (?:need|expect|look for))(?: (?:from|in) you)?|' +
      'who (?:you are|we' + apostrophe + '(?:re| are) looking for)|about you|your (?:profile|background|experience)|you (?:have|bring)|you' + apostrophe + ' ?(?:ll| will) (?:need|have|bring)|' +
      '(?:deine?|ihre?|unsere)? ?(?:anforderungen|voraussetzungen|qualifikation(?:en)?)|(?:dein|ihr) profil|profil recherché|compétences requises|(?:tu|su)? ?perfil|requisitos'],
    [null, 'about(?: .{1,40})?|(?:key |main |your )?responsibilities|what you' + apostrophe + ' ?(?:ll |will )?(?:do|be doing|work on)|the (?:role|job|team|company|opportunity|stack)|' +
      '(?:our |the |your )?(?:benefits|perks)(?: .{1,20})?|(?:what )?we offer|(?:our |the )?tech(?:nology|nical)?(?: stack)?|(?:our )?stack|skills?(?: (?:and|&) experience)?|how to apply|' +
      '(?:hiring|interview|application) process|location|salary|compensation|pay|overview|job description|(?:our )?mission|company|employment type|job type|' +
      '(?:deine |ihre )?aufgaben|(?:wir|was wir) bieten|(?:vos |tes )?missions|(?:nous|ce que nous) offrons|funciones|beneficios|ofrecemos'],
  ].map(([need, source]) => [need, full(source)]);
  const markedOptional = /nice[- ]to[- ]have|good to have|bonus|preferred|desirable|desired|\bplus\b|optional|wünschenswert|souhait|deseable/iu;
  const markedRequired = /requirement|required|must[- ]have|qualification|essential|mandatory|you['’]?ll need|you need|looking for|anforderung|requis|requisito/iu;

  // true, false or null for a heading; undefined when the words are not one.
  function headingNeed(words, marked) {
    const bare = words.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/\s*\((?!.*\().*$/u, '').replace(/\s+/gu, ' ');
    if (!bare || bare.length > 70 || bare.split(' ').length > 9) return undefined;
    const known = headings.find(([, pattern]) => pattern.test(bare));
    if (known) return known[0];
    if (!marked) return undefined;
    return markedOptional.test(words) ? markedRequired.test(words) ? null : false : markedRequired.test(words) ? true : null;
  }

  function sectionsOf(text) {
    const lines = [];
    let section = null;
    let lineOnly = false;
    let bulleted = false;
    let afterBlank = false;
    let start = 0;
    for (const line of text.split('\n')) {
      const entry = { start, end: start + line.length, need: section };
      start += line.length + 1;
      if (!line.trim()) {
        // "Must have: React" covers its own lines, not the next paragraph.
        if (lineOnly) section = null;
        lineOnly = false;
        afterBlank = true;
        continue;
      }
      const isBullet = bulletMark.test(line);
      const label = /^([^:：]{2,40})[:：]\s*\S/u.exec(line.replace(bulletMark, '').replace(/^[\s*#_]+/u, ''));
      const shouting = /\p{Lu}{3}/u.test(line) && line === line.toUpperCase();
      const marked = /^\s*(?:#{1,6}\s|\*\*.+\*\*:?\s*$)|[:：]\s*\**\s*$/u.test(line) || shouting && !/[,;]/u.test(line);
      const heading = isBullet && !marked || label ? undefined : headingNeed(line.replace(bulletMark, ''), marked);
      if (heading !== undefined) {
        section = heading;
        lineOnly = false;
        bulleted = false;
      } else if (label) {
        const labelled = headingNeed(label[1], false);
        if (labelled !== undefined && isBullet) {
          lines.push({ ...entry, need: labelled });
          afterBlank = false;
          bulleted = true;
          continue;
        }
        if (labelled !== undefined) {
          section = labelled;
          lineOnly = true;
        }
      } else if (bulleted && !isBullet && afterBlank && !/^\s/u.test(line)) {
        // A plain paragraph after a list has left that list's section.
        section = null;
      }
      bulleted = bulleted && heading === undefined || isBullet;
      afterBlank = false;
      lines.push({ ...entry, need: section });
    }
    return lines;
  }

  // Wording close to a skill. "after" words describe what comes before them
  // ("Docker is a plus"), "before" words what follows ("must have Docker"), and
  // "either" depends on where the word stands.
  const cues = [
    ['before', false, 'bonus(?: points)?(?: for| if|:)|(?:plus|extra) points (?:for|if)|(?:plus|bonus) if|ideally|preferably|idealerweise|idéalement|idealmente'],
    ['after', false, '(?:not|isn[’\']t|aren[’\']t) (?:strictly |absolutely )?(?:required|essential|necessary|mandatory|a must)|(?:an? )(?:[\\w-]+ )?(?:plus|bonus|advantage|asset)|' +
      'advantageous|beneficial|would be (?:nice|great|ideal|helpful)|von vorteil|un (?:plus|atout)|appréciée?s?|valorable'],
    ['either', false, '(?:nice|good|great)[- ]to[- ]haves?|preferred|desirable|desired|optional|wünschenswert|souhaitée?s?|deseables?'],
    ['before', true, 'must(?:[- ]haves?)?|you(?:[’\']ll| will)? need|we require|requires?|requiring|minimum of'],
    ['after', true, '(?:is |are )?(?:a must|non-negotiable|necessary)|erforderlich|vorausgesetzt|requise?s?|exigée?s?|obligatoires?|indispensables?|obligatorio'],
    ['either', true, '(?<!(?:as|when|if|where) )required|essential|mandatory|zwingend|imprescindibles?|requeridos?'],
  ].map(([side, need, source]) => ({ side, need, pattern: word(source) }));

  function sideOf(sentence, start, end) {
    if (/(?:\(|\b(?:is|are|be|as)(?: \w+ly)?) ?$/u.test(sentence.slice(0, start))) return 'after';
    return /^\s*(?:$|[,.;)\]]|(?:but|and|or|for|in|as|by|to)\b)/u.test(sentence.slice(end)) ? 'after' : 'before';
  }

  function cuesIn(sentence) {
    const found = [];
    for (const { side, need, pattern } of cues) {
      for (const match of sentence.matchAll(pattern)) {
        const cue = { start: match.index, end: match.index + match[0].length, need };
        // Earlier rows win, so "not required" is not read as "required".
        if (found.some(other => cue.start < other.end && cue.end > other.start)) continue;
        found.push({ ...cue, side: side === 'either' ? sideOf(sentence, cue.start, cue.end) : side });
      }
    }
    return found.sort((a, b) => a.start - b.start);
  }

  const sentenceEnd = /(?<!\b(?:e\.g|i\.e|etc|incl|vs|approx|z\.B|bzw|u\.a|p\. ex))[.!?;](?=\s|$)/gu;

  function wordingNeed(whole, startInWhole, endInWhole) {
    const skipped = Math.max(0, startInWhole - nearby);
    const line = whole.slice(skipped, endInWhole + nearby);
    const start = startInWhole - skipped;
    const end = endInWhole - skipped;
    let from = 0;
    let to = line.length;
    for (const match of line.matchAll(sentenceEnd)) {
      if (match.index < start) from = match.index + 1;
      else if (match.index >= end) {
        to = match.index;
        break;
      }
    }
    const sentence = line.slice(from, to);
    const at = start - from;
    const until = end - from;
    const found = cuesIn(sentence);
    const next = found.find(cue => cue.start >= until);
    const after = next?.side === 'after' ? next : undefined;
    const before = found.findLast(cue => cue.end <= at && cue.side === 'before');
    if (after?.need && /(?<!\p{L})(?:no|without)(?!\p{L})[^,;]*$/iu.test(sentence.slice(0, at))) return false;
    if (after && before) {
      // "Must have React and SQL, Docker is a plus": the comma ends its reach.
      const between = sentence.slice(until, after.start).replace(/,\s*$/u, '');
      return /[,;]|\b(?:but|while)\b/u.test(between) ? before.need : after.need;
    }
    return (after ?? before)?.need;
  }

  function needReader(text) {
    const lines = sectionsOf(text);
    return ({ start, end }) => {
      const line = lines.find(item => start >= item.start && start <= item.end);
      if (!line) return null;
      return wordingNeed(text.slice(line.start, line.end), start - line.start, Math.min(end, line.end) - line.start) ?? line.need;
    };
  }

  // ---- Closest role -------------------------------------------------------------

  // Ranked by overlap in both directions (the Dice coefficient), so a role is not
  // favoured for listing few skills or many. Roles with nothing in common are out.
  function suggestRole(foundKeys, careerRoles) {
    if (!careerRoles || typeof careerRoles !== 'object') return [];
    const found = new Set(Array.isArray(foundKeys) ? foundKeys : []);
    return Object.entries(careerRoles).map(([role, { title, skills }]) => {
      const matched = skills.filter(key => found.has(key));
      const missing = skills.filter(key => !found.has(key));
      return { role, title, matched, missing, overlap: 2 * matched.length / (skills.length + found.size || 1) };
    }).filter(item => item.matched.length).sort((a, b) => b.overlap - a.overlap || b.matched.length - a.matched.length);
  }

  // ---- Basic facts ----------------------------------------------------------------

  const guess = (value, confidence) => {
    const clean = value.replace(/\s+/gu, ' ').replace(/^[\s*_|·•,–—-]+|[\s*_|·•,;–—-]+$/gu, '');
    return clean && clean.length <= 100 ? { value: clean, confidence } : null;
  };
  const roleNoun = word('engineer|developer|programmer|architect|scientist|analyst|administrator|designer|tester|consultant|specialist|technician|manager|lead|intern|sre|' +
    '\\p{L}*entwickler(?:in)?|\\p{L}*ingenieur(?:in)?|développeu(?:r|se)|ingénieure?|desarrollador(?:a)?|ingenier[oa]');
  const isRole = text => text.search(roleNoun) >= 0;
  const extras = /\s*[([](?=[^)\]]*(?:remote|hybrid|on-?site|full|part|contract|perm|m\/|f\/|w\/|h\/|all genders|gn\b))[^)\]]*[)\]]/giu;
  const notTitle = /^(?:we|you|our|as|are|join|about|the|your|i|at|this|if|work|report|reporting|collaborate|lead (?:a|the)|manage|build|a|an|who|what|how|help)\b/iu;
  const separators = /\s+[|·•–—-]\s+|\s*\|\s*/u;
  const properName = '\\p{Lu}[\\p{L}\\p{N}&’\'.-]*(?: (?:(?:of|the|and|&|de|du) )?\\p{Lu}[\\p{L}\\p{N}&’\'.-]*){0,3}';
  const placeName = '\\p{Lu}[\\p{L}’\'-]+(?:[ -](?:(?:am|an der|de|upon|sur) )?\\p{Lu}[\\p{L}’\'-]+){0,3}(?:, ?\\p{Lu}[\\p{L}’\'-]+(?: \\p{Lu}[\\p{L}’\'-]+){0,2})?';

  function labelled(text, names) {
    // The value may sit on the line below its label.
    const match = new RegExp('^[ \\t*_#•-]{0,12}(?:' + names + ')[ \\t*_]{0,6}[:：][ \\t*_]{0,6}\\n?[ \\t*_]{0,6}(\\S.*)$', 'imu').exec(text);
    const value = match ? match[1].replace(/[\s*_]+$/u, '') : '';
    return value.length > 200 || /^[^:]{2,30}:\s/u.test(value) ? '' : value;
  }

  function topLines(text) {
    return text.split('\n').map(line => line.replace(/^[\s#*_>]+|[\s*_]+$/gu, '')).filter(Boolean).slice(0, 6);
  }

  function titleLine(top) {
    return top.find(line => line.length <= 100 && line.split(/\s+/u).length <= 14 && !/[.?!:]$/u.test(line) &&
      !bulletMark.test(line) && !/^[^:]{2,30}:\s/u.test(line) && !notTitle.test(line) && isRole(line));
  }

  function titleOf(text, top) {
    const label = labelled(text, '(?:job |position |role )?title|position|role|stellenbezeichnung|poste|puesto');
    if (label && isRole(label)) return guess(label.replace(extras, ''), 'high');
    const line = titleLine(top);
    if (line) {
      const part = line.split(separators).find(isRole) ?? line;
      return guess(part.replace(extras, '').replace(new RegExp('\\s+(?:at|@)\\s+' + properName + '.*$', 'u'), ''), 'high');
    }
    const sentence = /\b(?:looking for|hiring|seeking|searching for|recruiting)\s+(?:an?|our (?:next|first)|another)\s+([^.,;:\n]{3,80})/iu.exec(text);
    if (!sentence) return null;
    const words = sentence[1].split(/\s+(?:to|who|with|that|for|in|at|based|on)\b/u)[0];
    return isRole(words) ? guess(words, 'low') : null;
  }

  function companyOf(text, top) {
    const label = labelled(text, 'company(?: name)?|employer|organi[sz]ation|unternehmen|entreprise|empresa');
    if (label) return guess(label.split(separators)[0], 'high');
    const line = titleLine(top);
    const named = line && new RegExp('\\s(?:at|@)\\s+(' + properName + ')', 'u').exec(line);
    if (named) return guess(named[1].replace(/\.$/u, ''), 'high');
    const notCompany = /^(?:we|you|our|the|this|your|it|if|us|role|team|job|about|who|what|all|each|working|life|least|first|full)\b/iu;
    const patterns = [
      '(?:^|[.!?]\\s+)(' + properName + ') is (?:hiring|looking for|seeking|searching for|recruiting|an? )',
      '(?:^|[.!?]\\s+)At (' + properName + '),? (?:we|you|our)\\b',
      '^[ \\t#*_]{0,8}About (' + properName + ')[ \\t*_:]{0,8}$',
      '(?:^|[.!?]\\s+)Join (' + properName + ')(?= (?:as|and|to|in)\\b|[.,]|$)',
    ];
    const legalName = top.flatMap(item => item.split(separators))
      .filter(part => /^\p{Lu}.{1,60}\s(?:GmbH|AG|Ltd\.?|Limited|Inc\.?|LLC|PLC|plc|S\.?A\.?|B\.?V\.?|AB|Oy)$/u.test(part));
    const inHeader = (headerPlace(top)?.others ?? []).filter(part => new RegExp('^' + properName + '$', 'u').test(part) &&
      part.search(workplaceWords) < 0 && !employmentTypes.some(([, pattern]) => pattern.test(part)));
    const names = [...legalName, ...inHeader, ...patterns.flatMap(source => Array.from(text.matchAll(new RegExp(source, 'gmu')), match => match[1].replace(/[.’']+$/u, '')))]
      .filter(name => !notCompany.test(name) && !isRole(name));
    const distinct = new Set(names.map(name => name.toLowerCase()));
    // Two different names means one of them is wrong, and there is no telling which.
    return distinct.size === 1 ? guess(names[0], names.length > 1 ? 'high' : 'low') : null;
  }

  const workplaceWords = /\b(?:fully |100% )?(?:remote(?:[- ]first)?|hybrid|on[- ]?site|in[- ]office)\b/giu;

  // "Harrow & Pike · Leeds, United Kingdom (Hybrid)" near the top of a posting.
  function headerPlace(top) {
    for (const line of top.slice(0, 4)) {
      if (line.length > 120 || /[.?!]$/u.test(line)) continue;
      const parts = line.split(separators).map(part => part.replace(extras, '').trim()).filter(Boolean);
      const place = parts.find(part => /, /u.test(part) && !isRole(part) && new RegExp('^' + placeName + '$', 'u').test(part));
      if (place) return { place, others: parts.filter(part => part !== place) };
    }
    return null;
  }

  function locationOf(text, top) {
    const label = labelled(text, '(?:job |office |work )?locations?|based in|standort|arbeitsort|lieu|localisation|ubicación');
    if (label) {
      const place = label.replace(/\(([^)]*)\)/gu, (whole, inner) => inner.search(workplaceWords) >= 0 ? '' : whole)
        .replace(workplaceWords, '').replace(/^\s*(?:or|in|within)\s+|\s+(?:or|and)\s*$/giu, '');
      const clean = guess(place, 'high');
      return clean && /\p{L}{2}/u.test(clean.value) ? clean : null;
    }
    const header = headerPlace(top);
    if (header) return guess(header.place, 'low');
    const places = Array.from(text.matchAll(new RegExp('\\b(?:[Bb]ased in|[Ll]ocated in|[Oo]ffices? in|[Oo]n-?site in|[Hh]ybrid in|[Rr]emote in) (?:our )?(' + placeName + ')', 'gu')), match => match[1]);
    return new Set(places).size === 1 ? guess(places[0], 'low') : null;
  }

  function workplaceOf(text, top) {
    const plain = text.replace(/\bremote (?:teams?|procedure|debugging|sensing|desktops?|servers?|access|control|monitoring|config\w*|cach\w+|repositor\w+|state)/giu, ' ')
      .replace(/\bhybrid (?:cloud|apps?|mobile|infrastructure|environments?|architectures?|search|cars?|vehicles?)/giu, ' ')
      .replace(/\b(?:on-?site|in-?person) (?:gym|parking|nursery|creche|canteen|interviews?|visits?|catering|childcare)/giu, ' ');
    if (/\b(?:remote or hybrid|hybrid or remote)\b/iu.test(plain)) return { value: 'Remote or hybrid', confidence: 'high' };
    const refused = /\b(?:no|not|isn[’']t|cannot be|can[’']t be)\b[^.;\n]{0,25}\bremote\b|\bremote\b[^.;\n]{0,30}\b(?:not (?:possible|available|offered|an option)|isn[’']t)/iu;
    const noRemote = refused.test(plain);
    const fully = /\b(?:fully|100%|completely|entirely) remote\b|\bremote[- ](?:first|only)\b/iu.test(plain);
    const remote = !noRemote && /\bremote(?:ly)?\b/iu.test(plain);
    const hybrid = /\bhybrid\b/iu.test(plain);
    const onSite = /\b(?:on[- ]?site|in[- ]office|in[- ]person)\b/iu.test(plain);
    const header = top.join('\n') + '\n' + labelled(text, '(?:job |office |work )?locations?|workplace(?: type)?|work(?:ing)? (?:model|arrangement|pattern)');
    const confidence = pattern => pattern.test(header) ? 'high' : 'low';
    if (hybrid) return fully && !noRemote ? null : { value: 'Hybrid', confidence: confidence(/\bhybrid\b/iu) };
    if (remote && onSite) return null;
    if (remote) return { value: 'Remote', confidence: fully ? 'high' : confidence(/\bremote\b/iu) };
    if (onSite) return { value: 'On-site', confidence: noRemote ? 'high' : confidence(/\b(?:on[- ]?site|in[- ]office)\b/iu) };
    return noRemote ? { value: 'On-site', confidence: 'low' } : null;
  }

  const employmentTypes = [
    ['Full-time', /\bfull[- ]time\b|\bvollzeit\b|\btemps plein\b|\bjornada completa\b/iu],
    ['Part-time', /\bpart[- ]time\b|\bteilzeit\b|\btemps partiel\b/iu],
    ['Permanent', /\bpermanent (?:role|position|contract|job|employment)\b|(?:^|[,|·(/:]\s*)permanent\b|\bunbefristet\w*|(?<!\p{L})CDI(?!\p{L})/imu],
    ['Contract', /\bcontract (?:role|position|basis|job|to hire)\b|\b(?:fixed[- ]term|\d+[- ]month) contract\b|\bcontractor\b|(?:^|[,|·(/:]\s*)contract\s*(?:$|[,|·)/])|(?<!\p{L})CDD(?!\p{L})/imu],
    ['Freelance', /\bfreelancer?\b/iu],
    ['Internship', /\binternship\b|\bintern\s*(?:$|[,|·)(])/imu],
    ['Apprenticeship', /\bapprentice(?:ship)?\b/iu],
    ['Temporary', /\btemporary (?:role|position|contract|job)\b/iu],
  ];

  function employmentOf(text, top) {
    const typesIn = value => employmentTypes.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
    const label = labelled(text, '(?:employment|job|contract|work) type|employment|type|beschäftigungsart|anstellungsart|type de contrat|contrat');
    const sure = typesIn(label).length ? typesIn(label) : typesIn(top.join('\n'));
    if (sure.length) return { value: sure.join(', '), confidence: 'high' };
    const mentioned = typesIn(text);
    return mentioned.length && mentioned.length <= 2 ? { value: mentioned.join(', '), confidence: 'low' } : null;
  }

  function experienceOf(text) {
    const number = '(?:\\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)';
    const pattern = new RegExp('(?<![\\d.,$£€-])(' + number + '(?:\\+| ?(?:-|–|to) ?' + number + '\\+?)?)(?: or more)?[ -]?(?:\\+ ?)?(?:years?|yrs?)(?!\\p{L}|-old| old| ago)[’\']?([^.;\\n]{0,60})', 'giu');
    const found = [];
    for (const match of text.matchAll(pattern)) {
      const before = text.slice(Math.max(0, match.index - 40), match.index);
      const about = /^\s*(?:of |in |with |as |working|building|developing|writing|professional|commercial|hands|relevant|industry|experience|\(|[\p{L} -]{0,30}experience)/iu;
      // A company's age, a degree or a contract's length is not experience.
      const elsewhere = /(?:over|past|last|for|founded|celebrating|every|after|first|next)(?: the)?(?: past| last| next)?\s*$/iu.test(before) ||
        /^\s*(?:in business|of (?:growth|history|innovation|service)|degree|contract|warranty|of runway|funding)/iu.test(match[2]);
      // "5+ years React" at the start of a line needs no other clue.
      const asked = /(?:^|\n)[\s\-*•]*$|\b(?:at least|minimum(?: of)?)\s*$|experience[^.;\n]{0,25}$/iu.test(before);
      if (elsewhere || !asked && !about.test(match[2])) continue;
      const plus = /\+/u.test(match[0].slice(0, match[0].length - match[2].length)) || /or more/iu.test(match[0]);
      const amount = match[1].replace(/\+/u, '').replace(/\s*(?:-|–|to)\s*/u, ' to ');
      found.push(amount + (plus ? '+' : '') + (amount === '1' && !plus ? ' year' : ' years'));
    }
    if (!found.length) return null;
    return { value: found[0], confidence: new Set(found).size === 1 ? 'high' : 'low' };
  }

  function salaryOf(text) {
    const currency = '(?:US\\$|C\\$|A\\$|[$£€₹]|(?:USD|GBP|EUR|INR|CAD|AUD|CHF) ?|Rs\\.? ?)';
    const amount = '\\d{1,3}(?:[,. ]\\d{2,3})*(?:\\.\\d{1,2})?(?: ?[kK](?!\\p{L}))?';
    const per = '(?: ?(?:€|£|EUR|GBP|USD|INR|LPA|lakhs?(?: per annum)?|CTC))?(?: ?(?:(?:per|a|an|/|p\\.) ?(?:year|annum|month|week|day|hour|yr|hr|a\\.?)|pro (?:Jahr|Monat|Stunde)|par (?:an|mois)|al año)(?!\\p{L}))?';
    const range = new RegExp('(?<![\\p{L}\\p{N}])(?:(?:[Uu]p to|[Ff]rom) )?(?:' + currency + amount + '|' + amount + '(?= ?(?:-|–|to|bis|€|£|LPA|EUR|lakh)))(?: ?(?:€|£))?(?: ?(?:-|–|—|to|bis|and) ?' + currency + '?' + amount + ')?' + per, 'gu');
    const label = /\b(?:salary|compensation|pay|base|ote|ctc|gehalt|salaire|salario|rate)\b/iu;
    // Funding, revenue and allowances are money too, but not what the job pays.
    const notPay = /^\s?(?:m|bn|b|million|billion)(?!\p{L})|^[^.\n]{0,40}\b(?:budget|allowance|stipend|arr|revenue|funding|series|raised|bonus|equipment|in assets|valuation|voucher)\b/iu;
    const notPayBefore = /\b(?:raised|funding|revenue|worth|budget|allowance|stipend|series \w|valued at|bonus)\b[^.\n]{0,25}$/iu;
    const found = [];
    for (const match of text.matchAll(range)) {
      const value = match[0].trim();
      const before = text.slice(text.lastIndexOf('\n', match.index - 1) + 1, match.index);
      const after = text.slice(match.index + match[0].length, match.index + match[0].length + 60);
      const money = /[$£€₹]|USD|GBP|EUR|INR|CAD|AUD|CHF|Rs|LPA|lakh/u.test(value);
      if (!money || notPay.test(after) || notPayBefore.test(before)) continue;
      const isRange = /\d[^\d]*(?:-|–|—|to|bis|and) ?\D{0,4}\d/u.test(value);
      const perPeriod = /(?:per|\/|a|p\.) ?(?:year|annum|month|week|day|hour|yr|hr|a)\.?$|pro jahr|pro monat|par an|al año|LPA|lakh/iu.test(value);
      const near = label.test(before.slice(-60));
      if (near || isRange || perPeriod) found.push({ value, sure: near || isRange && perPeriod || isRange && /[kK]|\d{2}[,. ]\d{3}/u.test(value) });
    }
    if (!found.length) return null;
    const best = found.find(item => item.sure) ?? found[0];
    return guess(best.value, best.sure && new Set(found.filter(item => item.sure).map(item => item.value)).size === 1 ? 'high' : 'low');
  }

  function details(value) {
    const text = asText(value).replace(/\r/gu, '');
    const top = topLines(text);
    return {
      title: titleOf(text, top),
      company: companyOf(text, top),
      location: locationOf(text, top),
      workplace: workplaceOf(text, top),
      employmentType: employmentOf(text, top),
      experience: experienceOf(text),
      salary: salaryOf(text),
    };
  }

  window.SkillBridgePosting = Object.freeze({ skillsIn, otherTerms, suggestRole, details });
})();
