// Test environment — set before any app module reads process.env.
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = 'mongodb://unused-in-tests';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.TOKEN_ENC_KEY = 'a'.repeat(64);
process.env.GITHUB_CLIENT_ID = 'test-client-id';
process.env.GITHUB_CLIENT_SECRET = 'test-client-secret';
process.env.GITHUB_CALLBACK_URL = 'http://localhost:5000/api/auth/github/callback';
