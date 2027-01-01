# Experience screening in SkillSnap

The job feed compares one resume against jobs. It sorts by duration group first, then by the existing tag/title heuristic within a group. A job without a detected minimum remains in the first group. Preferences alone never exclude a match. Stretch jobs come next, followed by cases needing review and jobs below the listed minimum. The latter two groups have no match percentage. All groups are subject to the feed's normal result limit.

The guest and saved ATS reports keep the resume-quality score independent of duration. They show a separate experience assessment, so a well-formatted document can still fall short of a job minimum. Previously saved reports need a new scan.

## Assumptions

- Count each calendar month once within recognized employment sections, including internships. Use a single stated total as a fallback. Ambiguous dates or alternative requirements can require manual review.
- Use the low end of ranges. A stretch meets at least two-thirds of the requested duration and falls short by at most 12 months. These product defaults are uncalibrated.
- The English heuristics estimate total experience. They cannot reliably verify years in a specific technology, employment type, seniority, or equivalent qualifications. Review the source posting. No application is blocked.

## Controlled comparison

The ten linked employer postings in [the fixture](test/postings.json) supply short experience excerpts and selected technology tags. Titles include company names for identification. These are curated inputs, not full job pages or real hiring outcomes. The scripts compare synthetic candidate pairs for a fixed role using the feed scorer. The production UI ranks jobs for one candidate.

| Case | Original | With screening |
| --- | --- | --- |
| Six months vs six years, all tags matched | 10 ties | Six years first on 10/10 |
| Six months matches all tags, six years lacks the first tag | Six months first on 10/10 | Six years first on 10/10 |
| Six months short of the listed minimum | No stretch category | 10/10 stretch |

The sample includes four two-year minimums, one three-year minimum and five five-year minimums. It demonstrates specific regressions, not general accuracy. Test additional formats before expanding the rules.

## Reproduce

From resume-analyzer/backend with dependencies installed and the baseline commit available locally, run the tests and comparison. Use a clean checkout without a local baseline.js.

```sh
node --test test/*.test.js
git show 2f7bfeba556d20e22d0de446e10f04d25235283e:resume-analyzer/backend/src/services/jobsService.js > src/services/baseline.js
node scripts/experience-benchmark.js
rm src/services/baseline.js
```

The API test uses the in-memory database with mocked embeddings and AI output. It requires no production credentials.
