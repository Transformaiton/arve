import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generationRequest, probeHiggsfield, submitGeneration} from './higgsfield.mjs';

test('a Seedance request is 9:16 and is not sent by itself', () => {
  const request = generationRequest({prompt: 'a product spinning on a table'});
  assert.equal(request.method, 'POST');
  assert.equal(request.url, 'https://api.higgsfield.ai/bytedance/seedance-2.5/text-to-video');
  assert.equal(request.body.aspect_ratio, '9:16');
  assert.equal(request.body.prompt, 'a product spinning on a table');
});

test('the credential check does not start a generation', async () => {
  let called = null;
  const fetchImpl = async (url, options) => {
    called = {url, authorization: options.headers.authorization};
    return {status: 404, json: async () => ({})};
  };
  const result = await probeHiggsfield({keyId: 'key-1234', secret: 'sekret', fetchImpl});
  assert.equal(result.ok, true);
  assert.match(called.url, /\/requests\/00000000-0000-0000-0000-000000000000\/status$/);
  assert.equal(called.authorization, 'Key key-1234:sekret');
  assert.equal(result.detail.includes('sekret'), false);
});

test('a rejected Higgsfield key is not described as connected', async () => {
  const result = await probeHiggsfield({keyId: 'bad', secret: 'bad', fetchImpl: async () => ({status: 401})});
  assert.equal(result.ok, false);
});

test('submitGeneration reads the request id and can be left unwired', async () => {
  const fetchImpl = async (url, options) => {
    assert.equal(url, 'https://api.higgsfield.ai/bytedance/seedance-2.5/text-to-video');
    assert.match(options.headers.authorization, /^Key /);
    return {ok: true, status: 200, json: async () => ({status: 'queued', request_id: 'req-1', status_url: 'https://api.higgsfield.ai/requests/req-1/status'})};
  };
  const result = await submitGeneration({keyId: 'id', secret: 'secret', prompt: 'ocean', fetchImpl});
  assert.equal(result.requestId, 'req-1');
  assert.equal(result.status, 'queued');
});
