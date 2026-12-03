const { generateReadingId } = require('../../src/utils/generateReadingId');

test('generates reading ids with the expected prefix', () => {
  const id = generateReadingId();
  expect(id).toMatch(/^reading_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
});

test('generates unique reading ids', () => {
  const first = generateReadingId();
  const second = generateReadingId();
  expect(first).not.toBe(second);
});
