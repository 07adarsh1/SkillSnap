import test from 'node:test';
import assert from 'node:assert/strict';
import { nlpEngine as engine } from '../src/services/nlpEngine.js';
import { embeddingService } from '../src/services/embeddings.js';

function reconcile(report) {
  const { total, strictness_deductions: penalties, ...rows } = report.score_breakdown;
  const earned = Object.values(rows).reduce((sum, row) => sum + row.score, 0);
  assert.equal(Object.values(rows).reduce((sum, row) => sum + row.max, 0), 100);
  assert.equal(penalties.items.reduce((sum, row) => sum + row.points, 0), penalties.requested);
  assert.equal(Number((earned - penalties.score).toFixed(1)), total.score);
  assert.equal(total.score, report.ats_score);
  assert.ok(total.score >= 0 && total.score <= 100);
}

test('only known skills count, with meaningful punctuation preserved', () => {
  assert.deepEqual(engine.extractSkills('Adarsh Singh\nEducation\nUniversity\nProjects\nPortfolio'), []);
  assert.deepEqual(engine.extractSkills('SQL.'), ['sql']);
  assert.deepEqual(engine.extractSkills('C++, C#, Node.js. CI/CD, Spring Boot.'), ['c#','c++','ci/cd','node.js','spring boot']);
  assert.deepEqual(engine.extractSkills('MySQL, NoSQL, JavaScript.'), ['javascript','mysql']);
});

test('achievement evidence excludes dates, contact numbers and tenure', () => {
  const count = text => engine.scoreImpactSignals(text).metricCount;
  assert.equal(count('Reduced latency by 40%.'), 1);
  assert.equal(count('2021 2022 2023 | 6 years | 9876543210'), 0);
  assert.equal(count('Saved ₹20,000 and $2.5k, grew to 1,500 users by 12.5 %.'), 4);
});

test('general rubric can reach 100 without semantic points', async () => {
  const resume = [
    'Summary', 'dev@example.org 9876543210', 'Software developer focused on dependable distributed systems and accessible web applications.',
    'Skills', 'React, Python, SQL, Java, C++, Git, AWS, Docker, Azure, Kubernetes, Linux, Django, Flask, Redis, MongoDB, Rust, GitHub, TypeScript',
    'Education', 'Computer Science', 'Experience', '- Built tools for 500 users and improved speed by 40%.',
    '- Led 5 engineers and reduced costs by 30%.', 'Projects', '- Designed services for 300 clients.',
    '- Automated deployments and saved $500.',
  ].join('\n');
  const result = await engine.analyzeResumeVsJob(resume, '  ');
  reconcile(result);
  assert.equal(result.ats_score, 100);
  assert.equal(result.semantic_similarity, null);
  assert.equal(result.score_breakdown.semantic_relevance, undefined);
});

test('targeted scan accounts for all deductions including previously hidden penalties', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const result = await engine.analyzeResumeVsJob('Summary\nExperience\nSkills\nEducation\nProjects\nBuilt and developed tools. Improved performance.', 'Python, React, SQL.');
  reconcile(result);
  assert.equal(result.score_breakdown.semantic_relevance.max, 15);
  assert.equal(result.score_breakdown.strictness_deductions.score, 29);
  assert.deepEqual(result.missing_skills, ['python','react','sql']);
});

test('partial scans retain the targeted rubric and deductions stop at zero', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => { throw Error('simulated outage'); });
  const result = await engine.analyzeResumeVsJob('Skills\nRust', 'Java, React, SQL');
  reconcile(result);
  assert.equal(result.semantic_unavailable, true);
  assert.equal(result.score_breakdown.semantic_relevance.score, 0);
  assert.equal(result.score_breakdown.strictness_deductions.score, 4);
  assert.equal(result.ats_score, 0);
});
