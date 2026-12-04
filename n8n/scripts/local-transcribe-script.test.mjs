import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const scriptPath = fileURLToPath(new URL('./local-transcribe-script.ps1', import.meta.url));

test('local transcription resolves configured paths when workflow arguments are empty', () => {
  const missingVideoPath = path.join(os.tmpdir(), 'fb-publisher-local-transcription-missing.mp4');
  const outputDirectory = path.join(os.tmpdir(), 'fb-publisher-local-transcription-repro');
  const result = spawnSync('powershell.exe', [
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    scriptPath,
    '-InputVideoPath',
    missingVideoPath,
    '-OutputDirectory',
    outputDirectory,
    '-ModelPath',
    '',
    '-FFmpegPath',
    '',
  ], { encoding: 'utf8' });
  const output = `${result.stdout}\n${result.stderr}`;

  assert.notEqual(result.status, null);
  assert.equal(/Cannot bind argument to parameter 'ModelPath'/.test(output), false);
  assert.match(output, /Input video was not found:/);
});
