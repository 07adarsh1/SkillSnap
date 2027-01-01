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
  t.mock.method(aiService, 'analyzeResume', async () => ({ experience_match: 'Strong' }));
  const app = express();
  app.use(express.json());
  app.use('/ats', guest);
  app.use('/jobs', jobs);
  app.use(resumes);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const job = 'Required: 3 years of experience building React applications.';
  const form = new FormData();
  form.append('file', new Blob(['EXPERIENCE\nReact Engineer Jul 2025 - Dec 2025\nSkills\nReact']), 'resume.txt');
  form.append('job_description', job);
  const post = async (path, body, headers = {}) => {
    const res = await fetch(url + path, { method: 'POST', body, headers });
    assert.equal(res.status, 200);
    return res.json();
  };
  const {preview} = await post('/ats/guest-scan', form);
  assert.equal(preview.experience.status, 'below');
  assert.equal(preview.experience.months, 6);
  const {resume_id} = await post('/upload-resume', form);
  const report = await post('/analyze-resume', JSON.stringify({resume_id, job_description: job}),
    {'Content-Type':'application/json'});
  assert.deepEqual(report.experience, preview.experience);
  assert.equal(report.experience_match, 'Below minimum');
  assert.equal(report.ats_score, preview.score);
  const savedResume = async () => {
    const list = await (await fetch(url + '/resumes/anonymous')).json();
    return list.find(item => item.id === resume_id);
  };
  const saved = await savedResume();
  assert.equal(saved.job_description, job);
  assert.equal(saved.analysis_result.id, report.id);
  const reanalyze = job_description => post('/analyze-resume',
    JSON.stringify({resume_id, job_description}), {'Content-Type':'application/json'});
  await reanalyze('  5 years required  ');
  assert.equal((await savedResume()).job_description, '5 years required');
  await reanalyze('');
  const cleared = await savedResume();
  assert.equal(cleared.job_description, '');
  assert.equal(cleared.analysis_result.experience, null);
  assert.equal((await fetch(url + '/jobs?resumeId=sample')).status, 401);
});
