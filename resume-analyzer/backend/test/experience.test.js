import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resumeExperience, requirements, assessExperience, compareMatches } from '../src/services/experience.js';
import { jobsService } from '../src/services/jobsService.js';
import { getDatabase } from '../src/db/firebase.js';

const target = 'Requires 3+ years of professional software development experience.';
const postings = JSON.parse(readFileSync(new URL('./postings.json', import.meta.url), 'utf8'));

test('counts internships and overlapping dates once, excluding education, gaps and projects', () => {
  const resume = [
    'Education', 'Jan 2014 - Dec 2018', 'WORK EXPERIENCE:',
    'Intern | 01/2023 – 06/2023', 'Engineer | Apr 2023 - December 2023',
    'Engineer | Jul 2024 to Present', 'Projects', 'Jan 2019 - Dec 2022',
  ].join('\n');
  assert.equal(resumeExperience(resume, new Date('2024-12-15')), 18);
  assert.equal(resumeExperience('Education\nJan 2017 - Dec 2022'), null);
  assert.equal(resumeExperience('Experience\n2019 - 2021'), null);
  assert.equal(resumeExperience('6 months of experience'), 6);
  assert.equal(resumeExperience('6 years of experience'), 72);
});

test('distinguishes preferred, ranged, absent and alternative qualifications', () => {
  assert.equal(assessExperience(6, '3 years preferred').status, 'open');
  assert.equal(assessExperience(6, 'Preferred qualifications:\n3 years of experience').preferred, 36);
  assert.equal(assessExperience(6, 'We have served customers for 10 years.').status, 'open');
  assert.equal(assessExperience(6, '3 years of experience or equivalent education').status, 'review');
  assert.equal(requirements('2–4 years of experience').minimum, 24);
  assert.equal(requirements('18 months of experience required').minimum, 18);
  assert.equal(requirements('3 years required, 5 years preferred').minimum, 36);
});

test('stretch requires two thirds of minimum and a gap no larger than one year', () => {
  assert.deepEqual([null, 6, 12, 23, 24, 36, 72].map(m => assessExperience(m, target).status),
    ['review','below','below','below','stretch','eligible','eligible']);
  assert.equal(assessExperience(48, '6 years of experience').status, 'below');
});

test('job feed ranks by eligibility before score, limits after sorting and scopes resume lookup', async () => {
  const service = new jobsService.constructor();
  service.ensureJobs = async () => [5,3,2].map(years => ({
    title: 'Engineer', description: years + ' years of experience', tags: [years === 2 ? 'Rust' : 'SQL']
  }));
  await getDatabase().collection('resumes').insertOne({id:'sample', user_id:'owner', content_text:'2 years of experience in SQL'});
  const options = { resumeId:'sample', userId:'owner' };
  const {jobs} = await service.getJobs(options);
  assert.deepEqual(jobs.map(j => j.experience.status), ['eligible','stretch','below']);
  assert.ok(jobs[0].match_score < jobs[1].match_score);
  assert.equal(jobs[2].match_score, null);
  assert.equal((await service.getJobs({...options, limit:1})).jobs[0].experience.status, 'eligible');
  for (const opts of [{}, {...options,userId:'other'}]) {
    assert.ok((await service.getJobs(opts)).jobs.every(j => j.match_score === null && !j.experience));
  }
});

test('ten sourced requirement excerpts separate identical skills at six months and six years', () => {
  assert.equal(new Set(postings.map(p => p.url)).size, 10);
  for (const job of postings) {
    assert.equal(requirements(job.description).minimum, job.years * 12, job.title);
    const results = ['6 months','6 years'].map(duration =>
      jobsService.calculateJobMatch(job, job.tags, duration + ' of experience'));
    assert.equal(results[0].match_score, null);
    assert.equal(results[1].experience.status, 'eligible');
    assert.equal(results.sort(compareMatches)[0].experience.months, 72);
  }
});
