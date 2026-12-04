// Subscription CLIs. Each one is a program the user has already signed in to.
// ARVE starts it, passes the chat, and shows the reply. A website login is not
// enough: the CLI has to be installed and signed in on this computer.
import {spawn, spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';
import {cliPrompt} from './prompt.mjs';

export const CLI_PROVIDERS = [
  {
    id: 'claude-cli',
    kind: 'cli',
    label: 'Claude Code',
    detail: 'Uses the Claude plan already signed in on this computer.',
    missing: 'Claude Code is not installed on this computer. Install it, sign in once, then press Next. A claude.ai login in the browser is not enough.',
    edits: true,
    command: () => process.env.CLAUDE_BIN || resolveCommand('claude'),
    versionArgs: ['--version'],
    promptArgs: prompt => ['-p', prompt, '--output-format', 'text', '--permission-mode', 'acceptEdits'],
    editFormat: 'claude-stream',
    editGuide: 'Follow CLAUDE.md in this repository. It imports AGENTS.md. Also follow skills/make-video/SKILL.md.',
    editArgs: prompt => ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Edit,Write,Glob,Grep,Skill,Bash(npm run *),Bash(node *),Bash(python3 *),Bash(cp *),Bash(ls *),Bash(ffprobe *)'],
    login: 'Install Claude Code and sign in once on this computer.',
  },
  {
    id: 'codex-cli',
    kind: 'cli',
    label: 'Codex CLI',
    detail: 'Uses your ChatGPT plan, through the Codex program on this computer.',
    missing: 'ChatGPT in the browser is not connected. Press Install Codex, sign in once when it asks, then press Next.',
    edits: true,
    command: () => process.env.CODEX_BIN || resolveCommand('codex'),
    versionArgs: ['--version'],
    promptArgs: prompt => ['exec', '--skip-git-repo-check', prompt],
    editFormat: 'json',
    editGuide: 'Follow AGENTS.md and skills/make-video/SKILL.md in this repository.',
    editArgs: prompt => ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--ask-for-approval', 'never', prompt],
    login: 'Install Codex and sign in once with the ChatGPT plan that includes it.',
  },
  {
    id: 'grok-cli',
    kind: 'cli',
    label: 'Grok CLI',
    detail: 'Uses your xAI plan, through the Grok program on this computer.',
    missing: 'Grok in the browser, and Grok inside Cursor, are not connected to ARVE. Install the Grok program, sign in once, then press Next.',
    edits: true,
    maturity: 'best-effort',
    command: () => process.env.GROK_BIN || resolveCommand('grok'),
    versionArgs: ['--version'],
    promptArgs: prompt => ['-p', prompt],
    editFormat: 'text',
    editGuide: 'Follow AGENTS.md, the plugin notes in .grok-plugin/, and skills/make-video/SKILL.md in this repository.',
    editArgs: prompt => ['-p', prompt, '--yes'],
    login: 'Install the Grok program and sign in once on this computer.',
  },
];

const which = command => spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], {encoding: 'utf8', windowsHide: true});

const extraDirs = () => [
  join(homedir(), '.local', 'bin'),
  join(homedir(), '.cargo', 'bin'),
  process.env.APPDATA && join(process.env.APPDATA, 'npm'),
  join(homedir(), 'AppData', 'Roaming', 'npm'),
].filter(Boolean);

/** A program name, or an absolute path when it lives in a user install folder Electron does not search. */
export function resolveCommand(name) {
  if (!name) return name;
  if (existsSync(name)) return name;
  if (which(name).status === 0) return name;
  const leaves = process.platform === 'win32' ? [`${name}.exe`, `${name}.cmd`, name] : [name];
  for (const dir of extraDirs()) for (const leaf of leaves) {
    const path = join(dir, leaf);
    if (existsSync(path)) return path;
  }
  return name;
}

export function commandExists(command) {
  if (!command) return false;
  if (existsSync(command)) return true;
  return which(command).status === 0;
}

/** Run a CLI and return its text. Rejects when the program is missing or exits with no output. */
export function runCli({command, args, cwd = root, env = process.env, timeoutMs = 600000}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {cwd, env, windowsHide: true});
    let out = '', err = '';
    const take = (soFar, chunk) => (soFar + String(chunk)).slice(-200000);
    child.stdout?.on('data', chunk => { out = take(out, chunk); });
    child.stderr?.on('data', chunk => { err = take(err, chunk); });
    const timer = setTimeout(() => { child.kill(); reject(new Error(`${command} took too long and was stopped.`)); }, timeoutMs);
    child.on('error', error => {
      clearTimeout(timer);
      reject(new Error(error.code === 'ENOENT' ? `${command} is not installed.` : error.message));
    });
    child.on('close', code => {
      clearTimeout(timer);
      const text = out.trim();
      if (code !== 0 && !text) reject(new Error((err || `${command} exited ${code}`).trim().slice(0, 2000)));
      else resolve(text || err.trim());
    });
  });
}

export async function probeCli(provider) {
  const command = provider.command();
  if (!commandExists(command)) return {ok: false, detail: provider.missing || provider.login};
  try {
    const version = await runCli({command, args: provider.versionArgs, timeoutMs: 6000});
    return {ok: true, detail: version.split('\n')[0].slice(0, 200) || `${command} is installed.`};
  } catch (error) {
    return {ok: false, detail: error.message};
  }
}

export async function completeCli(provider, messages) {
  const command = provider.command();
  const text = await runCli({command, args: provider.promptArgs(cliPrompt(messages))});
  return {text, provider: provider.id};
}
