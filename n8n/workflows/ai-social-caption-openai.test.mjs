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
  assert.equal(workflow.connections['Download Video'].main[0][0].node, 'Prepare Local Video Path');
  assert.equal(workflow.connections['Prepare OpenAI Caption Prompt'].main[0][0].node, 'Generate Caption with OpenAI');
  assert.doesNotMatch(model?.parameters.messages?.values?.[0]?.content || '', /binary|media\.data/i);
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
