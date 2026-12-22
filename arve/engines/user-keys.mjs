// Video-engine keys live in settings/user.json, which is git-ignored.
// The example file has empty fields only. This module never logs a key.
import {chmodSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {root} from '../../pipeline/tools.mjs';
import {modelsFor} from './catalog.mjs';

const EMPTY = () => ({
  selected: 'higgsfield',
  higgsfield: {keyId: '', secret: '', model: 'bytedance/seedance-2.5/text-to-video'},
  kie: {key: '', model: 'kling-4.0/reference-to-video'},
  muapi: {key: '', model: 'magi-2-text-to-video'},
  gemini: {key: '', model: 'gemini-omni-1.2-flash'},
});

export function userSettingsFile(rootDir = root) {
  return join(rootDir, 'settings', 'user.json');
}

function readUser(rootDir) {
  try {
    const parsed = JSON.parse(readFileSync(userSettingsFile(rootDir), 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function readEngines(rootDir = root) {
  const saved = readUser(rootDir).engines || {};
  const base = EMPTY();
  return {
    selected: ['higgsfield', 'kie', 'muapi', 'gemini'].includes(saved.selected) ? saved.selected : base.selected,
    higgsfield: {...base.higgsfield, ...(saved.higgsfield || {})},
    kie: {...base.kie, ...(saved.kie || {})},
    muapi: {...base.muapi, ...(saved.muapi || {})},
    gemini: {...base.gemini, ...(saved.gemini || {})},
  };
}

const last4 = value => (typeof value === 'string' && value.length >= 4 ? value.slice(-4) : '');

export function publicEngines(engines = readEngines()) {
  return {
    selected: engines.selected,
    higgsfield: {set: Boolean(engines.higgsfield.keyId && engines.higgsfield.secret), keyIdLast4: last4(engines.higgsfield.keyId), model: engines.higgsfield.model},
    kie: {set: Boolean(engines.kie.key), last4: last4(engines.kie.key), model: engines.kie.model},
    muapi: {set: Boolean(engines.muapi.key), last4: last4(engines.muapi.key), model: engines.muapi.model},
    gemini: {set: Boolean(engines.gemini.key), last4: last4(engines.gemini.key), model: engines.gemini.model},
  };
}

/** Merge a settings patch. A blank secret or key keeps the saved one. */
export function writeEngines(patch, rootDir = root) {
  const current = readEngines(rootDir);
  const selected = ['higgsfield', 'kie', 'muapi', 'gemini'].includes(patch.selected) ? patch.selected : current.selected;
  const next = {...current, selected};
  for (const id of ['kie', 'muapi', 'gemini']) {
    const incoming = patch[id] || {};
    next[id] = {
      key: incoming.key ? String(incoming.key).trim() : current[id].key,
      model: incoming.model || current[id].model,
    };
    if (incoming.model && !modelsFor(id).some(item => item.id === incoming.model)) next[id].model = current[id].model;
  }
  const hf = patch.higgsfield || {};
  next.higgsfield = {
    keyId: hf.keyId ? String(hf.keyId).trim() : current.higgsfield.keyId,
    secret: hf.secret ? String(hf.secret).trim() : current.higgsfield.secret,
    model: hf.model && modelsFor('higgsfield').some(item => item.id === hf.model) ? hf.model : (hf.model ? current.higgsfield.model : (hf.model || current.higgsfield.model)),
  };
  if (hf.model && modelsFor('higgsfield').some(item => item.id === hf.model)) next.higgsfield.model = hf.model;
  const file = userSettingsFile(rootDir);
  mkdirSync(dirname(file), {recursive: true});
  const user = readUser(rootDir);
  user.engines = next;
  writeFileSync(file, JSON.stringify(user, null, 2) + '\n', {mode: 0o600});
  try { chmodSync(file, 0o600); } catch { /* Windows applies the mode flag */ }
  return readEngines(rootDir);
}

export function credentials(provider, engines = readEngines()) {
  if (provider === 'higgsfield') return {keyId: engines.higgsfield.keyId, secret: engines.higgsfield.secret, model: engines.higgsfield.model};
  return {key: engines[provider]?.key || '', model: engines[provider]?.model || ''};
}
