'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');

function extractHelper(name) {
  const match = html.match(new RegExp('function ' + name + '\\(value\\) \\{[\\s\\S]*?\\n    \\}'));
  assert.ok(match, 'index.html must define ' + name);
  return match[0];
}

const sandbox = {};
vm.runInNewContext(
  extractHelper('escapeInvoiceHtml') +
  '\nglobalThis.escapeInvoiceHtml = escapeInvoiceHtml;' +
  extractHelper('safeInlineId') +
  '\nglobalThis.safeInlineId = safeInlineId;',
  sandbox
);

assert.equal(
  sandbox.escapeInvoiceHtml('<img src=x onerror=alert(1)> "quoted" & text'),
  '&lt;img src=x onerror=alert(1)&gt; &quot;quoted&quot; &amp; text'
);

for (const id of ['lead-42', 'AUTO-PRJ-LEAD-abc_123', 'po.csk:2026-12']) {
  assert.equal(sandbox.safeInlineId(id), id, 'valid stable IDs remain usable');
}
for (const id of [
  "x');alert(1)//",
  'x" onmouseover="alert(1)',
  'x\\\\y',
  'x y',
  'x&y',
  '<svg/onload=alert(1)>',
  '',
  null,
  'x'.repeat(121)
]) {
  assert.equal(sandbox.safeInlineId(id), '', 'unsafe or invalid IDs must be rejected');
}

const handlerLines = html.split(/\r?\n/).filter(line =>
  /on(?:click|change|input|submit)=/.test(line) && /\.id\b/.test(line)
);
assert.ok(handlerLines.length >= 7, 'expected dynamic record actions to remain covered');
for (const line of handlerLines) {
  assert.ok(line.includes('safeInlineId('), 'dynamic event-handler IDs must be allowlisted: ' + line.trim());
}

for (const [label, marker] of [
  ['lead cards', 'const id=safeInlineId(l.id);'],
  ['client cards', 'id=safeInlineId(c.id)'],
  ['project cards', 'const id=safeInlineId(p.id);'],
  ['service cards', 'const id=safeInlineId(x.id);'],
  ['marketing cards', 'const id = safeInlineId(m.id);'],
  ['SOP checklist', 'safeInlineId(project.id)'],
  ['PO status actions', 'safeInlineId(x.id)'],
  ['HPP material actions', 'safeInlineId(m.id)'],
  ['finance delete action', 'safeInlineId(f.id)'],
  ['memory delete action', 'safeInlineId(m.id)']
]) {
  assert.ok(html.includes(marker), label + ' must use allowlisted IDs');
}

process.stdout.write('UI render safety: escaped display values and allowlisted dynamic event-handler IDs passed.\n');
