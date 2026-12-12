'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./sales-order-engine.js');
const ui = fs.readFileSync(path.join(__dirname, 'sales-orders.js'), 'utf8');

const quote = { id: 'QA-LAB-QUO-00000001', total: 1000000, dpPercent: 30 };
const draftInvoice = {
  id: 'QA-LAB-INV-00000001',
  sourceQuotationId: quote.id,
  status: 'draft',
  total: 1000000
};
const awaitingOrder = { id: 'SO-QA-LAB-00000001', status: 'awaiting_dp', dpRequiredAmount: 300000 };

{
  const summary = engine.summarizePayments(quote, [draftInvoice], [
    { id: 'QA-LAB-PAY-00000001', invoiceId: draftInvoice.id, amount: 300000 }
  ]);
  assert.equal(summary.ledgerVerified, true);
  assert.equal(summary.paid, 300000);
  assert.equal(summary.depositSatisfied, true);
  assert.equal(engine.canTransition(awaitingOrder, 'ready_production', summary).ok, true,
    'a valid confirmed DP on a draft invoice remains supported');
}

{
  const summary = engine.summarizePayments(quote, [draftInvoice], [
    { id: 'QA-LAB-PAY-DUPLICATE', invoiceId: draftInvoice.id, amount: 300000 },
    { id: 'QA-LAB-PAY-DUPLICATE', invoiceId: draftInvoice.id, amount: 300000 }
  ]);
  assert.equal(summary.paid, 0, 'duplicate payment IDs must not inflate the verified amount');
  assert.equal(summary.duplicatePaymentCount, 2);
  assert.equal(summary.ledgerVerified, false);
  assert.equal(summary.depositSatisfied, false);
  const transition = engine.canTransition(awaitingOrder, 'ready_production', summary);
  assert.equal(transition.ok, false);
  assert.match(transition.reason, /ledger/i);
}

{
  const summary = engine.summarizePayments(quote, [draftInvoice], [
    { id: 'QA-LAB-PAY-DECIMAL', invoiceId: draftInvoice.id, amount: 300000.5 },
    { id: 'QA-LAB-PAY-ZERO', invoiceId: draftInvoice.id, amount: 0 }
  ]);
  assert.equal(summary.paid, 0);
  assert.equal(summary.invalidPaymentCount, 2);
  assert.equal(summary.ledgerVerified, false);
}

{
  const cancelled = { ...draftInvoice, id: 'QA-LAB-INV-CANCELLED', status: 'cancelled' };
  const summary = engine.summarizePayments(quote, [draftInvoice, cancelled], [
    { id: 'QA-LAB-PAY-DP', invoiceId: draftInvoice.id, amount: 300000 },
    { id: 'QA-LAB-PAY-CANCELLED', invoiceId: cancelled.id, amount: 100000 }
  ]);
  assert.equal(summary.paid, 300000, 'valid draft invoice payment still counts');
  assert.equal(summary.invoiceTotal, 1000000, 'cancelled invoice is excluded from invoice total');
  assert.equal(summary.cancelledInvoiceCount, 1);
  assert.equal(summary.nonPayableInvoicePaymentCount, 1);
  assert.equal(summary.ledgerVerified, false, 'payment linked to a cancelled invoice requires reconciliation');
}

{
  const missing = engine.summarizePayments({ ...quote, convertedInvoiceId: 'QA-LAB-INV-MISSING' }, [], []);
  assert.equal(missing.missingLinkedInvoiceCount, 1);
  assert.equal(missing.ledgerVerified, false);
}

{
  const unknown = { ...draftInvoice, status: 'approved' };
  const summary = engine.summarizePayments(quote, [unknown], []);
  assert.equal(summary.unknownInvoiceStatusCount, 1);
  assert.equal(summary.ledgerVerified, false);
}

{
  const invalid = { ...draftInvoice, total: 'not-a-number' };
  const summary = engine.summarizePayments(quote, [invalid], [
    { id: 'QA-LAB-PAY-INVALID-INVOICE', invoiceId: invalid.id, amount: 300000 }
  ]);
  assert.equal(summary.invalidInvoiceCount, 1);
  assert.equal(summary.nonPayableInvoicePaymentCount, 1);
  assert.equal(summary.paid, 0);
  assert.equal(summary.ledgerVerified, false);
}

{
  const duplicateInvoices = [
    draftInvoice,
    { ...draftInvoice, total: 1000000 }
  ];
  const summary = engine.summarizePayments(quote, duplicateInvoices, [
    { id: 'QA-LAB-PAY-DUP-INVOICE', invoiceId: draftInvoice.id, amount: 300000 }
  ]);
  assert.equal(summary.duplicateInvoiceCount, 1);
  assert.equal(summary.invoiceTotal, 0);
  assert.equal(summary.paid, 0);
  assert.equal(summary.ledgerVerified, false);
}

{
  const invoices = [
    draftInvoice,
    { ...draftInvoice, id: 'QA-LAB-INV-00000002' }
  ];
  const summary = engine.summarizePayments(quote, invoices, [
    { id: 'QA-LAB-PAY-CROSS-INVOICE', invoiceId: draftInvoice.id, amount: 150000 },
    { id: 'QA-LAB-PAY-CROSS-INVOICE', invoiceId: 'QA-LAB-INV-00000002', amount: 150000 }
  ]);
  assert.equal(summary.paid, 0);
  assert.equal(summary.duplicatePaymentCount, 2,
    'payment ID uniqueness is global, not only within one invoice');
  assert.equal(summary.ledgerVerified, false);
}

{
  const invoiceA = { ...draftInvoice, id: 'QA-LAB-INV-A', total: 500000 };
  const invoiceB = { ...draftInvoice, id: 'QA-LAB-INV-B', total: 500000 };
  const summary = engine.summarizePayments(quote, [invoiceA, invoiceB], [
    { id: 'QA-LAB-PAY-A-1', invoiceId: invoiceA.id, amount: 600000 },
    { id: 'QA-LAB-PAY-B-1', invoiceId: invoiceB.id, amount: 400000 }
  ]);
  assert.equal(summary.paid, 1000000);
  assert.equal(summary.invoiceTotal, 1000000);
  assert.equal(summary.overpaidInvoiceCount, 1);
  assert.equal(summary.ledgerVerified, false,
    'an overpaid invoice cannot offset another invoice shortfall to falsely close the order');
  assert.equal(summary.fullyPaid, false);
}

{
  const summary = engine.summarizePayments(quote, [draftInvoice], [
    { id: 'QA-LAB-PAY-DP-1', invoiceId: draftInvoice.id, amount: 600000 },
    { id: 'QA-LAB-PAY-DP-2', invoiceId: draftInvoice.id, amount: 400000 }
  ]);
  assert.equal(summary.ledgerVerified, true);
  assert.equal(summary.fullyPaid, true);
  assert.equal(summary.invoiceBalance, 0);
  assert.equal(engine.canTransition(
    { id: 'SO-QA-LAB-00000001', status: 'delivered', dpRequiredAmount: 300000 },
    'closed',
    summary
  ).ok, true, 'a clean, fully settled ledger allows order closure');
}

assert.match(ui, /Ledger pembayaran perlu rekonsiliasi/,
  'Sales Order UI must surface payment-ledger anomalies to Owner');
assert.match(ui, /pay\.ledgerIssueCount/,
  'Sales Order UI must display the number of ledger anomalies');
assert.match(ui, /pay\.missingLinkedInvoiceCount/,
  'Sales Order UI must surface a missing converted invoice reference');
assert.match(ui, /pay\.overpaidInvoiceCount/,
  'Sales Order UI must surface overpaid invoice anomalies');

console.log('Sales Order payment-ledger tests passed.');
