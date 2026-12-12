import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeVideoComposer, videoOptions, parseVideoTaskResult, planVideoRequest, videoFollowsInputRatio, videoGenerationCredits, videoOutputSeconds, type VideoMode } from './apimartVideo.ts';
import { defaultVideoComposer } from './videoComposer.ts';

test('Seedance sends Flash model, editable options and the native ordered frame roles', () => {
  const plan = planVideoRequest({ model: 'seedance', prompt: 'Motion', seconds: 12, ratio: '21:9', options: {
    mode: 'first-last', resolution: '480p', generateAudio: false, watermark: true, seed: 0, format: 'mov',
    returnLastFrame: true, webSearch: true, moderate: true,
  } }, 2, 0, 0);
  assert.deepEqual(plan.withMedia(['first', 'last'], [], []), {
    model: 'seedance-2-5-flash', prompt: 'Motion', resolution: '480p', duration: 12, size: 'adaptive',
    generate_audio: false, watermark: true, seed: 0, output_format: 'mov', return_last_frame: true, web_search: true, nsfw_check: true,
    image_with_roles: [{ url: 'first', role: 'first_frame' }, { url: 'last', role: 'last_frame' }],
  });
  assert.throws(() => planVideoRequest({ model: 'seedance', prompt: 'edit', options: { mode: 'edit' } }, 0, 0, 0));
  assert.throws(() => planVideoRequest({ model: 'seedance', prompt: 'frames', options: { mode: 'first-last' } }, 2, 1, 0));
  const edit = planVideoRequest({ model: 'seedance', prompt: 'edit', ratio: '21:9', options: { mode: 'edit' } }, 0, 1, 0);
  assert.equal(edit.body.duration, -1);
  assert.equal(edit.body.size, 'adaptive');
  assert.equal(edit.body.omni_reference_task_type, 'edit');
  assert.deepEqual(parseVideoTaskResult({ videos: [{ url: ['https://cdn.example.com/clip.mp4'], last_frame_url: 'https://cdn.example.com/tail.png' }] }),
    { videoUrl: 'https://cdn.example.com/clip.mp4', lastFrameUrl: 'https://cdn.example.com/tail.png' });
});

test('Kling strips unsupported aspect ratio from first-frame and extend modes', () => {
  const plan = planVideoRequest({ model: 'kling', prompt: '', ratio: '21:9' }, 1, 0, 0);
  assert.deepEqual(plan.withMedia(['frame'], [], []), { model: 'kling-v4-flash', nsfw_check: false, resolution: '720p', duration: 5,
    image_with_roles: [{ url: 'frame', role: 'first_frame' }] });
  const edit = planVideoRequest({ model: 'kling', prompt: 'New sky', seconds: -1, ratio: 'auto', options: { mode: 'edit', keepAudio: true } }, 1, 1, 0);
  assert.deepEqual(edit.withMedia(['style'], ['source'], []), { model: 'kling-v4-flash', nsfw_check: false, prompt: 'New sky', resolution: '720p',
    omni_reference_task_type: 'edit', image_urls: ['style'], video_url: 'source' });
  const extend = planVideoRequest({ model: 'kling', prompt: 'Next shot', ratio: '21:9', options: { mode: 'extend' } }, 0, 1, 0);
  assert.equal(extend.body.aspect_ratio, undefined);
  const reference = planVideoRequest({ model: 'kling', prompt: 'Motion', ratio: 'auto', options: { mode: 'reference', keepAudio: true } }, 1, 1, 0);
  assert.equal(reference.body.audio_setting, 'origin');
  assert.equal(reference.body.aspect_ratio, 'auto');
});

test('MiniMax H3 distinguishes multimodal references from frame roles and rejects incompatible options', () => {
  const prompt = 'Time lapse';
  const frame = planVideoRequest({ model: 'minimax', prompt, options: { mode: 'last', resolution: '768P', watermark: true } }, 1, 0, 0);
  assert.deepEqual(frame.withMedia(['last'], [], []), { model: 'MiniMax-H3', nsfw_check: false, prompt, resolution: '768P', duration: 5, watermark: true,
    image_with_roles: [{ url: 'last', role: 'last_frame' }] });
  assert.throws(() => planVideoRequest({ model: 'minimax', prompt }, 0, 0, 1));
  assert.throws(() => planVideoRequest({ model: 'minimax', prompt, seconds: 16 }, 0, 0, 0));
  assert.throws(() => planVideoRequest({ model: 'minimax', prompt, options: { mode: 'last' } }, 1, 1, 0));
  const reference = planVideoRequest({ model: 'minimax', prompt, ratio: 'auto' }, 1, 0, 1);
  assert.deepEqual(reference.withMedia(['style'], [], ['music']), { model: 'MiniMax-H3', nsfw_check: false, prompt, resolution: '2K', duration: 5,
    watermark: false, image_urls: ['style'], audio_urls: ['music'] });
});

test('saved video nodes use only current controls for the next generation', () => {
  const legacy = { moderate: true, watermark: true, seed: 42, audioReferences: 'https://cdn.example/old.mp3', returnLastFrame: true, webSearch: true, format: 'mov', generateAudio: false };
  for (const model of ['seedance', 'kling', 'minimax'] as const) {
    const composer = normalizeVideoComposer({ model, modelOptions: { [model]: legacy }, seconds: 5, ratio: '16:9', prompt: 'Motion' });
    const options = videoOptions(composer);
    for (const key of ['moderate', 'watermark', 'seed', 'audioReferences', 'returnLastFrame', 'webSearch', 'format']) assert.ok(!(key in options));
    const body = planVideoRequest({ ...composer, options }, 0, 0, 0).withMedia([], [], []);
    assert.equal(body.nsfw_check, false);
    if (model !== 'kling') assert.equal(body.watermark, false);
    if (model === 'seedance') {
      assert.equal(body.return_last_frame, false);
      assert.equal(body.web_search, false);
      assert.equal(body.output_format, 'mp4');
      assert.equal(body.generate_audio, false);
    }
    assert.ok(!('seed' in body) && !('audio_urls' in body));
  }
});

test('Seedance uses connected images as references even when a saved node selected first and last frames', () => {
  const composer = normalizeVideoComposer({ model: 'seedance', prompt: 'Motion', ratio: '16:9', seconds: 5,
    modelOptions: { seedance: { mode: 'first-last', resolution: '480p' } } });
  const options = videoOptions(composer);
  assert.equal(options.mode, 'auto');
  const body = planVideoRequest({ ...composer, options }, 1, 0, 0).withMedia(['reference'], [], []);
  assert.equal(body.resolution, '480p');
  assert.deepEqual(body.image_urls, ['reference']);
  assert.ok(!('omni_reference_task_type' in body) && !('image_with_roles' in body));
});

test('Seedance modes survive canvas edits and reloads without overwriting the manual ratio or duration', () => {
  let composer = normalizeVideoComposer({ ...defaultVideoComposer, prompt: 'Motion', ratio: '9:16', seconds: 8 });
  function select(mode: VideoMode) {
    composer = normalizeVideoComposer({ ...composer, modelOptions: { seedance: { ...videoOptions(composer), mode } } });
    composer = normalizeVideoComposer(JSON.parse(JSON.stringify(composer)));
    const options = videoOptions(composer);
    assert.equal(options.mode, mode);
    assert.equal(composer.seconds, 8);
    assert.equal(composer.ratio, '9:16');
    assert.equal(videoOutputSeconds(composer), mode === 'edit' ? -1 : 8);
    return { ...composer, options };
  }
  const text = planVideoRequest(select('auto'), 0, 0, 0).body;
  assert.equal(text.size, '9:16');
  assert.equal(text.omni_reference_task_type, undefined);
  assert.equal(videoFollowsInputRatio(composer, true), true);
  const first = planVideoRequest(select('first'), 1, 0, 0).withMedia(['start'], [], []);
  assert.equal(videoFollowsInputRatio(composer, false), true);
  assert.deepEqual(first.image_with_roles, [{ url: 'start', role: 'first_frame' }]);
  assert.equal(first.size, 'adaptive');
  assert.equal(first.omni_reference_task_type, undefined);
  assert.equal(select('first-last').options.imageMode, 'first-last');
  for (const mode of ['edit', 'extend'] as const) {
    const input = select(mode);
    assert.equal(videoFollowsInputRatio(composer, false), true);
    assert.equal(videoGenerationCredits(composer, 1, [6]), ((mode === 'edit' ? 30 : 8) + 6) * 0.864);
    assert.throws(() => planVideoRequest(input, 1, 0, 1), /视频/);
    const payload = planVideoRequest(input, 1, 1, 1).withMedia(['style'], ['source'], ['song']);
    assert.equal(payload.size, 'adaptive');
    assert.equal(payload.duration, mode === 'edit' ? -1 : 8);
    assert.equal(payload.omni_reference_task_type, mode);
    assert.deepEqual(payload.video_urls, ['source']);
    assert.deepEqual(payload.audio_urls, ['song']);
  }
  const reference = select('reference');
  assert.equal(videoFollowsInputRatio(composer, true), false);
  const payload = planVideoRequest(reference, 1, 1, 1).withMedia(['style'], ['clip'], ['music']);
  assert.equal(payload.omni_reference_task_type, 'reference');
  assert.equal(payload.size, '9:16');
  assert.deepEqual(payload.image_urls, ['style']);
  assert.equal(planVideoRequest(reference, 0, 0, 1).body.omni_reference_task_type, 'reference');
  assert.throws(() => planVideoRequest(reference, 0, 0, 0), /参考素材/);
  assert.equal(planVideoRequest(reference, 10, 5, 5).body.duration, 8);
  for (const [images, videos, audio] of [[11, 0, 0], [0, 6, 0], [0, 0, 6]]) {
    assert.throws(() => planVideoRequest(reference, images, videos, audio), /上限/);
  }
  assert.throws(() => planVideoRequest({ ...reference, options: { mode: 'last' } }, 1, 0, 0));
});

test('Kling and MiniMax resume saved manual modes using the connected media', () => {
  for (const model of ['kling', 'minimax'] as const) {
    const composer = normalizeVideoComposer({ model, prompt: 'Motion', ratio: '16:9', seconds: 5,
      modelOptions: { [model]: { mode: model === 'kling' ? 'extend' : 'last', keepAudio: true } } });
    const options = videoOptions(composer);
    assert.equal(options.mode, 'auto');
    const input = { ...composer, options };
    const single = planVideoRequest(input, 1, 0, 0).withMedia(['image'], [], []);
    if (model === 'kling') assert.deepEqual(single.image_with_roles, [{ url: 'image', role: 'first_frame' }]);
    else assert.deepEqual(single.image_urls, ['image']);
    const reference = planVideoRequest(input, 1, 1, 0).withMedia(['image'], ['clip'], []);
    assert.deepEqual(reference.video_urls, ['clip']);
    assert.deepEqual(reference.image_urls, ['image']);
    assert.ok(!('omni_reference_task_type' in reference));
  }
});

test('the explicit image mode sends ordered first and last frames only for models that support them', () => {
  for (const model of ['seedance', 'minimax', 'kling'] as const) {
    const composer = normalizeVideoComposer({ model, prompt: 'Sunrise to sunset', seconds: 5, ratio: 'auto',
      modelOptions: { [model]: { imageMode: 'first-last' } } });
    const options = videoOptions(composer);
    const request = planVideoRequest({ ...composer, options }, 2, 0, 0).withMedia(['dawn', 'dusk'], [], []);
    if (model === 'kling') {
      assert.equal(options.imageMode, 'auto');
      assert.deepEqual(request.image_urls, ['dawn', 'dusk']);
    } else {
      assert.equal(options.imageMode, 'first-last');
      assert.deepEqual(request.image_with_roles, [{ url: 'dawn', role: 'first_frame' }, { url: 'dusk', role: 'last_frame' }]);
      assert.equal(request.image_urls, undefined);
    }
  }
});

test('Seedance audio-only keeps the selected aspect ratio and ordered audio references', async () => {
  const { validateVideoReferenceAudio, videoReferenceAudioFormat, videoReferenceAudioByteLimit } = await import('./videoReferenceAudio.ts');
  const audio = { id: 'a', url: 'blob:test', kind: 'audio' as const, name: 'music.wav', mimeType: 'audio/wav', duration: 6, size: videoReferenceAudioByteLimit };
  validateVideoReferenceAudio(Array(5).fill(audio));
  for (const change of [{ duration: 1.99 }, { duration: 30.01 }, { size: videoReferenceAudioByteLimit + 1 }]) {
    assert.throws(() => validateVideoReferenceAudio([{ ...audio, ...change }]));
  }
  const m4a = { ...audio, name: 'music.m4a', mimeType: 'audio/mp4' };
  assert.equal(videoReferenceAudioFormat(m4a, true), 'm4a');
  assert.throws(() => videoReferenceAudioFormat(m4a));
  assert.throws(() => validateVideoReferenceAudio([{ ...audio, duration: 25 }, audio]));
  const input = { model: 'seedance', prompt: 'Cut to @音频1', ratio: '9:16' };
  assert.throws(() => planVideoRequest(input, 0, 0, 6));
  const payload = planVideoRequest(input, 0, 0, 2).withMedia([], [], ['first', 'second']);
  assert.deepEqual(payload.audio_urls, ['first', 'second']);
  assert.equal(payload.size, '9:16');
  assert.equal(payload.image_urls, undefined);
});

test('MAGI-2 distinguishes text, first and last frames, and explicit mixed or image-only references', () => {
  const input = { model: 'magi', prompt: 'Motion' };
  const base = { model: 'magi-2', prompt: 'Motion', resolution: '1080p', duration: 5, generate_audio: true, nsfw_check: false };
  assert.deepEqual(planVideoRequest(input, 0, 0, 0).withMedia([], [], []), base);
  assert.deepEqual(planVideoRequest({ ...input, options: { mode: 'first' } }, 1, 0, 0).withMedia(['first'], [], []),
    { ...base, first_frame_image: 'first' });
  assert.deepEqual(planVideoRequest({ ...input, options: { mode: 'first-last' } }, 2, 0, 0).withMedia(['first', 'last'], [], []),
    { ...base, first_frame_image: 'first', last_frame_image: 'last' });
  assert.deepEqual(planVideoRequest(input, 1, 0, 0).withMedia(['style'], [], []),
    { ...base, omni_reference_task_type: 'reference', image_urls: ['style'] });
  const numbered = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);
  const images = numbered('image', 10), videos = numbered('video', 5), audio = numbered('music', 5);
  assert.deepEqual(planVideoRequest({ ...input, seconds: 30, ratio: '21:9', options: { generateAudio: false, seed: 0 } }, 10, 5, 5).withMedia(images, videos, audio),
    { ...base, duration: 30, aspect_ratio: '21:9', generate_audio: false, seed: 0,
      omni_reference_task_type: 'reference', image_urls: images, video_urls: videos, audio_urls: audio });
  for (const invalid of [{ prompt: ' ' }, { prompt: '春'.repeat(15001) }, { seconds: 3 }, { seconds: 30.5 }, { seconds: 31 },
    { options: { mode: 'edit' } }, { options: { resolution: '720p' } }, { options: { seed: 2147483648 } }]) {
    assert.throws(() => planVideoRequest({ ...input, ...invalid }, 0, 0, 0));
  }
  assert.throws(() => planVideoRequest({ ...input, ratio: '21:9', options: { mode: 'first' } }, 1, 0, 0));
  assert.throws(() => planVideoRequest({ ...input, options: { mode: 'first-last' } }, 2, 0, 1));
  for (const [imageCount, videoCount, audioCount] of [[11, 5, 5], [10, 6, 5], [10, 5, 6]]) {
    assert.throws(() => planVideoRequest(input, imageCount, videoCount, audioCount));
  }
});

test('HappyWan maps canvas controls and frame roles to the APIMart request', () => {
  const input = { model: 'happywan', prompt: 'Motion', ratio: '21:9', seconds: 45 };
  const base = { model: 'happywan', prompt: 'Motion', aspect_ratio: '21:9', duration: 45, resolution: '1080P', audio: true, nsfw_check: false };
  assert.deepEqual(planVideoRequest(input, 0, 0, 0).body, base);
  for (const [mode, roles] of [['first', ['first_frame']], ['last', ['last_frame']], ['first-last', ['first_frame', 'last_frame']]] as const) {
    const images = roles.map(role => role + '.jpg');
    assert.deepEqual(planVideoRequest({ ...input, options: { mode } }, images.length, 0, 0).withMedia(images, [], []),
      { ...base, image_with_roles: roles.map((role, index) => ({ role, url: images[index] })) });
  }
  const reference = planVideoRequest({ ...input, prompt: '', options: { generateAudio: false, resolution: '480P' } }, 1, 0, 0);
  assert.deepEqual(reference.withMedia(['style'], [], []), { model: 'happywan', aspect_ratio: '21:9', duration: 45,
    resolution: '480P', audio: false, nsfw_check: false, image_urls: ['style'], generation_type: 'reference', omni_reference_task_type: 'reference' });
  for (const mode of ['edit', 'extend']) {
    assert.deepEqual(planVideoRequest({ ...input, options: { mode } }, 0, 1, 0).withMedia([], ['clip'], []),
      { ...base, aspect_ratio: 'adaptive', duration: mode === 'edit' ? -1 : 45, omni_reference_task_type: mode, video_urls: ['clip'] });
    assert.throws(() => planVideoRequest({ ...input, options: { mode } }, 0, 0, 0));
  }
  assert.throws(() => planVideoRequest({ ...input, options: { mode: 'extend' } }, 0, 1, 1));
  assert.throws(() => planVideoRequest({ ...input, prompt: '' }, 0, 0, 0));
  for (const seconds of [1, 46, 2.5]) assert.throws(() => planVideoRequest({ ...input, seconds }, 0, 0, 0));
  assert.equal(planVideoRequest({ ...input, seconds: -1 }, 50, 10, 10).body.duration, -1);
  for (const [images, videos, audio] of [[51, 0, 0], [0, 11, 0], [0, 0, 11]]) {
    assert.throws(() => planVideoRequest(input, images, videos, audio));
  }
});
