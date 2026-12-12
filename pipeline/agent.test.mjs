import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {detectAgent, recordAgent} from './agent.mjs';
import {readSettings} from '../arve/providers/store.mjs';

test('Codex, Claude Code, and Grok are recognised from their environment', () => {
  assert.equal(detectAgent({CODEX_THREAD_ID: 'thr_1'}), 'codex');
  assert.equal(detectAgent({CLAUDECODE: '1'}), 'claude');
  assert.equal(detectAgent({GROK_AGENT: '1'}), 'grok');
  assert.equal(detectAgent({PATH: '/usr/bin'}), '');
});

test('recording an agent selects its provider and skips onboarding', () => {
  const rootDir = mkdtempSync(join(tmpdir(), 'arve-agent-'));
  const settingsFile = join(rootDir, 'settings', 'arve.json');
  process.env.ARVE_SETTINGS = settingsFile;
  const result = recordAgent('codex', {rootDir, env: {}});
  assert.equal(result.recorded, true);
  assert.equal(result.provider, 'codex-cli');
  assert.equal(JSON.parse(readFileSync(join(rootDir, 'settings', 'user.json'), 'utf8')).agent, 'codex');
  const stored = readSettings();
  assert.equal(stored.provider, 'codex-cli');
  assert.equal(stored.agent, 'codex');
  assert.equal(stored.onboarded, true);
  delete process.env.ARVE_SETTINGS;
});
