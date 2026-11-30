import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const launcher = fs.readFileSync(new URL('./start-n8n.ps1', import.meta.url), 'utf8');
const publisherLauncher = fs.readFileSync(new URL('../start.bat', import.meta.url), 'utf8');

test('bundled n8n launcher replaces a stale project process before applying the file-access contract', () => {
  assert.match(launcher, /N8N_RESTRICT_FILE_ACCESS_TO/);
  assert.match(launcher, /Get-NetTCPConnection\s+-LocalPort\s+5678/);
  assert.match(launcher, /CommandLine.*n8n|n8n.*CommandLine/i);
  assert.match(launcher, /Stop-Process\s+-Id/);
  assert.match(launcher, /N8N_PROJECT_ROOT/);
  assert.match(launcher, /PUBLISHER_PROJECT_ROOT/);
});

test('bundled n8n launcher removes the practical caption webhook wait ceiling', () => {
  assert.match(launcher, /N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT/);
  assert.match(launcher, /N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT\s*=\s*['"]2147483647['"]/);
});

test('Publisher launcher starts n8n through the bundled file-access contract', () => {
  assert.match(publisherLauncher, /n8n\\start-n8n\.ps1/);
  assert.match(publisherLauncher, /Bundled n8n launch request failed/);
  assert.match(publisherLauncher, /start\s+""\s+\/b\s+powershell.*n8n\\start-n8n\.ps1/i);
});
