// Only map explicit aliases. Keep Java separate from JavaScript and Node.js.
const aliases = [
  [/\b(?:react\.?js|react js)\b/g, 'react'],
  [/\bnode[ .]?js\b/g, 'node.js'],
  [/\bnext[ .]?js\b/g, 'next.js'],
  [/\bvue[ .]?js\b/g, 'vue.js'],
  [/\b(?:java script|(?<![.])js)\b/g, 'javascript'],
  [/\btype script\b/g, 'typescript'],
  [/\bpostgres\b/g, 'postgresql'],
  [/\bk8s\b/g, 'kubernetes'],
  [/\bamazon web services\b/g, 'aws'],
  [/\bgoogle cloud(?: platform)?\b/g, 'gcp'],
  [/\brest(?:ful)?[ -]apis?\b/g, 'rest api'],
  [/\bci\s*\/\s*cd\b/g, 'ci/cd'],
  [/\bcontinuous integration and continuous (?:delivery|deployment)\b/g, 'ci/cd'],
  [/\bstructured query language\b/g, 'sql'],
  [/\bc sharp\b/g, 'c#'],
  [/\bc plus plus\b/g, 'c++'],
];

export function canonicalSkills(value) {
  let text = value.toLowerCase().replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of aliases) text = text.replace(pattern, replacement);
  return text;
}
