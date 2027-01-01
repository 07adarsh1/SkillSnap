import test from 'node:test';
import assert from 'node:assert/strict';
import { nlpEngine as engine } from '../src/services/nlpEngine.js';
import { embeddingService } from '../src/services/embeddings.js';
import { aiService } from '../src/services/aiService.js';
import { jobAlignment } from '../src/services/jobAlignment.js';

test('repeating the demo count in the simulator adds no impact or formatting credit', async () => {
  const original = 'Summary\nSkills\nReact, SQL, Rust\nExperience\nEducation\nProjects\n- Built an app for 50+ demo users.\n- Developed API\n- Led design';
  const before = await engine.analyzeResumeVsJob(original);
  for (const extra of ['50+ demo users\n50+ demo users', '50+ demo users 50+ demo users', '• BUILT an app for 50+ DEMO users']) {
    const after = await engine.analyzeResumeVsJob(original + '\n' + extra);
    assert.deepEqual(after.score_breakdown, before.score_breakdown);
  }
  assert.equal(engine.scoreImpactSignals('50+ demo users 50+ demo users').metricCount, 1);
  assert.equal(engine.scoreImpactSignals('Trained 20 users\nOnboarded 20 users').metricCount, 2);
  assert.equal(engine.scoreImpactSignals('Reduced latency by 20%.\nIncreased sales by 20%.').metricCount, 2);
  assert.equal(engine.scoreImpactSignals('Reached 1,000 users\nReached 1000 users').metricCount, 1);
});

test('aliases share one canonical skill on both sides and in job recommendations', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const resume = 'NodeJS, Postgres, React.js, K8s, RESTful APIs, AWS, JavaScript';
  const job = 'Node.js, PostgreSQL, React, Kubernetes, REST API, Amazon Web Services, JS, K8s';
  const result = await engine.analyzeResumeVsJob(resume, job);
  assert.equal(result.matched_skills.length, 7);
  assert.deepEqual(result.missing_skills, []);
  assert.equal(result.score_breakdown.skills_alignment.score, 45);
  assert.deepEqual(engine.extractSkills('Node.js, NodeJS, Node JS'), ['node.js']);
  assert.deepEqual(engine.extractSkills('Java, C++, C#, JS'), ['c#','c++','java','javascript']);
  assert.deepEqual(jobAlignment({tags:['K8s','Kubernetes','Postgres']}, [], 'Kubernetes PostgreSQL').skills_matched, ['kubernetes','postgresql']);
});

test('a later section contributes to the normalized document vector', async t => {
  const parts = [];
  const extractor = async part => {
    parts.push(part);
    const data = new Float32Array(384);
    data[part.includes('tailmarker') ? 1 : 0] = 1;
    return { data };
  };
  extractor.tokenizer = { encode: value => value.split(' ') };
  t.mock.method(embeddingService, 'getExtractor', async () => extractor);
  const text = Array.from({ length: 630 }, (_, i) => 'project' + i).join(' ') + ' tailmarker';
  const vector = await embeddingService.generateEmbedding(text);
  assert.equal(parts.join(' '), text);
  assert.ok(parts.every(part => part.split(' ').length <= 240));
  assert.ok(vector[1] > 0 && vector[0] > 0);
  assert.ok(Math.abs(Math.hypot(...vector) - 1) < 1e-6);
  await assert.rejects(embeddingService.generateEmbedding('large '.repeat(17000)), /limit/);
});

test('AI ranks real rubric actions and only returns verified resume excerpts', async t => {
  const source = 'Built a React application for 50+ demo users.';
  const report = await engine.analyzeResumeVsJob(source);
  t.mock.method(aiService, 'generateJson', async prompt => {
    const { evidence } = JSON.parse(prompt.split('\n').at(-1));
    assert.deepEqual(evidence.breakdown, report.score_breakdown);
    return { strengths:[source, 'Won the developer award.', null], priority:[1,1,55,-1,'0'],
      improvement_tips:['Guaranteed 100 points'], resume_category:'untrusted', ats_score:100 };
  });
  const result = await aiService.analyzeResume(source, '', report);
  assert.deepEqual(result.strengths, [source]);
  assert.equal(result.improvement_tips[0], report.ai_suggestions[1]);
  assert.deepEqual(new Set(result.improvement_tips), new Set(report.ai_suggestions));
  assert.equal(result.resume_category, null);
  assert.equal(result.ats_score, undefined);
});

test('preview reuses only unchanged chunks within one request and preserves score', async t => {
  const calls = [];
  const extract = async part => {
    calls.push(part);
    const data = new Float32Array(384);
    data[0] = 1;
    data[1] = part.includes('Python') ? 1 : 0;
    return {data};
  };
  extract.tokenizer = { encode: value => value.split(' ') };
  t.mock.method(embeddingService, 'getExtractor', async () => extract);
  const source = Array.from({length: 630}, (_, n) => 'skill' + n).join(' ');
  const target = 'Python and SQL';
  const cache = new Map();
  const before = await engine.analyzeResumeVsJob(source, target, cache);
  assert.equal(calls.length, 5);
  const edited = source + '\nPython';
  const after = await engine.analyzeResumeVsJob(edited, target, cache);
  assert.equal(calls.length, 6);
  assert.equal(calls.filter(x => x === target).length, 1);
  assert.ok(after.semantic_similarity > before.semantic_similarity);
  const independent = await engine.analyzeResumeVsJob(edited, target);
  assert.deepEqual(independent, after);
  assert.equal(calls.length, 11);
});

test('AI rejects negation fragments, contact lines, invented text and repeated excerpts', async t => {
  const lines = ['Did not lead the migration project.', 'Call +91 12345 67890 today', 'Built a real web app.', 'Reach me at someone@example.org'];
  t.mock.method(aiService, 'generateJson', async () => ({
    strengths: ['lead the migration project.', lines[1], lines[2], lines[2], lines[3], 'Generated massive revenue.'],
    priority: [-1, 55, '0'],
  }));
  const source = lines.join('\n');
  const report = await engine.analyzeResumeVsJob(source);
  const response = await aiService.analyzeResume(source, '', report);
  assert.deepEqual(response.strengths, [lines[2]]);
  assert.equal(response.ranked_actions, false);
  assert.deepEqual(response.improvement_tips, [...new Set(report.ai_suggestions)]);
});
