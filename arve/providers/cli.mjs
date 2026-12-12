// Subscription CLIs. Each one is a program the user has already signed in to.
// ARVE starts it, passes the chat, and shows the reply. A website login is not
// enough: the CLI has to be installed and signed in on this computer.
import {spawn, spawnSync} from 'node:child_process';
import {root} from '../../pipeline/tools.mjs';
import {cliPrompt} from './prompt.mjs';

export const CLI_PROVIDERS = [
  {
    id: 'claude-cli',
    kind: 'cli',
    label: 'Claude Code',
    detail: 'Your Claude subscription, through the Claude Code CLI already signed in on this computer.',
    edits: true,
    command: () => process.env.CLAUDE_BIN || 'claude',
    versionArgs: ['--version'],
    promptArgs: prompt => ['-p', prompt, '--output-format', 'text', '--permission-mode', 'acceptEdits'],
    editFormat: 'claude-stream',
    editGuide: 'Follow CLAUDE.md in this repository. It imports AGENTS.md. Also follow skills/make-video/SKILL.md.',
    editArgs: prompt => ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Edit,Write,Glob,Grep,Skill,Bash(npm run *),Bash(node *),Bash(python3 *),Bash(cp *),Bash(ls *),Bash(ffprobe *)'],
    login: 'Install Claude Code, then run claude once and sign in. A claude.ai browser login on its own does not connect ARVE.',
  },
  {
    id: 'codex-cli',
    kind: 'cli',
    label: 'Codex CLI',
    detail: 'Your ChatGPT subscription, through the Codex CLI. ChatGPT.com in a browser does not grant this.',
    edits: true,
    command: () => process.env.CODEX_BIN || 'codex',
    versionArgs: ['--version'],
    promptArgs: prompt => ['exec', '--skip-git-repo-check', prompt],
    editFormat: 'json',
    editGuide: 'Follow AGENTS.md and skills/make-video/SKILL.md in this repository.',
    editArgs: prompt => ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'workspace-write', '--ask-for-approval', 'never', prompt],
    login: 'Install the Codex CLI and run codex once to sign in with the ChatGPT plan that includes Codex.',
  },
  {
    id: 'grok-cli',
    kind: 'cli',
    label: 'Grok CLI',
    detail: 'Your xAI subscription, through the Grok CLI. The flag set is a best-effort default (grok -p).',
    edits: true,
    maturity: 'best-effort',
    command: () => process.env.GROK_BIN || 'grok',
    versionArgs: ['--version'],
    promptArgs: prompt => ['-p', prompt, '--permission-mode', 'dontAsk'],
    editFormat: 'text',
    editGuide: 'Follow AGENTS.md, the plugin notes in .grok-plugin/, and skills/make-video/SKILL.md in this repository.',
    editArgs: prompt => ['-p', prompt, '--permission-mode', 'acceptEdits'],
    login: 'Install the Grok CLI and sign in once. If your build uses different flags, set GROK_BIN and adjust editArgs in arve/providers/cli.mjs.',
  },
];

const which = command => spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], {encoding: 'utf8', windowsHide: true});

export function commandExists(command) {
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
  if (!commandExists(command)) return {ok: false, detail: `${command} was not found on PATH. ${provider.login}`};
  try {
    const version = await runCli({command, args: provider.versionArgs, timeoutMs: 20000});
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
