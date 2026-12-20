import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVICE_DIR = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(SERVICE_DIR, '../..');
const PROJECT_ROOT = path.resolve(SERVER_ROOT, '..');
const WORKFLOW_SCRIPT = path.join(SERVICE_DIR, 'market_data_workflow.py');

function resolvePythonBin() {
  const envBin = process.env.PYTHON_BIN;
  if (envBin && fs.existsSync(envBin)) return envBin;
  const candidates = [
    path.join(PROJECT_ROOT, '.venv', 'bin', 'python3'),
    path.join(PROJECT_ROOT, '.venv', 'bin', 'python'),
    path.join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe'),
    path.join(SERVER_ROOT, '.venv', 'bin', 'python3'),
    path.join(SERVER_ROOT, '.venv', 'bin', 'python'),
    path.join(SERVER_ROOT, '.venv', 'Scripts', 'python.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

const pyBin = resolvePythonBin();
const res = spawnSync(pyBin, [WORKFLOW_SCRIPT, ...process.argv.slice(2)], {
  stdio: 'inherit',
  cwd: PROJECT_ROOT,
});
if (res.error) {
  console.error(`[data-workflow] Failed to run ${pyBin}: ${res.error.message}`);
  process.exit(2);
}
process.exit(res.status ?? 1);
