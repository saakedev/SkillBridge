'use strict';
// Node-only tests of the job posting reader. The postings and companies below
// are invented.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const app = path.resolve(__dirname, '..');
const read = name => readFileSync(path.join(app, name), 'utf8');
function load() {
  const window = {};
  const context = vm.createContext({ window, URL, URLSearchParams });
  vm.runInContext(read('posting-match.js') + read('interview-bank.js').replace("'use strict';", ''), context);
  vm.runInContext(read('career-data.js') + ';this.skills = careerSkills; this.roles = careerRoles;', context);
  return { posting: window.SkillBridgePosting, bank: window.SkillBridgeBank, skills: context.skills, roles: context.roles };
}
const { posting, bank, skills, roles } = load();
const plain = value => JSON.parse(JSON.stringify(value));

// Skills the catalogue may gain, in its own format, so their rules are tested
// whether or not they are there yet.
const catalogue = {
  git: ['Git', ['git']], testing: ['Test automation', ['testing', 'jest']], accessibility: ['Accessibility', ['accessibility', 'a11y']],
  java: ['Java', ['java']], spring: ['Spring Boot', ['spring', 'spring-boot']], csharp: ['C#', ['c#', 'csharp', 'dotnet']], aspnet: ['ASP.NET Core', ['aspnetcore']],
  go: ['Go', ['go', 'golang']], airflow: ['Airflow', ['airflow']], dbt: ['dbt', ['dbt']], spark: ['Apache Spark', ['spark', 'pyspark']],
  e2e: ['End-to-end testing', ['playwright', 'e2e']], 'web-security': ['Web security', ['owasp', 'security']],
  'threat-modelling': ['Threat modelling', ['threat-modeling']], 'android-architecture': ['Android architecture', ['mvvm']],
  'xcode-testing': ['Testing in Xcode', ['xctest']], 'swift-concurrency': ['Swift concurrency', ['swift-concurrency']],
  'security-scanning': ['Security scanning', ['sast', 'codeql']], r: ['R', ['r']], cpp: ['C++', ['c++', 'cpp']],
  ...skills,
};
const keys = (text, known = catalogue) => plain(posting.skillsIn(text, known).map(item => item.key));
const needs = text => Object.fromEntries(posting.skillsIn(text, catalogue).map(item => [item.key, item.required]));
const others = (text, known) => plain(posting.otherTerms(text, known).map(item => item.name));
const values = text => Object.fromEntries(Object.entries(posting.details(text)).map(([key, item]) => [key, item && item.value]));

const frontend = `# Senior Frontend Engineer at Northwind Labs (Remote)

Northwind Labs is hiring. We are a 40-person team building scheduling tools for clinics. Founded 12 years ago, we raised a $25M Series B last year.

Location: Lisbon, Portugal (fully remote within the EU)
Employment type: Full-time, permanent
Salary: €60,000 – €75,000 per year

What you'll do
- React to customer feedback and turn it into small, well-tested changes
- Help the rest of the team go to market faster with our design system
- Take part in R&D days

Requirements:
- 5+ years of experience building web applications
- Strong React and TypeScript, plus solid HTML/CSS
- Experience with REST APIs and Node.js
- You write unit tests and care about accessibility (WCAG 2.1)

Nice to have:
- GraphQL or Redis
- Go or Rust
- Next.js

Benefits
- $1,500 learning budget
- Hybrid cloud playground for side projects

Apply at https://careers.python-jobs.example.com/docker or mail jobs@kotlin.example.org.`;

const claims = `Backend Developer (C#/.NET)
Harrow & Pike · Leeds, United Kingdom (Hybrid)

About the role
You'll join a team of six maintaining our claims platform. We use C#, ASP.NET Core and SQL Server, deployed with Docker on Azure.

Essential
C# and .NET 8, 3-5 years' experience
T-SQL and stored procedures
CI/CD with GitHub Actions

Desirable
Kubernetes
Some C++ from the legacy engine

Contract type: Permanent
Salary up to £55k. This isn't a fully remote role: two days a week in the office.`;

const pipelines = `Data Engineer

We're looking for a data engineer with 4+ years of experience to own our pipelines end-to-end. Must have Python and SQL, Airflow is a plus. Kubernetes experience is not required. Knowledge of dbt or Apache Spark preferred; Kafka would be great. You'll go the extra mile and go live with new sources every month. Python or R for ad-hoc analysis.

At Quillmark, we care about swift responses and we excel in collaboration.

18-25 LPA. Bengaluru office, on-site.`;

const german = `Softwareentwickler (m/w/d) Java – Lindenhof Systeme GmbH
Standort: München
Vollzeit

Aufgaben
• Weiterentwicklung unserer REST-Schnittstellen
• Zusammenarbeit im Team

Anforderungen:
• Sehr gute Kenntnisse in Java und Spring Boot
• Erfahrung mit PostgreSQL、Docker und Kubernetes
• Kotlin von Vorteil

Wir bieten 65.000–80.000 € pro Jahr`;

const pub = `Head Chef

The Swift Fox pub needs someone to go above and beyond this spring. Excellent shell-fish knowledge. Express yourself, spark joy, take rust off old pans, and react quickly under pressure. Excel in service. On-the-go meals for the rest of the street. Vitamin C is in the fruit.`;

test('a frontend posting: requirements, extras and tools without a plan', () => {
  assert.deepEqual(needs(frontend), {
    react: true, typescript: true, html: true, css: true, api: true, node: true, testing: true, accessibility: true, go: false,
  });
  assert.deepEqual(others(frontend), ['GraphQL', 'Redis', 'Rust', 'Next.js']);
  const react = posting.skillsIn(frontend, catalogue).find(item => item.key === 'react');
  // "React to customer feedback" is not a mention of React.
  assert.equal(react.count, 1);
  assert.equal(frontend.slice(react.first.start, react.first.end), 'React');
  assert.match(frontend.slice(react.first.start), /^React and TypeScript/);
  assert.equal(react.name, 'React');
});

test('a frontend posting: basic facts', () => {
  assert.deepEqual(plain(posting.details(frontend)), {
    title: { value: 'Senior Frontend Engineer', confidence: 'high' },
    company: { value: 'Northwind Labs', confidence: 'high' },
    location: { value: 'Lisbon, Portugal', confidence: 'high' },
    workplace: { value: 'Remote', confidence: 'high' },
    employmentType: { value: 'Full-time, Permanent', confidence: 'high' },
    experience: { value: '5+ years', confidence: 'high' },
    salary: { value: '€60,000 – €75,000 per year', confidence: 'high' },
  });
});

test('a .NET posting without bullets', () => {
  assert.deepEqual(needs(claims), { csharp: true, aspnet: null, sql: true, docker: null, ci: true, kubernetes: false, cpp: false });
  assert.deepEqual(plain(posting.otherTerms(claims).map(item => [item.name, item.required])), [['Azure', null], ['C++', false]]);
  const facts = posting.details(claims);
  assert.equal(facts.title.value, 'Backend Developer (C#/.NET)');
  assert.deepEqual(plain(facts.company), { value: 'Harrow & Pike', confidence: 'low' });
  assert.deepEqual(plain(facts.location), { value: 'Leeds, United Kingdom', confidence: 'low' });
  assert.equal(facts.workplace.value, 'Hybrid');
  assert.equal(facts.experience.value, '3 to 5 years');
  assert.equal(facts.salary.value, 'up to £55k');
});

test('a posting in prose: wording decides, sentence by sentence', () => {
  assert.deepEqual(needs(pipelines), { python: true, sql: true, airflow: false, kubernetes: false, dbt: false, spark: false, r: null });
  assert.deepEqual(others(pipelines), ['Kafka', 'R']);
  assert.deepEqual(values(pipelines), {
    title: 'Data Engineer', company: 'Quillmark', location: null, workplace: 'On-site', employmentType: null,
    experience: '4+ years', salary: '18-25 LPA',
  });
});

test('a German posting with mixed punctuation', () => {
  assert.deepEqual(needs(german), { java: true, api: null, spring: true, sql: true, docker: true, kubernetes: true, kotlin: false });
  assert.deepEqual(values(german), {
    title: 'Softwareentwickler Java', company: 'Lindenhof Systeme GmbH', location: 'München', workplace: null,
    employmentType: 'Full-time', experience: null, salary: '65.000–80.000 € pro Jahr',
  });
});

test('a posting for another trade finds nothing', () => {
  assert.deepEqual(keys(pub), []);
  assert.deepEqual(others(pub), []);
  assert.deepEqual(values(pub), {
    title: null, company: null, location: null, workplace: null, employmentType: null, experience: null, salary: null,
  });
});

test('names with symbols and names that are ordinary words', () => {
  const cases = {
    'C#': ['csharp'], 'C# / .NET Core': ['csharp'], 'ASP.NET MVC': ['aspnet'], 'Entity Framework': ['aspnet'], 'dotnet': ['csharp'], 'C++': ['cpp'], 'C/C++': ['cpp'],
    'Visit northwind.net today': [], 'jobs@react.example.com': [], 'https://swift.example.org/java': [],
    'Node.js': ['node'], 'NodeJS, Express': ['node'], 'Kubernetes node pools': ['kubernetes'],
    'CI/CD': ['ci'], 'CI / CD': ['ci'], 'ci-cd': ['ci'], 'Voir ci-dessous': [],
    'Go': ['go'], 'Golang': ['go'], 'Python, Go, SQL': ['python', 'go', 'sql'], 'Strong Go skills': ['go'], 'We write services in Go.': ['go'],
    'Go to market': [], 'our go-to-market team': [], 'Go above and beyond': [], 'Ready to Go!': [], 'go live': [],
    'Python or R': ['python', 'r'], 'R, SQL': ['r', 'sql'], 'R&D': [], 'R & D budget': [], 'Acme(R) products': [], 'J. R. Smith': [],
    'REST': ['api'], 'RESTful services': ['api'], 'the rest of the team': [], 'THE REST OF THE TEAM': [], 'rest assured': [],
    'React': ['react'], 'Use React to build interfaces': ['react'], 'React to incidents calmly': [], 'react, vue': ['react'],
    'React Native': ['react-native'], 'React Native and React': ['react-native', 'react'],
    'JavaScript': ['javascript'], 'Java': ['java'], 'Java 17+ and Spring Boot': ['java', 'spring'], 'Spring 2027 internship': [],
    'Next.js': [], 'JS/TS': ['javascript', 'typescript'], 'Swift and SwiftUI': ['swift'], 'Swift response times': [],
    'NoSQL': [], 'PL/SQL': ['sql'], 'Shell plc': [], 'Bash scripting': ['shell'], 'MLOps': ['mlflow'], 'AI/ML': ['ml'],
    'GitHub Actions': ['ci'], 'GitHub': ['git'], 'A/B testing': ['statistics'], 'Usability testing': [], 'Security clearance': [],
    'Penetration testing': ['web-security'], 'Tell us your accessibility needs': [], 'Aspiring playwright': [], 'Playwright or Cypress': ['e2e'], 'End-to-end tests': ['e2e'], 'CodeQL': ['security-scanning'], 'Darts club': [],
    'XCTest': ['xcode-testing'], 'Android architecture': ['android-architecture'], 'take it in stride': [],
  };
  for (const [text, expected] of Object.entries(cases)) assert.deepEqual(keys(text), expected, text);
});

test('other languages and scripts', () => {
  assert.deepEqual(keys('熟悉Docker和Kubernetes，有Python经验'), ['docker', 'kubernetes', 'python']);
  assert.deepEqual(keys('Опыт работы с PostgreSQL и Docker'), ['sql', 'docker']);
  assert.deepEqual(keys('Maîtrise de Python et de l’écosystème React'), ['python', 'react']);
  assert.deepEqual(keys('réact, éjava, swiftà'), []);
  assert.deepEqual(others('Vue d’ensemble. Faire vite.'), []);
  assert.deepEqual(needs('Python requis, Docker souhaité'), { python: true, docker: false });
  assert.deepEqual(needs('Requisitos\n- Python\nDeseable\n- Docker'), { python: true, docker: false });
  assert.deepEqual(needs('Requirements:\r\n• Python\r\n\r\nBonus:\r\n• Docker\r\n'), { python: true, docker: false });
});

test('required or nice to have, from the nearest wording and then the section', () => {
  const cases = [
    ['Must have React and SQL, Docker is a plus', { react: true, sql: true, docker: false }],
    ['Must have React and SQL, nice to have Docker', { react: true, sql: true, docker: false }],
    ['React (required), Docker (nice to have), Python', { react: true, docker: false, python: null }],
    ['Java required, Kotlin preferred', { java: true, kotlin: false }],
    ['Preferred: Kotlin, Docker', { kotlin: false, docker: false }],
    ['No prior Docker experience required', { docker: false }],
    ['Docker is not essential', { docker: false }],
    ['Use Docker as required by the team', { docker: null }],
    ['Annual bonus. We use Python', { python: null }],
    ['Knowledge of frameworks (e.g. React) is a plus', { react: false }],
    ['REQUIREMENTS\n* Docker\n\nLife with us\nPython every day', { docker: true, python: null }],
    ['Requirements: Docker\n\nWe use Python here', { docker: true, python: null }],
    ['**What you’ll bring**\n- Backend: SQL\n- Bonus: Python', { sql: true, python: false }],
    ['Skills\nPython', { python: null }],
    // One firm requirement outweighs a softer mention elsewhere.
    ['Nice to have\n- Docker on AWS\nRequirements\n- Docker', { docker: true, aws: false }],
  ];
  for (const [text, expected] of cases) assert.deepEqual(needs(text), expected, text);
});

test('every catalogue skill is found by its own name', () => {
  for (const [key, [name]] of Object.entries(skills)) {
    const text = name.replace(/\([^)]*\)/g, '').trim();
    assert.ok(keys(text, skills).includes(key), key + ' from ' + text);
  }
});

test('other terms fill in for skills the catalogue does not have', () => {
  const small = { react: skills.react };
  assert.deepEqual(others('React, Java, Go and Redis', small), ['Java', 'Go', 'Redis']);
  assert.deepEqual(others('React, Java, Go and Redis'), ['Redis']);
  assert.deepEqual(others('Redis and Kafka', { redis: ['Redis', ['redis']] }), ['Kafka']);
  assert.deepEqual(others('Vue.js, Angular, Figma, GraphQL, C++, Ruby on Rails, Power BI, Excel'),
    ['Vue', 'Angular', 'Figma', 'GraphQL', 'C++', 'Ruby on Rails', 'Power BI', 'Excel']);
});

test('roles are ranked by overlap, with what is matched and missing', () => {
  const ranked = posting.suggestRole(['react', 'typescript', 'html', 'css', 'node'], roles);
  assert.equal(ranked[0].role, 'frontend');
  assert.equal(ranked[0].title, roles.frontend.title);
  for (const item of ranked) {
    assert.ok(item.matched.length, item.role);
    assert.deepEqual([...item.matched, ...item.missing].sort(), [...roles[item.role].skills].sort());
  }
  assert.ok(ranked.every((item, index) => !index || ranked[index - 1].overlap >= item.overlap));
  assert.deepEqual(plain(posting.suggestRole([], roles)), []);
  assert.deepEqual(plain(posting.suggestRole(['unknown'], roles)), []);
});

test('facts are left empty when the posting is unclear', () => {
  const cases = [
    ['Remote teams across Europe', 'workplace', null],
    ['Remote or on-site, your choice', 'workplace', null],
    ['No remote work', 'workplace', 'On-site'],
    ['Remote or hybrid', 'workplace', 'Remote or hybrid'],
    ['10 years in business', 'experience', null],
    ['Over the last 5 years we have built a platform', 'experience', null],
    ['A 4-year degree', 'experience', null],
    ['Minimum three years of commercial experience', 'experience', 'three years'],
    ['- 5+ years React\n- 2+ years Docker', 'experience', '5+ years'],
    ['We raised $50 million', 'salary', null],
    ['$2,000 equipment budget', 'salary', null],
    ['Salary: $120k-$150k + equity', 'salary', '$120k-$150k'],
    ['Pay is £450 per day', 'salary', '£450 per day'],
    ['We review every smart contract and do contract testing', 'employmentType', null],
    ['6-month contract', 'employmentType', 'Contract'],
    ['Fernhill is hiring. Join Brackwater and grow.', 'company', null],
    ['About us\nAbout the role', 'company', null],
    ['Location:\nPorto, Portugal', 'location', 'Porto, Portugal'],
    ['Location: Remote', 'location', null],
    ['Offices in Porto. Another team is based in Oslo.', 'location', null],
    ['We need an engineer to help us grow.', 'title', null],
    ['We are looking for a senior platform engineer to join us', 'title', 'senior platform engineer'],
  ];
  for (const [text, field, expected] of cases) assert.equal(values(text)[field], expected, text);
  const mixed = posting.details('- 5+ years React\n- 2+ years Docker').experience;
  assert.equal(mixed.confidence, 'low');
});

test('odd input is safe and long input stays quick', () => {
  for (const value of [undefined, null, 42, {}, '', '   \n\n ']) {
    assert.deepEqual(plain(posting.skillsIn(value, catalogue)), []);
    assert.deepEqual(plain(posting.otherTerms(value)), []);
    assert.ok(Object.values(posting.details(value)).every(item => item === null));
  }
  assert.deepEqual(plain(posting.skillsIn('React', null)), []);
  const started = Date.now();
  for (const text of ['a'.repeat(1e5), ' '.repeat(1e5), '\n'.repeat(1e5), 'a.'.repeat(5e4), '1,000 '.repeat(2e4), 'http://'.repeat(1e4),
    'must have React, '.repeat(6e3), '**a'.repeat(3e4), (frontend + '\n').repeat(60)]) {
    posting.skillsIn(text, catalogue);
    posting.otherTerms(text, catalogue);
    posting.details(text);
  }
  assert.ok(Date.now() - started < 10000, 'took ' + (Date.now() - started) + ' ms');
});

test('the question bank recognises the same skills in a requirement line', () => {
  const lines = ['Go', 'Python, Go, SQL', 'Go to market', 'Strong React and TypeScript', 'React to incidents calmly', 'React Native', 'C# and .NET', 'ASP.NET Core',
    'End-to-end tests', 'SAST and secret scanning',
    'northwind.net', 'Java 17 and Spring Boot', 'Spring cleaning', 'Node.js APIs', 'CI/CD with GitHub Actions', 'The rest of the team', 'REST',
    'Swift response times', 'Swift and Kotlin', 'Apache Spark, Airflow and dbt', 'Spark joy', 'Unit and integration tests', 'A/B testing',
    'OWASP Top 10', 'WCAG 2.2', 'Helm charts', 'Terraform', 'NoSQL', 'MLOps', 'PyTorch', 'Bash and Linux', 'XCTest', 'Android architecture'];
  for (const line of lines) {
    const asked = new Set(bank.questionsFor({ quote: line, limit: 60 }).map(item => item.skill).filter(Boolean));
    assert.deepEqual([...asked].sort(), keys(line).filter(key => bank.skills[key]).sort(), line);
  }
});
