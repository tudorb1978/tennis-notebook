// Generate a separate entry for a disposable Android emulator. The normal app
// never imports the harness, and synthetic records only use a test database.
const fs = require('node:fs');
const path = require('node:path');
const target = 'output/profile';
fs.mkdirSync(target, { recursive: true });
for (const name of ['src', 'assets']) fs.cpSync(name, path.join(target, name), { recursive: true });
const app = fs.readFileSync('App.tsx', 'utf8');
const call = 'useNotebook(notebookDependencies)';
if (!app.includes(call)) throw new Error('Update the benchmark entry to match the app.');
fs.writeFileSync(target + '/App.tsx', "import { useProfile } from './profile.js';\n" + app.replace(call, 'useProfile(' + call + ')'));
fs.copyFileSync('tests/performance/profile.js', target + '/profile.js');
fs.writeFileSync(target + '/index.js', "import { registerRootComponent } from 'expo';\nimport { Benchmark } from './profile.js';\nregisterRootComponent(Benchmark);\n");
