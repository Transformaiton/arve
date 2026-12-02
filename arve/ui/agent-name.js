// The name the storyboard and review pages use for the AI connected in Settings.
// A CLI connection is named (Claude Code, Codex CLI, Grok CLI). An API key cannot
// edit the project, so those pages say "your AI".
let name = 'your AI';
let canEdit = false;
let ready;

export const CLI_ONLY = 'Editing needs a CLI tool. An API key can chat in Ask Arve, and it cannot change the project. Connect Claude Code, the Codex CLI, or the Grok CLI in Settings.';

export function aiName() {
  return name;
}

export function aiCanEdit() {
  return canEdit;
}

export function loadAiName() {
  ready ??= fetch('/api/arve/bootstrap', {cache: 'no-store'})
    .then(response => response.ok ? response.json() : null)
    .then(data => {
      const provider = data?.providers?.find(item => item.id === data?.settings?.provider);
      if (provider?.kind === 'cli' && provider.label) { name = provider.label; canEdit = true; }
    })
    .catch(() => {});
  return ready;
}
