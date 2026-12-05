import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const oldWorkflow = JSON.parse(fs.readFileSync(new URL('./ai-social-caption.json', import.meta.url), 'utf8'));
const workflow = JSON.parse(fs.readFileSync(new URL('./ai-social-caption-gemini-video.json', import.meta.url), 'utf8'));
const templateText = fs.readFileSync(new URL('../prompts/caption-templates/rh-motor-sales.md', import.meta.url), 'utf8');
const template = {
  id: 'rh-motor-sales.md',
  name: 'RH Motor Fixed Structure',
  fixedTags: [],
  tagDictionary: ['#Motor', '#Scooter', '#Yamaha', '#Honda', '#Aveta', '#Voge', '#Benelli', '#BenelliPanarea', '#MForce', '#Nova', '#Nexy', '#Ego'],
  body: templateText.replace(/^---[\s\S]*?---\s*/, '').trim(),
};
const nodeByName = name => workflow.nodes.find(node => node.name === name);
const nodeLookup = json => () => ({ first: () => ({ json }) });

test('Gemini workflow is the active webhook workflow and keeps the original contract', () => {
  assert.equal(workflow.name, 'AI Social Caption - RH Gemini Video');
  assert.equal(workflow.active, true);
  assert.equal(workflow.nodes.find(node => node.name === 'Webhook')?.parameters.path, 'ai-social-caption');
  assert.equal(oldWorkflow.name, 'AI Social Caption - RH Malaysian Malay');
  assert.equal(oldWorkflow.active, false);
  assert.equal(oldWorkflow.nodes.find(node => node.name === 'Webhook')?.parameters.path, 'ai-social-caption');
});

test('Gemini workflow keeps the existing upload path and adds local face recognition', () => {
  const types = new Set(workflow.nodes.map(node => node.type));
  assert.equal(types.has('n8n-nodes-base.executeCommand'), true);
  assert.equal(types.has('n8n-nodes-base.writeBinaryFile'), true);
  assert.ok(nodeByName('Split Media'));
  assert.equal(nodeByName('Split Media')?.parameters.fieldToSplitOut, 'media');
  assert.ok(nodeByName('Aggregate Video Analyses'));
  assert.equal(nodeByName('Download Video Binary')?.parameters.url, '={{$json.media.url}}');
  assert.equal(nodeByName('Download Video Binary')?.parameters.headerParameters?.parameters?.[0]?.name, 'Authorization');
  assert.match(nodeByName('Download Video Binary')?.parameters.headerParameters?.parameters?.[0]?.value || '', /media\.authorization/);
  assert.equal(nodeByName('Download Video Binary')?.retryOnFail, true);
  assert.equal(nodeByName('Download Video Binary')?.maxTries, 3);
  assert.equal(nodeByName('Download Video Binary')?.waitBetweenTries, 1000);
  assert.equal(nodeByName('Download Video Binary')?.parameters.options.timeout, 600000);
  assert.equal(nodeByName('Start Gemini File Upload')?.parameters.options.timeout, 600000);
  assert.equal(nodeByName('Upload Video Bytes to Gemini')?.parameters.contentType, 'binaryData');
  assert.equal(nodeByName('Upload Video Bytes to Gemini')?.parameters.options.timeout, 600000);
  assert.equal(nodeByName('Extract Caption Variables')?.type, 'n8n-nodes-base.httpRequest');
  assert.equal(nodeByName('Analyze Video with Gemini')?.parameters.url, "={{'https://generativelanguage.googleapis.com/v1beta/models/' + $json.geminiModel + ':generateContent'}}");
  assert.equal(nodeByName('Extract Caption Variables')?.parameters.url, "={{'https://generativelanguage.googleapis.com/v1beta/models/' + $json.geminiModel + ':generateContent'}}");
  assert.match(nodeByName('Prepare Gemini File Upload')?.parameters.jsCode || '', /gemini-3\.6-flash.*gemini-3\.5-flash-lite.*gemini-3\.1-flash-lite/);
  assert.equal(nodeByName('Analyze Video with Gemini')?.parameters.options.response.response.fullResponse, true);
  assert.equal(nodeByName('Analyze Video with Gemini')?.parameters.options.response.response.neverError, true);
  assert.equal(nodeByName('Extract Caption Variables')?.parameters.options.response.response.fullResponse, true);
  assert.equal(nodeByName('Extract Caption Variables')?.parameters.options.response.response.neverError, true);
  assert.equal(nodeByName('Extract Caption Variables')?.parameters.options.response.response.responseFormat, 'text');
  assert.ok(nodeByName('Gemini File Ready?'));
  assert.ok(nodeByName('Wait for Gemini File'));
  assert.ok(nodeByName('Gemini Analysis Retry?'));
  assert.ok(nodeByName('Gemini Caption Retry?'));
  assert.ok(workflow.connections['Wait for Gemini File'].main[0][0].node === 'Get Gemini File Status');
  assert.equal(workflow.connections['Gemini Analysis Retry?'].main[0][0].node, 'Analyze Video with Gemini');
  assert.equal(workflow.connections['Gemini Analysis Retry?'].main[1][0].node, 'Aggregate Video Analyses');
  assert.equal(workflow.connections['Aggregate Video Analyses'].main[0][0].node, 'Format Video Analysis and Caption');
  assert.equal(workflow.connections['Validate Video'].main[0][0].node, 'Split Media');
  assert.equal(workflow.connections['Gemini Caption Retry?'].main[0][0].node, 'Extract Caption Variables');
  assert.equal(workflow.connections['Gemini Caption Retry?'].main[1][0].node, 'Normalize Caption Variables');
  assert.deepEqual(
    workflow.connections['Normalize Face Recognition'].main[0].map(entry => entry.node),
    ['Prepare Gemini File Upload'],
  );
  assert.match(nodeByName('Prepare Face Match Path')?.parameters.jsCode || '', /temp\\\\local-subtitles/);
  assert.match(nodeByName('Prepare Face Match Path')?.parameters.jsCode || '', /input\.json\.n8nProjectRoot \|\| \$env\.N8N_PROJECT_ROOT/);
  assert.match(nodeByName('Validate Video')?.parameters.jsCode || '', /n8nProjectRoot/);
  assert.match(nodeByName('Validate Video')?.parameters.jsCode || '', /publisherProjectRoot/);
  assert.match(nodeByName('Recognize Main Actor')?.parameters.command || '', /\$json\.n8nProjectRoot \|\| \$env\.N8N_PROJECT_ROOT/);
  assert.match(nodeByName('Recognize Main Actor')?.parameters.command || '', /\$json\.publisherProjectRoot \|\| \$env\.PUBLISHER_PROJECT_ROOT/);
  assert.match(nodeByName('Recognize Main Actor')?.parameters.command || '', /recognize_actor_face\.py/);
});

test('Gemini workflow accepts all selected videos in one execution and aggregates their evidence', () => {
  const validateCode = nodeByName('Validate Video').parameters.jsCode;
  assert.doesNotMatch(validateCode, /requires exactly one video/);
  assert.match(validateCode, /media, mediaCount: media\.length/);
  const aggregateCode = nodeByName('Aggregate Video Analyses').parameters.jsCode;
  const lookup = name => ({
    all: () => name === 'Normalize Gemini Video Analysis'
      ? [{ json: { media: { name: 'one.mp4' }, stdout: JSON.stringify({ title: 'One', script: 'One script', subtitleScript: 'ONE' }) } }, { json: { media: { name: 'two.mp4' }, stdout: JSON.stringify({ title: 'Two', script: 'Two script', subtitleScript: 'TWO' }) } }]
      : [{ json: { actorMatch: { status: 'unknown', actorId: null, actorName: '', actorWhatsApp: '', confidence: 0 } } }, { json: { actorMatch: { status: 'matched', actorId: 2, actorName: 'NAUFAL', actorWhatsApp: '011-1670 8816', confidence: 0.8 } } }],
  });
  const result = new Function('$', aggregateCode)(lookup)[0].json;
  assert.equal(result.mediaCount, 2);
  assert.match(result.stdout, /One script/);
  assert.match(result.stdout, /Two script/);
  assert.equal(result.actorMatch.actorName, 'NAUFAL');
});

test('Gemini credential is project-specific and no secret is embedded', () => {
  for (const name of ['Start Gemini File Upload', 'Upload Video Bytes to Gemini', 'Get Gemini File Status', 'Analyze Video with Gemini']) {
    const node = nodeByName(name);
    assert.equal(node.parameters.authentication, 'predefinedCredentialType');
    assert.equal(node.parameters.nodeCredentialType, 'googlePalmApi');
    assert.equal(node.credentials?.googlePalmApi?.name, 'RH Motor Drive Gemini');
  }
  assert.equal(nodeByName('Extract Caption Variables')?.parameters.authentication, 'predefinedCredentialType');
  assert.equal(nodeByName('Extract Caption Variables')?.parameters.nodeCredentialType, 'googlePalmApi');
  assert.equal(nodeByName('Extract Caption Variables')?.credentials?.googlePalmApi?.name, 'RH Motor Drive Gemini');
  assert.equal(workflow.nodes.some(node => node.credentials?.httpHeaderAuth), false);
  assert.equal(workflow.nodes.some(node => node.credentials?.openAiApi), false);
  const serialized = JSON.stringify(workflow);
  assert.doesNotMatch(serialized, /AIza[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN (RSA|OPENSSH|PRIVATE)/);
});

test('Upload and status normalizers reject provider failures', () => {
  const prepareCode = nodeByName('Prepare Gemini Media Upload').parameters.jsCode;
  const runPrepare = input => new Function('$json', '$', prepareCode)(input, nodeLookup({ json: { videoDisplayName: 'test.mp4' }, binary: { media: {} } }));
  assert.throws(() => runPrepare({ statusCode: 403, headers: {}, body: { error: { message: 'API key invalid' } } }), /initialization failed/);
  const checkCode = nodeByName('Check Gemini File Status').parameters.jsCode;
  const runCheck = input => new Function('$json', '$', checkCode)(input, nodeLookup({ json: { geminiFileName: 'files/test', pollCount: 0 } }));
  assert.throws(() => runCheck({ statusCode: 200, body: { state: 'FAILED' } }), /processing failed/);
  assert.match(nodeByName('Check Gemini File Status').parameters.jsCode, /filePollingLimit \|\| 180/);
});

test('Gemini generation advances to the next model after a provider error', () => {
  const analysisCode = nodeByName('Normalize Gemini Video Analysis').parameters.jsCode;
  const analysisRun = input => new Function('$json', '$', analysisCode)(input, nodeLookup({
    geminiModelCandidates: ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    geminiModelIndex: 0,
    geminiModel: 'gemini-3.6-flash',
  }));
  const analysisRetry = analysisRun({ statusCode: 503, body: { error: { message: 'model unavailable' } } })[0].json;
  assert.equal(analysisRetry.geminiModel, 'gemini-3.5-flash-lite');
  assert.equal(analysisRetry.geminiModelIndex, 1);
  assert.equal(analysisRetry.geminiModelRetry, true);

  const captionCode = nodeByName('Handle Caption Model Response').parameters.jsCode;
  const captionRun = input => new Function('$json', '$', captionCode)(input, nodeLookup({
    geminiModelCandidates: ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    geminiModelIndex: 1,
    geminiModel: 'gemini-3.5-flash-lite',
  }));
  const captionRetry = captionRun({ statusCode: 404, body: { error: { message: 'model not found' } } })[0].json;
  assert.equal(captionRetry.geminiModel, 'gemini-3.1-flash-lite');
  assert.equal(captionRetry.geminiModelIndex, 2);
  assert.equal(captionRetry.geminiModelRetry, true);
});

test('Caption model keeps the video-analysis fallback model', () => {
  const code = nodeByName('Prepare Caption Model').parameters.jsCode;
  const run = input => new Function('$json', code)(input)[0].json;
  for (const [index, model] of [[1, 'gemini-3.5-flash-lite'], [2, 'gemini-3.1-flash-lite']]) {
    const result = run({
      geminiModelCandidates: ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
      geminiModelIndex: index,
      geminiModel: model,
    });
    assert.equal(result.geminiModelIndex, index);
    assert.equal(result.geminiModel, model);
    assert.equal(result.geminiModelRetry, false);
  }
});

test('Analysis normalizer converts Gemini response to the existing title and script contract', () => {
  const code = nodeByName('Normalize Gemini Video Analysis').parameters.jsCode;
  const run = input => new Function('$json', '$', code)(input, nodeLookup({ json: { geminiFileUri: 'https://generativelanguage.googleapis.com/v1beta/files/test', analysisPrompt: 'test', videoMimeType: 'video/mp4', template } }));
  const result = run({
    statusCode: 200,
    body: { candidates: [{ content: { parts: [{ text: '{"title":"Yamaha LC 135 untuk kegunaan harian","script":"Yamaha LC 135.","subtitleScript":"YAMAHA\\n\\nRM8,000"}' }] } }] }
  })[0].json;
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.status, 'success');
  assert.equal(parsed.engine, 'gemini-video');
  assert.equal(parsed.title, 'Yamaha LC 135 untuk kegunaan harian');
  assert.equal(parsed.script, 'Yamaha LC 135.');
  assert.equal(parsed.subtitleScript, 'YAMAHA\n\nRM8,000');
});

test('Analysis normalizer retries with visual recovery when a video has no transcript or OCR', () => {
  const code = nodeByName('Normalize Gemini Video Analysis').parameters.jsCode;
  const run = input => new Function('$json', '$', code)(input, nodeLookup({ json: { videoMimeType: 'video/mp4', analysisPrompt: 'base prompt' } }));
  const result = run({ statusCode: 200, body: { candidates: [{ content: { parts: [{ text: 'not-json' }] } }] } })[0].json;
  assert.equal(result.geminiModelRetry, true);
  assert.equal(result.geminiModelIndex, 1);
  assert.equal(result.geminiModel, 'gemini-3.5-flash-lite');
  assert.match(result.analysisPrompt, /VISUAL EVIDENCE RECOVERY/);
});

test('Analysis normalizer keeps a non-empty safe script after all visual recovery attempts', () => {
  const code = nodeByName('Normalize Gemini Video Analysis').parameters.jsCode;
  const run = input => new Function('$json', '$', code)(input, nodeLookup({ videoMimeType: 'video/mp4', geminiModelCandidates: ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'], geminiModelIndex: 2, geminiModel: 'gemini-3.1-flash-lite' }));
  const result = run({ statusCode: 200, body: { candidates: [{ content: { parts: [{ text: 'not-json' }] } }] } })[0].json;
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.title, 'Video motosikal RH Motor');
  assert.match(parsed.script, /without reliable speech, OCR or visual product evidence/);
});

test('Caption downstream remains wired and fixed template rendering is preserved', () => {
  assert.match(nodeByName('Prepare Gemini File Upload').parameters.jsCode, /exactly this shape: \{"title":"","script":"","subtitleScript":""\}/);
  assert.match(nodeByName('Prepare Gemini File Upload').parameters.jsCode, /suitable title/);
  assert.match(nodeByName('Prepare Gemini File Upload').parameters.jsCode, /visual description/);
  assert.match(nodeByName('Normalize Gemini Video Analysis').parameters.jsCode, /VISUAL EVIDENCE RECOVERY/);
  const captionFormatCode = nodeByName('Format Video Analysis and Caption').parameters.jsCode;
  assert.match(captionFormatCode, /natural, conversational opening/);
  assert.doesNotMatch(captionFormatCode, /Opening must contain exactly 3 short paragraphs/);
  assert.match(captionFormatCode, /videoTitle/);
  assert.match(nodeByName('Extract Caption Variables').parameters.jsonBody, /Math\.max\(2048/);
  assert.match(nodeByName('Format Video Analysis and Caption').parameters.jsCode, /Visible product text \(OCR\)/);
  assert.match(nodeByName('Format Video Analysis and Caption').parameters.jsCode, /approved dictionary/);
  assert.match(nodeByName('Normalize Caption Variables').parameters.jsCode, /depth > 12/);
  assert.match(nodeByName('Render Caption Template').parameters.jsCode, /source\.template/);
  assert.match(nodeByName('Render Caption Template').parameters.jsCode, /source\.videoTitle/);
  assert.match(nodeByName('Render Caption Template').parameters.jsCode, /opening\.length >= 1/);
  assert.match(nodeByName('Render Caption Template').parameters.jsCode, /fallbackOpening/);
  assert.equal(workflow.connections['Render Caption Template'].main[0][0].node, 'Apply Recognized Actor Contact');
  assert.equal(workflow.connections['Apply Recognized Actor Contact'].main[0][0].node, 'Respond to Webhook');
});

test('Caption normalizer recovers a natural plain-text model response', () => {
  const node = nodeByName('Normalize Caption Variables');
  const source = {
    script: 'Lima motor ni ramai orang tengok bila orang walk in dekat kedai kami.',
    tagDictionary: [],
    captionProfile: { fallbackOpening: ['Fallback one', 'Fallback two', 'Fallback three'] },
  };
  const lookup = name => () => ({ first: () => ({ json: name === 'Format Video Analysis and Caption' ? source : {} }) });
  const response = {
    data: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Lima motor ni memang ramai orang survey bila walk in dekat kedai kami.\n\nKalau nak tengok pilihan yang sesuai, boleh datang ke RH Motor Ipoh.' }] } }] }),
  };
  const result = new Function('$json', '$', node.parameters.jsCode)(response, lookup('Format Video Analysis and Caption'))[0].json;
  assert.deepEqual(result.opening, [
    'Lima motor ni memang ramai orang survey bila walk in dekat kedai kami.',
    'Kalau nak tengok pilihan yang sesuai, boleh datang ke RH Motor Ipoh.',
  ]);
  assert.equal(result.fallbackUsed, false);
});

test('Caption normalizer parses a JSON string returned inside the provider response', () => {
  const node = nodeByName('Normalize Caption Variables');
  const source = {
    script: 'Lima motor ni ramai orang tengok bila orang walk in dekat kedai kami.',
    tagDictionary: [],
    captionProfile: { fallbackOpening: ['Fallback one', 'Fallback two', 'Fallback three'] },
  };
  const lookup = name => () => ({ first: () => ({ json: name === 'Format Video Analysis and Caption' ? source : {} }) });
  const modelText = JSON.stringify({ opening: ['Ni antara motor yang ramai orang tengok bila walk-in.'], confidence: 0.9 });
  const response = { data: JSON.stringify({ candidates: [{ content: { parts: [{ text: modelText }] } }] }) };
  const result = new Function('$json', '$', node.parameters.jsCode)(response, lookup('Format Video Analysis and Caption'))[0].json;
  assert.deepEqual(result.opening, ['Ni antara motor yang ramai orang tengok bila walk-in.']);
  assert.equal(result.fallbackUsed, false);
});

test('Caption normalizer preserves a natural one-paragraph opening', () => {
  const node = nodeByName('Normalize Caption Variables');
  const source = {
    script: 'Lima motor ni ramai orang tengok bila orang walk in dekat kedai kami.',
    tagDictionary: [],
    captionProfile: { fallbackOpening: ['Fallback one', 'Fallback two', 'Fallback three'] },
  };
  const lookup = name => () => ({ first: () => ({ json: name === 'Format Video Analysis and Caption' ? source : {} }) });
  const result = new Function('$json', '$', node.parameters.jsCode)(
    { opening: ['Lima motor ni memang ramai orang survey bila walk in dekat kedai kami.'], confidence: 0.9 },
    lookup('Format Video Analysis and Caption'),
  )[0].json;
  assert.deepEqual(result.opening, ['Lima motor ni memang ramai orang survey bila walk in dekat kedai kami.']);
  assert.equal(result.fallbackUsed, false);
});

test('Caption renderer preserves a natural two-paragraph opening', () => {
  const node = nodeByName('Render Caption Template');
  const source = {
    videoTitle: 'Five popular motorcycles',
    script: 'Five models are popular with walk-in customers.',
    template: { body: '{{opening}}\n\n{{tags}}', tagDictionary: [], fixedTags: [] },
    captionProfile: { fallbackOpening: ['Fallback one', 'Fallback two', 'Fallback three'] },
  };
  const lookup = name => () => ({ first: () => ({ json: name === 'Format Video Analysis and Caption' ? source : {} }) });
  const result = new Function('$json', '$', node.parameters.jsCode)(
    { opening: ['Bila orang walk-in, model ini paling ramai ditengok.', 'Boleh datang cuba sendiri.'], tags: [], openingAnalysis: [], confidence: 0.9 },
    lookup('Format Video Analysis and Caption'),
  )[0].json;
  assert.deepEqual(result.opening, ['Bila orang walk-in, model ini paling ramai ditengok.', 'Boleh datang cuba sendiri.']);
  assert.match(result.caption, /Bila orang walk-in, model ini paling ramai ditengok\.\n\nBoleh datang cuba sendiri\./);
});

test('Caption tags merge model output with every script-supported dictionary tag', () => {
  const node = nodeByName('Merge Script-Supported Tags');
  assert.ok(node);
  assert.equal(workflow.connections['Normalize Caption Variables'].main[0][0].node, 'Merge Script-Supported Tags');
  assert.equal(workflow.connections['Merge Script-Supported Tags'].main[0][0].node, 'Render Caption Template');
  const source = {
    script: 'QJMOTOR AX200S, VOGE SR3, Yamaha MT 15',
    tagDictionary: ['#ax200s', '#vogesr3', '#mt-15', '#y15zr'],
  };
  const lookup = name => () => ({ first: () => ({ json: name === 'Format Video Analysis and Caption' ? source : {} }) });
  const run = input => new Function('$json', '$', node.parameters.jsCode)(input, lookup('Format Video Analysis and Caption'));
  const result = run({ tags: ['#ax200s'] })[0].json;
  assert.deepEqual(result.tags, ['#ax200s', '#vogesr3', '#mt-15']);
});

test('Face recognition normalizer preserves unknown and matched contracts', () => {
  const code = nodeByName('Normalize Face Recognition').parameters.jsCode;
  const source = { json: { faceVideoPath: 'C:/temp/test.mp4', autoActor: true }, binary: { data: {} } };
  const run = stdout => new Function('$json', '$', code)(
    { stdout },
    () => ({ first: () => source }),
  );
  const unknown = run(JSON.stringify({ status: 'unknown', actorId: null, actorName: '', actorWhatsApp: '', confidence: 0 }))[0].json;
  assert.equal(unknown.actorMatch.status, 'unknown');
  assert.equal(unknown.actorMatch.actorId, null);
  const matched = run(JSON.stringify({ status: 'matched', actorId: 2, actorName: 'NAUFAL', actorWhatsApp: 'https://wa.me/6011', confidence: 0.81 }))[0].json;
  assert.equal(matched.actorMatch.actorName, 'NAUFAL');
  assert.equal(matched.actorMatch.actorWhatsApp, 'https://wa.me/6011');
});

test('Recognized actor contact replacement removes the WAN label and never keeps the default contact', () => {
  const code = nodeByName('Apply Recognized Actor Contact').parameters.jsCode;
  const run = actorMatch => new Function('$json', '$', '$input', code)(
    { caption: 'Opening\n📞 WAN- https://wa.me/default', actorMatch },
    nodeLookup({ actorMatch }),
    { first: () => ({ json: { caption: 'Opening\n📞 WAN- https://wa.me/default', actorMatch } }) },
  )[0].json;
  const matched = run({ status: 'matched', actorName: 'NAUFAL', actorWhatsApp: 'https://wa.me/6011' }).caption;
  assert.match(matched, /📞 NAUFAL - https:\/\/wa\.me\/6011/);
  const phoneMatched = run({ status: 'matched', actorName: 'NAUFAL', actorWhatsApp: '011-1670 8816' }).caption;
  assert.match(phoneMatched, /📞 NAUFAL - 011-1670 8816/);
  assert.doesNotMatch(matched, /WAN-\s+NAUFAL/);
  assert.doesNotMatch(run({ status: 'unknown', actorName: '', actorWhatsApp: '' }).caption, /default/);
  assert.match(run({ status: 'unknown', actorName: '', actorWhatsApp: '' }).caption, /PM kami/);
  const placeholder = actorMatch => new Function('$json', '$', '$input', code)(
    { caption: 'Opening\n📞 {{actor_contact}}', actorMatch },
    nodeLookup({ actorMatch }),
    { first: () => ({ json: { caption: 'Opening\n📞 {{actor_contact}}', actorMatch } }) },
  )[0].json;
  const placeholderMatched = placeholder({ status: 'matched', actorName: 'NAUFAL', actorWhatsApp: 'https://wa.me/6011' }).caption;
  assert.match(placeholderMatched, /📞 NAUFAL - https:\/\/wa\.me\/6011/);
  assert.doesNotMatch(placeholderMatched, /WAN-\s+NAUFAL/);
  assert.match(placeholder({ status: 'unknown', actorName: '', actorWhatsApp: '' }).caption, /📞 PM kami/);
});

