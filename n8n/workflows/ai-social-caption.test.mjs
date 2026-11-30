import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const workflow = JSON.parse(fs.readFileSync(new URL('./ai-social-caption.json', import.meta.url), 'utf8'));
const templateText = fs.readFileSync(new URL('../prompts/caption-templates/rh-motor-sales.md', import.meta.url), 'utf8');
const template = {
  id: 'rh-motor-sales.md',
  name: 'RH Motor Fixed Structure',
  fixedTags: [],
  tagDictionary: ['#Motor', '#Scooter', '#Yamaha', '#Honda', '#Aveta', '#Voge', '#Benelli', '#BenelliPanarea', '#MForce', '#Nova', '#Nexy', '#Ego'],
  body: templateText.replace(/^---[\s\S]*?---\s*/, '').trim().replace('{{actor_contact}}', 'WAN- https://wa.me/601116498816'),
};
const validateCode = workflow.nodes.find(node => node.name === 'Validate Video')?.parameters?.jsCode;
const formatCode = workflow.nodes.find(node => node.name === 'Format Local Script and Caption')?.parameters?.jsCode;
const normalizeCode = workflow.nodes.find(node => node.name === 'Normalize Caption Variables')?.parameters?.jsCode;
const renderCode = workflow.nodes.find(node => node.name === 'Render Caption Template')?.parameters?.jsCode;
const source = { script: 'Motor Sport 110 sesuai untuk kegunaan harian. Yamaha Honda Aveta Voge Benelli Benelli Panarea MForce Nova Nexy Ego Scooter.', templateId: template.id, template, tagDictionary: template.tagDictionary };
const nodeByName = name => workflow.nodes.find(node => node.name === name);

const runFormat = input => new Function('$json', '$', formatCode)(input, { first: () => ({ json: { template } }) });
const nodeLookup = json => () => ({ first: () => ({ json }) });
const runNormalize = input => new Function('$json', '$', normalizeCode)(input, nodeLookup(source));
const runRender = (input, templateOverride = template) => new Function('$json', '$', renderCode)(input, nodeLookup({ ...source, template: templateOverride }));

test('Workflow keeps local transcription and sends only text to the AI extractor', () => {
  const transcribeNode = nodeByName('Execute Local Transcription');
  const writeVideoNode = nodeByName('Write Video To Temp');
  const extractNode = nodeByName('Extract Caption Variables');
  assert.equal(transcribeNode?.type, 'n8n-nodes-base.executeCommand');
  assert.match(transcribeNode.parameters.command, /local-transcribe-script\.ps1/);
  assert.equal(writeVideoNode?.type, 'n8n-nodes-base.writeBinaryFile');
  assert.equal(extractNode?.type, '@n8n/n8n-nodes-langchain.openAi');
  assert.equal(extractNode.continueOnFail, true);
  assert.match(extractNode.parameters.messages.values[0].content, /extractionPrompt/);
  assert.equal(workflow.connections['Download Binary'].main.flat().some(edge => edge.node === 'Extract Caption Variables'), false);
  assert.equal(workflow.connections['Write Video To Temp'].main[0][0].node, 'Execute Local Transcription');
  assert.ok(!extractNode.parameters.messages.values[0].content.includes('binary'));
});

test('Validate Video requires exactly one video and a template', () => {
  const validate = new Function('$input', '$env', validateCode);
  assert.throws(() => validate({ first: () => ({ json: { media: [] } }) }, {}), /exactly one video/);
  assert.throws(() => validate({ first: () => ({ json: { media: [{ kind: 'image' }] } }) }, {}), /video files only/);
  assert.throws(() => validate({ first: () => ({ json: { media: [{ kind: 'video' }] } }) }, {}), /template is required/);
  const result = validate({ first: () => ({ json: { media: [{ kind: 'video' }], template } }) }, {})[0].json;
  assert.equal(result.template.id, template.id);
  assert.deepEqual(result.template.tagDictionary, template.tagDictionary);
});

test('Formatter requests caption type, exactly three Malay opening paragraphs and evidence labels', () => {
  const result = runFormat({ stdout: JSON.stringify({ status: 'success', script: 'Motor Sport 110.\n\nSesuai untuk kegunaan harian.', subtitleScript: 'SM SPORT\n\nRM3,500' }), template });
  assert.equal(result[0].json.variableNames.join(','), 'opening');
  assert.equal(result[0].json.subtitleScript, 'SM SPORT\n\nRM3,500');
  assert.match(result[0].json.script, /Visible product text \(OCR\):[\s\S]*SM SPORT[\s\S]*RM3,500/);
  assert.match(result[0].json.extractionPrompt, /caption type/);
  assert.match(result[0].json.extractionPrompt, /exactly 3 short paragraphs/);
  assert.match(result[0].json.extractionPrompt, /direct, inferred, or generic_hook/);
  assert.match(result[0].json.extractionPrompt, /only facts explicitly supported/);
  assert.match(result[0].json.extractionPrompt, /Template variable names/);
  assert.match(result[0].json.extractionPrompt, /approved dictionary/);
  assert.match(result[0].json.extractionPrompt, /every applicable tag/);
  assert.match(result[0].json.extractionPrompt, /second paragraph must name it/);
  assert.match(result[0].json.extractionPrompt, /hard-subtitle OCR evidence/);
  assert.doesNotMatch(result[0].json.extractionPrompt, /0 to 8/);
  assert.deepEqual(result[0].json.tagDictionary, template.tagDictionary);
  assert.doesNotMatch(result[0].json.extractionPrompt, /localVideoPath/);
  assert.match(result[0].json.extractionPrompt, /does not receive the original video binary/);
});

test('Local formatter rejects empty or invalid transcription output', () => {
  assert.throws(() => runFormat({ stdout: '' }), /no output/);
  assert.throws(() => runFormat({ stdout: JSON.stringify({ status: 'success', script: '' }), template }), /did not return a script/);
});

test('Local formatter removes OCR control characters before JSON parsing', () => {
  const valid = JSON.stringify({ status: 'success', script: 'Motor Sport 110.', subtitleScript: 'OCR text' });
  const malformed = valid.replace('OCR text', `OCR${String.fromCharCode(7)}text`);
  const result = runFormat({ stdout: malformed, template })[0].json;
  assert.equal(result.subtitleScript, 'OCRtext');
  assert.match(result.script, /Motor Sport 110\./);
});

test('Normalizer keeps all supported dictionary tags without a count cap', () => {
  const result = runNormalize({ output: JSON.stringify({
    type: 'product_feature',
    opening: ['Nak motor yang praktikal?', 'Motor Sport 110 sesuai untuk kegunaan harian.', 'Jom lihat apa yang menarik dalam video ini.'],
    openingAnalysis: [
      { text: 'wrong text is replaced', relation: 'generic_hook', evidence: '' },
      { text: '', relation: 'direct', evidence: 'Motor Sport 110' },
      { text: '', relation: 'inferred', evidence: 'kegunaan harian' },
    ],
    tags: ['#Motor', '#Motor', '#Scooter', '#Yamaha', '#Honda', '#Aveta', '#Voge', '#Benelli', '#MForce', '#Nova', '#Nexy', '#Ego', '#Ghost'],
    confidence: 0.82,
  }) });
  assert.deepEqual(result[0].json.opening, ['Nak motor yang praktikal?', 'Motor Sport 110 sesuai untuk kegunaan harian.', 'Jom lihat apa yang menarik dalam video ini.']);
  assert.equal(result[0].json.type, 'product_feature');
  assert.deepEqual(result[0].json.tags, ['#Motor', '#Scooter', '#Yamaha', '#Honda', '#Aveta', '#Voge', '#Benelli', '#MForce', '#Nova', '#Nexy', '#Ego']);
  assert.equal(result[0].json.openingAnalysis[1].relation, 'direct');
  assert.equal(result[0].json.fallbackUsed, false);
});

test('Normalizer accepts nested fenced JSON', () => {
  const result = runNormalize({ response: { message: { content: '```json\n{"type":"comparison","opening":["Nak bandingkan pilihan?","Video ini menunjukkan motor untuk kegunaan harian.","Tonton sampai habis untuk lihat perinciannya."],"openingAnalysis":[{"relation":"generic_hook"},{"relation":"direct","evidence":"kegunaan harian"},{"relation":"generic_hook"}],"tags":["#Motor"]}\n```' } } });
  assert.equal(result[0].json.type, 'comparison');
  assert.equal(result[0].json.opening.length, 3);
  assert.deepEqual(result[0].json.tags, ['#Motor']);
});

test('Normalizer repairs provider JSON noise and preserves model tags', () => {
  const malformed = '{"type":"product_feature","opening":["Cari motor?","Benelli Panarea sesuai untuk harian.","Tonton sampai habis."],"openingAnalysis":[{"relation":"direct","evidence":"Benelli"},小{"relation":"direct","evidence":"Panarea"}],"tags":["#benelli","#benellipanarea"],"confidence":0.8,300}';
  const result = runNormalize({ response: { message: { content: malformed } } })[0].json;
  assert.equal(result.fallbackUsed, false);
  assert.deepEqual(result.tags, ['#benelli', '#benellipanarea']);
});

test('Normalizer uses a safe multi-paragraph fallback for empty or timeout responses', () => {
  for (const input of [{}, { error: 'timeout' }, { output: '' }]) {
    const result = runNormalize(input)[0].json;
    assert.equal(result.opening.length, 3);
    assert.equal(result.fallbackUsed, true);
    assert.ok(result.opening.every((text, index) => result.openingAnalysis[index].text === text));
    assert.ok(result.openingAnalysis.every(item => item.relation === 'generic_hook' && item.evidence === ''));
    assert.equal(result.confidence, 0.2);
  }
});

test('Renderer inserts three opening paragraphs and preserves fixed RH Motor blocks', () => {
  const result = runRender({
    type: 'product_feature',
    opening: ['NAK MOTOR YANG PRAKTIKAL?', 'Motor Sport 110 sesuai untuk kegunaan harian.', 'Jom tengok apa yang ada dalam video ini.'],
    openingAnalysis: [],
    tags: ['#Motor', '#Motor', '#Ghost'],
    confidence: 0.8,
  })[0].json;
  assert.match(result.caption, /NAK MOTOR YANG PRAKTIKAL\?[\s\S]*\n\nMotor Sport 110 sesuai untuk kegunaan harian\.[\s\S]*\n\nJom tengok/);
  assert.match(result.caption, /😎[\s\S]*✅MUKA Rm0[\s\S]*✅DOCUMENT RINGKAS[\s\S]*✅SENANG LULUS[\s\S]*✅PENGURUSAN CEPAT[\s\S]*✅PENGHANTARAN SELURUH MALAYSIA/);
  assert.match(result.caption, /Jangan lupa follow, like, dan share video ini\./);
  assert.match(result.caption, /PM UNTUK MAKLUMAT LANJUT[\s\S]*📞 WAN- https:\/\/wa\.me\/601116498816/);
  assert.match(result.caption, /#Motor[\s\S]*PM UNTUK MAKLUMAT LANJUT/);
  assert.match(result.caption, /RH RIDER HUB MOTOR \(M\) SDN BHD[\s\S]*https:\/\/share\.google\/zXnW5Tqp0fnAy3skV[\s\S]*#RHMOTO[\s\S]*#rhmotoripoh[\s\S]*#rhmotortuaran/);
  assert.deepEqual(result.tags, ['#Motor']);
  assert.doesNotMatch(result.caption, /\{\{/);
});

test('Renderer removes unknown placeholders without allowing AI to change fixed structure', () => {
  const templateWithUnknown = { ...template, body: `${template.body}\n{{unknown_variable}}` };
  const result = runRender({ opening: ['A', 'B', 'C'], tags: [] }, templateWithUnknown)[0].json;
  assert.doesNotMatch(result.caption, /unknown_variable|\{\{/);
  assert.match(result.caption, /A[\s\S]*\n\nB[\s\S]*\n\nC/);
  assert.match(result.caption, /✅MUKA Rm0[\s\S]*#RHMOTO[\s\S]*#rhmotoripoh/);
});

test('Renderer omits tags when the Caption Recipe does not include the tags variable', () => {
  const withoutTags = { ...template, body: template.body.replace('{{tags}}', '') };
  const result = runRender({ opening: ['A', 'B', 'C'], tags: ['#Motor'] }, withoutTags)[0].json;
  assert.doesNotMatch(result.caption, /#Motor/);
});
