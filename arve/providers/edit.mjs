// Headless edit runs started from the review page and the storyboard. The CLI is
// whichever one is selected in Settings, using that tool's own login. An API key
// cannot edit files.
import {spawn} from 'node:child_process';
import {CLI_PROVIDERS, commandExists} from './cli.mjs';
import {findProvider} from './index.mjs';
import {readSettings} from './store.mjs';
import {root} from '../../pipeline/tools.mjs';

export const NEEDS_CLI = 'Editing needs a CLI tool. An API key can chat in Ask Arve, and it cannot change the project. In Settings, connect Claude Code, the Codex CLI, or the Grok CLI.';

function fail(message, extra = {}) {
  const error = new Error(message);
  Object.assign(error, extra);
  return error;
}

/** The command Settings says should apply a note. Throws status 501 when it cannot. */
export function editorCommand(task) {
  const provider = findProvider(readSettings().provider);
  if (!provider || provider.kind !== 'cli' || typeof provider.editArgs !== 'function') throw fail(NEEDS_CLI, {status: 501, needsCli: true});
  const command = provider.command();
  if (!commandExists(command)) throw fail(`${provider.label} is not installed. ${provider.login}`, {status: 501, prompt: task});
  const prompt = `${provider.editGuide}\n\n${task}`;
  return {command, args: provider.editArgs(prompt), label: provider.label, format: provider.editFormat || 'text'};
}

function narrateLine(format, line, say) {
  const text = line.trim();
  if (!text) return;
  if (format !== 'claude-stream' && format !== 'json') { say(text.slice(0, 500)); return; }
  let event;
  try { event = JSON.parse(text); } catch { say(text.slice(0, 500)); return; }
  if (format === 'claude-stream') {
    for (const part of event.type === 'assistant' ? event.message?.content ?? [] : []) {
      if (part.type === 'text' && part.text?.trim()) say(part.text.trim());
      else if (part.type === 'tool_use') say(`→ ${part.input?.command ?? `${part.name} ${part.input?.file_path ?? ''}`.trim()}`);
    }
    if (event.type === 'result' && event.is_error) say(`Error: ${event.result ?? event.subtype ?? 'the edit failed'}`);
    return;
  }
  const item = event.item ?? {};
  if ((item.type === 'agent_message' || event.type === 'agent_message') && (item.text || event.text)) say(String(item.text || event.text).trim());
  if (item.type === 'command_execution' && (item.command || item.cmd)) say(`→ ${item.command || item.cmd}`);
  if (event.type === 'error' || event.error) say(`Error: ${event.message || event.error}`);
}

/** Turn a CLI's stdout into the short lines the review page shows. */
export function narrateEditor(child, format, say) {
  let pending = '';
  child.stdout.on('data', chunk => {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) narrateLine(format, line, say);
  });
}

/** Spawn the selected CLI in the repo. The caller owns the close handler. */
export function spawnEditor(task) {
  const spec = editorCommand(task);
  const child = spawn(spec.command, spec.args, {cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true});
  return {...spec, child};
}

export const cliIds = () => CLI_PROVIDERS.map(provider => provider.id);
