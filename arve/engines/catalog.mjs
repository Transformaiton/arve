// Request shapes for the paid video engines. Prices are the published list rates
// (the "from" or 720p text-to-video figure on each provider's pricing page).
// Nothing here opens a network connection.

export const PROVIDERS = [
  {
    id: 'higgsfield',
    label: 'Higgsfield',
    auth: 'key-pair',
    docs: 'https://docs.higgsfield.ai',
    keyHelp: 'Key id and secret from console.higgsfield.ai. Sent as Authorization: Key ID:SECRET.',
    note: '',
  },
  {
    id: 'kie',
    label: 'Kie.ai',
    auth: 'bearer',
    docs: 'https://docs.kie.ai',
    keyHelp: 'Bearer key from kie.ai. Sent as Authorization: Bearer.',
    note: '',
  },
  {
    id: 'muapi',
    label: 'muapi.ai',
    auth: 'x-api-key',
    docs: 'https://muapi.ai/docs',
    keyHelp: 'API key from muapi.ai/access-keys. Sent as the x-api-key header.',
    note: '',
  },
  {
    id: 'gemini',
    label: 'Google Gemini API',
    auth: 'google',
    docs: 'https://ai.google.dev/gemini-api/docs/omni',
    keyHelp: 'A Gemini API key from Google AI Studio.',
    note: 'A Google AI Pro plan cannot be connected directly. It includes $10 a month of API credit, which you claim in AI Studio on a personal Gmail account.',
  },
];

export const MODELS = [
  {provider: 'higgsfield', id: 'kling-video/v4.0/text-to-video', label: 'Kling 4.0', pricePerSecond: 0.126, priceLabel: 'from $0.126/s', modes: ['text', 'image'], docs: 'https://open.higgsfield.ai/models/kling-video/v4.0/text-to-video/playground'},
  {provider: 'higgsfield', id: 'kling-video/v4.0-flash/text-to-video', label: 'Kling 4.0 Flash', pricePerSecond: 0.063, priceLabel: 'from $0.063/s', modes: ['text', 'image'], docs: 'https://open.higgsfield.ai/pricing'},
  {provider: 'higgsfield', id: 'bytedance/seedance-2.5/text-to-video', label: 'Seedance 2.5', pricePerSecond: 0.118, priceLabel: 'from $0.118/s', modes: ['text', 'image'], docs: 'https://docs.higgsfield.ai/docs/models/seedance-2-5/text-to-video'},
  {provider: 'higgsfield', id: 'bytedance/seedance-2.0/text-to-video', label: 'Seedance 2.0', pricePerSecond: 0.08, priceLabel: 'from $0.080/s', modes: ['text', 'image'], docs: 'https://open.higgsfield.ai/pricing'},
  {provider: 'higgsfield', id: 'alibaba/wan-3.0/text-to-video', label: 'Wan 3.0', pricePerSecond: 0.038, priceLabel: 'from $0.038/s', modes: ['text', 'image'], docs: 'https://open.higgsfield.ai/models/alibaba/wan-3.0/text-to-video/playground'},

  {provider: 'kie', id: 'kling-4.0/reference-to-video', label: 'Kling 4.0', pricePerSecond: 0.1425, priceLabel: '$0.1425/s at 720p, no reference video', modes: ['text', 'image'], docs: 'https://docs.kie.ai/market/kling/v4-reference-to-video'},
  {provider: 'kie', id: 'bytedance/seedance-2-5', label: 'Seedance 2.5', pricePerSecond: 0.085, priceLabel: 'from $0.085/s', modes: ['text', 'image'], docs: 'https://docs.kie.ai/market/bytedance/seedance-2-5'},
  {provider: 'kie', id: 'bytedance/seedance-2-mini', label: 'Seedance 2.0 Mini', pricePerSecond: null, priceLabel: 'see kie.ai/pricing', modes: ['text', 'image'], docs: 'https://docs.kie.ai/market/bytedance/seedance-2-mini'},
  {provider: 'kie', id: 'wan/3-0-video', label: 'Wan 3.0', pricePerSecond: 0.04, priceLabel: 'from $0.04/s', modes: ['text', 'image'], docs: 'https://docs.kie.ai/market/wan/3-0-video'},
  {provider: 'kie', id: 'kling/ai-avatar-standard', label: 'Kling AI Avatar', pricePerSecond: null, priceLabel: 'billed on the audio length', modes: ['avatar'], docs: 'https://docs.kie.ai/market/kling/ai-avatar-standard'},
  {provider: 'kie', id: 'omnihuman-2-0', label: 'OmniHuman 2.0', pricePerSecond: 0.07, priceLabel: 'from $0.07/s', modes: ['avatar'], docs: 'https://kie.ai/pricing'},

  {provider: 'muapi', id: 'magi-2-text-to-video', label: 'Magi 2', pricePerSecond: 0.1, priceLabel: '$0.10/s', modes: ['text', 'image'], docs: 'https://muapi.ai/magi-2'},
  {provider: 'muapi', id: 'seedance-2.5-text-to-video', label: 'Seedance 2.5', pricePerSecond: null, priceLabel: 'scales with resolution', modes: ['text', 'image'], docs: 'https://muapi.ai/playground/seedance-2.5-text-to-video'},
  {provider: 'muapi', id: 'kling-4.0-text-to-video', label: 'Kling 4.0', pricePerSecond: null, priceLabel: '0.785 credits per call at 720p', modes: ['text', 'image'], docs: 'https://muapi.ai/playground/kling-4.0-text-to-video'},
  {provider: 'muapi', id: 'omnihuman-2-0', label: 'OmniHuman', pricePerSecond: null, priceLabel: '0.4 credits per call', modes: ['avatar'], docs: 'https://muapi.ai/playground/omnihuman-2-0'},
  {provider: 'muapi', id: 'infinitetalk-image-to-video', label: 'InfiniteTalk', pricePerSecond: null, priceLabel: '0.2 credits per call at 480p', modes: ['avatar'], docs: 'https://muapi.ai/playground/infinitetalk-image-to-video'},

  {provider: 'gemini', id: 'gemini-omni-1.2-flash', label: 'Gemini Omni 1.2 Flash', pricePerSecond: 0.07, priceLabel: 'about $0.07/s at 720p', modes: ['text', 'image'], docs: 'https://ai.google.dev/gemini-api/docs/omni', references: 6},
];

export function providerById(id) {
  return PROVIDERS.find(item => item.id === id) || null;
}

export function modelsFor(providerId) {
  return MODELS.filter(item => item.provider === providerId);
}

export function modelById(providerId, modelId) {
  return modelsFor(providerId).find(item => item.id === modelId) || null;
}

function requirePrompt(prompt) {
  const text = String(prompt || '').trim();
  if (!text) throw new Error('A prompt is required.');
  return text;
}

function higgsfieldUrl(modelId, mode) {
  if (mode === 'image') return `https://api.higgsfield.ai/${modelId.replace('text-to-video', 'image-to-video')}`;
  return `https://api.higgsfield.ai/${modelId}`;
}

function muapiSlug(modelId, mode) {
  if (mode !== 'image') return modelId;
  if (modelId === 'kling-4.0-text-to-video') return 'kling-4.0-keyframe-to-video';
  if (modelId.endsWith('-text-to-video')) return modelId.replace('-text-to-video', '-image-to-video');
  return modelId;
}

function kieInput(modelId, mode, text, images, audioUrl, aspectRatio, duration) {
  if (modelId === 'kling/ai-avatar-standard') return {image_url: images[0], audio_url: audioUrl, prompt: text};
  if (modelId === 'omnihuman-2-0') return {image_urls: images.slice(0, 1), audio_url: audioUrl, prompt: text, enable_watermark: false};
  if (modelId === 'kling-4.0/reference-to-video') {
    const input = {prompt: images.length ? `@image_1 ${text}` : text, duration, resolution: '720p', dynamic_range: 'sdr', aspect_ratio: aspectRatio};
    if (images.length) input.image_urls = images;
    return input;
  }
  if (modelId === 'wan/3-0-video') {
    const input = {prompt: text, resolution: '720P', aspect_ratio: aspectRatio, duration, audio: true};
    if (mode === 'image') input.first_frame_url = images[0];
    return input;
  }
  const input = {prompt: text, resolution: modelId.endsWith('mini') ? '480p' : '720p', aspect_ratio: aspectRatio, duration, generate_audio: false};
  if (mode === 'image') input.first_frame_url = images[0];
  return input;
}

/** The HTTP request a generation would send. No network. */
export function buildRequest({provider, model, mode = 'text', prompt, imageUrl, imageUrls, audioUrl, aspectRatio = '9:16', duration = 5} = {}) {
  const account = providerById(provider);
  if (!account) throw new Error('Pick a video engine in Settings.');
  const chosen = modelById(provider, model) || modelsFor(provider).find(item => item.modes.includes(mode));
  if (!chosen) throw new Error(`${account.label} has no model for that job.`);
  if (!chosen.modes.includes(mode)) throw new Error(`${chosen.label} on ${account.label} does not do ${mode === 'avatar' ? 'avatar or lip-sync' : mode === 'image' ? 'image-to-video' : 'text-to-video'}.`);
  const text = requirePrompt(prompt);
  const supplied = [...(imageUrls || []), imageUrl].filter(Boolean);
  if (provider === 'gemini' && supplied.length > 6) throw new Error('Gemini Omni 1.2 Flash accepts up to 6 reference images.');
  const images = supplied.slice(0, chosen.references || 1);
  if (mode === 'image' && !images.length) throw new Error('Image-to-video needs an image.');
  if (mode === 'avatar' && (!images.length || !audioUrl)) throw new Error('Avatar or lip-sync needs a portrait and an audio file.');

  if (provider === 'higgsfield') {
    const body = mode === 'image'
      ? {prompt: text, image_url: images[0], duration, resolution: '720p'}
      : {prompt: text, aspect_ratio: aspectRatio, duration, resolution: '720p', output_format: 'mp4'};
    return {method: 'POST', url: higgsfieldUrl(chosen.id, mode), headers: {authorization: 'Key ID:SECRET', 'content-type': 'application/json'}, body, model: chosen};
  }
  if (provider === 'kie') {
    return {
      method: 'POST',
      url: 'https://api.kie.ai/api/v1/jobs/createTask',
      headers: {authorization: 'Bearer', 'content-type': 'application/json'},
      body: {model: chosen.id, input: kieInput(chosen.id, mode, text, images, audioUrl, aspectRatio, duration)},
      model: chosen,
    };
  }
  if (provider === 'muapi') {
    const slug = muapiSlug(chosen.id, mode);
    const body = {prompt: text};
    if (mode !== 'avatar') { body.aspect_ratio = aspectRatio; body.duration = duration; }
    if (mode === 'image' || mode === 'avatar') body.image_url = images[0];
    if (mode === 'avatar') body.audio_url = audioUrl;
    if (chosen.id === 'omnihuman-2-0') body.enable_watermark = false;
    return {
      method: 'POST',
      url: `https://api.muapi.ai/api/v1/${slug}`,
      headers: {'x-api-key': '', 'content-type': 'application/json'},
      body,
      model: chosen,
    };
  }
  const input = [
    ...images.slice(0, 6).map(url => ({type: 'image', source_url: url})),
    {type: 'text', text},
  ];
  return {
    method: 'POST',
    url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
    headers: {'x-goog-api-key': '', 'content-type': 'application/json'},
    body: {model: 'gemini-omni-1.2-flash', input, response_format: {type: 'video', delivery: 'uri', duration: `${duration}s`, aspect_ratio: aspectRatio}},
    model: chosen,
  };
}

/** A credential check that does not start a video. */
export function probeRequest(provider) {
  if (provider === 'higgsfield') {
    return {method: 'GET', url: 'https://api.higgsfield.ai/requests/00000000-0000-0000-0000-000000000000/status', header: 'authorization'};
  }
  if (provider === 'kie') {
    return {method: 'GET', url: 'https://api.kie.ai/api/v1/jobs/recordInfo?taskId=00000000-0000-0000-0000-000000000000', header: 'authorization'};
  }
  if (provider === 'muapi') {
    return {method: 'GET', url: 'https://api.muapi.ai/api/v1/predictions/00000000/result', header: 'x-api-key'};
  }
  if (provider === 'gemini') {
    return {method: 'GET', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-omni-1.2-flash', header: 'x-goog-api-key'};
  }
  throw new Error('Unknown video engine.');
}

export function publicCatalog() {
  return {
    providers: PROVIDERS.map(({id, label, auth, docs, keyHelp, note}) => ({id, label, auth, docs, keyHelp, note})),
    models: MODELS.map(({provider, id, label, pricePerSecond, priceLabel, modes, references}) => ({provider, id, label, pricePerSecond, priceLabel, modes, references: references || 0})),
  };
}
