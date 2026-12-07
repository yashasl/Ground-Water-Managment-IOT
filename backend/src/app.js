const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { config } = require('./config/env');
const routes = require('./routes');
const webhookRoutes = require('./routes/webhookRoutes');
const { apiLimiter } = require('./middleware/rateLimiter');
const notFound = require('./middleware/notFound');
const errorMiddleware = require('./middleware/errorMiddleware');

const app = express();
const allowedOrigins = config.frontendUrl
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable('x-powered-by');

app.use(helmet());

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
  }),
);

// Must precede express.json() so the webhook sees the raw signed body.
app.use(config.apiPrefix, webhookRoutes);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(apiLimiter);

app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'API is running.',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

app.use(config.apiPrefix, routes);

app.use(notFound);
app.use(errorMiddleware);

module.exports = app;
