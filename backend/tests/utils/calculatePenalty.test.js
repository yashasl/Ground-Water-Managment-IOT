const { calculatePenalty } = require('../../src/utils/calculatePenalty');

test('calculates penalty for excess usage', () => {
  const result = calculatePenalty({ consumed: 11400, allowance: 10000, rate: 0.05 });

  expect(result.excess).toBe(1400);
  expect(result.penaltyAmount).toBe(70);
  expect(result.exceeded).toBe(true);
  expect(result.allowed).toBe(10000);
  expect(result.consumed).toBe(11400);
});

test('returns no penalty when consumption is within allowance', () => {
  const result = calculatePenalty({ consumed: 5000, allowance: 10000, rate: 0.05 });

  expect(result.excess).toBe(0);
  expect(result.penaltyAmount).toBe(0);
  expect(result.exceeded).toBe(false);
});

test('handles zero allowance gracefully', () => {
  const result = calculatePenalty({ consumed: 100, allowance: 0, rate: 0.05 });

  expect(result.excess).toBe(100);
  expect(result.penaltyAmount).toBe(5);
});
