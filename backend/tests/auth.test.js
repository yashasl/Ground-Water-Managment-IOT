const jwt = require('jsonwebtoken');
const authenticate = require('../src/middleware/authMiddleware');
const requireAdmin = require('../src/middleware/adminMiddleware');
const userModel = require('../src/models/userModel');
const { config } = require('../src/config/env');

jest.mock('../src/models/userModel', () => ({
  findById: jest.fn(),
}));

const ISSUER = 'groundwater-management-system';

const makeToken = (overrides = {}) =>
  jwt.sign(
    {
      sub: '22222222-2222-4222-8222-222222222222',
      role: 'user',
      ...overrides,
    },
    config.jwtSecret,
    { algorithm: 'HS256', issuer: ISSUER, expiresIn: '5m' },
  );

const runMiddleware = (middleware, request) =>
  new Promise((resolve) => {
    middleware(request, {}, (error) => resolve(error));
  });

const requestWith = (token) => ({
  get: (header) => (header.toLowerCase() === 'authorization' && token ? `Bearer ${token}` : ''),
});

beforeEach(() => {
  userModel.findById.mockResolvedValue({
    id: '22222222-2222-4222-8222-222222222222',
    role: 'user',
    account_status: 'active',
  });
});

test('authenticates a valid token and attaches the current user', async () => {
  const request = requestWith(makeToken());
  const error = await runMiddleware(authenticate, request);

  expect(error).toBeUndefined();
  expect(userModel.findById).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
  expect(request.user).toMatchObject({ id: '22222222-2222-4222-8222-222222222222', role: 'user' });
});

test('rejects missing and invalid tokens', async () => {
  const missing = await runMiddleware(authenticate, requestWith(null));
  expect(missing).toMatchObject({ statusCode: 401, code: 'AUTH_REQUIRED' });

  const invalid = await runMiddleware(authenticate, requestWith('not-a-token'));
  expect(invalid).toMatchObject({ statusCode: 401, code: 'INVALID_TOKEN' });
});

test('rejects tokens from another issuer', async () => {
  const token = jwt.sign(
    { sub: '22222222-2222-4222-8222-222222222222' },
    config.jwtSecret,
    { algorithm: 'HS256', issuer: 'another-app', expiresIn: '5m' },
  );

  const error = await runMiddleware(authenticate, requestWith(token));
  expect(error).toMatchObject({ statusCode: 401, code: 'INVALID_TOKEN' });
});

test('rejects inactive accounts after token verification', async () => {
  userModel.findById.mockResolvedValue({
    id: '22222222-2222-4222-8222-222222222222',
    role: 'user',
    account_status: 'suspended',
  });

  const error = await runMiddleware(authenticate, requestWith(makeToken()));
  expect(error).toMatchObject({ statusCode: 403, code: 'ACCOUNT_INACTIVE' });
});

test('allows only administrators through the admin guard', async () => {
  const asUser = await runMiddleware(requireAdmin, { user: { role: 'user' } });
  expect(asUser).toMatchObject({ statusCode: 403, code: 'ADMIN_REQUIRED' });

  const asAdmin = await runMiddleware(requireAdmin, { user: { role: 'admin' } });
  expect(asAdmin).toBeUndefined();
});
