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

test('contextual counts match plain counts without leaking across headings', async () => {
  const count = text => engine.scoreImpactSignals(text).metricCount;
  assert.equal(count('Led a hackathon project for 50+ demo users'), 1);
  assert.equal(count('1,200 monthly active users and 40 new enterprise clients'), 2);
  assert.equal(count('2024\nProjects\n6 years of experience supporting users'), 0);
  const scan = phrase => engine.analyzeResumeVsJob('Skills\nPython, Java, React\nProjects\nBuilt software for 50+ ' + phrase);
  assert.deepEqual((await scan('demo users')).score_breakdown, (await scan('users')).score_breakdown);
});

test('duration scales to the minimum and stops there', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const scores = [];
  for (const [duration, expected] of [['6 months',2.5], ['2 years',10], ['3 years',15], ['6 years',15]]) {
    const result = await engine.analyzeResumeVsJob('Summary\n' + duration + ' of experience\nSkills\nReact\nEducation\nProjects\n- Built 3 features\n- Improved latency by 12%\n- Led 4 engineers', 'React required. Minimum 3 years of experience.');
    reconcile(result);
    assert.equal(result.score_breakdown.experience_duration.score, expected);
    assert.equal(result.score_breakdown.skills_alignment.max, 30);
    scores.push(result.ats_score);
  }
  assert.equal(scores[3] - scores[0], 12.5);
  assert.equal(scores[2], scores[3]);
});

test('alternatives and optional experience do not change weights', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  for (const [resume, target] of [
    ['6 months of experience', '3 years preferred'],
    ['6 months of experience', '3 years of experience or equivalent education'],
    ['6 months of experience', '3 years of experience not required'],
    ['6 months of experience', 'Must be available for a minimum of 12 months.'],
    ['6 months of experience', 'Minimum 12 months contract.'],
    ['6 months of experience', ''],
  ]) {
    const result = await engine.analyzeResumeVsJob(resume, target);
    reconcile(result);
    assert.equal(result.score_breakdown.experience_duration, undefined);
    assert.equal(result.score_breakdown.skills_alignment.max, 45);
  }
});

test('early career scans allow projects in place of work history', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const resume = 'Summary\nRecent graduate\nSkills\nReact\nEducation\nProjects\nBuilt an app for 50+ demo users';
  for (const job of ['', 'React internship', 'Entry-level React developer, 1 year preferred']) {
    const result = await engine.analyzeResumeVsJob(resume, job);
    reconcile(result);
    const sections = result.score_breakdown.section_coverage;
    assert.equal(sections.score, sections.max);
    assert.equal(sections.work_history_optional, true);
    assert.ok(!result.cap_reasons.some(r => r.includes('experience')));
  }
  const required = await engine.analyzeResumeVsJob(resume, 'Entry-level React developer. 1 year of experience required.');
  assert.ok(required.cap_reasons.some(r => r.includes('experience')));
});

test('a firm minimum reserves the duration budget even when dates are unclear', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const job = 'React developer. Minimum 3 years of experience.';
  const source = 'Summary\nExperience\nSkills\nReact\nEducation\nProjects\n- Built 3 features\n- Improved latency by 12%\n- Led 4 engineers\n';
  const [unknown, partial, full] = await Promise.all(['2020 - 2022', '6 months of experience', '6 years of experience']
    .map(duration => engine.analyzeResumeVsJob(source + duration, job)));
  for (const report of [unknown, partial, full]) {
    reconcile(report);
    assert.equal(report.score_breakdown.skills_alignment.max, 30);
  }
  assert.equal(unknown.experience.pending, true);
  assert.equal(unknown.experience.months, null);
  assert.equal(unknown.score_breakdown.experience_duration.pending, true);
  assert.equal(unknown.score_breakdown.experience_duration.score, 0);
  assert.equal(partial.ats_score - unknown.ats_score, 2.5);
  assert.equal(full.ats_score - unknown.ats_score, 15);
});

test('date ranges and adjacent lines do not earn phone contact points', () => {
  for (const text of ['2020 - 2022', '01-2020 - 12-2022', '2022\n2023\n2024']) {
    assert.equal(engine.scoreFormatting(text).formattingScore, 0);
  }
  for (const text of ['+91 98765 43210', '(415) 555-0100']) {
    assert.equal(engine.scoreFormatting(text).formattingScore, 2);
  }
});

test('ten role fixtures reward verified duration without changing skill budgets', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const { readFileSync } = await import('node:fs');
  const jobs = JSON.parse(readFileSync(new URL('./postings.json', import.meta.url), 'utf8'));
  assert.equal(jobs.length, 10);
  for (const job of jobs) {
    const tags = job.tags.join(', ');
    const resume = 'Summary\nExperience\nEducation\nSkills\n' + tags +
      '\nProjects\n- Built 3 features\n- Improved latency by 12%\n- Led 4 engineers\n';
    const reports = await Promise.all(['', '6 months of experience', '6 years of experience']
      .map(text => engine.analyzeResumeVsJob(resume + text, job.description + '\n' + tags)));
    for (const result of reports) {
      assert.equal(result.score_breakdown.skills_alignment.max, 30);
      reconcile(result);
    }
    const [unknown, junior, experienced] = reports.map(r => r.ats_score);
    assert.ok(unknown < junior && junior < experienced, job.title);
  }
});
