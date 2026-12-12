// Which coding tool set ARVE up. The dashboard uses that tool for edits and does not
// ask the user to install a second one. Call: node pipeline/agent.mjs --record [--agent codex|claude|grok]
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './tools.mjs';
import {readSettings, writeSettings} from '../arve/providers/store.mjs';

export const AGENTS = {
  claude: 'claude-cli',
  codex: 'codex-cli',
  grok: 'grok-cli',
};

/** Best guess from the environment the agent left behind. An explicit --agent wins. */
export function detectAgent(env = process.env) {
  const keys = Object.keys(env);
  const has = prefix => keys.some(key => key.startsWith(prefix));
  if (env.CODEX_THREAD_ID || env.CODEX_SANDBOX || env.CODEX_SANDBOX_NETWORK_DISABLED || env.CODEX_CI || env.CODEX_HOME || has('CODEX_')) return 'codex';
  if (env.CLAUDECODE || env.CLAUDE_CODE || env.CLAUDE_CODE_ENTRYPOINT || env.CLAUDE_CODE_SSE_PORT) return 'claude';
  if (has('GROK_')) return 'grok';
  return '';
}

export function providerForAgent(agent) {
  return AGENTS[agent] || '';
}

function readUser(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Merge `agent` into settings/user.json and select that provider in settings/arve.json. */
export function recordAgent(agent, {rootDir = root, env = process.env} = {}) {
  const chosen = AGENTS[agent] ? agent : detectAgent(env);
  if (!chosen) return {agent: '', provider: readSettings().provider, recorded: false};
  const userFile = join(rootDir, 'settings', 'user.json');
  mkdirSync(dirname(userFile), {recursive: true});
  const user = readUser(userFile);
  user.agent = chosen;
  writeFileSync(userFile, JSON.stringify(user, null, 2) + '\n');
  const current = readSettings();
  writeSettings({...current, agent: chosen, provider: AGENTS[chosen], onboarded: true});
  return {agent: chosen, provider: AGENTS[chosen], recorded: true};
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : '';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const explicit = argValue('--agent');
  if (explicit && !AGENTS[explicit]) {
    console.error(`Unknown agent "${explicit}". Use claude, codex, or grok.`);
    process.exitCode = 1;
  } else if (process.argv.includes('--record')) {
    const result = recordAgent(explicit || detectAgent());
    if (!result.recorded) {
      console.log('No coding tool detected. Pass --agent claude, --agent codex, or --agent grok.');
      process.exitCode = 1;
    } else {
      console.log(`Recorded ${result.agent}. The editor will use ${result.provider} and will not ask you to install another AI tool.`);
    }
  } else {
    const found = detectAgent();
    console.log(found || 'none');
  }
}
