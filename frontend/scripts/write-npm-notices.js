'use strict';

// Writes the license and notice texts of every installed package to one file.
// The web bundle contains only some of them. Listing all is simpler than
// proving which ones, and it cannot miss one.
// Usage: node scripts/write-npm-notices.js <output>

const { existsSync, readdirSync, readFileSync, writeFileSync } = require('fs');
const { join } = require('path');

const isNotice = /^(licen[cs]e|copying|notice)([.-].*)?$/i;
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function packagesIn(modules) {
  if (!existsSync(modules)) return [];
  return readdirSync(modules, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .flatMap(({ name }) =>
      name.startsWith('@')
        ? readdirSync(join(modules, name)).map((part) => join(name, part))
        : [name],
    )
    .map((name) => join(modules, name))
    .flatMap((directory) => [
      directory,
      ...packagesIn(join(directory, 'node_modules')),
    ]);
}

const output = process.argv[2];
if (!output) throw new Error('Usage: write-npm-notices.js <output>');

// Many packages share a text word for word. Each text is written once.
const packagesByText = new Map();
const names = new Set();
for (const directory of packagesIn(join(__dirname, '../node_modules'))) {
  const manifest = join(directory, 'package.json');
  if (!existsSync(manifest)) continue;
  const { name, version, license, licenses, repository } = JSON.parse(
    readFileSync(manifest, 'utf8'),
  );
  if (!name || !version || names.has(`${name}@${version}`)) continue;
  names.add(`${name}@${version}`);
  const declared =
    [license ?? licenses]
      .flat()
      .map((item) => item?.type ?? item)
      .filter(Boolean)
      .join(' OR ') || 'no license declared';
  const texts = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && isNotice.test(entry.name))
    .map((entry) => readFileSync(join(directory, entry.name), 'utf8').trim())
    .filter(Boolean);
  if (texts.length === 0) {
    const source = repository?.url ?? repository ?? 'not stated';
    texts.push(`No license file in the package. Source: ${source}`);
  }
  for (const text of texts) {
    const users = packagesByText.get(text) ?? [];
    packagesByText.set(text, [...users, `${name}@${version} (${declared})`]);
  }
}
if (names.size === 0) throw new Error('No packages are installed');

const sections = [...packagesByText]
  .map(([text, users]) => `${users.sort(byName).join('\n')}\n\n${text}`)
  .sort(byName);
writeFileSync(
  output,
  `Licenses of the npm packages used to build this web app. Some are build tools only.\n\n${sections.join(
    `\n\n${'-'.repeat(72)}\n\n`,
  )}\n`,
);
console.log(`${names.size} packages written to ${output}`);
