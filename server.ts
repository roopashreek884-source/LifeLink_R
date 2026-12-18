import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

import publicRoutes from './src/server/routes/public.ts';
import authRoutes from './src/server/routes/auth.ts';
import donorRoutes from './src/server/routes/donors.ts';
import seekerRoutes from './src/server/routes/seekers.ts';
import requestRoutes from './src/server/routes/requests.ts';
import campRoutes from './src/server/routes/camps.ts';
import donationRoutes from './src/server/routes/donations.ts';
import inventoryRoutes from './src/server/routes/inventory.ts';
import communicationsRoutes from './src/server/routes/communications.ts';
import adminRoutes from './src/server/routes/admin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const isProd = process.env['NODE_ENV'] === 'production';
  const port = Number(process.env['PORT'] ?? 3000);

  app.set('trust proxy', 1);

  // Scoped CORS policy (never wildcard on authenticated routes)
  const allowedOrigins = (process.env['APP_URL'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || !isProd || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  // Lightweight in-memory rate limiter for API routes (prevents abuse on public contact & writes)
  const buckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', (req, res, next) => {
    const key = `${req.ip ?? 'unknown'}:${req.path.startsWith('/public/contact') ? 'contact' : 'api'}`;
    const limit = req.path.startsWith('/public/contact') ? 10 : 180;
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= limit) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    bucket.count += 1;
    next();
  });

  // Security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // REST API Routes
  app.use('/api/public', publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/donors', donorRoutes);
  app.use('/api/seekers', seekerRoutes);
  app.use('/api/blood-requests', requestRoutes);
  app.use('/api/camps', campRoutes);
  app.use('/api/donations', donationRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/communications', communicationsRoutes);
  app.use('/api/admin', adminRoutes);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'lifelink-api' });
  });

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware or static production build
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`LifeLink server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
