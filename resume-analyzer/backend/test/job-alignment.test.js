import test from 'node:test';
import assert from 'node:assert/strict';
import { jobsService } from '../src/services/jobsService.js';

const score = (title, tags, description = '') => jobsService.calculateJobMatch(
  { title, tags, description }, ['rest api', 'javascript', 'c++', 'node.js'],
  'Software Engineer. Built REST APIs with JavaScript, C++, Node.js and MongoDB.'
);

test('a writing job tagged rest has no reliable basis for a percentage', () => {
  const writer = score('Freelance Writer', ['rest'], 'Write articles and leave the rest to us.');
  assert.equal(writer.match_score, null);
  assert.deepEqual(writer.skills_matched, []);
  assert.match(writer.match_note, /job tags/);
  assert.equal(score('Freelance Writer', []).match_score, null);
  assert.equal(score('Freelance Writer', ['writing', 'rest']).match_score, 0);
});

test('API context preserves legitimate REST matches and limits one-tag confidence', () => {
  const api = score('Software Engineer', ['REST','rest'], 'Build REST APIs.');
  assert.deepEqual(api.skills_matched, ['rest']);
  assert.ok(api.match_score > 0 && api.match_score <= 60);
  assert.equal(score('Software Engineer', ['REST', 'Node.js'], 'Design RESTful services').match_score, 100);
});

test('partial words do not match but punctuation in skill names is preserved', () => {
  const result = score('Writer', ['Java','Go','C','C++','Node.js','JavaScript']);
  assert.deepEqual(result.skills_matched, ['c++','node.js','javascript']);
  assert.deepEqual(result.skills_missing, ['java','go','c']);
  assert.equal(score('Writer', ['Java', 'Go']).match_score, 0);
});
