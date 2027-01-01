import assert from 'node:assert/strict';
import test from 'node:test';
import { advice, validScore, qualityReview, scoringMode } from '../src/services/reportSafety.js';

test('target evidence survives a missing job description', () => {
  const legacy = { score_breakdown: { semantic_relevance: { score: 3.6 } } };
  assert.equal(scoringMode('', legacy), 'missing_target');
  assert.equal(scoringMode('React', legacy), 'targeted');
  assert.equal(scoringMode(' ', { matched_skills: [] }), 'general');
});

test('percentage validation preserves 0 and 100 without accepting invalid values', () => {
  assert.deepEqual([0, 59.6, 100].map(validScore), [true, true, true]);
  for (const value of [101, -1, '98', null, NaN, Infinity]) assert.equal(validScore(value), false);
});

test('discard unsupported point forecasts and malformed feedback', () => {
  assert.deepEqual(advice(['Gain 92 points', '+25%', 'Boost your ATS score to 105', null, 'Describe project scope.']), ['Describe project scope.']);
  assert.deepEqual(advice('Not an array'), []);
  assert.throws(() => qualityReview({}));
  assert.throws(() => qualityReview({ issues: [null] }));
  assert.deepEqual(qualityReview({ issues: [], authenticity_score: 190 }), { issues: [], overall_assessment: '' });
});
