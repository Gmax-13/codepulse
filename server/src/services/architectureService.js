import { posix } from 'node:path';
import { builtinModules } from 'node:module';
import { parse as parseYaml } from 'yaml';
import * as github from './githubService.js';
import { Architecture } from '../models/Architecture.js';
import { IGNORED_FILE_PATTERN } from './codeAnalyticsService.js';
import { TEST_FILE } from './structureService.js';
import { languageOf } from './wrappedService.js';
import { readTarGz } from '../utils/tarReader.js';
import { AppError } from '../utils/AppError.js';

/*
 * Rule-based (no AI) architecture diagram for a repository:
 *  1. Apps      = folders with their own manifest (package.json, requirements.txt, go.mod, …)
 *  2. Modules   = top-level folders inside each app (src/ is skipped; a dominant single folder is expanded)
 *  3. Edges     = real import statements (JS/TS, Python, Go) between modules, and to external systems
 *  4. Externals = databases/services detected from imported packages, docker-compose images and Prisma
 *  5. Delivery  = GitHub Actions workflows and deploy configs (Vercel, Render, Docker, …)
 */

export const ARCHITECTURE_VERSION = 1;
const MAX_TREE_BYTES_FOR_ARCHIVE = 250 * 1024 * 1024;
const MAX_SOURCE_FILE_BYTES = 300 * 1024;
const MAX_CONFIG_FETCHES = 30;
const MAX_MODULES_PER_APP = 14;
const DOMINANT_FOLDER_SHARE = 0.8;

const MANIFESTS = new Set([
  'package.json', 'requirements.txt', 'pyproject.toml', 'setup.py', 'Pipfile', 'go.mod', 'Cargo.toml',
  'pom.xml', 'build.gradle', 'build.gradle.kts', 'Gemfile', 'composer.json', 'pubspec.yaml',
]);
const DEPLOY_FILES = {
  'vercel.json': 'Vercel', 'netlify.toml': 'Netlify', 'render.yaml': 'Render', 'fly.toml': 'Fly.io', Procfile: 'Heroku',
  'app.yaml': 'Google App Engine', 'serverless.yml': 'Serverless', 'serverless.yaml': 'Serverless', 'railway.json': 'Railway',
  'amplify.yml': 'AWS Amplify', 'firebase.json': 'Firebase Hosting',
};
const COMPOSE_FILE = /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/;
const DOCKERFILE = /^Dockerfile(\..+)?$|\.Dockerfile$/;
const K8S_DIR = /(^|\/)(k8s|kubernetes|helm|charts)\//;
const WORKFLOW_FILE = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const NON_APP_DIR = /(^|\/)(examples?|samples?|fixtures?|test|tests|__tests__|docs?|demo)\//i;
const JS_EXT = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts', '.vue', '.svelte'];
const SOURCE_EXT = /\.(js|jsx|ts|tsx|mjs|cjs|mts|cts|vue|svelte|py|go)$/;
const CODE_LANGUAGES = new Set(['JavaScript', 'TypeScript', 'Python', 'Go', 'Java', 'Kotlin', 'Ruby', 'Rust', 'PHP', 'C#', 'C', 'C++', 'C/C++', 'Swift', 'Scala', 'Dart', 'Elixir', 'Vue', 'Svelte']);
const NODE_BUILTINS = new Set(builtinModules);
// Signs that a client app talks to a server (used to infer frontend → backend HTTP links).
const HTTP_CLIENT_DEPS = ['axios', 'ky', 'ofetch', 'swr', '@tanstack/react-query', '@tanstack/vue-query', '@apollo/client', 'graphql-request', 'urql', 'openapi-fetch', '@hey-api/client-fetch', 'socket.io-client', 'dio', 'http'];
const HTTP_CALL = /\bfetch\s*\(|\baxios\b|XMLHttpRequest|new\s+WebSocket\s*\(|\bio\s*\(\s*["'`]/;

// ---------- Catalogs ----------

// External systems and how to recognise them (package names; a trailing "/" means "prefix").
export const SYSTEMS = [
  { id: 'mongodb', name: 'MongoDB', category: 'database', js: ['mongoose', 'mongodb'], py: ['pymongo', 'motor', 'mongoengine', 'beanie'], go: ['go.mongodb.org/mongo-driver'], images: ['mongo'] },
  { id: 'postgresql', name: 'PostgreSQL', category: 'database', js: ['pg', 'postgres', 'pg-promise', '@neondatabase/serverless', '@vercel/postgres'], py: ['psycopg2', 'psycopg', 'asyncpg'], go: ['github.com/jackc/pgx', 'github.com/lib/pq', 'gorm.io/driver/postgres'], images: ['postgres', 'postgis', 'timescale'] },
  { id: 'mysql', name: 'MySQL', category: 'database', js: ['mysql', 'mysql2'], py: ['pymysql', 'mysqldb'], go: ['github.com/go-sql-driver/mysql', 'gorm.io/driver/mysql'], images: ['mysql', 'mariadb'] },
  { id: 'sqlite', name: 'SQLite', category: 'database', js: ['sqlite3', 'better-sqlite3', 'sqlite'], py: ['sqlite3'], go: ['github.com/mattn/go-sqlite3', 'gorm.io/driver/sqlite'] },
  { id: 'sql', name: 'SQL database', category: 'database', generic: true, js: ['sequelize', 'typeorm', 'knex', 'drizzle-orm', 'kysely'], py: ['sqlalchemy', 'sqlmodel', 'peewee', 'tortoise'], go: ['gorm.io/gorm'] },
  { id: 'redis', name: 'Redis', category: 'cache', js: ['redis', 'ioredis', 'bull', 'bullmq', '@upstash/redis'], py: ['redis', 'aioredis'], go: ['github.com/redis/go-redis', 'github.com/go-redis/redis'], images: ['redis', 'valkey', 'keydb'] },
  { id: 'elasticsearch', name: 'Elasticsearch', category: 'search', js: ['@elastic/elasticsearch', 'elasticsearch'], py: ['elasticsearch'], go: ['github.com/elastic/go-elasticsearch'], images: ['elasticsearch', 'opensearch'] },
  { id: 'kafka', name: 'Kafka', category: 'queue', js: ['kafkajs'], py: ['kafka', 'confluent_kafka'], go: ['github.com/segmentio/kafka-go', 'github.com/ibm/sarama', 'github.com/shopify/sarama'], images: ['kafka', 'redpanda'] },
  { id: 'rabbitmq', name: 'RabbitMQ', category: 'queue', js: ['amqplib'], py: ['pika', 'aio_pika'], go: ['github.com/rabbitmq/amqp091-go', 'github.com/streadway/amqp'], images: ['rabbitmq'] },
  { id: 'github', name: 'GitHub API', category: 'service', js: ['@octokit/', 'octokit'], py: ['github'], go: ['github.com/google/go-github'] },
  { id: 'stripe', name: 'Stripe', category: 'payments', js: ['stripe', '@stripe/'], py: ['stripe'], go: ['github.com/stripe/stripe-go'] },
  { id: 'aws', name: 'AWS', category: 'cloud', js: ['aws-sdk', '@aws-sdk/'], py: ['boto3', 'botocore'], go: ['github.com/aws/aws-sdk-go'], images: ['localstack'] },
  { id: 'gcp', name: 'Google Cloud', category: 'cloud', js: ['@google-cloud/'], py: ['google.cloud'], go: ['cloud.google.com/go'] },
  { id: 'firebase', name: 'Firebase', category: 'cloud', js: ['firebase', 'firebase-admin'], py: ['firebase_admin'], go: ['firebase.google.com/go'] },
  { id: 'supabase', name: 'Supabase', category: 'cloud', js: ['@supabase/'], py: ['supabase'] },
  { id: 'storage', name: 'Object storage', category: 'storage', images: ['minio'] },
  { id: 'openai', name: 'OpenAI API', category: 'ai', js: ['openai'], py: ['openai'], go: ['github.com/sashabaranov/go-openai'] },
  { id: 'anthropic', name: 'Anthropic API', category: 'ai', js: ['@anthropic-ai/'], py: ['anthropic'] },
  { id: 'email', name: 'Email (SMTP)', category: 'email', js: ['nodemailer'], py: ['smtplib'] },
  { id: 'sendgrid', name: 'SendGrid', category: 'email', js: ['@sendgrid/'], py: ['sendgrid'] },
  { id: 'twilio', name: 'Twilio', category: 'service', js: ['twilio'], py: ['twilio'] },
  { id: 'sentry', name: 'Sentry', category: 'monitoring', js: ['@sentry/'], py: ['sentry_sdk'], go: ['github.com/getsentry/sentry-go'] },
  { id: 'proxy', name: 'Reverse proxy', category: 'proxy', images: ['nginx', 'traefik', 'caddy', 'haproxy'] },
];
const PRISMA_PROVIDERS = { postgresql: 'postgresql', postgres: 'postgresql', mysql: 'mysql', sqlite: 'sqlite', mongodb: 'mongodb', sqlserver: 'sql', cockroachdb: 'sql' };

// [dependency, label, role]
const FRAMEWORKS = [
  ['next', 'Next.js', 'fullstack'], ['nuxt', 'Nuxt', 'fullstack'], ['@remix-run/react', 'Remix', 'fullstack'], ['@sveltejs/kit', 'SvelteKit', 'fullstack'],
  ['astro', 'Astro', 'frontend'], ['react', 'React', 'frontend'], ['vue', 'Vue', 'frontend'], ['svelte', 'Svelte', 'frontend'],
  ['@angular/core', 'Angular', 'frontend'], ['solid-js', 'Solid', 'frontend'], ['preact', 'Preact', 'frontend'],
  ['react-native', 'React Native', 'mobile'], ['expo', 'Expo', 'mobile'], ['flutter', 'Flutter', 'mobile'], ['electron', 'Electron', 'desktop'],
  ['express', 'Express', 'backend'], ['fastify', 'Fastify', 'backend'], ['koa', 'Koa', 'backend'], ['@nestjs/core', 'NestJS', 'backend'],
  ['hono', 'Hono', 'backend'], ['@hapi/hapi', 'hapi', 'backend'], ['@apollo/server', 'Apollo Server', 'backend'], ['apollo-server', 'Apollo Server', 'backend'],
  ['django', 'Django', 'backend'], ['flask', 'Flask', 'backend'], ['fastapi', 'FastAPI', 'backend'], ['starlette', 'Starlette', 'backend'],
  ['tornado', 'Tornado', 'backend'], ['aiohttp', 'aiohttp', 'backend'],
  ['spring-boot-starter-web', 'Spring Boot', 'backend'], ['spring-boot-starter-webflux', 'Spring Boot', 'backend'],
  ['github.com/gin-gonic/gin', 'Gin', 'backend'], ['github.com/labstack/echo', 'Echo', 'backend'], ['github.com/gofiber/fiber', 'Fiber', 'backend'],
  ['github.com/go-chi/chi', 'chi', 'backend'], ['rails', 'Rails', 'backend'], ['sinatra', 'Sinatra', 'backend'],
  ['laravel/framework', 'Laravel', 'backend'], ['actix-web', 'Actix Web', 'backend'], ['axum', 'Axum', 'backend'],
];
const TOOLS = [
  ['typescript', 'TypeScript'], ['vite', 'Vite'], ['tailwindcss', 'Tailwind CSS'], ['@tanstack/react-query', 'React Query'],
  ['@reduxjs/toolkit', 'Redux'], ['redux', 'Redux'], ['zustand', 'Zustand'], ['graphql', 'GraphQL'], ['@prisma/client', 'Prisma'],
  ['mongoose', 'Mongoose'], ['sequelize', 'Sequelize'], ['typeorm', 'TypeORM'], ['drizzle-orm', 'Drizzle'], ['sqlalchemy', 'SQLAlchemy'],
  ['celery', 'Celery'], ['socket.io', 'Socket.IO'], ['jest', 'Jest'], ['vitest', 'Vitest'], ['pytest', 'pytest'],
  ['@playwright/test', 'Playwright'], ['cypress', 'Cypress'], ['zod', 'Zod'], ['pydantic', 'Pydantic'],
];

const depMatches = (dep, key) => dep === key || dep.startsWith(`${key}/`);
const pkgMatches = (pkg, patterns = []) => patterns.some((p) => (p.endsWith('/') ? pkg.startsWith(p) : pkg === p || pkg.startsWith(`${p}/`)));

function systemForPackage(pkg, lang) {
  const key = lang === 'py' ? 'py' : lang === 'go' ? 'go' : 'js';
  const name = lang === 'go' ? pkg.toLowerCase() : pkg;
  return SYSTEMS.find((s) => pkgMatches(name, s[key]))?.id ?? null;
}

function systemForImage(image) {
  const base = image.split('/').pop().split(':')[0].split('@')[0].toLowerCase();
  return SYSTEMS.find((s) => (s.images ?? []).some((kw) => base === kw || base.startsWith(kw)))?.id ?? null;
}

// ---------- Manifest parsing ----------

// `key = [ "a", 'b[c]', … ]` — brackets inside the quoted strings are allowed.
const QUOTED_ARRAY = (key) => new RegExp(`${key}\\s*=\\s*\\[((?:\\s*(?:"[^"]*"|'[^']*')\\s*,?)*)\\s*,?\\s*\\]`, 'g');
const quoted = (text) => [...text.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
const pyName = (spec) => spec.split(/[<>=!~;\[\s]/)[0].trim().toLowerCase().replace(/_/g, '-');
const section = (text, header) => {
  const start = text.indexOf(header);
  if (start === -1) return '';
  const rest = text.slice(start + header.length);
  const next = rest.search(/^\s*\[/m);
  return next === -1 ? rest : rest.slice(0, next);
};

/** { name, deps:Set, goModule } from one manifest file. */
export function parseManifest(fileName, text) {
  const deps = new Set();
  let name = null;
  let goModule = null;
  try {
    switch (fileName) {
      case 'package.json': {
        const pkg = JSON.parse(text);
        name = typeof pkg.name === 'string' ? pkg.name : null;
        for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
          Object.keys(pkg[field] ?? {}).forEach((d) => deps.add(d));
        }
        break;
      }
      case 'requirements.txt':
        text.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter((l) => l && !l.startsWith('-')).forEach((l) => deps.add(pyName(l)));
        break;
      case 'pyproject.toml': {
        const project = text.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
        name = project?.[1] ?? null;
        for (const m of text.matchAll(QUOTED_ARRAY('dependencies'))) quoted(m[1]).forEach((d) => deps.add(pyName(d)));
        for (const m of section(text, '[tool.poetry.dependencies]').matchAll(/^\s*([\w.-]+)\s*=/gm)) if (m[1] !== 'python') deps.add(pyName(m[1]));
        break;
      }
      case 'setup.py': {
        for (const m of text.matchAll(QUOTED_ARRAY('install_requires'))) quoted(m[1]).forEach((d) => deps.add(pyName(d)));
        break;
      }
      case 'Pipfile':
        for (const m of section(text, '[packages]').matchAll(/^\s*([\w.-]+)\s*=/gm)) deps.add(pyName(m[1]));
        break;
      case 'go.mod': {
        goModule = text.match(/^module\s+(\S+)/m)?.[1] ?? null;
        name = goModule;
        const block = text.match(/require\s*\(([\s\S]*?)\)/);
        const lines = [...(block ? block[1].split(/\r?\n/) : []), ...[...text.matchAll(/^require[ \t]+([^\s(]\S*)[ \t]+\S+/gm)].map((m) => m[1])];
        lines.map((l) => l.trim().split(/\s+/)[0]).filter((d) => d && !d.startsWith('//')).forEach((d) => deps.add(d));
        break;
      }
      case 'Cargo.toml':
        name = section(text, '[package]').match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1] ?? null;
        for (const m of section(text, '[dependencies]').matchAll(/^\s*([\w-]+)\s*=/gm)) deps.add(m[1]);
        break;
      case 'pom.xml':
        for (const m of text.matchAll(/<artifactId>([^<]+)<\/artifactId>/g)) deps.add(m[1].trim());
        break;
      case 'build.gradle':
      case 'build.gradle.kts':
        for (const m of text.matchAll(/["']([\w.-]+):([\w.-]+)(?::[^"']*)?["']/g)) deps.add(m[2]);
        break;
      case 'Gemfile':
        for (const m of text.matchAll(/^\s*gem\s+["']([^"']+)["']/gm)) deps.add(m[1]);
        break;
      case 'composer.json': {
        const pkg = JSON.parse(text);
        name = pkg.name ?? null;
        Object.keys({ ...pkg.require, ...pkg['require-dev'] }).forEach((d) => deps.add(d));
        break;
      }
      case 'pubspec.yaml': {
        const doc = parseYaml(text) ?? {};
        name = doc.name ?? null;
        Object.keys({ ...doc.dependencies, ...doc.dev_dependencies }).forEach((d) => deps.add(d));
        break;
      }
      default:
    }
  } catch {
    // An unparsable manifest still marks an app boundary; it just contributes no dependencies.
  }
  return { name, deps, goModule };
}

// ---------- Import parsing & resolution ----------

const JS_IMPORT = /(?:^|[;\s])(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"'\n]+)["']/g;
const JS_CALL = /(?:require|import)\s*\(\s*["']([^"'\n]+)["']\s*\)/g;
const PY_FROM = /^[ \t]*from\s+(\.*[\w.]*)\s+import\s+\(?([^\n#)]+)/gm;
const PY_IMPORT = /^[ \t]*import\s+([\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)/gm;
const GO_BLOCK = /import\s*\(([\s\S]*?)\)/g;
const GO_SINGLE = /import\s+(?:[\w.]+\s+)?"([^"]+)"/g;

export function parseImports(path, text) {
  const specs = [];
  if (/\.(js|jsx|ts|tsx|mjs|cjs|mts|cts|vue|svelte)$/.test(path)) {
    for (const m of text.matchAll(JS_IMPORT)) specs.push(m[1]);
    for (const m of text.matchAll(JS_CALL)) specs.push(m[1]);
  } else if (path.endsWith('.py')) {
    for (const m of text.matchAll(PY_FROM)) {
      const names = m[2].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter((n) => /^\w+$/.test(n));
      specs.push({ module: m[1], names });
    }
    for (const m of text.matchAll(PY_IMPORT)) {
      m[1].split(',').forEach((part) => specs.push({ module: part.trim().split(/\s+as\s+/)[0], names: [] }));
    }
  } else if (path.endsWith('.go')) {
    for (const m of text.matchAll(GO_BLOCK)) for (const q of m[1].matchAll(/"([^"]+)"/g)) specs.push(q[1]);
    for (const m of text.matchAll(GO_SINGLE)) specs.push(m[1]);
  }
  return specs;
}

const packageName = (spec) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]);

function resolveJs(from, spec, fileSet, appRoot) {
  const clean = spec.split('?')[0];
  let bases;
  if (clean.startsWith('.')) bases = [posix.normalize(posix.join(posix.dirname(from), clean))];
  else if (clean.startsWith('@/') || clean.startsWith('~/')) {
    bases = [posix.join(appRoot, 'src', clean.slice(2)), posix.join(appRoot, clean.slice(2))];
  } else return null;

  for (const base of bases) {
    const tries = [base, ...JS_EXT.map((e) => base + e), ...JS_EXT.map((e) => `${base}/index${e}`)];
    // TypeScript ESM style: "./x.js" pointing at x.ts
    if (/\.(m|c)?js$/.test(base)) tries.push(...['.ts', '.tsx', '.mts', '.cts'].map((e) => base.replace(/\.(m|c)?js$/, e)));
    const hit = tries.find((t) => fileSet.has(t));
    if (hit) return hit;
  }
  return null;
}

function resolvePy(from, module, names, fileSet, appRoot) {
  const candidates = (base) => [`${base}.py`, `${base}/__init__.py`];
  if (module.startsWith('.')) {
    const dots = module.match(/^\.+/)[0].length;
    let dir = posix.dirname(from);
    for (let i = 1; i < dots; i++) dir = posix.dirname(dir);
    const rest = module.slice(dots).replace(/\./g, '/');
    const base = rest ? posix.join(dir, rest) : dir;
    for (const n of names) {
      const hit = candidates(posix.join(base, n)).find((c) => fileSet.has(c));
      if (hit) return hit;
    }
    return candidates(base).find((c) => fileSet.has(c)) ?? null;
  }
  const roots = [...new Set([appRoot, posix.join(appRoot, 'src'), ''].map((r) => r.replace(/^\.$/, '')))];
  const path = module.replace(/\./g, '/');
  for (const root of roots) {
    const base = root ? posix.join(root, path) : path;
    for (const n of names) {
      const hit = candidates(posix.join(base, n)).find((c) => fileSet.has(c));
      if (hit) return hit;
    }
    const hit = candidates(base).find((c) => fileSet.has(c));
    if (hit) return hit;
  }
  return null;
}

function resolveGo(spec, goApps, filesByDir) {
  for (const app of goApps) {
    if (spec === app.goModule || spec.startsWith(`${app.goModule}/`)) {
      const dir = posix.join(app.path, spec.slice(app.goModule.length + 1));
      const files = filesByDir.get(dir.replace(/\/$/, '')) ?? [];
      return files.find((f) => f.endsWith('.go') && !f.endsWith('_test.go')) ?? null;
    }
  }
  return null;
}

// ---------- Analysis ----------

const baseName = (p) => p.split('/').pop();
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const inDir = (path, dir) => !dir || path === dir || path.startsWith(`${dir}/`);

/** Files whose content the analysis needs (manifests, infra config, and source code). */
export function needsContent(path) {
  const name = baseName(path);
  return (
    MANIFESTS.has(name) || COMPOSE_FILE.test(name) || name === 'schema.prisma' || WORKFLOW_FILE.test(path) ||
    (SOURCE_EXT.test(path) && !TEST_FILE.test(path))
  );
}
const isConfigFile = (path) => needsContent(path) && !SOURCE_EXT.test(path);

/**
 * Pure analysis: { repoName, files: [{path,size}], contents: Map(path → text), importsAnalyzed } → diagram model.
 */
export function analyzeArchitecture({ repoName, files, contents, importsAnalyzed }) {
  const paths = files.map((f) => f.path).filter((p) => !IGNORED_FILE_PATTERN.test(p));
  const fileSet = new Set(paths);

  // 1. Apps from manifests
  const appByPath = new Map();
  for (const p of paths) {
    const name = baseName(p);
    if (!MANIFESTS.has(name) || NON_APP_DIR.test(`${p}`)) continue;
    const dir = dirOf(p);
    const parsed = contents.has(p) ? parseManifest(name, contents.get(p)) : { name: null, deps: new Set(), goModule: null };
    const app = appByPath.get(dir) ?? { path: dir, name: null, deps: new Set(), goModule: null, manifests: [] };
    app.manifests.push(name);
    app.name = app.name ?? parsed.name;
    app.goModule = app.goModule ?? parsed.goModule;
    parsed.deps.forEach((d) => app.deps.add(d));
    appByPath.set(dir, app);
  }

  // 2. Source files → app (deepest app folder containing the file)
  const sources = paths.filter((p) => CODE_LANGUAGES.has(languageOf(p)) && !TEST_FILE.test(p) && !NON_APP_DIR.test(p));
  const appDirs = [...appByPath.keys()].sort((a, b) => b.length - a.length);
  const appOf = (p) => appDirs.find((dir) => inDir(p, dir)) ?? null;
  const filesByApp = new Map();
  for (const p of sources) {
    let dir = appOf(p);
    if (dir === null) {
      dir = '';
      if (!appByPath.has('')) appByPath.set('', { path: '', name: null, deps: new Set(), goModule: null, manifests: [] });
      appDirs.push('');
    }
    filesByApp.set(dir, [...(filesByApp.get(dir) ?? []), p]);
  }

  // 3. Modules inside each app
  const moduleOfFile = new Map();
  const modules = [];
  for (const [dir, appFiles] of filesByApp) {
    const rel = (p) => {
      let r = dir ? p.slice(dir.length + 1) : p;
      if (r.startsWith('src/')) r = r.slice(4);
      return r;
    };
    // If nearly everything sits in one folder (e.g. a Python package), go one level deeper.
    const firstSegments = appFiles.map((p) => rel(p).split('/')).filter((s) => s.length > 1).map((s) => s[0]);
    const counts = firstSegments.reduce((m, s) => m.set(s, (m.get(s) ?? 0) + 1), new Map());
    const [dominant, dominantCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    const deeper = dominant && dominantCount / appFiles.length >= DOMINANT_FOLDER_SHARE;

    const rawModule = (p) => {
      const parts = rel(p).split('/');
      if (parts.length === 1) return 'entry';
      if (deeper && parts[0] === dominant) return parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0];
      return parts[0];
    };
    const sizes = appFiles.reduce((m, p) => m.set(rawModule(p), (m.get(rawModule(p)) ?? 0) + 1), new Map());
    const kept = new Set([...sizes.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_MODULES_PER_APP).map(([name]) => name));
    const final = new Map();
    for (const p of appFiles) {
      const name = kept.has(rawModule(p)) ? rawModule(p) : 'other';
      const id = `mod:${dir || '.'}:${name}`;
      moduleOfFile.set(p, id);
      final.set(id, { id, appId: `app:${dir || '.'}`, name, files: (final.get(id)?.files ?? 0) + 1 });
    }
    modules.push(...final.values());
  }

  // 4. Apps: frameworks, tools, kind, language
  const workspaceNames = new Map([...appByPath.values()].filter((a) => a.name).map((a) => [a.name, `app:${a.path || '.'}`]));
  const apps = [...appByPath.values()]
    .filter((a) => filesByApp.has(a.path))
    .map((a) => {
      const deps = [...a.deps];
      const frameworks = FRAMEWORKS.filter(([d]) => deps.some((dep) => depMatches(dep, d)));
      // Android apps are identified by their manifest rather than a dependency.
      if (paths.some((p) => inDir(p, a.path) && baseName(p) === 'AndroidManifest.xml')) frameworks.push(['android', 'Android', 'mobile']);
      const roles = new Set(frameworks.map(([, , role]) => role));
      let kind = 'service';
      if (roles.has('fullstack') || (roles.has('frontend') && roles.has('backend'))) kind = 'fullstack';
      else if (roles.has('mobile')) kind = 'mobile';
      else if (roles.has('desktop')) kind = 'desktop';
      else if (roles.has('frontend')) kind = 'frontend';
      else if (roles.has('backend')) kind = 'backend';
      const languageCounts = (filesByApp.get(a.path) ?? []).reduce((m, p) => m.set(languageOf(p), (m.get(languageOf(p)) ?? 0) + 1), new Map());
      return {
        id: `app:${a.path || '.'}`,
        path: a.path,
        name: a.path ? baseName(a.path) : a.name && !a.name.includes('/') ? a.name : repoName,
        kind,
        language: [...languageCounts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null,
        frameworks: [...new Set(frameworks.map(([, label]) => label))],
        tools: [...new Set(TOOLS.filter(([d]) => deps.some((dep) => depMatches(dep, d))).map(([, label]) => label))].slice(0, 6),
        files: filesByApp.get(a.path)?.length ?? 0,
        containerized: false,
        deps,
      };
    });
  const appById = new Map(apps.map((a) => [a.id, a]));

  // Prisma: which database does the schema point at?
  const prismaSystem = (() => {
    const schema = paths.find((p) => baseName(p) === 'schema.prisma' && contents.has(p));
    const provider = schema && contents.get(schema).match(/datasource\s+\w+\s*\{[^}]*provider\s*=\s*"(\w+)"/)?.[1];
    return provider ? (PRISMA_PROVIDERS[provider] ?? 'sql') : 'sql';
  })();

  // 5. Edges from imports
  const edgeCounts = new Map();
  const addEdge = (from, to, kind) => {
    if (!from || !to || from === to) return;
    const key = `${from}|${to}|${kind}`;
    edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
  };
  const usedSystems = new Map(); // systemId → Set(source)
  const markSystem = (id, source) => usedSystems.set(id, new Set([...(usedSystems.get(id) ?? []), source]));
  const goApps = [...appByPath.values()].filter((a) => a.goModule);
  const filesByDir = paths.reduce((m, p) => m.set(dirOf(p), [...(m.get(dirOf(p)) ?? []), p]), new Map());
  let importsFound = 0;
  let importsResolved = 0;

  if (importsAnalyzed) {
    for (const from of sources) {
      const text = contents.get(from);
      if (text == null) continue;
      const fromModule = moduleOfFile.get(from);
      const appDir = appOf(from) ?? '';
      for (const spec of parseImports(from, text)) {
        importsFound += 1;
        let targetFile = null;
        let system = null;
        let workspaceApp = null;
        if (typeof spec === 'object') {
          targetFile = resolvePy(from, spec.module, spec.names, fileSet, appDir);
          if (!targetFile && !spec.module.startsWith('.')) {
            const top = spec.module.split('.')[0].toLowerCase();
            system = systemForPackage(spec.module.startsWith('google.cloud') ? 'google.cloud' : top, 'py');
          }
        } else if (from.endsWith('.go')) {
          targetFile = resolveGo(spec, goApps, filesByDir);
          if (!targetFile) system = systemForPackage(spec, 'go');
        } else {
          targetFile = resolveJs(from, spec, fileSet, appDir);
          if (!targetFile && !spec.startsWith('.') && !spec.startsWith('node:') && !NODE_BUILTINS.has(packageName(spec))) {
            const pkg = packageName(spec);
            workspaceApp = workspaceNames.get(pkg) ?? null;
            system = pkg === '@prisma/client' ? prismaSystem : systemForPackage(spec, 'js');
          }
        }
        if (targetFile && moduleOfFile.has(targetFile)) {
          importsResolved += 1;
          addEdge(fromModule, moduleOfFile.get(targetFile), 'import');
        } else if (workspaceApp && workspaceApp !== `app:${appDir || '.'}`) {
          importsResolved += 1;
          addEdge(fromModule, workspaceApp, 'import');
        } else if (system) {
          importsResolved += 1;
          addEdge(fromModule, `ext:${system}`, 'uses');
          markSystem(system, 'code');
        }
      }
    }
  }

  // Declared dependencies (when the code couldn't be read, or a dependency is never imported directly).
  for (const app of apps) {
    const lang = app.language === 'Python' ? 'py' : app.language === 'Go' ? 'go' : 'js';
    for (const dep of app.deps) {
      const system = dep === '@prisma/client' || dep === 'prisma' ? prismaSystem : systemForPackage(dep, lang);
      if (!system) continue;
      const linkedInCode = [...edgeCounts.keys()].some((k) => k.startsWith(`mod:${app.path || '.'}:`) && k.includes(`|ext:${system}|`));
      if (!linkedInCode) addEdge(app.id, `ext:${system}`, 'declared');
      markSystem(system, 'dependency');
    }
  }

  // 6. docker-compose services & infra
  const deploy = new Set();
  for (const p of paths) {
    const name = baseName(p);
    if (DEPLOY_FILES[name]) deploy.add(DEPLOY_FILES[name]);
    if (DOCKERFILE.test(name)) deploy.add('Docker');
    if (K8S_DIR.test(p) && /\.ya?ml$/.test(p)) deploy.add('Kubernetes');
    if (!COMPOSE_FILE.test(name) || !contents.has(p)) continue;
    deploy.add('Docker Compose');
    try {
      const doc = parseYaml(contents.get(p)) ?? {};
      for (const [serviceName, def] of Object.entries(doc.services ?? {})) {
        const system = systemForImage(def?.image ?? serviceName);
        if (system) markSystem(system, 'docker-compose');
        const context = typeof def?.build === 'string' ? def.build : def?.build?.context;
        if (context) {
          const target = posix.normalize(posix.join(dirOf(p), context)).replace(/^\.\/?|\/$/g, '');
          const app = apps.find((a) => a.path === (target === '.' ? '' : target));
          if (app) app.containerized = true;
        }
      }
    } catch {
      // ignore unparsable compose files
    }
  }

  // ORM usage ("SQL database") is attributed to the concrete database when exactly one was found;
  // with several, the generic node is dropped rather than guessing.
  const specificDbs = [...usedSystems.keys()].filter((id) => ['postgresql', 'mysql', 'sqlite'].includes(id));
  if (specificDbs.length > 0 && usedSystems.has('sql')) {
    const target = specificDbs.length === 1 ? specificDbs[0] : null;
    for (const [key, count] of [...edgeCounts.entries()]) {
      if (!key.includes('|ext:sql|')) continue;
      edgeCounts.delete(key);
      if (target) {
        const moved = key.replace('|ext:sql|', `|ext:${target}|`);
        edgeCounts.set(moved, (edgeCounts.get(moved) ?? 0) + count);
      }
    }
    if (target) usedSystems.get('sql').forEach((source) => markSystem(target, source));
    usedSystems.delete('sql');
  }

  const externals = SYSTEMS.filter((s) => usedSystems.has(s.id)).map((s) => ({
    id: `ext:${s.id}`,
    name: s.name,
    category: s.category,
    sources: [...usedSystems.get(s.id)],
  }));

  // Declared-dependency links are redundant where the code already shows a real link.
  for (const key of [...edgeCounts.keys()]) {
    const [from, to, kind] = key.split('|');
    if (kind !== 'declared') continue;
    const prefix = `mod:${from.slice(4)}:`;
    if ([...edgeCounts.keys()].some((k) => k.startsWith(prefix) && k.includes(`|${to}|`) && !k.endsWith('|declared'))) edgeCounts.delete(key);
  }

  // 7. Frontend → backend over HTTP (inferred, drawn dashed) — only for clients that make network calls.
  const callsApi = (app) =>
    app.deps.some((d) => HTTP_CLIENT_DEPS.includes(d)) ||
    (filesByApp.get(app.path) ?? []).some((p) => HTTP_CALL.test(contents.get(p) ?? ''));
  const clients = apps.filter((a) => ['frontend', 'mobile', 'desktop'].includes(a.kind) && callsApi(a));
  const servers = apps.filter((a) => ['backend', 'fullstack'].includes(a.kind));
  for (const c of clients) for (const s of servers) if (c.id !== s.id) addEdge(c.id, s.id, 'http');

  // 8. CI workflows
  const ci = paths
    .filter((p) => WORKFLOW_FILE.test(p))
    .map((p) => {
      try {
        return parseYaml(contents.get(p) ?? '')?.name ?? baseName(p).replace(/\.ya?ml$/, '');
      } catch {
        return baseName(p).replace(/\.ya?ml$/, '');
      }
    });
  if (ci.length) deploy.add('GitHub Actions');

  const edges = [...edgeCounts.entries()].map(([key, count]) => {
    const [from, to, kind] = key.split('|');
    return { from, to, kind, count };
  });

  return {
    apps: apps.map(({ deps, ...a }) => a).sort((a, b) => a.path.localeCompare(b.path)),
    modules: modules.filter((m) => appById.has(m.appId)).sort((a, b) => b.files - a.files),
    externals,
    edges,
    delivery: { ci, deploy: [...deploy].sort() },
    stats: {
      files: paths.length,
      sourceFiles: sources.length,
      importsFound,
      importsResolved,
      importsAnalyzed,
    },
  };
}

// ---------- Generation (on demand; stored until regenerated) ----------

const generating = new Set();

export async function getArchitecture(repoId) {
  const doc = await Architecture.findOne({ repoId }).lean();
  return doc ? { available: true, ...doc } : { available: false };
}

export async function generateArchitecture(repo, accessToken, now = new Date()) {
  const key = String(repo._id);
  if (generating.has(key)) {
    throw new AppError(409, 'The architecture diagram is already being generated.', 'ARCHITECTURE_IN_PROGRESS');
  }
  generating.add(key);
  try {
    const client = github.createClient(accessToken);
    const meta = await github.getRepository(accessToken, repo.owner, repo.name);
    const tree = meta.defaultBranch ? await github.fetchRepoTree(client, repo.owner, repo.name, meta.defaultBranch) : null;
    if (!tree || tree.files.length === 0) {
      throw new AppError(422, 'This repository has no files to analyze yet.', 'EMPTY_REPOSITORY');
    }

    let contents = new Map();
    let importsAnalyzed = false;
    let note = null;
    const totalBytes = tree.files.reduce((sum, f) => sum + f.size, 0);
    if (!tree.truncated && totalBytes <= MAX_TREE_BYTES_FOR_ARCHIVE) {
      try {
        const archive = await github.fetchRepoArchive(client, repo.owner, repo.name, meta.defaultBranch);
        contents = readTarGz(archive, (p, size) => size <= MAX_SOURCE_FILE_BYTES && !IGNORED_FILE_PATTERN.test(p) && needsContent(p));
        importsAnalyzed = true;
      } catch (err) {
        if (err.status) throw err; // GitHub error: surface it
        note = 'The repository archive was too large to read, so arrows between modules are not shown.';
      }
    } else {
      note = 'This repository is too large to download, so arrows between modules are not shown.';
    }

    if (!importsAnalyzed) {
      // Still read manifests and infra config, one file at a time.
      const configs = tree.files.filter((f) => isConfigFile(f.path) && !IGNORED_FILE_PATTERN.test(f.path)).slice(0, MAX_CONFIG_FETCHES);
      for (const f of configs) {
        const text = await github.fetchFileText(client, repo.owner, repo.name, f.path, meta.defaultBranch);
        if (text != null) contents.set(f.path, text);
      }
    }

    const model = analyzeArchitecture({ repoName: repo.name, files: tree.files, contents, importsAnalyzed });
    const doc = await Architecture.findOneAndUpdate(
      { repoId: repo._id },
      { $set: { ...model, ref: meta.defaultBranch, sha: tree.sha, note, version: ARCHITECTURE_VERSION, generatedAt: now } },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    return { available: true, ...doc };
  } finally {
    generating.delete(key);
  }
}
