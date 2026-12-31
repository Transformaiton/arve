import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {completeApi} from './api.mjs';
import {CLI_PROVIDERS, runCli} from './cli.mjs';
import {editorCommand, NEEDS_CLI, planEdit, QUEUE_MESSAGE} from './edit.mjs';
import {publicSettings, readSettings, writeSettings} from './store.mjs';

test('a subscription CLI is driven by its stdout', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'arve-cli-'));
  const script = join(dir, 'fake-claude.mjs');
  // Node itself is the program, so this runs on Windows too (a shebang file does not).
  writeFileSync(script, 'process.stdout.write("cut the hook\\n");\n');
  const text = await runCli({command: process.execPath, args: [script, '-p', 'shorten the opening']});
  assert.equal(text, 'cut the hook');
});

test('a missing CLI is reported as not installed', async () => {
  await assert.rejects(runCli({command: join(tmpdir(), 'arve-missing-bin'), args: ['--version'], timeoutMs: 2000}), /not installed/);
});

test('the Anthropic path posts the key and reads the text', async () => {
  const seen = {};
  const fetchImpl = async (url, options) => {
    seen.url = url;
    seen.body = JSON.parse(options.body);
    seen.key = options.headers['x-api-key'];
    return {ok: true, json: async () => ({content: [{type: 'text', text: 'Try a tighter hook.'}]})};
  };
  const result = await completeApi({id: 'anthropic-api', label: 'Anthropic API key', login: 'key', defaultModel: 'claude-sonnet-4-5'}, [
    {role: 'user', content: 'the opening is long'},
  ], {key: 'sk-test', model: 'claude-sonnet-4-5', fetchImpl});
  assert.equal(result.text, 'Try a tighter hook.');
  assert.equal(seen.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(seen.key, 'sk-test');
  assert.equal(seen.body.messages.at(-1).content, 'the opening is long');
  assert.equal(seen.body.messages.some(message => message.role === 'system'), false);
});

test('an API key cannot start an edit, and each CLI has its own edit flags', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'arve-edit-')), 'arve.json');
  process.env.ARVE_SETTINGS = file;
  writeSettings({provider: 'openai-api', keys: {'openai-api': 'sk-test'}, onboarded: true, models: {}, higgsfield: {}});
  assert.throws(() => editorCommand('change the hook'), error => error.status === 501 && error.message === NEEDS_CLI);
  const claude = CLI_PROVIDERS.find(provider => provider.id === 'claude-cli').editArgs('task');
  assert.equal(claude[0], '-p');
  assert.ok(claude.includes('--permission-mode') && claude.includes('acceptEdits'));
  const codex = CLI_PROVIDERS.find(provider => provider.id === 'codex-cli').editArgs('task');
  assert.deepEqual(codex, ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--ask-for-approval', 'never', 'task']);
  const grok = CLI_PROVIDERS.find(provider => provider.id === 'grok-cli').editArgs('task');
  assert.deepEqual(grok, ['-p', 'task', '--permission-mode', 'acceptEdits']);
  assert.match(CLI_PROVIDERS.find(provider => provider.id === 'claude-cli').editGuide, /CLAUDE\.md/);
  assert.match(CLI_PROVIDERS.find(provider => provider.id === 'codex-cli').editGuide, /AGENTS\.md/);
  assert.match(CLI_PROVIDERS.find(provider => provider.id === 'grok-cli').editGuide, /\.grok-plugin/);
  const queued = planEdit('change the hook', 'demo', file.replace(/arve\.json$/, ''));
  assert.equal(queued.mode, 'queue');
  assert.equal(queued.message, QUEUE_MESSAGE);
  assert.match(readFileSync(queued.file, 'utf8'), /change the hook/);
  delete process.env.ARVE_SETTINGS;
});

test('settings keep the key on disk and hide it from the page', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'arve-settings-')), 'arve.json');
  process.env.ARVE_SETTINGS = file;
  writeSettings({provider: 'openai-api', keys: {'openai-api': 'sk-live-9876'}, onboarded: true, models: {}, higgsfield: {}});
  const stored = readSettings();
  assert.equal(stored.keys['openai-api'], 'sk-live-9876');
  const shown = publicSettings(stored);
  assert.equal(shown.keys['openai-api'].set, true);
  assert.equal(shown.keys['openai-api'].last4, '9876');
  assert.equal(JSON.stringify(shown).includes('sk-live'), false);
  delete process.env.ARVE_SETTINGS;
});

test('tour flags stay on disk and reach the page', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'arve-tour-')), 'arve.json');
  process.env.ARVE_SETTINGS = file;
  writeSettings({provider: 'grok-cli', onboarded: true, tourHomeDone: true, tourReviewDone: false, tourStoryboardDone: true, models: {}, higgsfield: {}});
  const stored = readSettings();
  assert.equal(stored.tourHomeDone, true);
  assert.equal(stored.tourReviewDone, false);
  assert.equal(stored.tourStoryboardDone, true);
  const shown = publicSettings(stored);
  assert.equal(shown.tourHomeDone, true);
  assert.equal(shown.tourReviewDone, false);
  writeSettings({...stored, provider: 'grok-cli'});
  assert.equal(readSettings().tourHomeDone, true);
  delete process.env.ARVE_SETTINGS;
});
