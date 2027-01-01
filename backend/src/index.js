import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { ZodError } from 'zod';
import { pool } from './db/index.js';
import authRoutes from './routes/auth.routes.js';
import demoRoutes from './routes/demo.routes.js';
import productRoutes from './routes/product.routes.js';
import supplierRoutes from './routes/supplier.routes.js';
import opnameRoutes from './routes/opname.routes.js';
import transactionRoutes from './routes/transaction.routes.js';
import kasbonRoutes, { customersRouter } from './routes/kasbon.routes.js';
import restockRoutes from './routes/restock.routes.js';
import poRoutes from './routes/po.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import reportRoutes from './routes/report.routes.js';
import auditRoutes from './routes/audit.routes.js';
import settingsRoutes, { waSandboxRouter } from './routes/settings.routes.js';
import voiceRoutes from './routes/voice.routes.js';
import agentRoutes from './routes/agent.routes.js';

const app = express();
const PORT = Number(process.env.PORT) || 5001;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Di belakang reverse proxy Vercel agar express-rate-limit dan logging membaca IP/protokol client dengan akurat.
app.set('trust proxy', 1);

const vercelOrigins = [
  process.env.VERCEL_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
]
  .map((host) => String(host || '').trim())
  .filter(Boolean)
  .map((host) => (host.startsWith('http://') || host.startsWith('https://') ? host : `https://${host}`));

const allowedOrigins = Array.from(
  new Set(
    [
      ...String(process.env.FRONTEND_URL || 'http://localhost:5173').split(','),
      ...vercelOrigins,
    ]
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  ),
);

app.use(cors({
  origin(origin, callback) {
    // Izinkan healthcheck, curl, dan request server-to-server tanpa Origin header.
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.trim().replace(/\/+$/, '');
    if (allowedOrigins.includes(normalizedOrigin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
}));
app.use(express.json());

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      status: 'ok',
      database: 'connected',
      service: 'Notara Backend',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Health check database gagal:', err);
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      service: 'Notara Backend',
      timestamp: new Date().toISOString()
    });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/demo', demoRoutes);
app.use('/api/products', productRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/stock-opname', opnameRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/kasbon', kasbonRoutes);
app.use('/api/customers', customersRouter);
app.use('/api/restock', restockRoutes);
app.use('/api/purchase-orders', poRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/agent-logs', auditRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/wa-sandbox', waSandboxRouter);
app.use('/api/voice', voiceRoutes);
app.use('/api/agent', agentRoutes);

app.use((err, req, res, next) => {
  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: errors[0]?.message || 'Data yang dikirim tidak valid.',
      errors,
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      code: 'INVALID_JSON',
      message: 'Format JSON pada request body tidak valid.',
    });
  }

  console.error(err);
  res.status(err.status || 500).json({
    success: false,
    code: err.code || 'INTERNAL_SERVER_ERROR',
    message: err.message || 'Terjadi kesalahan pada server'
  });
});

if (!process.env.VERCEL) {
  const onServerStarted = (err) => {
    if (err) {
      console.error('Gagal menjalankan server:', err);
      process.exit(1);
    }
    const displayHost = IS_PRODUCTION ? '0.0.0.0' : 'localhost';
    console.log(`Server backend berjalan di http://${displayHost}:${PORT}`);
  };

  const server = IS_PRODUCTION
    ? app.listen(PORT, '0.0.0.0', onServerStarted)
    : app.listen(PORT, onServerStarted);

  let isShuttingDown = false;
  const gracefulShutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    server.close(() => {
      if (signal === 'SIGUSR2') {
        process.kill(process.pid, 'SIGUSR2');
        return;
      }
      process.exit(0);
    });

    // Pastikan proses tidak menggantung bila masih ada koneksi keep-alive
    setTimeout(() => {
      if (signal === 'SIGUSR2') {
        process.kill(process.pid, 'SIGUSR2');
        return;
      }
      process.exit(0);
    }, 1500).unref();
  };

  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGHUP', () => gracefulShutdown('SIGHUP'));
  process.once('SIGUSR2', () => gracefulShutdown('SIGUSR2'));
}

export default app;
