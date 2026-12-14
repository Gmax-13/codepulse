import { env } from './src/config/env.js';
import { connectDB } from './src/config/db.js';
import { createApp } from './src/app.js';

try {
  await connectDB(env.MONGO_URI);
  createApp().listen(env.PORT, () => {
    console.log(`CodePulse API listening on http://localhost:${env.PORT}`);
  });
} catch (err) {
  console.error('Failed to start server:', err.message);
  process.exit(1);
}
