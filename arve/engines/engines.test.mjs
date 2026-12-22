import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildRequest, probeRequest} from './catalog.mjs';
import {describeGeneration, submitGeneration, testKey} from './generate.mjs';
import {publicEngines, readEngines, writeEngines} from './user-keys.mjs';
import {listFinished} from '../../pipeline/import-video.mjs';

test('Higgsfield text and image requests use Key ID:SECRET and 9:16', () => {
  const text = buildRequest({provider: 'higgsfield', model: 'bytedance/seedance-2.5/text-to-video', prompt: 'a product spinning'});
  assert.equal(text.url, 'https://api.higgsfield.ai/bytedance/seedance-2.5/text-to-video');
  assert.equal(text.headers.authorization, 'Key ID:SECRET');
  assert.equal(text.body.aspect_ratio, '9:16');
  const image = buildRequest({provider: 'higgsfield', model: 'kling-video/v4.0/text-to-video', mode: 'image', prompt: 'she turns', imageUrl: 'https://example.com/a.jpg'});
  assert.equal(image.url, 'https://api.higgsfield.ai/kling-video/v4.0/image-to-video');
  assert.equal(image.body.image_url, 'https://example.com/a.jpg');
  assert.equal(image.model.priceLabel, 'from $0.126/s');
});

test('Kie uses a bearer token, and avatar models need a portrait and audio', () => {
  const text = buildRequest({provider: 'kie', model: 'wan/3-0-video', prompt: 'a cat on a roof'});
  assert.equal(text.url, 'https://api.kie.ai/api/v1/jobs/createTask');
  assert.equal(text.headers.authorization, 'Bearer');
  assert.equal(text.body.model, 'wan/3-0-video');
  assert.equal(text.body.input.prompt, 'a cat on a roof');
  const avatar = buildRequest({provider: 'kie', model: 'kling/ai-avatar-standard', mode: 'avatar', prompt: 'speaking', imageUrl: 'https://example.com/face.jpg', audioUrl: 'https://example.com/line.mp3'});
  assert.equal(avatar.body.input.image_url, 'https://example.com/face.jpg');
  assert.equal(avatar.body.input.audio_url, 'https://example.com/line.mp3');
  assert.throws(() => buildRequest({provider: 'kie', model: 'kling/ai-avatar-standard', mode: 'text', prompt: 'hello'}), /text-to-video/);
});

test('muapi sends x-api-key and switches Magi to image-to-video', () => {
  const text = buildRequest({provider: 'muapi', model: 'magi-2-text-to-video', prompt: 'rain'});
  assert.equal(text.url, 'https://api.muapi.ai/api/v1/magi-2-text-to-video');
  assert.equal(text.headers['x-api-key'], '');
  const image = buildRequest({provider: 'muapi', model: 'magi-2-text-to-video', mode: 'image', prompt: 'rain', imageUrl: 'https://example.com/still.jpg'});
  assert.equal(image.url, 'https://api.muapi.ai/api/v1/magi-2-image-to-video');
  const talk = buildRequest({provider: 'muapi', model: 'infinitetalk-image-to-video', mode: 'avatar', prompt: 'hello', imageUrl: 'https://example.com/p.jpg', audioUrl: 'https://example.com/a.wav'});
  assert.equal(talk.url, 'https://api.muapi.ai/api/v1/infinitetalk-image-to-video');
  assert.equal(talk.body.audio_url, 'https://example.com/a.wav');
});

test('Gemini Omni keeps at most six reference images', () => {
  const images = [1, 2, 3, 4, 5, 6, 7].map(n => `https://example.com/${n}.jpg`);
  assert.throws(() => buildRequest({provider: 'gemini', mode: 'image', prompt: 'same person', imageUrls: images}), /6 reference/);
  const ok = buildRequest({provider: 'gemini', mode: 'image', prompt: 'same person', imageUrls: images.slice(0, 6)});
  assert.equal(ok.url, 'https://generativelanguage.googleapis.com/v1beta/interactions');
  assert.equal(ok.headers['x-goog-api-key'], '');
  assert.equal(ok.body.model, 'gemini-omni-1.2-flash');
  assert.equal(ok.body.input.filter(part => part.type === 'image').length, 6);
  assert.equal(ok.model.priceLabel, 'about $0.07/s at 720p');
});

test('a bad key is reported and a missing key is not sent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'arve-engines-'));
  writeEngines({selected: 'kie', kie: {key: 'kie-secret-9999', model: 'wan/3-0-video'}}, dir);
  const stored = readEngines(dir);
  assert.equal(stored.kie.key, 'kie-secret-9999');
  assert.equal(JSON.stringify(publicEngines(stored)).includes('kie-secret'), false);
  assert.equal(publicEngines(stored).kie.last4, '9999');
  assert.equal(JSON.parse(readFileSync(join(dir, 'settings', 'user.json'), 'utf8')).engines.kie.key, 'kie-secret-9999');
  const seen = {};
  const bad = await testKey('kie', {
    engines: stored,
    fetchImpl: async (url, options) => {
      seen.url = url;
      seen.authorization = options.headers.authorization;
      return {status: 401};
    },
  });
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /rejected/);
  assert.equal(seen.authorization, 'Bearer kie-secret-9999');
  assert.equal(probeRequest('gemini').header, 'x-goog-api-key');
  const missing = await testKey('gemini', {engines: readEngines(dir)});
  assert.equal(missing.ok, false);
  assert.match(missing.detail, /Gemini API key/);
  const saved = await submitGeneration({provider: 'kie', prompt: 'ocean', project: 'demo', mode: 'text'}, {
    engines: stored,
    rootDir: dir,
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api.kie.ai/api/v1/jobs/createTask');
      assert.equal(options.headers.authorization, 'Bearer kie-secret-9999');
      assert.equal(JSON.parse(options.body).model, 'wan/3-0-video');
      return {ok: true, status: 200, json: async () => ({code: 200, msg: 'success', data: {taskId: 'task-1', state: 'waiting'}})};
    },
  });
  assert.equal(saved.saved, 'projects/demo/generated/task-1.json');
  writeFileSync(join(dir, 'projects', 'demo', 'generated', 'task-1.mp4'), 'clip');
  assert.equal(listFinished(dir).some(item => item.kind === 'generated' && item.project === 'demo'), true);
});

test('image and avatar bodies match the published fields', () => {
  const kling = buildRequest({provider: 'kie', model: 'kling-4.0/reference-to-video', mode: 'image', prompt: 'turn', imageUrl: 'https://example.com/a.jpg'});
  assert.deepEqual(kling.body.input.image_urls, ['https://example.com/a.jpg']);
  assert.match(kling.body.input.prompt, /@image_1 turn/);
  const omni = buildRequest({provider: 'kie', model: 'omnihuman-2-0', mode: 'avatar', prompt: 'hello', imageUrl: 'https://example.com/a.jpg', audioUrl: 'https://example.com/a.wav'});
  assert.deepEqual(omni.body.input.image_urls, ['https://example.com/a.jpg']);
  assert.equal(omni.body.input.enable_watermark, false);
  const frame = buildRequest({provider: 'muapi', model: 'kling-4.0-text-to-video', mode: 'image', prompt: 'walk', imageUrl: 'https://example.com/a.jpg'});
  assert.equal(frame.url, 'https://api.muapi.ai/api/v1/kling-4.0-keyframe-to-video');
  assert.equal(frame.body.image_url, 'https://example.com/a.jpg');
});

test('Alo names the selected engine and does not send without a key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arve-alo-'));
  mkdirSync(join(dir, 'settings'), {recursive: true});
  const plan = describeGeneration('Generate a video in demo: a red shoe', readEngines(dir));
  assert.equal(plan.submit, false);
  assert.match(plan.text, /Higgsfield/);
  assert.match(plan.text, /\$0\.118\/s/);
  writeEngines({selected: 'gemini', gemini: {key: 'gem-1234', model: 'gemini-omni-1.2-flash'}}, dir);
  const ready = describeGeneration('Generate a video in demo: a red shoe', readEngines(dir));
  assert.equal(ready.submit, true);
  assert.equal(ready.project, 'demo');
  assert.match(ready.text, /about \$0\.07\/s/);
  assert.match(ready.text, /Google AI Pro/);
});
