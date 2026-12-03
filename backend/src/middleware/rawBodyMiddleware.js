const rawBodyMiddleware = (req, res, next) => {
  req.rawBody = req.body !== undefined ? JSON.stringify(req.body) : '';
  next();
};

module.exports = rawBodyMiddleware;
