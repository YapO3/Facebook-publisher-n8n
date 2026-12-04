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
  assert.match(model?.parameters.modelId || '', /gpt-4o-mini/);
  assert.equal(workflow.connections['Download Video'].main[0][0].node, 'Prepare Face Match Path');
  assert.equal(workflow.connections['Normalize Face Recognition'].main[0][0].node, 'Prepare Local Video Path');
  assert.equal(workflow.connections['Prepare OpenAI Caption Prompt'].main[0][0].node, 'Generate Caption with OpenAI');
  assert.doesNotMatch(model?.parameters.messages?.values?.[0]?.content || '', /binary|media\.data/i);
});

test('OpenAI workflow uses the same local Python face-recognition branch as Gemini', () => {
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
  assert.equal(workflow.connections['Render OpenAI Caption Response'].main[0][0].node, 'Apply Recognized Actor Contact');
  assert.equal(workflow.connections['Apply Recognized Actor Contact'].main[0][0].node, 'Respond to Webhook');
});

test('Workflow source contains no API key and preserves response contract', () => {
  const serialized = JSON.stringify(workflow);
  assert.doesNotMatch(serialized, /sk-[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{20,}|BEGIN (RSA|OPENSSH|PRIVATE)/);
  const output = nodeByName('Render OpenAI Caption Response');
  for (const field of ['success', 'provider', 'model', 'title', 'script', 'caption', 'templateId', 'tags', 'opening', 'actorMatch']) assert.match(output?.parameters.jsCode || '', new RegExp(`\\b${field}\\b`));
});

test('Prompt formatter keeps transcript and OCR evidence separate', () => {
  const code = nodeByName('Prepare OpenAI Caption Prompt').parameters.jsCode;
  const request = { template: { id: 't', name: 'Template', fixedTags: ['#Motor'], tagDictionary: ['#Motor'], body: '{{opening}}\n{{tags}}' }, captionProfile: {} };
  const result = new Function('$json', '$', code)({ stdout: JSON.stringify({ status: 'success', script: 'Motor Sport 110.', subtitleScript: 'YAMAHA' }) }, nodeLookup(request));
  assert.equal(result[0].json.script, 'Motor Sport 110.\n\nVisible subtitle/OCR text:\nYAMAHA');
  assert.match(result[0].json.prompt, /original video binary is not sent to OpenAI/);
  assert.deepEqual(result[0].json.variableNames, []);
});

test('Response renderer uses safe fallback and filters tags to supported dictionary evidence', () => {
  const code = nodeByName('Render OpenAI Caption Response').parameters.jsCode;
  const source = { template: { id: 't', name: 'Template', fixedTags: ['#Motor'], tagDictionary: ['#Motor', '#Honda'], body: '{{opening}}\n{{tags}}' }, captionProfile: {}, script: 'Honda motorcycle' };
  const result = new Function('$json', '$', code)({ output: { opening: ['one'] , tags: ['#Honda', '#Ghost'] } }, nodeLookup(source))[0].json;
  assert.equal(result.provider, 'openai');
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.opening.length, 3);
  assert.deepEqual(result.tags, ['#Motor', '#Honda']);
  assert.doesNotMatch(result.caption, /#Ghost|\{\{/);
  assert.equal(result.actorMatch.status, 'unknown');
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
    { caption: '📞 WAN- old contact' },
    { first: () => ({ json: { caption: '📞 WAN- old contact' } }) },
    context,
  )[0].json;
  assert.equal(contactResult.caption, '📞 Ali - https://wa.me/60123456789');
  assert.deepEqual(contactResult.actorMatch, normalized.actorMatch);
});
