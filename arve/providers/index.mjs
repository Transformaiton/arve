// One interface over subscription CLIs and API keys. The chat panel and the
// tests talk to this file, not to a vendor.
import {API_PROVIDERS, completeApi, probeApi} from './api.mjs';
import {CLI_PROVIDERS, commandExists, completeCli, probeCli} from './cli.mjs';
import {readSettings} from './store.mjs';

export function allProviders() {
  return [...CLI_PROVIDERS, ...API_PROVIDERS];
}

export function findProvider(id) {
  return allProviders().find(provider => provider.id === id) ?? null;
}

export function describeProvider(provider, settings = readSettings()) {
  const key = settings.keys?.[provider.id] || '';
  return {
    id: provider.id,
    kind: provider.kind,
    label: provider.label,
    detail: provider.detail,
    edits: provider.edits,
    maturity: provider.maturity ?? 'ready',
    login: provider.login,
    available: provider.kind === 'cli' ? commandExists(provider.command()) : Boolean(key),
    configured: provider.kind === 'cli' ? commandExists(provider.command()) : Boolean(key),
    model: provider.kind === 'api' ? (settings.models?.[provider.id] || provider.defaultModel) : null,
  };
}

export async function probeProvider(id, settings = readSettings(), options = {}) {
  const provider = findProvider(id);
  if (!provider) return {ok: false, detail: `No provider "${id}".`};
  if (provider.kind === 'cli') return probeCli(provider);
  return probeApi(provider, {key: settings.keys?.[provider.id] || '', ...options});
}

export async function completeWith(id, messages, settings = readSettings(), options = {}) {
  const provider = findProvider(id);
  if (!provider) throw new Error(`No provider "${id}". Pick one in Settings.`);
  if (provider.kind === 'cli') return completeCli(provider, messages);
  return completeApi(provider, messages, {
    key: settings.keys?.[provider.id] || '',
    model: settings.models?.[provider.id],
    ...options,
  });
}
