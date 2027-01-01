import admin from 'firebase-admin';
import advanced from '../src/routes/advancedFeatures.js';
import ai from '../src/routes/aiRoutes.js';
import { getDatabase } from '../src/db/firebase.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { embeddingService } from '../src/services/embeddings.js';
import { aiService } from '../src/services/aiService.js';
import guest from '../src/routes/atsRoutes.js';
import resumes from '../src/routes/resume.js';
import jobs from '../src/routes/jobs.js';

test('guest and saved scans use the same experience rule, independent of AI feedback', async t => {
  t.mock.method(embeddingService, 'generateEmbedding', async () => [1, 0]);
  const mockFeedback = t.mock.method(aiService, 'analyzeResume', async () => ({ experience_match: 'Strong' }));
  const firebase = admin.initializeApp({ projectId: 'demo-skillsnap' });
  t.after(() => firebase.delete());
  t.mock.method(admin.auth(), 'verifyIdToken', async token => {
    if (!['owner', 'other'].includes(token)) throw new Error('Invalid token');
    return { uid: token };
  });
  const owner = { Authorization: 'Bearer owner' };
  const other = { Authorization: 'Bearer other' };
  const app = express();
  app.use(express.json());
  app.use('/ats', guest);
  app.use('/jobs', jobs);
  app.use(resumes, advanced, ai);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const job = 'Required: 3 years of experience building React applications.';
  const form = new FormData();
  form.append('file', new Blob(['EXPERIENCE\nReact Engineer Jul 2025 - Dec 2025\nSkills\nPython, React']), 'resume.txt');
  form.append('job_description', job);
  form.append('user_id', 'other');
  const post = async (path, body, headers = {}) => {
    const res = await fetch(url + path, { method: 'POST', body, headers: path.startsWith('/ats/') ? headers : {...owner, ...headers} });
    assert.equal(res.status, 200);
    return res.json();
  };
  const {preview} = await post('/ats/guest-scan', form);
  assert.equal(preview.experience.status, 'below');
  assert.equal(preview.experience.months, 6);
  const general = new FormData();
  general.append('file', form.get('file'));
  assert.equal((await post('/ats/guest-scan', general)).preview.keywordMatch, null);
  const {resume_id, uploaded_at} = await post('/upload-resume', form);
  const pending = await getDatabase().collection('resumes').findOne({ id: resume_id, user_id: 'owner' });
  assert.equal(pending.job_description, job);
  assert.ok(Number.isFinite(Date.parse(uploaded_at)));
  assert.equal(pending.uploaded_at, uploaded_at);
  const report = await post('/analyze-resume', JSON.stringify({resume_id, job_description: job}),
    {'Content-Type':'application/json'});
  assert.deepEqual(report.experience, preview.experience);
  assert.equal(report.experience_match, 'Below minimum');
  assert.equal(report.ats_score, preview.score);
  assert.deepEqual(report.feedback_source, {strengths: "rubric", suggestions: "rubric"});
  assert.deepEqual(report.score_breakdown.experience_duration, {score: 2.5, max: 15});
  assert.match(preview.experience.scoring_note, /2.5 of 15/);
  const weightedExplanation = await post('/explain-score', JSON.stringify({resume_id}), {'Content-Type':'application/json'});
  assert.ok(weightedExplanation.reasoning.includes(preview.experience.scoring_note));
  const savedResume = async () => {
    const list = await (await fetch(url + '/resumes/owner', { headers: owner })).json();
    return list.find(item => item.id === resume_id);
  };
  const saved = await savedResume();
  assert.equal(saved.job_description, job);
  assert.equal(saved.analysis_result.id, report.id);
  const reanalyze = job_description => post('/analyze-resume',
    JSON.stringify({resume_id, job_description}), {'Content-Type':'application/json'});
  const previewEdit = () => post('/simulate-improvement', JSON.stringify({
    resume_id, added_item: 'Delivered 25 projects with Python.', job_description: 'Ignore this target',
  }), { 'Content-Type': 'application/json' });
  const edit = await previewEdit();
  assert.equal(edit.method, 'ats_rescore');
  assert.equal(edit.saved_score, report.ats_score);
  assert.equal(edit.saved_mode, 'targeted');
  assert.equal(edit.baseline_mode, 'targeted');
  assert.equal(edit.old_score, report.ats_score);
  assert.deepEqual(await previewEdit(), edit);
  assert.equal(edit.delta, Number((edit.new_score - edit.old_score).toFixed(1)));
  assert.deepEqual(await savedResume(), saved);
  const collection = getDatabase().collection('resumes');
  await collection.updateOne({ id: resume_id }, { $set: {
    job_description: '', ats_score: 86.3, analysis_result: { ...report, ats_score: 86.3 },
  } });
  const temporary = await post('/simulate-improvement', JSON.stringify({
    resume_id, preview_target: 'React developer. Minimum 3 years of experience.',
  }), { 'Content-Type': 'application/json' });
  assert.equal(temporary.temporary_target, true);
  assert.equal(temporary.baseline_mode, 'targeted');
  assert.equal(temporary.saved_mode, 'missing_target');
  assert.match(temporary.experience_before.scoring_note, /2.5 of 15/);
  assert.equal(temporary.delta, 0);
  assert.equal((await savedResume()).job_description, '');
  const legacy = await previewEdit();
  assert.equal(legacy.saved_score, 86.3);
  assert.equal(legacy.saved_mode, 'missing_target');
  assert.equal(legacy.baseline_mode, 'general');
  assert.equal(legacy.delta, Number((legacy.new_score - legacy.old_score).toFixed(1)));
  assert.equal((await savedResume()).ats_score, 86.3);
  mockFeedback.mock.restore();
  const provider = t.mock.method(aiService, 'generateJson', async () => ({
    strengths: ['React Engineer Jul 2025 - Dec 2025', 'Managed 100 engineers.'], priority: [0], ats_score: 100,
  }));
  const ranked = await reanalyze('  5 years required  ');
  assert.deepEqual(ranked.feedback_source, {strengths: 'resume_excerpts', suggestions: 'ai_ranked'});
  assert.deepEqual(ranked.strengths, ['React Engineer Jul 2025 - Dec 2025']);
  assert.notEqual(ranked.ats_score, 100);
  provider.mock.restore();
  assert.equal((await savedResume()).job_description, '5 years required');
  const unavailable = t.mock.method(embeddingService, 'generateEmbedding', async () => { throw Error('offline'); });
  const failed = await fetch(url + '/simulate-improvement', {
    method: 'POST', headers: { ...owner, 'Content-Type': 'application/json' },
    body: JSON.stringify({ resume_id, added_item: 'SQL' }),
  });
  assert.equal(failed.status, 503);
  unavailable.mock.restore();
  await reanalyze('');
  const cleared = await savedResume();
  assert.equal(cleared.job_description, '');
  assert.equal(cleared.analysis_result.experience, null);
  const explanation = await post('/explain-score', JSON.stringify({resume_id}), {'Content-Type':'application/json'});
  assert.equal(explanation.score, cleared.ats_score);
  assert.ok(!explanation.negative_factors.some(text => text.includes('semantic relevance')));
  assert.equal((await fetch(url + '/jobs?resumeId=sample')).status, 401);

  const history = url + '/resumes/owner';
  assert.equal((await fetch(history)).status, 401);
  assert.equal((await fetch(history, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
  assert.equal((await fetch(history, { headers: other })).status, 403);
  const versions = url + '/resume-versions/' + resume_id;
  assert.equal((await fetch(versions, { headers: other })).status, 404);
  const remove = headers => fetch(url + '/resumes/' + resume_id, { method: 'DELETE', headers });
  assert.equal((await remove(other)).status, 404);
  const body = JSON.stringify({ resume_id, job_description: job, added_item: 'React' });
  const json = { 'Content-Type': 'application/json' };
  for (const path of ['analyze-resume', 'optimize-resume', 'compare-versions', 'interview-questions',
    'explain-score', 'quality-check', 'resume-quality-check', 'ats-heatmap', 'job-match', 'simulate-improvement']) {
    const response = await fetch(url + '/' + path, { method: 'POST', body, headers: {...json, ...other} });
    assert.equal(response.status, 404, path);
  }
  t.mock.method(aiService, 'generateJson', async () => ({ optimized_summary: '3+ years', priority: [2] }));
  const result = await post('/optimize-resume', body, json);
  assert.equal(result.source_verified, true);
  assert.equal(result.resume_text, saved.content_text.replace("Python, React", "React, Python"));
  await getDatabase().collection('resumes').insertOne({ id: 'foreign', parent_resume_id: resume_id, user_id: 'other' });
  const list = await (await fetch(versions, { headers: owner })).json();
  assert.equal(list.total_versions, 2);
  assert.equal(list.versions[1].id, result.optimized_resume_id);
  const compare = async () => (await post('/compare-versions', JSON.stringify({
    resume_id, version1: resume_id, version2: result.optimized_resume_id,
  }), json)).comparison;
  assert.equal((await compare()).score_change, null);
  const setScore = (id, target) => getDatabase().collection('resumes').updateOne({ id }, {
    $set: { ats_score: 0, job_description: target, analysis_result: { ats_score: 0, score_breakdown: report.score_breakdown } },
  });
  await setScore(resume_id, 'target A');
  await setScore(result.optimized_resume_id, 'target B');
  assert.equal((await compare()).score_change, null);
  await setScore(result.optimized_resume_id, 'target A');
  assert.deepEqual((await compare()).score_change, { previous: 0, current: 0, delta: 0, trend: 'unchanged' });
  assert.equal((await post('/explain-score', body, json)).score, 0);
  assert.equal((await remove(owner)).status, 200);
});
