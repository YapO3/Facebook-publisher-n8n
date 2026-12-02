import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bridge from '../scripts/lark-drive-video-bridge.js';

const workflow = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'lark-drive-base-video-ingest.json'), 'utf8'));
const workflowNode = name => workflow.nodes.find(node => node.name === name);

test('all approved themes map to a retained or new Drive folder', () => {
  const expected = {
    COMPANY: 'COMPANY ACCOUNT',
    PERSONAL: 'PERSONAL ACCOUNT',
    REVIEW: 'REVIEW',
    TOFU: 'TOFU',
    TESTIMONY: 'TESTIMONY',
    CONVERSION: 'CONVERSION',
    ACCESSORIES: 'ACCESSORIES',
    EDUCATIONAL: 'EDUCATIONAL',
    COMPARISON: 'COMPARISON',
    'BEAUTY SHOT': 'BEAUTY SHOT',
  };
  assert.deepEqual(Object.fromEntries([...bridge.THEMES].map(theme => [theme, bridge.THEME_FOLDER_NAME[theme]])), expected);
});

test('classification parser accepts JSON and rejects unsupported themes', () => {
  assert.deepEqual(bridge.parseClassification('```json\n{"theme":"beauty shot","confidence":1.4,"reason":"visual composition"}\n```'), {
    theme: 'BEAUTY SHOT',
    confidence: 1,
    reason: 'visual composition',
    motorModel: '',
  });
  assert.throws(() => bridge.parseClassification('{"theme":"UNKNOWN"}'), /unsupported theme/i);
});

test('Drive links and filenames are normalized safely', () => {
  assert.equal(bridge.extractUrl('[video](https://example.test/file/token)'), 'https://example.test/file/token');
  assert.equal(bridge.extractUrl('https://example.test/file/token'), 'https://example.test/file/token');
  assert.equal(bridge.safeName('bad<>name?.mp4'), 'bad_name_.mp4');
});

test('initial Base values preserve PENDING business state and discovered automation state', () => {
  const config = {
    folderTokens: { PENDING: 'pending-token' },
    fieldIds: {
      title: 'title', driveLink: 'link', folder: 'folder', folderPath: 'path', status: 'status',
      driveFileToken: 'token', automationStatus: 'automation', lastError: 'error',
    },
  };
  const values = bridge.buildInitialValues(config, { name: 'clip.mp4', token: 'file-token' });
  assert.equal(values.title, 'clip.mp4');
  assert.equal(values.token, 'file-token');
  assert.deepEqual(values.folder, ['PENDING']);
  assert.deepEqual(values.status, ['PENDING']);
  assert.deepEqual(values.automation, ['DISCOVERED']);
});

test('theme classifier falls back across Gemini models on provider errors', () => {
  assert.equal(workflow.connections['Classify Theme with Gemini'].main[0][0].node, 'Check Primary Classifier Result');
  assert.equal(workflow.connections['Primary Classifier Retry?'].main[0][0].node, 'Classify Theme Fallback One');
  assert.equal(workflow.connections['Fallback One Retry?'].main[0][0].node, 'Classify Theme Fallback Two');
  for (const name of ['Classify Theme with Gemini', 'Classify Theme Fallback One', 'Classify Theme Fallback Two']) {
    const node = workflowNode(name);
    assert.equal(node.parameters.authentication, 'predefinedCredentialType');
    assert.equal(node.parameters.nodeCredentialType, 'googlePalmApi');
    assert.equal(node.credentials.googlePalmApi.name, 'RH Motor Drive Gemini');
  }
});

test('workflow does not classify a skipped Drive process result', () => {
  const processGate = workflowNode('Process Succeeded');
  const conditions = processGate.parameters.conditions.conditions;
  assert.ok(conditions.some(condition => /skipped !== true/.test(condition.leftValue)));
  assert.match(workflowNode('Process One Video').parameters.command, /^=\{/);
  assert.doesNotMatch(workflowNode('Process One Video').parameters.command, /process \"=\{\{/);
  assert.match(workflowNode('Build Finalize Payload').parameters.jsCode, /finalizePayload/);
  assert.match(workflowNode('Move and Finalize Base').parameters.command, /finalizePayload/);
  assert.match(workflowNode('Build Classification Failure Payload').parameters.jsCode, /classificationFailurePayload/);
});

test('move-only mode skips local media generation before download/upload', () => {
  const source = fs.readFileSync(path.join(import.meta.dirname, '../scripts/lark-drive-video-bridge.js'), 'utf8');
  const modeIndex = source.indexOf('if (isMoveOnlyMode())');
  const downloadIndex = source.indexOf('downloaded = downloadFile(config, file);');
  assert.equal(bridge.isMoveOnlyMode('move-only'), true);
  assert.equal(bridge.isMoveOnlyMode('generate'), false);
  assert.ok(modeIndex >= 0 && modeIndex < downloadIndex);
  assert.match(source, /if \(isMoveOnlyMode\(\)\) return true;/);
  assert.doesNotMatch(source.slice(modeIndex, downloadIndex), /downloadFile|requestJson\(`\$\{PUBLISHER_URL\}\/upload`|requestCaptionJob/);
});
