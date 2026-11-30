import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ai-social-caption.json');
const workflow = JSON.parse(fs.readFileSync(file, 'utf8'));
const names = new Set(workflow.nodes.map(node => node.name));
const required = ['Webhook', 'Validate Video', 'Split Media', 'Download Binary', 'Prepare Local Video Path', 'Write Video To Temp', 'Execute Local Transcription', 'Format Local Script and Caption', 'Extract Caption Variables', 'Normalize Caption Variables', 'Render Caption Template', 'Respond to Webhook'];
for (const name of required) if (!names.has(name)) throw new Error('Missing workflow node: ' + name);
if (JSON.stringify(workflow).match(/(sk-|Bearer\s+|api[_-]?key\s*[:=])/i)) throw new Error('Workflow contains a possible secret');
const hasEdge = (from, to) => workflow.connections[from]?.main?.some(branch => branch.some(edge => edge.node === to));
for (const [from, to] of [
  ['Webhook', 'Validate Video'],
  ['Validate Video', 'Split Media'],
  ['Split Media', 'Download Binary'],
  ['Download Binary', 'Prepare Local Video Path'],
  ['Prepare Local Video Path', 'Write Video To Temp'],
  ['Write Video To Temp', 'Execute Local Transcription'],
  ['Execute Local Transcription', 'Format Local Script and Caption'],
  ['Format Local Script and Caption', 'Extract Caption Variables'],
  ['Extract Caption Variables', 'Normalize Caption Variables'],
  ['Normalize Caption Variables', 'Render Caption Template'],
  ['Render Caption Template', 'Respond to Webhook']
]) if (!hasEdge(from, to)) throw new Error(`Workflow connection is missing: ${from} -> ${to}`);
const extractor = workflow.nodes.find(node => node.name === 'Extract Caption Variables');
if (extractor?.type !== '@n8n/n8n-nodes-langchain.openAi' || extractor?.continueOnFail !== true) throw new Error('Text-only caption extractor is missing or not fail-open');
if (workflow.connections['Download Binary']?.main?.flat().some(edge => edge.node === 'Extract Caption Variables')) throw new Error('Raw media is connected to the AI extractor');
console.log('AI Social Caption workflow validation passed');
