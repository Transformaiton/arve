// ARVE chat settings. Kept out of settings/user.json so upstream setup can rewrite that
// file without taking the chat connection with it. Video-engine keys are the exception:
// they live in settings/user.json (arve/engines/user-keys.mjs) and are never committed.
// ARVE_SETTINGS points at a file in the OS user-data folder when the desktop app is installed.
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
  tourHomeDone: false,
  tourReviewDone: false,
  tourStoryboardDone: false,
  provider: 'claude-cli',
  agent: '',
  keys: {},
  models: {...DEFAULT_MODELS},
  efforts: {},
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
    tourHomeDone: Boolean(parsed.tourHomeDone),
    tourReviewDone: Boolean(parsed.tourReviewDone),
    tourStoryboardDone: Boolean(parsed.tourStoryboardDone),
    provider: typeof parsed.provider === 'string' ? parsed.provider : DEFAULTS.provider,
    agent: typeof parsed.agent === 'string' ? parsed.agent : DEFAULTS.agent,
    keys: {...DEFAULTS.keys, ...(parsed.keys ?? {})},
    models: {...DEFAULT_MODELS, ...(parsed.models ?? {})},
    efforts: {...(parsed.efforts ?? {})},
    higgsfield: {...DEFAULTS.higgsfield, ...(parsed.higgsfield ?? {})},
  };
}

export function writeSettings(next) {
  const file = settingsFile();
  mkdirSync(dirname(file), {recursive: true});
  const safe = {
    onboarded: Boolean(next.onboarded),
    tourHomeDone: Boolean(next.tourHomeDone),
    tourReviewDone: Boolean(next.tourReviewDone),
    tourStoryboardDone: Boolean(next.tourStoryboardDone),
    provider: String(next.provider || DEFAULTS.provider),
    agent: typeof next.agent === 'string' ? next.agent : DEFAULTS.agent,
    keys: next.keys ?? {},
    models: {...DEFAULT_MODELS, ...(next.models ?? {})},
    efforts: {...(next.efforts ?? {})},
    higgsfield: {...DEFAULTS.higgsfield, ...(next.higgsfield ?? {})},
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
    tourHomeDone: Boolean(settings.tourHomeDone),
    tourReviewDone: Boolean(settings.tourReviewDone),
    tourStoryboardDone: Boolean(settings.tourStoryboardDone),
    provider: settings.provider,
    agent: settings.agent || '',
    keys,
    models: settings.models,
    efforts: settings.efforts || {},
    higgsfield: {
      set: Boolean(field.keyId && field.secret),
      keyIdLast4: last4(field.keyId),
      model: field.model,
    },
  };
}
