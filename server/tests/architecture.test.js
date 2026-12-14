import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { startTestDB, stopTestDB } from './helpers/db.js';

vi.mock('../src/services/githubService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getRepository: vi.fn(),
  fetchRepoTree: vi.fn(),
  fetchRepoArchive: vi.fn(),
  fetchFileText: vi.fn(),
}));

const github = await import('../src/services/githubService.js');
const { analyzeArchitecture, parseManifest } = await import('../src/services/architectureService.js');
const { readTarGz } = await import('../src/utils/tarReader.js');
const { createApp } = await import('../src/app.js');
const { signSession } = await import('../src/middleware/auth.js');
const { encrypt } = await import('../src/services/cryptoService.js');
const { User } = await import('../src/models/User.js');
const { Repo } = await import('../src/models/Repo.js');

// ---------- helpers ----------

/** Builds a .tar.gz the way GitHub does (single top folder), using PAX headers for long paths. */
function makeTarGz(files, top = 'acme-web-abc123') {
  const blocks = [];
  const header = (name, size, type) => {
    const h = Buffer.alloc(512);
    h.write(name.slice(0, 100), 0);
    h.write('0000644\0', 100);
    h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
    h.write(type, 156);
    h.write('ustar\0', 257);
    h.write('00', 263);
    return h;
  };
  const pad = (buf) => Buffer.concat([buf, Buffer.alloc((512 - (buf.length % 512)) % 512)]);
  blocks.push(header('pax_global_header', 0, 'g'));
  for (const [path, content] of Object.entries(files)) {
    const full = `${top}/${path}`;
    const data = Buffer.from(content);
    if (full.length > 100) {
      const record = (len) => `${len} path=${full}\n`;
      let len = record(0).length;
      while (record(len).length !== len) len = record(len).length;
      const pax = Buffer.from(record(len));
      blocks.push(header('PaxHeader', pax.length, 'x'), pad(pax));
    }
    blocks.push(header(full, data.length, '0'), pad(data));
  }
  blocks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(blocks));
}

// A small MERN-style repository.
const MERN = {
  'client/package.json': JSON.stringify({ name: 'web-client', dependencies: { react: '19', axios: '1', recharts: '3' }, devDependencies: { vite: '8' } }),
  'client/vercel.json': '{}',
  'client/src/main.jsx': "import React from 'react';\nimport App from './App';",
  'client/src/App.jsx': "import Home from './pages/Home';\nimport { api } from './api/client';",
  'client/src/pages/Home.jsx': "import { api } from '../api/client';\nimport Chart from '../components/Chart';",
  'client/src/components/Chart.jsx': "import { LineChart } from 'recharts';",
  'client/src/api/client.js': "import axios from 'axios';\nexport const api = axios.create();",
  'server/package.json': JSON.stringify({ name: 'api', dependencies: { express: '5', mongoose: '9', '@octokit/rest': '22' } }),
  'server/server.js': "import { createApp } from './src/app.js';",
  'server/src/app.js': "import express from 'express';\nimport routes from './routes/index.js';\nimport fs from 'node:fs';",
  'server/src/routes/index.js': "const users = require('../controllers/user.controller.js');",
  'server/src/controllers/user.controller.js': "import { getUser } from '../services/user.service.js';",
  'server/src/services/user.service.js': "import { User } from '../models/User.js';\nimport { Octokit } from '@octokit/rest';",
  'server/src/models/User.js': "import mongoose from 'mongoose';",
  'server/tests/app.test.js': "import { createApp } from '../src/app.js';", // tests are left out
  'docker-compose.yml': 'services:\n  api:\n    build: ./server\n  db:\n    image: mongo:7\n  cache:\n    image: redis:7-alpine\n',
  '.github/workflows/ci.yml': 'name: CI\non: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n',
  'node_modules/react/index.js': 'ignored',
};
const treeOf = (files) => Object.keys(files).map((path) => ({ path, size: files[path].length }));

const edgeSet = (model) => new Set(model.edges.map((e) => `${e.from} -> ${e.to} (${e.kind})`));

// ---------- tests ----------

describe('tar reader', () => {
  it('reads files from a GitHub-style tarball, including long PAX paths', () => {
    const long = `deep/${'nested/'.repeat(20)}file.js`;
    const files = readTarGz(makeTarGz({ 'a.txt': 'hello', [long]: 'export {}', 'skip.bin': 'x' }), (p) => p !== 'skip.bin');
    expect([...files.keys()].sort()).toEqual(['a.txt', long].sort());
    expect(files.get('a.txt')).toBe('hello');
  });
});

describe('manifest parsing', () => {
  it('reads dependencies from common manifests', () => {
    expect([...parseManifest('requirements.txt', 'Django>=4.2\n# comment\nflask_cors==1\n-r base.txt').deps]).toEqual(['django', 'flask-cors']);
    expect([...parseManifest('go.mod', 'module example.com/app\nrequire (\n  github.com/gin-gonic/gin v1.9.1\n)\n').deps]).toEqual(['github.com/gin-gonic/gin']);
    expect(parseManifest('go.mod', 'module example.com/app\n').goModule).toBe('example.com/app');
    expect([...parseManifest('pyproject.toml', '[project]\nname = "svc"\ndependencies = ["fastapi>=0.1", "sqlalchemy"]\n').deps]).toEqual(['fastapi', 'sqlalchemy']);
    // Extras like "fastapi[standard]" contain brackets inside the quotes.
    const extras = '[project]\ndependencies = [\n  "fastapi[standard]<1.0.0,>=0.114.2",\n  "psycopg[binary]<4",\n  "sqlmodel",\n]\n';
    expect([...parseManifest('pyproject.toml', extras).deps]).toEqual(['fastapi', 'psycopg', 'sqlmodel']);
    expect(parseManifest('package.json', 'not json').deps.size).toBe(0); // broken manifests don't crash
  });
});

describe('analyzeArchitecture', () => {
  it('maps a MERN repository: apps, modules, imports, systems and delivery', () => {
    const contents = new Map(Object.entries(MERN));
    const model = analyzeArchitecture({ repoName: 'web', files: treeOf(MERN), contents, importsAnalyzed: true });

    expect(model.apps.map((a) => [a.id, a.name, a.kind, a.frameworks])).toEqual([
      ['app:client', 'client', 'frontend', ['React']],
      ['app:server', 'server', 'backend', ['Express']],
    ]);
    expect(model.apps[0].tools).toContain('Vite');
    expect(model.apps[1].tools).toContain('Mongoose');
    expect(model.apps[1].containerized).toBe(true);

    expect(model.modules.filter((m) => m.appId === 'app:server').map((m) => m.name).sort()).toEqual(['controllers', 'entry', 'models', 'routes', 'services']);

    const edges = edgeSet(model);
    for (const e of [
      'mod:client:entry -> mod:client:pages (import)',
      'mod:client:entry -> mod:client:api (import)',
      'mod:client:pages -> mod:client:components (import)',
      'mod:server:entry -> mod:server:routes (import)',
      'mod:server:routes -> mod:server:controllers (import)',
      'mod:server:controllers -> mod:server:services (import)',
      'mod:server:services -> mod:server:models (import)',
      'mod:server:services -> ext:github (uses)',
      'mod:server:models -> ext:mongodb (uses)',
      'app:client -> app:server (http)',
    ]) {
      expect(edges).toContain(e);
    }
    expect([...edges].some((e) => e.includes('ext:mongodb (declared)'))).toBe(false); // already linked by code

    expect(model.externals.map((e) => [e.id, e.sources.sort()])).toEqual([
      ['ext:mongodb', ['code', 'dependency', 'docker-compose']],
      ['ext:redis', ['docker-compose']],
      ['ext:github', ['code', 'dependency']],
    ]);
    expect(model.delivery).toEqual({ ci: ['CI'], deploy: ['Docker Compose', 'GitHub Actions', 'Vercel'] });
    expect(model.stats).toMatchObject({ importsAnalyzed: true, sourceFiles: 11 });
  });

  it('handles a Python package with relative imports', () => {
    const files = {
      'requirements.txt': 'fastapi\nsqlalchemy\npsycopg2-binary\n',
      'app/__init__.py': '',
      'app/main.py': 'from fastapi import FastAPI\nfrom app.routers import users\n',
      'app/routers/__init__.py': '',
      'app/routers/users.py': 'from ..services.user_service import get_user\n',
      'app/services/__init__.py': '',
      'app/services/user_service.py': 'import psycopg2\nfrom sqlalchemy import select\n',
    };
    const model = analyzeArchitecture({ repoName: 'svc', files: treeOf(files), contents: new Map(Object.entries(files)), importsAnalyzed: true });

    expect(model.apps).toHaveLength(1);
    expect(model.apps[0]).toMatchObject({ name: 'svc', kind: 'backend', frameworks: ['FastAPI'], language: 'Python' });
    const edges = edgeSet(model);
    expect(edges).toContain('mod:.:app -> mod:.:app/routers (import)');
    expect(edges).toContain('mod:.:app/routers -> mod:.:app/services (import)');
    expect(edges).toContain('mod:.:app/services -> ext:postgresql (uses)');
    expect(model.externals.map((e) => e.id)).toEqual(['ext:postgresql']); // generic "SQL database" dropped
  });

  it('attributes ORM usage to the one concrete SQL database', () => {
    const files = {
      'backend/pyproject.toml': '[project]\nname = "app"\ndependencies = ["fastapi[standard]>=0.1", "sqlmodel", "psycopg[binary]"]\n',
      'backend/app/main.py': 'from fastapi import FastAPI\nfrom app.models import User\n',
      'backend/app/models.py': 'from sqlmodel import SQLModel\n',
      'frontend/package.json': JSON.stringify({ dependencies: { react: '19' } }),
      'frontend/src/main.tsx': "import React from 'react';\nfetch('/api/items');",
      'emails/package.json': JSON.stringify({ dependencies: { react: '19', '@react-email/components': '1' } }),
      'emails/src/welcome.tsx': "import React from 'react';", // templates: no network calls
    };
    const model = analyzeArchitecture({ repoName: 'tpl', files: treeOf(files), contents: new Map(Object.entries(files)), importsAnalyzed: true });
    expect(model.apps.map((a) => [a.name, a.kind])).toEqual([
      ['backend', 'backend'],
      ['emails', 'frontend'],
      ['frontend', 'frontend'],
    ]);
    const edges = edgeSet(model);
    expect(edges).toContain('mod:backend:app -> ext:postgresql (uses)'); // sqlmodel import → PostgreSQL
    expect(edges).toContain('app:frontend -> app:backend (http)');
    expect(edges).not.toContain('app:emails -> app:backend (http)'); // never calls an API
    expect(edges).not.toContain('app:backend -> ext:postgresql (declared)'); // code already shows the link
    expect(model.externals.map((e) => e.id)).toEqual(['ext:postgresql']);
  });

  it('recognises an Android app from its manifest', () => {
    const files = {
      'android/app/build.gradle.kts': 'dependencies { implementation("androidx.core:core-ktx:1.13.0") }',
      'android/app/src/main/AndroidManifest.xml': '<manifest/>',
      'android/app/src/main/java/com/example/MainActivity.kt': 'package com.example',
    };
    const model = analyzeArchitecture({ repoName: 'x', files: treeOf(files), contents: new Map(Object.entries(files)), importsAnalyzed: true });
    expect(model.apps.map((a) => [a.name, a.kind, a.frameworks])).toEqual([['app', 'mobile', ['Android']]]);
  });

  it('falls back to declared dependencies when code could not be read', () => {
    const contents = new Map([['server/package.json', MERN['server/package.json']]]);
    const model = analyzeArchitecture({ repoName: 'web', files: treeOf(MERN), contents, importsAnalyzed: false });
    const edges = edgeSet(model);
    expect(edges).toContain('app:server -> ext:mongodb (declared)');
    expect(edges).toContain('app:server -> ext:github (declared)');
    expect(model.edges.some((e) => e.kind === 'import')).toBe(false);
  });
});

describe('POST /api/repos/:repoId/architecture', () => {
  let user;
  let repo;

  beforeAll(async () => {
    await startTestDB();
    user = await User.create({ githubId: 1, username: 'alice', accessToken: encrypt('token') });
    repo = await Repo.create({ userId: user._id, githubRepoId: 1, fullName: 'acme/web', owner: 'acme', name: 'web' });
    github.getRepository.mockResolvedValue({ defaultBranch: 'main' });
    github.fetchRepoTree.mockResolvedValue({ sha: 'tree1', truncated: false, files: treeOf(MERN) });
    github.fetchRepoArchive.mockResolvedValue(makeTarGz(MERN));
  });

  afterAll(stopTestDB);

  it('generates once on demand, then serves the stored diagram', async () => {
    const app = createApp();
    const cookie = `cp_session=${signSession(user.id)}`;

    const before = await request(app).get(`/api/analytics/architecture?repoId=${repo.id}`).set('Cookie', cookie).expect(200);
    expect(before.body).toEqual({ available: false });

    const generated = await request(app).post(`/api/repos/${repo.id}/architecture`).set('Cookie', cookie).expect(200);
    expect(generated.body).toMatchObject({ available: true, ref: 'main', sha: 'tree1', note: null });
    expect(generated.body.apps).toHaveLength(2);
    expect(github.fetchRepoArchive).toHaveBeenCalledTimes(1);

    const stored = await request(app).get(`/api/analytics/architecture?repoId=${repo.id}`).set('Cookie', cookie).expect(200);
    expect(stored.body.edges.length).toBe(generated.body.edges.length);
    expect(github.fetchRepoArchive).toHaveBeenCalledTimes(1); // reading doesn't regenerate
  });

  it('falls back to reading config files when the repository is too large', async () => {
    github.fetchRepoTree.mockResolvedValueOnce({ sha: 'tree2', truncated: true, files: treeOf(MERN) });
    github.fetchFileText.mockImplementation(async (_c, _o, _r, path) => MERN[path] ?? null);
    const res = await request(createApp()).post(`/api/repos/${repo.id}/architecture`).set('Cookie', `cp_session=${signSession(user.id)}`).expect(200);
    expect(res.body.note).toMatch(/too large/);
    expect(res.body.stats.importsAnalyzed).toBe(false);
    expect(res.body.apps.map((a) => a.kind)).toEqual(['frontend', 'backend']);
  });
});
