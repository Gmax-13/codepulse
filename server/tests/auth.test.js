import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { startTestDB, clearTestDB, stopTestDB } from './helpers/db.js';

vi.mock('../src/services/githubService.js', async (importOriginal) => ({
  ...(await importOriginal()),
  exchangeCodeForToken: vi.fn(async () => 'gho_secret_token'),
  getAuthenticatedUser: vi.fn(async () => ({
    githubId: 42,
    username: 'octocat',
    name: 'The Octocat',
    avatar: 'https://avatars.example/octocat.png',
  })),
}));

const { createApp } = await import('../src/app.js');
const { User } = await import('../src/models/User.js');
const { encrypt, decrypt } = await import('../src/services/cryptoService.js');
const { signSession } = await import('../src/middleware/auth.js');

const app = createApp();

beforeAll(startTestDB);
beforeEach(clearTestDB);
afterAll(stopTestDB);

/** Runs the OAuth start step and returns the agent (holding the state cookie) and the state value. */
async function startLogin() {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/github').expect(302);
  const state = new URL(res.headers.location).searchParams.get('state');
  return { agent, res, state };
}

describe('token encryption (AES-256-GCM)', () => {
  it('round-trips and never stores plaintext', () => {
    const cipher = encrypt('gho_abc123');
    expect(cipher).not.toContain('gho_abc123');
    expect(decrypt(cipher)).toBe('gho_abc123');
  });

  it('uses a fresh IV for every encryption', () => {
    expect(encrypt('same')).not.toBe(encrypt('same'));
  });

  it('rejects tampered ciphertext', () => {
    const [iv, tag, data] = encrypt('gho_abc123').split(':');
    const tampered = Buffer.from(data, 'base64');
    tampered[0] ^= 0xff;
    expect(() => decrypt([iv, tag, tampered.toString('base64')].join(':'))).toThrow();
  });
});

describe('GitHub OAuth flow', () => {
  it('redirects to GitHub with a state and sets an httpOnly state cookie', async () => {
    const { res, state } = await startLogin();
    expect(res.headers.location).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize\?/);
    expect(state).toMatch(/^[a-f0-9]{48}$/);
    expect(res.headers['set-cookie'].join(';')).toMatch(/cp_oauth_state=.*HttpOnly/i);
  });

  it('rejects a callback whose state does not match', async () => {
    const { agent } = await startLogin();
    const res = await agent.get('/api/auth/github/callback?code=abc&state=forged').expect(302);
    expect(res.headers.location).toBe('http://localhost:5173/login?error=invalid_state');
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects a callback with no state cookie', async () => {
    const res = await request(app).get('/api/auth/github/callback?code=abc&state=anything').expect(302);
    expect(res.headers.location).toContain('error=invalid_state');
  });

  it('handles the user cancelling on GitHub', async () => {
    const res = await request(app).get('/api/auth/github/callback?error=access_denied').expect(302);
    expect(res.headers.location).toContain('error=access_denied');
  });

  it('creates the user with an encrypted token and sets a session cookie', async () => {
    const { agent, state } = await startLogin();
    const res = await agent.get(`/api/auth/github/callback?code=abc&state=${state}`).expect(302);

    expect(res.headers.location).toBe('http://localhost:5173/repos');
    expect(res.headers['set-cookie'].join(';')).toMatch(/cp_session=.*HttpOnly/i);

    const user = await User.findOne({ githubId: 42 }).select('+accessToken');
    expect(user.username).toBe('octocat');
    expect(user.accessToken).not.toBe('gho_secret_token');
    expect(decrypt(user.accessToken)).toBe('gho_secret_token');

    // The session works and never exposes the token.
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user).toMatchObject({ username: 'octocat', name: 'The Octocat' });
    expect(JSON.stringify(me.body)).not.toContain('accessToken');
    expect(JSON.stringify(me.body)).not.toContain('gho_');
  });
});

describe('session', () => {
  it('GET /me without a cookie → 401', async () => {
    const res = await request(app).get('/api/auth/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('GET /me with an invalid token → 401', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'cp_session=not-a-jwt').expect(401);
  });

  it('GET /me with a valid token returns the profile', async () => {
    const user = await User.create({ githubId: 7, username: 'dev', accessToken: encrypt('t') });
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `cp_session=${signSession(user.id)}`)
      .expect(200);
    expect(res.body.user.username).toBe('dev');
    expect(res.body.user.accessToken).toBeUndefined();
  });

  it('POST /logout clears the session cookie', async () => {
    const res = await request(app).post('/api/auth/logout').expect(204);
    expect(res.headers['set-cookie'].join(';')).toMatch(/cp_session=;/);
  });

  it('protected routes require authentication', async () => {
    await request(app).get('/api/repos').expect(401);
    await request(app).get('/api/analytics/summary?repoId=507f1f77bcf86cd799439011').expect(401);
  });
});

describe('database outages', () => {
  it('reports an unreachable database as 503 with a clear message', async () => {
    const { errorHandler } = await import('../src/middleware/errorHandler.js');
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const err = Object.assign(new Error('getaddrinfo ENOTFOUND shard.mongodb.net'), { name: 'MongoNetworkError' });
    errorHandler(err, { method: 'GET', originalUrl: '/api/auth/me' }, res, () => {});
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json.mock.calls[0][0].error.code).toBe('DB_UNAVAILABLE');
  });
});
