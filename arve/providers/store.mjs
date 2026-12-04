// ARVE settings. Kept out of settings/user.json so upstream setup can rewrite that
// file without taking the AI connection with it. ARVE_SETTINGS points at a file in
// the OS user-data folder when the desktop app is installed.
import {chmodSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';

export const DEFAULT_MODELS = {
  'anthropic-api': 'claude-sonnet-4-5',
  'openai-api': 'gpt-4.1',
  'xai-api': 'grok-3',
};

const DEFAULTS = {
  onboarded: false,
  provider: 'claude-cli',
  keys: {},
  models: {...DEFAULT_MODELS},
  higgsfield: {keyId: '', secret: '', model: 'bytedance/seedance-2.5/text-to-video'},
};

export function settingsFile() {
  return process.env.ARVE_SETTINGS || join(root, 'settings', 'arve.json');
}

export function readSettings() {
  let parsed = {};
  try { parsed = JSON.parse(readFileSync(settingsFile(), 'utf8')); } catch { /* first run */ }
  return {
    onboarded: Boolean(parsed.onboarded),
    provider: typeof parsed.provider === 'string' ? parsed.provider : DEFAULTS.provider,
    keys: {...DEFAULTS.keys, ...(parsed.keys ?? {})},
    models: {...DEFAULT_MODELS, ...(parsed.models ?? {})},
    higgsfield: {...DEFAULTS.higgsfield, ...(parsed.higgsfield ?? {})},
    videoFolders: Array.isArray(parsed.videoFolders) ? parsed.videoFolders.filter(item => typeof item === 'string' && item.trim()).slice(0, 12) : [],
    styleCookies: typeof parsed.styleCookies === 'string' ? parsed.styleCookies : '',
  };
}

export function writeSettings(next) {
  const file = settingsFile();
  mkdirSync(dirname(file), {recursive: true});
  const safe = {
    onboarded: Boolean(next.onboarded),
    provider: String(next.provider || DEFAULTS.provider),
    keys: next.keys ?? {},
    models: {...DEFAULT_MODELS, ...(next.models ?? {})},
    higgsfield: {...DEFAULTS.higgsfield, ...(next.higgsfield ?? {})},
    videoFolders: Array.isArray(next.videoFolders) ? next.videoFolders.map(item => String(item).trim()).filter(Boolean).slice(0, 12) : [],
    styleCookies: typeof next.styleCookies === 'string' ? next.styleCookies : '',
  };
  writeFileSync(file, JSON.stringify(safe, null, 2) + '\n', {mode: 0o600});
  try { chmodSync(file, 0o600); } catch { /* the mode flag is enough on Windows */ }
  return readSettings();
}

const last4 = value => (typeof value === 'string' && value.length >= 4 ? value.slice(-4) : '');

/** What the browser is allowed to see. Secrets stay on disk. */
export function publicSettings(settings = readSettings()) {
  const keys = {};
  for (const id of ['anthropic-api', 'openai-api', 'xai-api']) {
    const value = settings.keys?.[id] || '';
    keys[id] = {set: Boolean(value), last4: value ? last4(value) : ''};
  }
  const field = settings.higgsfield ?? {};
  return {
    onboarded: settings.onboarded,
    provider: settings.provider,
    keys,
    models: settings.models,
    higgsfield: {
      set: Boolean(field.keyId && field.secret),
      keyIdLast4: last4(field.keyId),
      model: field.model,
    },
    videoFolders: settings.videoFolders ?? [],
    styleCookies: settings.styleCookies || '',
  };
}
