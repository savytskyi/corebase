'use strict';
// Guards the module boundaries: no import cycles, and dependencies point one way:
// routes -> models -> emails, utils. Routes leave the database to the models. Run with `yarn test`.
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sources = ['app.js', 'controllers', 'emails', 'models', 'routes', 'utils'];

const files = sources.flatMap(function walk(entry) {
    const full = path.resolve(root, entry);
    if (!fs.statSync(full).isDirectory()) return full.endsWith('.js') ? [full] : [];
    return fs.readdirSync(full).flatMap((name) => walk(path.join(full, name)));
});

const imports = new Map(files.map((file) => [file, [...fs.readFileSync(file, 'utf8')
    .matchAll(/require\(\s*['"](\.[^'"]*)['"]\s*\)/g)]
    .map((match) => require.resolve(path.resolve(path.dirname(file), match[1])))]));

const name = (file) => path.relative(root, file);
const done = new Set();
function visit(file, trail) {
    assert.ok(!trail.includes(file), `import cycle: ${[...trail.slice(trail.indexOf(file)), file].map(name).join(' -> ')}`);
    if (done.has(file)) return;
    for (const next of imports.get(file) || []) visit(next, [...trail, file]);
    done.add(file);
}
files.forEach((file) => visit(file, []));

const forbidden = {
    models: ['routes', 'controllers'],
    emails: ['routes', 'controllers', 'models'],
    utils: ['routes', 'controllers', 'models', 'emails'],
};
const DATABASE = path.join('models', 'db.js');
// Roles are read from the database, and every layer asks for them.
const MAY_READ_DATABASE = [path.join('utils', 'authz.js')];

for (const [file, used] of imports) {
    const from = name(file);
    const layer = from.split(path.sep)[0];
    for (const target of used.map(name)) {
        if (target === DATABASE) {
            assert.ok(layer === 'models' || MAY_READ_DATABASE.includes(from), `${from} must not use the database directly`);
        } else {
            assert.ok(!forbidden[layer]?.includes(target.split(path.sep)[0]), `${from} must not import ${target}`);
        }
    }
}
console.log('architecture: ok');
