require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./api/auth');
const expenseRoutes = require('./api/expenses');
const limitRoutes = require('./api/limits');

const app = express();

const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'https://lumio-finance-1.onrender.com',
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, true); // permissive — restrict when a fixed domain is confirmed
      }
    },
    credentials: true,
  })
);

app.use(express.json());

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/', (req, res) => {
  res.status(200).json({
    status: 'online',
    service: 'Lumio API',
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      gastos: '/api/gastos',
      limites: '/api/limites',
      health: '/health',
    },
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/gastos', expenseRoutes);
app.use('/api/limites', limitRoutes);

module.exports = app;
