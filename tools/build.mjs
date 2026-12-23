#!/usr/bin/env node
// Build the installable extension into dist/: tsc compiles src/ 1:1 for GJS, then data/ is copied next to it.
import {execFileSync} from 'node:child_process';
import {cpSync, existsSync, rmSync} from 'node:fs';
import {join} from 'node:path';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
rmSync(dist, {recursive: true, force: true});
execFileSync(join(root, 'node_modules', '.bin', 'tsc'), ['-p', join(root, 'tsconfig.json')], {stdio: 'inherit'});
cpSync(join(root, 'data'), dist, {recursive: true});
for (const file of ['extension.js', 'sweep.js', 'metadata.json']) {
    if (!existsSync(join(dist, file)))
        throw new Error(`missing dist/${file}`);
}
console.log('built dist');
