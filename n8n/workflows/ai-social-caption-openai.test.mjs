import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflow = JSON.parse(fs.readFileSync(new URL('./ai-social-caption-openai.json', import.meta.url), 'utf8'));
const nodeByName = name => workflow.nodes.find(node => node.name === name);
const nodeLookup = json => name => ({ first: () => ({ json }) });

test('OpenAI workflow is isolated, inactive and uses a distinct test webhook', () => {
  assert.equal(workflow.name, 'AI Social Caption - RH OpenAI (Test)');
  assert.equal(workflow.active, false);
  assert.equal(nodeByName('OpenAI Test Webhook')?.parameters.path, 'ai-social-caption-openai-test');
  assert.equal(workflow.nodes.some(node => node.name === 'Webhook' && node.parameters?.path === 'ai-social-caption'), false);
  assert.equal(workflow.nodes.some(node => /gemini|generativelanguage/i.test(JSON.stringify(node))), false);
});

test('Every workflow connection references an existing node', () => {
  const names = new Set(workflow.nodes.map(node => node.name));
  for (const [source, outputs] of Object.entries(workflow.connections)) {
    assert.ok(names.has(source), `connection source does not exist: ${source}`);
    for (const branches of Object.values(outputs)) {
      for (const branch of branches) {
        for (const edge of branch) assert.ok(names.has(edge.node), `connection target does not exist: ${edge.node}`);
      }
    }
  }
});

test('OpenAI caption generation receives text evidence only', () => {
  const transcribe = nodeByName('Execute Local Transcription');
  const prompt = nodeByName('Prepare OpenAI Caption Prompt');
  const model = nodeByName('Generate Caption with OpenAI');
  assert.equal(transcribe?.type, 'n8n-nodes-base.executeCommand');
  assert.match(transcribe?.parameters.command || '', /local-transcribe-script\.ps1/);
  assert.equal(model?.type, '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(model?.continueOnFail, true);
  assert.equal(model?.credentials?.openAiApi?.name, 'RH Motor OpenAI Caption');
  assert.equal(model?.credentials?.openAiApi?.id, '');
  assert.equal(model?.parameters.modelId, 'gpt-6-luna');
  assert.match(model?.parameters.messages?.values?.[0]?.content || '', /captionProfile\.captionPrompt/);
  assert.match(model?.parameters.messages?.values?.[0]?.content || '', /extractionPrompt/);
  assert.doesNotMatch(prompt?.parameters.jsCode || '', /captionProfile\?\.captionPrompt/);
  assert.equal(workflow.connections['Download Video'].main[0][0].node, 'Prepare Face Match Path');
  assert.equal(workflow.connections['Normalize Face Recognition'].main[0][0].node, 'Prepare Local Video Path');
  assert.equal(workflow.connections['Prepare OpenAI Caption Prompt'].main[0][0].node, 'Generate Caption with OpenAI');
  assert.doesNotMatch(model?.parameters.messages?.values?.[0]?.content || '', /binary|media\.data/i);
});

test('OpenAI adapter ignores cross-provider profile and pins its own model', () => {
  const validate = nodeByName('Validate OpenAI Request').parameters.jsCode;
  const model = nodeByName('Generate Caption with OpenAI');
  const body = {
    media: [{ kind: 'video', url: 'http://localhost/video.mp4' }],
    captionProfile: {
      captionProvider: 'gemini',
      captionModel: 'gemini-3.6-flash',
      captionFallbackModels: ['gemini-3.5-flash-lite'],
      captionPrompt: 'Saved Recipe prompt',
      localWhisperModel: 'small',
      localAsrLanguage: 'ms',
      whisperQueueSeconds: 30,
    },
    template: { id: 't', body: '{{opening}}' },
  };
  const validated = new Function('$input', '$env', validate)(
    { first: () => ({ json: { body } }) },
    { N8N_PROJECT_ROOT: 'C:\\n8n' },
  )[0].json;
  assert.deepEqual(validated.captionProfile, {
    captionPrompt: 'Saved Recipe prompt',
    localWhisperModel: 'small',
    localAsrLanguage: 'ms',
    whisperQueueSeconds: 30,
  });
  assert.equal(model.parameters.modelId, 'gpt-6-luna');
});

test('OpenAI workflow uses the local Python face-recognition branch', () => {
  const required = ['Prepare Face Match Path', 'Write Video For Face Recognition', 'Recognize Main Actor', 'Normalize Face Recognition', 'Apply Recognized Actor Contact'];
  for (const name of required) assert.ok(nodeByName(name), `missing ${name}`);
  const recognizer = nodeByName('Recognize Main Actor');
  assert.equal(recognizer.type, 'n8n-nodes-base.executeCommand');
  assert.match(recognizer.parameters.command, /recognize_actor_face\.py/);
  assert.match(recognizer.parameters.command, /n8nProjectRoot/);
  assert.match(recognizer.parameters.command, /publisherProjectRoot/);
  assert.match(recognizer.parameters.command, /--max-frames 12/);
  assert.match(recognizer.parameters.command, /--threshold 0\.363/);
  assert.equal(workflow.connections['Prepare Face Match Path'].main[0][0].node, 'Write Video For Face Recognition');
  assert.equal(workflow.connections['Write Video For Face Recognition'].main[0][0].node, 'Recognize Main Actor');
  assert.equal(workflow.connections['Recognize Main Actor'].main[0][0].node, 'Normalize Face Recognition');
  assert.equal(workflow.connections['Render OpenAI Caption Template'].main[0][0].node, 'Apply Recognized Actor Contact');
  assert.equal(workflow.connections['Apply Recognized Actor Contact'].main[0][0].node, 'Respond to Webhook');
  assert.equal(workflow.connections['Generate Caption with OpenAI'].main[0][0].node, 'Normalize OpenAI Caption Variables');
  assert.equal(workflow.connections['Normalize OpenAI Caption Variables'].main[0][0].node, 'Merge Script-Supported Tags');
  assert.equal(workflow.connections['Merge Script-Supported Tags'].main[0][0].node, 'Render OpenAI Caption Template');
});

test('Workflow source contains no API key and preserves response contract', () => {
  const serialized = JSON.stringify(workflow);
  assert.doesNotMatch(serialized, /sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{20,}|BEGIN (RSA|OPENSSH|PRIVATE)/);
  const output = nodeByName('Render OpenAI Caption Template');
  for (const field of ['success', 'provider', 'model', 'title', 'script', 'caption', 'templateId', 'tags', 'opening', 'actorMatch']) assert.match(output?.parameters.jsCode || '', new RegExp(`\\b${field}\\b`));
});

test('Prompt formatter keeps transcript and OCR evidence separate', () => {
  const code = nodeByName('Prepare OpenAI Caption Prompt').parameters.jsCode;
  const request = { template: { id: 't', name: 'Template', fixedTags: ['#Motor'], tagDictionary: ['#Motor'], body: '{{opening}}\n{{tag}}\n{{actor}}\n{{actor_contact}}' }, captionProfile: { captionPrompt: 'Write naturally from the script.' } };
  const result = new Function('$json', '$', code)({ stdout: JSON.stringify({ status: 'success', script: 'Motor Sport 110.', subtitleScript: 'YAMAHA' }) }, nodeLookup(request));
  assert.equal(result[0].json.script, 'Motor Sport 110.\n\nVisible subtitle/OCR text:\nYAMAHA');
  assert.match(result[0].json.extractionPrompt, /original video binary is not sent to OpenAI/);
  assert.doesNotMatch(result[0].json.extractionPrompt, /Write naturally from the script/);
  assert.deepEqual(result[0].json.variableNames, []);
});

test('Caption normalizer accepts nested OpenAI JSON, validates opening, and filters unsupported tags', () => {
  const code = nodeByName('Normalize OpenAI Caption Variables').parameters.jsCode;
  const source = { template: { tagDictionary: ['#Honda', '#Ghost', '#Motor'] }, captionProfile: {}, script: 'Honda motorcycle model' };
  const normalize = input => new Function('$json', '$', code)(input, nodeLookup(source))[0].json;
  const result = normalize({ output: JSON.stringify({ type: 'product_feature', opening: ['Honda ini muncul dalam video.'], openingAnalysis: [{ relation: 'direct', evidence: 'Honda' }], tag: ['#Honda', '#Ghost'], confidence: 0.91 }) });
  assert.equal(result.type, 'product_feature');
  assert.deepEqual(result.opening, ['Honda ini muncul dalam video.']);
  assert.deepEqual(result.tags, ['#Honda']);
  assert.equal(result.fallbackUsed, false);
  assert.throws(() => normalize({ output: { type: 'product_feature', opening: [] } }), /valid script-grounded opening/);
  assert.throws(() => normalize({ error: { message: 'rate limited' } }), /rate limited/);
});

test('Script-supported tags are merged and the fixed template renders all caption variables', () => {
  const source = { template: { id: 't', name: 'Template', fixedTags: ['#RHMOTO'], tagDictionary: ['#RHMOTO', '#Honda', '#Motor'], body: '{{opening}}\n\n{{tag}}\n{{tags}}\n{{actor}}\n📞 {{actor_contact}}\n#RHMOTO' }, captionProfile: { captionModel: 'gemini-3.6-flash' }, script: 'Honda motorcycle model' };
  const lookup = nodeLookup(source);
  const mergeCode = nodeByName('Merge Script-Supported Tags').parameters.jsCode;
  const merged = new Function('$json', '$', mergeCode)({ tags: [] }, lookup)[0].json;
  assert.deepEqual(merged.tags, ['#Honda', '#Motor']);
  const renderCode = nodeByName('Render OpenAI Caption Template').parameters.jsCode;
  const rendered = new Function('$json', '$', renderCode)({ ...merged, type: 'product_feature', opening: ['Honda ini muncul dalam video.'], openingAnalysis: [], confidence: 0.9, fallbackUsed: false }, lookup)[0].json;
  assert.equal(rendered.caption, 'Honda ini muncul dalam video.\n\n#RHMOTO #Honda #Motor\n#RHMOTO #Honda #Motor\n{{actor}}\n📞 {{actor_contact}}\n#RHMOTO');
  assert.equal(rendered.provider, 'openai');
  assert.equal(rendered.model, 'gpt-6-luna');
  assert.deepEqual(rendered.tags, ['#RHMOTO', '#Honda', '#Motor']);
  assert.equal(rendered.actorMatch.status, 'unknown');
});

test('Face normalization and actor contact replacement preserve matched actor data', () => {
  const normalizeCode = nodeByName('Normalize Face Recognition').parameters.jsCode;
  const normalizedSource = { n8nProjectRoot: 'C:\\project\\n8n', publisherProjectRoot: 'C:\\project', actorMatch: null };
  const normalized = new Function('$json', '$input', '$', normalizeCode)(
    { stdout: JSON.stringify({ status: 'matched', actorId: 7, actorName: 'Ali', actorWhatsApp: 'https://wa.me/60123456789', confidence: 0.91, framesAnalyzed: 12, matchedFrames: 8 }) },
    { first: () => ({ json: normalizedSource, binary: { media: {} } }) },
    nodeLookup(normalizedSource),
  )[0].json;
  assert.deepEqual(normalized.actorMatch, { status: 'matched', actorId: 7, actorName: 'Ali', actorWhatsApp: 'https://wa.me/60123456789', confidence: 0.91, framesAnalyzed: 12, matchedFrames: 8 });

  const contactCode = nodeByName('Apply Recognized Actor Contact').parameters.jsCode;
  const context = name => ({ first: () => ({ json: name === 'Normalize Face Recognition' ? { actorMatch: normalized.actorMatch } : {} }) });
  const contactResult = new Function('$json', '$input', '$', contactCode)(
    { caption: '{{actor}}\n📞 {{actor_contact}}' },
    { first: () => ({ json: { caption: '{{actor}}\n📞 {{actor_contact}}' } }) },
    context,
  )[0].json;
  assert.equal(contactResult.caption, 'Ali\n📞 Ali - https://wa.me/60123456789');
  assert.deepEqual(contactResult.actorMatch, normalized.actorMatch);
});

test('Unknown Actor clears the name and uses generic contact text', () => {
  const code = nodeByName('Apply Recognized Actor Contact').parameters.jsCode;
  const context = name => ({ first: () => ({ json: name === 'Normalize Face Recognition' ? { actorMatch: { status: 'unknown', actorName: '', actorWhatsApp: '' } } : {} }) });
  const result = new Function('$json', '$input', '$', code)(
    { caption: '{{actor}}\n📞 {{actor_contact}}' },
    { first: () => ({ json: { caption: '{{actor}}\n📞 {{actor_contact}}' } }) },
    context,
  )[0].json;
  assert.equal(result.caption, '📞 PM kami untuk maklumat lanjut.');
});
