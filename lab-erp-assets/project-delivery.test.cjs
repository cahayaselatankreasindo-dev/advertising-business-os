'use strict';

const assert = require('node:assert/strict');
const engine = require('./project-delivery.js');

const stages = engine.getStages();
assert.deepEqual(stages.map(stage => stage.key), [
  'Brief', 'Desain', 'Review', 'Revisi', 'Material & HPP',
  'Produksi', 'QC', 'Delivery', 'Serah Terima'
]);

const legacy = 'Brief:1;Produksi:0;Review:1;Revisi:0;Delivery:1';
const parsedLegacy = engine.parse(legacy);
assert.equal(parsedLegacy.values.Brief, 1);
assert.equal(parsedLegacy.values.Produksi, 0);
assert.equal(parsedLegacy.values.Review, 1);
assert.equal(parsedLegacy.values.Revisi, 0);
assert.equal(parsedLegacy.values.Delivery, 1);
assert.equal(parsedLegacy.values.Desain, 0);
assert.equal(parsedLegacy.values['Material & HPP'], 0);
assert.equal(parsedLegacy.values.QC, 0);
assert.equal(parsedLegacy.values['Serah Terima'], 0);

const withUnknown = legacy + ';LegacyApproval:1;LegacyNote';
const updated = engine.toggle(withUnknown, 'Desain', true);
const reparsed = engine.parse(updated);
assert.equal(reparsed.values.Brief, 1, 'Legacy Brief completion must remain checked');
assert.equal(reparsed.values.Produksi, 0, 'Legacy production completion must remain unchecked');
assert.equal(reparsed.values.Review, 1, 'Legacy review completion must remain checked');
assert.equal(reparsed.values.Revisi, 0, 'Legacy revision completion must remain unchecked');
assert.equal(reparsed.values.Delivery, 1, 'Legacy delivery completion must remain checked');
assert.equal(reparsed.values.Desain, 1, 'The selected new stage must be checked');
assert.deepEqual(reparsed.unknown, ['LegacyApproval:1', 'LegacyNote'],
  'Unknown legacy checklist entries must survive updates');

const summary = engine.summarize(updated);
assert.equal(summary.completed, 4);
assert.equal(summary.total, 9);
assert.equal(summary.remaining, 5);
assert.equal(summary.percent, 44);

const cleared = engine.toggle(updated, 'Desain', false);
assert.equal(engine.parse(cleared).values.Desain, 0);
assert.throws(() => engine.toggle(legacy, 'NotAStage', true), /UNKNOWN_PROJECT_DELIVERY_STAGE/);

console.log('CSK Project Delivery checklist tests passed.');
