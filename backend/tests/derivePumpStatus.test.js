const { derivePumpStatus, isExpired } = require('../src/utils/derivePumpStatus');

const device = (pumpState) => ({ pump_state: pumpState });
const command = (overrides = {}) => ({
  authorized: true,
  expires_at: new Date(Date.now() + 60_000).toISOString(),
  acknowledgement_status: 'pending',
  ...overrides,
});

test('uses the observed device state when no command exists', () => {
  expect(derivePumpStatus(device('unknown'), null)).toBe('unknown');
  expect(derivePumpStatus(device('restricted'), null)).toBe('restricted');
  expect(derivePumpStatus(device('allowed'), null)).toBe('allowed');
});

test('authorizes only an unexpired, successfully applied command', () => {
  expect(derivePumpStatus(device('allowed'), command({ acknowledgement_status: 'acknowledged' }))).toBe(
    'allowed',
  );
  expect(derivePumpStatus(device('allowed'), command({ acknowledgement_status: 'failed' }))).toBe(
    'restricted',
  );
  expect(derivePumpStatus(device('allowed'), command({ acknowledgement_status: 'expired' }))).toBe(
    'restricted',
  );
});

test('expired or revoked commands are restricted regardless of stale device state', () => {
  expect(
    derivePumpStatus(
      device('allowed'),
      command({ expires_at: new Date(Date.now() - 60_000).toISOString() }),
    ),
  ).toBe('restricted');
  expect(derivePumpStatus(device('allowed'), command({ authorized: false }))).toBe('restricted');
  expect(derivePumpStatus(device('allowed'), command({ authorized: false, acknowledgement_status: 'acknowledged' }))).toBe(
    'restricted',
  );
});

test('an observed restricted/fault state wins over an authorized command', () => {
  expect(derivePumpStatus(device('restricted'), command())).toBe('restricted');
});

test('expiry detection handles missing and invalid dates safely', () => {
  expect(isExpired(null)).toBe(false);
  expect(isExpired('not-a-date')).toBe(false);
  expect(isExpired(new Date(Date.now() - 1).toISOString())).toBe(true);
});
