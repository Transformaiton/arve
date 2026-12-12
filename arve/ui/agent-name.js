// The name the storyboard and review pages use for the AI connected in Settings.
// A CLI connection is named (Claude Code, Codex CLI, Grok CLI). An API key cannot
// edit the project, so those pages say "your AI".
let name = 'your AI';
let canEdit = false;
let ready;

export const CLI_ONLY = 'Tell your agent: apply my notes';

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
      if (data?.edit?.mode === 'cli' && provider?.kind === 'cli' && provider.label) { name = provider.label; canEdit = true; }
      else if (data?.edit?.mode === 'queue' || data?.settings?.agent) { name = 'your agent'; canEdit = true; }
    })
    .catch(() => {});
  return ready;
}
