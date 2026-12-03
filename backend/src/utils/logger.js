const levels = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

const configuredLevel = process.env.LOG_LEVEL || 'info';
const configuredPriority = levels[configuredLevel] ?? levels.info;

const write = (level, message, meta) => {
  if (levels[level] > configuredPriority) {
    return;
  }

  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;

  if (meta !== undefined) {
    console[level](line, meta);
    return;
  }

  console[level](line);
};

const logger = {
  error: (message, meta) => write('error', message, meta),
  warn: (message, meta) => write('warn', message, meta),
  info: (message, meta) => write('info', message, meta),
  debug: (message, meta) => write('debug', message, meta),
};

module.exports = logger;
