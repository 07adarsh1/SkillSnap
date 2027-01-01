// See EXPERIENCE.md for the original service revision used in this comparison.
import { readFileSync } from 'node:fs';
import { jobsService as old } from '../src/services/baseline.js';
import { jobsService as current } from '../src/services/jobsService.js';
import { compareMatches } from '../src/services/experience.js';

const jobs = JSON.parse(readFileSync(new URL('../test/postings.json', import.meta.url), 'utf8'));
for (const job of jobs) {
  const run = (service, duration, skills = job.tags) => service.calculateJobMatch(
    job, skills, duration + ' of experience as a software engineer');
  const before = ['6 months','6 years'].map(d => run(old, d));
  const after = ['6 months','6 years'].map(d => run(current, d));
  const stretch = run(current, (job.years * 12 - 6) + ' months');
  const fewer = job.tags.slice(1);
  const previousWinner = before[0].match_score > run(old, '6 years', fewer).match_score;
  const improved = compareMatches(after[0], run(current, '6 years', fewer)) > 0;
  console.log([job.title, before.map(r => r.match_score).join('/'),
    after.map(r => r.experience.status).join('/'), stretch.experience.status,
    previousWinner && improved ? '6mo -> 6y' : 'check'].join(' | '));
}
