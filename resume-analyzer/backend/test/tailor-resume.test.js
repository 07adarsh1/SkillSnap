import test from 'node:test';
import assert from 'node:assert/strict';
import { tailorResume } from '../src/services/tailorResume.js';

const source = 'SKILLS\r\nPython, React, SQL\r\nEXPERIENCE\r\nEngineer | Jul 2026 - Dec 2026\r\nBuilt dashboards for six months.';
test('only source skills move and provider claims never appear in output', async () => {
  const result = await tailorResume(source, 'React, AWS', '', async () => ({
    priority: [1, 1, -1, '2', 300, 4, null, {}, 'AWS'],
    optimized_summary: '3+ years serving 10k users', ats_improvement_score: 92,
  }));
  assert.equal(result.resume_text, source.replace('Python, React', 'React, Python'));
  assert.deepEqual(result.highlighted_lines, ['React', 'Built dashboards for six months.']);
  assert.doesNotMatch(JSON.stringify(result), /AWS|10k|3\+|92/);
});
test('unavailable ranking and malformed responses preserve the source', async () => {
  for (const generate of [async () => { throw Error(); }, async () => ({priority: 'SQL'}), async () => null]) {
    assert.equal((await tailorResume(source, 'SQL', '', generate)).resume_text, source);
  }
});
test('ambiguous skill descriptions are never rearranged', async () => {
  const text = 'Skills: Python, SQL (beginner), Java\nExample, University';
  assert.equal((await tailorResume(text, 'Java', '', async () => ({priority:[1, 0]}))).resume_text, text);
});
