(function (root) {
  'use strict';

  const LEAD_STATUS = Object.freeze({
    new: 'Baru',
    contacted: 'Dihubungi',
    nego: 'Negosiasi',
    won: 'Menang',
    lost: 'Kalah / Batal'
  });
  const PROJECT_STATUS = Object.freeze({
    plan: 'Perencanaan',
    ongoing: 'Pengerjaan',
    review: 'Review',
    done: 'Selesai'
  });
  const ACTIVE_LEAD_STATUSES = new Set(['new', 'contacted', 'nego']);
  const ACTIVE_PROJECT_STATUSES = new Set(['plan', 'ongoing', 'review']);
  const ISSUED_INVOICE_STATUSES = new Set(['sent', 'partial', 'paid', 'unpaid']);

  function dateKey(value) {
    if (value instanceof Date && !isNaN(value.getTime())) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(value);
      const fields = Object.create(null);
      parts.forEach(function (part) { fields[part.type] = part.value; });
      return fields.year + '-' + fields.month + '-' + fields.day;
    }
    const text = String(value || '').trim();
    const match = text.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T ])/);
    const dateText = match ? match[1] : (/^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null);
    if (!dateText) return null;
    const parts = dateText.split('-').map(Number);
    const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    if (date.getUTCFullYear() !== parts[0] || date.getUTCMonth() !== parts[1] - 1 || date.getUTCDate() !== parts[2]) return null;
    if (text === dateText) return dateText;
    const parsed = new Date(text);
    if (isNaN(parsed.getTime())) return null;
    const localParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(parsed);
    const fields = Object.create(null);
    localParts.forEach(function (part) { fields[part.type] = part.value; });
    return fields.year + '-' + fields.month + '-' + fields.day;
  }

  function localDateKey(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function currentDateKey(nowValue) {
    return dateKey(nowValue instanceof Date ? nowValue : new Date()) || localDateKey(new Date());
  }

  function defaultPeriod(todayValue) {
    const today = dateKey(todayValue) || currentDateKey();
    const parts = today.split('-').map(Number);
    const start = new Date(parts[0], parts[1] - 1, parts[2]);
    start.setDate(start.getDate() - 29);
    return { startDate: localDateKey(start), endDate: today };
  }

  function filterByDateRange(records, field, startValue, endValue) {
    const start = dateKey(startValue);
    const end = dateKey(endValue);
    if (!start || !end || start > end) return [];
    return (Array.isArray(records) ? records : []).filter(function (record) {
      const value = dateKey(record && record[field]);
      return value !== null && value >= start && value <= end;
    });
  }

  function normalizeStatus(value) {
    return String(value || '').trim().toLowerCase();
  }

  function mapLeadStatus(value) {
    const key = normalizeStatus(value);
    return Object.prototype.hasOwnProperty.call(LEAD_STATUS, key) ? key : 'unknown';
  }

  function mapProjectStatus(value) {
    const key = normalizeStatus(value);
    return Object.prototype.hasOwnProperty.call(PROJECT_STATUS, key) ? key : 'unknown';
  }

  function amount(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function sum(records, field) {
    return records.reduce(function (total, record) { return total + amount(record && record[field]); }, 0);
  }

  function groupLeadsBySource(records) {
    const groups = Object.create(null);
    records.forEach(function (lead) {
      const source = String(lead && lead.source || '').trim() || 'Tidak diketahui';
      groups[source] = (groups[source] || 0) + 1;
    });
    return Object.keys(groups).map(function (source) {
      return { label: source, count: groups[source] };
    }).sort(function (a, b) { return b.count - a.count || a.label.localeCompare(b.label); });
  }

  function groupCampaigns(records) {
    const groups = Object.create(null);
    records.forEach(function (row) {
      const platform = String(row && row.platform || '').trim() || 'Platform tidak diketahui';
      const campaign = String(row && row.campaign || '').trim() || 'Kampanye tanpa nama';
      const key = platform + '::' + campaign;
      if (!groups[key]) groups[key] = { platform: platform, campaign: campaign, spent: 0, reportedLeads: 0, budget: 0 };
      groups[key].spent += amount(row && row.spent);
      groups[key].reportedLeads += amount(row && row.leadsGenerated);
      groups[key].budget += amount(row && row.budget);
    });
    return Object.keys(groups).map(function (key) {
      const item = groups[key];
      item.cpl = item.reportedLeads > 0 ? item.spent / item.reportedLeads : null;
      return item;
    }).sort(function (a, b) { return b.spent - a.spent; });
  }

  function buildFollowUpQueue(records, todayValue) {
    const today = dateKey(todayValue) || currentDateKey();
    const queue = { overdue: [], dueToday: [], upcoming: [], unscheduledCount: 0, activeLeadCount: 0 };
    (Array.isArray(records) ? records : []).forEach(function (lead) {
      if (!lead || !ACTIVE_LEAD_STATUSES.has(mapLeadStatus(lead.status))) return;
      queue.activeLeadCount += 1;
      const dueDate = dateKey(lead.nextFollowUp);
      if (!dueDate) { queue.unscheduledCount += 1; return; }
      const item = { lead: lead, dueDate: dueDate };
      if (dueDate < today) queue.overdue.push(item);
      else if (dueDate === today) queue.dueToday.push(item);
      else queue.upcoming.push(item);
    });
    function sortItems(a, b) {
      return a.dueDate.localeCompare(b.dueDate) ||
        String(a.lead.name || '').localeCompare(String(b.lead.name || ''), 'id') ||
        String(a.lead.id || '').localeCompare(String(b.lead.id || ''));
    }
    queue.overdue.sort(sortItems);
    queue.dueToday.sort(sortItems);
    queue.upcoming.sort(sortItems);
    queue.scheduledCount = queue.overdue.length + queue.dueToday.length + queue.upcoming.length;
    return queue;
  }

  function dayDistance(startValue, endValue) {
    const start = dateKey(startValue);
    const end = dateKey(endValue);
    if (!start || !end) return 0;
    return Math.max(0, Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000));
  }

  function buildInvoiceAging(invoices, payments, todayValue) {
    const today = dateKey(todayValue) || currentDateKey();
    const summary = {
      today: today,
      issuedCount: 0,
      paidCount: 0,
      outstandingCount: 0,
      totalInvoiced: 0,
      totalPaid: 0,
      totalOutstanding: 0,
      overdue: [],
      dueToday: [],
      upcoming: [],
      unscheduled: [],
      overdueCount: 0,
      overdueBalance: 0,
      dueTodayCount: 0,
      dueTodayBalance: 0,
      upcomingCount: 0,
      upcomingBalance: 0,
      unscheduledCount: 0,
      unscheduledBalance: 0,
      overdueBuckets: {
        days1to7: { count: 0, balance: 0 },
        days8to30: { count: 0, balance: 0 },
        days31Plus: { count: 0, balance: 0 }
      },
      excludedDraftCount: 0,
      cancelledCount: 0,
      unknownStatusCount: 0,
      invalidInvoiceCount: 0,
      duplicateInvoiceCount: 0,
      invalidPaymentCount: 0,
      duplicatePaymentCount: 0,
      orphanPaymentCount: 0,
      nonIssuedInvoicePaymentCount: 0,
      nonIssuedInvoicePaymentInvoiceCount: 0,
      nonIssuedInvoicePaymentBreakdown: { draft: 0, cancelled: 0, unknownStatus: 0, invalid: 0 },
      overpaidCount: 0,
      paymentStatusMismatchCount: 0
    };
    const paymentTotals = new Map();
    const paymentCounts = new Map();
    const overflowedPaymentInvoices = new Set();
    const seenPaymentIds = new Set();
    (Array.isArray(payments) ? payments : []).forEach(function (payment) {
      if (!payment || typeof payment !== 'object') {
        summary.invalidPaymentCount += 1;
        return;
      }
      const paymentId = String(payment.id || '').trim();
      const invoiceId = String(payment.invoiceId || '').trim();
      const paid = Number(payment.amount);
      if (!paymentId || !invoiceId || !Number.isSafeInteger(paid) || paid <= 0) {
        summary.invalidPaymentCount += 1;
        return;
      }
      if (seenPaymentIds.has(paymentId)) {
        summary.duplicatePaymentCount += 1;
        return;
      }
      seenPaymentIds.add(paymentId);
      const nextPaid = (paymentTotals.get(invoiceId) || 0) + paid;
      if (!Number.isSafeInteger(nextPaid)) {
        summary.invalidPaymentCount += 1;
        overflowedPaymentInvoices.add(invoiceId);
        return;
      }
      paymentTotals.set(invoiceId, nextPaid);
      paymentCounts.set(invoiceId, (paymentCounts.get(invoiceId) || 0) + 1);
    });

    const knownInvoiceIds = new Set();
    const issuedInvoiceIds = new Set();
    const nonIssuedInvoiceReasons = new Map();
    const invoiceIdCounts = new Map();
    (Array.isArray(invoices) ? invoices : []).forEach(function (invoice) {
      const id = String(invoice && invoice.id || '').trim();
      if (id) invoiceIdCounts.set(id, (invoiceIdCounts.get(id) || 0) + 1);
    });
    const duplicateInvoiceIds = new Set();
    invoiceIdCounts.forEach(function (count, id) {
      if (count > 1) duplicateInvoiceIds.add(id);
    });
    summary.duplicateInvoiceCount = duplicateInvoiceIds.size;
    (Array.isArray(invoices) ? invoices : []).forEach(function (invoice) {
      if (!invoice || typeof invoice !== 'object') {
        summary.invalidInvoiceCount += 1;
        return;
      }
      const invoiceId = String(invoice.id || '').trim();
      if (invoiceId) knownInvoiceIds.add(invoiceId);
      const status = normalizeStatus(invoice.status);
      if (status === 'draft') {
        summary.excludedDraftCount += 1;
        if (invoiceId) nonIssuedInvoiceReasons.set(invoiceId, 'draft');
        return;
      }
      if (status === 'cancelled' || status === 'canceled') {
        summary.cancelledCount += 1;
        if (invoiceId) nonIssuedInvoiceReasons.set(invoiceId, 'cancelled');
        return;
      }
      if (!ISSUED_INVOICE_STATUSES.has(status)) {
        summary.unknownStatusCount += 1;
        if (invoiceId) nonIssuedInvoiceReasons.set(invoiceId, 'unknownStatus');
        return;
      }
      if (invoiceId && duplicateInvoiceIds.has(invoiceId)) {
        nonIssuedInvoiceReasons.set(invoiceId, 'invalid');
        return;
      }
      const rawTotal = Number(invoice.total);
      if (!invoiceId || !Number.isSafeInteger(rawTotal) || rawTotal <= 0 || issuedInvoiceIds.has(invoiceId)) {
        summary.invalidInvoiceCount += 1;
        if (invoiceId && !issuedInvoiceIds.has(invoiceId)) nonIssuedInvoiceReasons.set(invoiceId, 'invalid');
        return;
      }
      issuedInvoiceIds.add(invoiceId);
      if (overflowedPaymentInvoices.has(invoiceId)) {
        summary.invalidPaymentCount += 0;
        nonIssuedInvoiceReasons.set(invoiceId, 'invalid');
        issuedInvoiceIds.delete(invoiceId);
        return;
      }
      const paid = paymentTotals.get(invoiceId) || 0;
      const balance = Math.max(0, rawTotal - paid);
      if (!Number.isSafeInteger(summary.totalInvoiced + rawTotal) ||
          !Number.isSafeInteger(summary.totalPaid + paid) ||
          !Number.isSafeInteger(summary.totalOutstanding + balance)) {
        summary.invalidInvoiceCount += 1;
        issuedInvoiceIds.delete(invoiceId);
        nonIssuedInvoiceReasons.set(invoiceId, 'invalid');
        return;
      }
      summary.issuedCount += 1;
      summary.totalInvoiced += rawTotal;
      summary.totalPaid += paid;
      summary.totalOutstanding += balance;
      if (paid > rawTotal) summary.overpaidCount += 1;
      if ((status === 'paid' && balance > 0) || (status === 'partial' && paid === 0) || (status === 'unpaid' && paid > 0)) {
        summary.paymentStatusMismatchCount += 1;
      }
      if (balance === 0) {
        summary.paidCount += 1;
        return;
      }
      const dueDate = dateKey(invoice.dueDate);
      const item = {
        id: invoiceId,
        docNo: String(invoice.docNo || invoiceId),
        client: String(invoice.client || ''),
        projectName: String(invoice.projectName || ''),
        total: rawTotal,
        paid: paid,
        balance: balance,
        dueDate: dueDate
      };
      if (!dueDate) {
        summary.unscheduled.push(item);
      } else if (dueDate < today) {
        item.daysOverdue = dayDistance(dueDate, today);
        summary.overdue.push(item);
      } else if (dueDate === today) {
        summary.dueToday.push(item);
      } else {
        item.daysUntilDue = dayDistance(today, dueDate);
        summary.upcoming.push(item);
      }
    });

    const orphanInvoiceIds = new Set();
    paymentCounts.forEach(function (rowCount, invoiceId) {
      if (!knownInvoiceIds.has(invoiceId)) {
        orphanInvoiceIds.add(invoiceId);
        return;
      }
      if (issuedInvoiceIds.has(invoiceId)) return;
      const reason = nonIssuedInvoiceReasons.get(invoiceId) || 'invalid';
      summary.nonIssuedInvoicePaymentCount += rowCount;
      summary.nonIssuedInvoicePaymentInvoiceCount += 1;
      summary.nonIssuedInvoicePaymentBreakdown[reason] += rowCount;
    });
    // Preserve the existing orphan count semantics: distinct missing invoice IDs, not payment rows.
    summary.orphanPaymentCount = orphanInvoiceIds.size;
    function sortInvoices(a, b) {
      return String(a.dueDate || '').localeCompare(String(b.dueDate || '')) ||
        a.client.localeCompare(b.client, 'id') ||
        a.docNo.localeCompare(b.docNo, 'id');
    }
    summary.overdue.sort(sortInvoices);
    summary.dueToday.sort(sortInvoices);
    summary.upcoming.sort(sortInvoices);
    summary.unscheduled.sort(function (a, b) {
      return a.client.localeCompare(b.client, 'id') || a.docNo.localeCompare(b.docNo, 'id');
    });
    summary.overdueCount = summary.overdue.length;
    summary.dueTodayCount = summary.dueToday.length;
    summary.upcomingCount = summary.upcoming.length;
    summary.unscheduledCount = summary.unscheduled.length;
    summary.outstandingCount = summary.overdueCount + summary.dueTodayCount + summary.upcomingCount + summary.unscheduledCount;
    summary.overdueBalance = sum(summary.overdue, 'balance');
    summary.dueTodayBalance = sum(summary.dueToday, 'balance');
    summary.upcomingBalance = sum(summary.upcoming, 'balance');
    summary.unscheduledBalance = sum(summary.unscheduled, 'balance');
    summary.overdue.forEach(function (item) {
      const bucket = item.daysOverdue <= 7 ? summary.overdueBuckets.days1to7 :
        item.daysOverdue <= 30 ? summary.overdueBuckets.days8to30 : summary.overdueBuckets.days31Plus;
      bucket.count += 1;
      bucket.balance += item.balance;
    });
    return summary;
  }

  function calculateMetrics(data, options) {
    const source = data || {};
    const opts = options || {};
    const period = {
      startDate: dateKey(opts.startDate),
      endDate: dateKey(opts.endDate)
    };
    if (!period.startDate || !period.endDate || period.startDate > period.endDate) {
      throw new Error('Rentang tanggal Business Map tidak valid.');
    }
    const today = dateKey(opts.today) || currentDateKey();
    const leads = filterByDateRange(source.leads, 'date', period.startDate, period.endDate);
    const finance = filterByDateRange(source.finance, 'date', period.startDate, period.endDate);
    const marketing = filterByDateRange(source.marketingSpend, 'date', period.startDate, period.endDate);
    const projects = Array.isArray(source.projects) ? source.projects : [];

    const leadCounts = { new: 0, contacted: 0, nego: 0, won: 0, lost: 0, unknown: 0 };
    leads.forEach(function (lead) { leadCounts[mapLeadStatus(lead.status)] += 1; });
    const activeLeads = leads.filter(function (lead) { return ACTIVE_LEAD_STATUSES.has(mapLeadStatus(lead.status)); });
    const wonLeads = leads.filter(function (lead) { return mapLeadStatus(lead.status) === 'won'; });
    const unknownLeadStatuses = leads.filter(function (lead) { return mapLeadStatus(lead.status) === 'unknown'; });

    const projectCounts = { plan: 0, ongoing: 0, review: 0, done: 0, unknown: 0 };
    projects.forEach(function (project) { projectCounts[mapProjectStatus(project.status)] += 1; });
    const activeProjects = projects.filter(function (project) { return ACTIVE_PROJECT_STATUSES.has(mapProjectStatus(project.status)); });
    const unknownProjectStatuses = projects.filter(function (project) { return mapProjectStatus(project.status) === 'unknown'; });
    const overdueProjects = activeProjects.filter(function (project) {
      const deadline = dateKey(project.deadline);
      return deadline !== null && deadline < today;
    }).sort(function (a, b) { return String(a.deadline).localeCompare(String(b.deadline)); });

    const incomeRows = finance.filter(function (row) { return String(row.type || '').toLowerCase() === 'income'; });
    const expenseRows = finance.filter(function (row) { return String(row.type || '').toLowerCase() === 'expense'; });
    const cashReceived = sum(incomeRows, 'amount');
    const cashExpenses = sum(expenseRows, 'amount');
    const financeAdExpenses = expenseRows.filter(function (row) { return /iklan|advertis|ads/i.test(String(row.category || '')); });
    const marketingSpend = sum(marketing, 'spent');
    const reportedMarketingLeads = sum(marketing, 'leadsGenerated');
    const recordedCpl = reportedMarketingLeads > 0 ? marketingSpend / reportedMarketingLeads : null;
    const possibleDuplicateAdCost = financeAdExpenses.length > 0 && marketingSpend > 0;

    const periodDays = Math.round((Date.parse(period.endDate + 'T00:00:00Z') - Date.parse(period.startDate + 'T00:00:00Z')) / 86400000) + 1;
    const comparisonEnd = new Date(Date.parse(period.startDate + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
    const comparisonStart = new Date(Date.parse(comparisonEnd + 'T00:00:00Z') - ((periodDays - 1) * 86400000)).toISOString().slice(0, 10);
    const comparisonLeads = filterByDateRange(source.leads, 'date', comparisonStart, comparisonEnd);
    const comparisonFinance = filterByDateRange(source.finance, 'date', comparisonStart, comparisonEnd);
    const comparisonMarketing = filterByDateRange(source.marketingSpend, 'date', comparisonStart, comparisonEnd);
    const comparisonIncome = comparisonFinance.filter(function (row) { return String(row.type || '').toLowerCase() === 'income'; });
    const comparisonExpenses = comparisonFinance.filter(function (row) { return String(row.type || '').toLowerCase() === 'expense'; });
    const comparisonCashReceived = sum(comparisonIncome, 'amount');
    const comparisonCashExpenses = sum(comparisonExpenses, 'amount');
    const comparisonMarketingSpend = sum(comparisonMarketing, 'spent');
    const comparison = {
      startDate: comparisonStart,
      endDate: comparisonEnd,
      leadCount: comparisonLeads.length,
      cashReceived: comparisonCashReceived,
      cashExpenses: comparisonCashExpenses,
      netCashMovement: comparisonCashReceived - comparisonCashExpenses,
      marketingSpend: comparisonMarketingSpend
    };
    const followUps = buildFollowUpQueue(source.leads, today);
    const invoiceAging = buildInvoiceAging(source.invoices, source.invoicePayments, today);
    const campaigns = groupCampaigns(marketing);
    const zeroLeadCampaigns = campaigns.filter(function (campaign) { return campaign.spent > 0 && campaign.reportedLeads === 0; });
    const diagnostics = [];
    if (followUps.overdue.length) diagnostics.push({
      key: 'overdue-lead-follow-ups', priority: 'high', title: 'Follow-up lead terlambat',
      detail: followUps.overdue.length + ' lead aktif memiliki tanggal follow-up sebelum ' + today + '.',
      action: 'Tinjau daftar follow-up dan catat hasil kontak di CRM.', route: 'leads', count: followUps.overdue.length
    });
    if (followUps.unscheduledCount) diagnostics.push({
      key: 'lead-follow-up-unscheduled', priority: 'medium', title: 'Lead aktif tanpa jadwal follow-up',
      detail: followUps.unscheduledCount + ' lead aktif belum memiliki tanggal follow-up yang valid.',
      action: 'Tentukan jadwal tindak lanjut di CRM bila memang diperlukan.', route: 'leads', count: followUps.unscheduledCount
    });
    if (overdueProjects.length) diagnostics.push({
      key: 'overdue-projects', priority: 'high', title: 'Proyek melewati deadline',
      detail: overdueProjects.length + ' proyek aktif memiliki deadline sebelum ' + today + '.',
      action: 'Tinjau deadline dan hambatan produksi.', route: 'projects', count: overdueProjects.length
    });
    if (unknownLeadStatuses.length) diagnostics.push({
      key: 'unknown-lead-status', priority: 'medium', title: 'Status lead belum dikenali',
      detail: unknownLeadStatuses.length + ' lead memakai status di luar new, contacted, nego, won, lost.',
      action: 'Periksa dan petakan status di CRM tanpa mengubah data otomatis.', route: 'leads', count: unknownLeadStatuses.length
    });
    if (unknownProjectStatuses.length) diagnostics.push({
      key: 'unknown-project-status', priority: 'medium', title: 'Status proyek belum dikenali',
      detail: unknownProjectStatuses.length + ' proyek memakai status di luar plan, ongoing, review, done.',
      action: 'Periksa status proyek sebelum menghitung backlog.', route: 'projects', count: unknownProjectStatuses.length
    });
    if (zeroLeadCampaigns.length) diagnostics.push({
      key: 'campaign-without-leads', priority: 'medium', title: 'Belanja kampanye tanpa lead tercatat',
      detail: zeroLeadCampaigns.length + ' kampanye memiliki spend tetapi leadsGenerated bernilai nol.',
      action: 'Lengkapi angka lead yang dilaporkan platform jika tersedia.', route: 'marketing', count: zeroLeadCampaigns.length
    });
    if (possibleDuplicateAdCost) diagnostics.push({
      key: 'possible-duplicate-ad-cost', priority: 'caution', title: 'Periksa kemungkinan biaya iklan tercatat dua kali',
      detail: 'Finance memiliki pengeluaran kategori iklan dan Marketing Spend juga memiliki biaya pada periode yang sama.',
      action: 'Rekonsiliasi transaksi sebelum menggabungkan kedua sumber. Business Map tidak menjumlahkannya.', route: 'finance', count: null
    });
    if (invoiceAging.overdueCount) diagnostics.push({
      key: 'overdue-invoices', priority: 'high', title: 'Tagihan invoice melewati jatuh tempo',
      detail: invoiceAging.overdueCount + ' invoice memiliki sisa tagihan setelah tanggal jatuh tempo.',
      action: 'Tinjau saldo tagihan dan tindak lanjuti pelanggan melalui Commercial Document Center.', route: 'documents', count: invoiceAging.overdueCount
    });
    if (invoiceAging.unscheduledCount) diagnostics.push({
      key: 'invoice-without-due-date', priority: 'medium', title: 'Invoice belum memiliki jatuh tempo',
      detail: invoiceAging.unscheduledCount + ' invoice terbit masih memiliki saldo tanpa tanggal jatuh tempo yang valid.',
      action: 'Periksa tanggal jatuh tempo pada dokumen invoice.', route: 'documents', count: invoiceAging.unscheduledCount
    });
    if (invoiceAging.invalidInvoiceCount || invoiceAging.invalidPaymentCount || invoiceAging.duplicatePaymentCount || invoiceAging.orphanPaymentCount || invoiceAging.nonIssuedInvoicePaymentCount || invoiceAging.overpaidCount || invoiceAging.paymentStatusMismatchCount || invoiceAging.unknownStatusCount) diagnostics.push({
      key: 'invoice-ledger-data-quality', priority: 'caution', title: 'Perlu rekonsiliasi data invoice',
      detail: 'Ditemukan anomali pada status, nominal, atau relasi invoice dan ledger pembayaran.' + (invoiceAging.nonIssuedInvoicePaymentCount ? ' Termasuk ' + invoiceAging.nonIssuedInvoicePaymentCount + ' baris pembayaran yang terhubung ke invoice draft, dibatalkan, berstatus tidak dikenal, atau tidak valid.' : '') + ' Saldo yang tidak dapat diverifikasi tidak boleh dianggap lunas.',
      action: 'Periksa dokumen dan Invoice_Payments sebelum memakai angka ini sebagai dasar penagihan.', route: 'documents', count: invoiceAging.invalidInvoiceCount + invoiceAging.invalidPaymentCount + invoiceAging.duplicatePaymentCount + invoiceAging.orphanPaymentCount + invoiceAging.nonIssuedInvoicePaymentCount + invoiceAging.overpaidCount + invoiceAging.paymentStatusMismatchCount + invoiceAging.unknownStatusCount
    });

    return {
      period: period,
      comparison: comparison,
      today: today,
      followUps: followUps,
      invoiceAging: invoiceAging,
      leadCount: leads.length,
      leadCounts: leadCounts,
      activeLeadCount: activeLeads.length,
      estimatedPipelineValue: sum(activeLeads, 'value'),
      wonLeadCount: wonLeads.length,
      wonContractValue: sum(wonLeads, 'value'),
      leadsBySource: groupLeadsBySource(leads),
      unknownLeadStatuses: unknownLeadStatuses,
      projectCounts: projectCounts,
      activeProjectCount: activeProjects.length,
      overdueProjects: overdueProjects,
      unknownProjectStatuses: unknownProjectStatuses,
      cashReceived: cashReceived,
      cashExpenses: cashExpenses,
      netCashMovement: cashReceived - cashExpenses,
      financeAdExpenses: sum(financeAdExpenses, 'amount'),
      marketingSpend: marketingSpend,
      reportedMarketingLeads: reportedMarketingLeads,
      recordedCpl: recordedCpl,
      campaigns: campaigns,
      possibleDuplicateAdCost: possibleDuplicateAdCost,
      diagnostics: diagnostics
    };
  }

  function formatRp(value) {
    return 'Rp ' + Math.round(amount(value)).toLocaleString('id-ID');
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function metricCard(label, value, detail, type) {
    return '<article class="bg-white rounded-xl border border-stone-200 p-4 min-w-0">' +
      '<div class="text-[11px] font-semibold uppercase tracking-wide text-stone-500">' + escapeHtml(label) + '</div>' +
      '<div class="mt-2 text-xl sm:text-2xl font-bold text-stone-900 break-words">' + escapeHtml(value) + '</div>' +
      '<p class="mt-2 text-xs text-stone-500 leading-relaxed">' + escapeHtml(detail) + '</p>' +
      '<div class="mt-3 text-[10px] font-semibold text-stone-400">Sumber: ' + escapeHtml(type) + '</div></article>';
  }

  function renderBusinessMap(data) {
    const page = root.document && root.document.getElementById('page-business-map');
    if (!page) return null;
    root.__CSKBusinessMapData = data || {};
    const inputStart = root.document.getElementById('bm-start');
    const inputEnd = root.document.getElementById('bm-end');
    const defaults = defaultPeriod();
    if (inputStart && !inputStart.value) inputStart.value = defaults.startDate;
    if (inputEnd && !inputEnd.value) inputEnd.value = defaults.endDate;
    const period = { startDate: inputStart ? inputStart.value : defaults.startDate, endDate: inputEnd ? inputEnd.value : defaults.endDate };
    let metrics;
    try {
      metrics = calculateMetrics(data, period);
    } catch (error) {
      const status = root.document.getElementById('bm-content');
      if (status) status.innerHTML = '<div class="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">' + escapeHtml(error.message) + '</div>';
      return null;
    }

    const statusLabels = Object.keys(LEAD_STATUS).map(function (key) {
      return '<div class="flex items-center justify-between gap-3 text-xs py-1"><span class="text-stone-600">' + escapeHtml(LEAD_STATUS[key]) + '</span><strong class="text-stone-900 tabular-nums">' + metrics.leadCounts[key] + '</strong></div>';
    }).join('');
    const sourceRows = metrics.leadsBySource.length ? metrics.leadsBySource.slice(0, 6).map(function (row) {
      return '<div class="flex items-center justify-between gap-3 text-xs py-2 border-b border-stone-100"><span class="truncate text-stone-600">' + escapeHtml(row.label) + '</span><strong class="text-stone-900 tabular-nums">' + row.count + '</strong></div>';
    }).join('') : '<p class="text-xs text-stone-400">Belum ada lead pada periode ini.</p>';
    const projectRows = Object.keys(PROJECT_STATUS).map(function (key) {
      return '<div class="flex items-center justify-between gap-3 text-xs py-1"><span class="text-stone-600">' + escapeHtml(PROJECT_STATUS[key]) + '</span><strong class="text-stone-900 tabular-nums">' + metrics.projectCounts[key] + '</strong></div>';
    }).join('');
    const campaignRows = metrics.campaigns.length ? metrics.campaigns.slice(0, 6).map(function (campaign) {
      const cpl = campaign.cpl === null ? 'Belum tersedia' : formatRp(campaign.cpl);
      return '<div class="py-2 border-b border-stone-100"><div class="flex justify-between gap-3 text-xs"><span class="font-semibold text-stone-700 break-words">' + escapeHtml(campaign.platform + ' · ' + campaign.campaign) + '</span><strong class="text-stone-900 whitespace-nowrap">' + formatRp(campaign.spent) + '</strong></div><div class="mt-1 text-[11px] text-stone-500">' + campaign.reportedLeads + ' lead dilaporkan · CPL ' + escapeHtml(cpl) + '</div></div>';
    }).join('') : '<p class="text-xs text-stone-400">Belum ada catatan campaign pada periode ini.</p>';
    const overdueRows = metrics.overdueProjects.length ? metrics.overdueProjects.slice(0, 8).map(function (project) {
      return '<div class="flex items-start justify-between gap-3 py-2 border-b border-stone-100"><div class="min-w-0"><div class="text-xs font-semibold text-stone-800 break-words">' + escapeHtml(project.title || 'Proyek tanpa nama') + '</div><div class="text-[11px] text-stone-500">Deadline ' + escapeHtml(project.deadline) + '</div></div><span class="text-[10px] text-red-700 font-semibold whitespace-nowrap">Terlambat</span></div>';
    }).join('') : '<p class="text-xs text-stone-400">Tidak ada proyek aktif dengan deadline yang terlewati.</p>';
    const diagnostics = metrics.diagnostics.length ? metrics.diagnostics.map(function (item) {
      const tone = item.priority === 'high' ? 'border-red-200 bg-red-50' : item.priority === 'caution' ? 'border-amber-200 bg-amber-50' : 'border-stone-200 bg-white';
      return '<article class="rounded-xl border p-4 ' + tone + '"><div class="flex items-start justify-between gap-3"><div class="font-semibold text-sm text-stone-900">' + escapeHtml(item.title) + '</div><span class="text-[10px] uppercase font-bold text-stone-500">' + escapeHtml(item.priority) + '</span></div><p class="mt-2 text-xs leading-relaxed text-stone-600">' + escapeHtml(item.detail) + '</p><p class="mt-2 text-xs text-stone-700">' + escapeHtml(item.action) + '</p><button type="button" onclick="nav(\'' + escapeHtml(item.route) + '\')" class="mt-3 text-xs font-semibold text-orange-700 underline underline-offset-2">Buka modul terkait</button></article>';
    }).join('') : '<div class="bg-white rounded-xl border border-stone-200 p-4 text-xs text-stone-500">Tidak ada pengecualian yang terdeteksi dari data pada periode ini.</div>';

    const followUps = metrics.followUps;
    function followUpRows(items, label) {
      if (!items.length) return '<p class="text-xs text-stone-400">Tidak ada lead ' + escapeHtml(label) + '.</p>';
      return items.slice(0, 8).map(function (item) {
        const lead = item.lead;
        const details = [];
        if (lead.pic) details.push('PIC: ' + escapeHtml(lead.pic));
        if (lead.followUpNote) details.push(escapeHtml(lead.followUpNote));
        if (lead.lastContactAt) details.push('Kontak terakhir: ' + escapeHtml(dateKey(lead.lastContactAt) || lead.lastContactAt));
        return '<article class="py-2 border-b border-stone-100 last:border-0"><div class="flex items-start justify-between gap-3"><div class="min-w-0"><div class="text-xs font-semibold text-stone-800 break-words">' + escapeHtml(lead.name || 'Lead tanpa nama') + '</div><div class="mt-1 text-[11px] text-stone-500">' + (details.length ? details.join(' · ') : 'Belum ada catatan tambahan') + '</div></div><span class="text-[11px] font-semibold tabular-nums whitespace-nowrap">' + escapeHtml(item.dueDate) + '</span></div></article>';
      }).join('') + (items.length > 8 ? '<p class="pt-2 text-[10px] text-stone-400">+' + (items.length - 8) + ' lead lainnya.</p>' : '');
    }
    const followUpSection =
      '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><div><h2 class="font-bold text-sm">CRM Follow-up Queue</h2><p class="mt-1 text-[11px] text-stone-500">Berdasarkan NextFollowUp · tidak dibatasi filter periode transaksi · status lead aktif saja</p></div><span class="text-[10px] text-stone-400">Sumber: Leads</span></div>' +
      '<div class="grid grid-cols-2 xl:grid-cols-4 gap-2 mt-3">' +
      '<div class="rounded-lg bg-red-50 p-3"><div class="text-[10px] uppercase text-red-700">Terlambat</div><div class="mt-1 text-lg font-bold text-red-800">' + followUps.overdue.length + '</div></div>' +
      '<div class="rounded-lg bg-amber-50 p-3"><div class="text-[10px] uppercase text-amber-700">Hari ini</div><div class="mt-1 text-lg font-bold text-amber-800">' + followUps.dueToday.length + '</div></div>' +
      '<div class="rounded-lg bg-stone-50 p-3"><div class="text-[10px] uppercase text-stone-500">Mendatang</div><div class="mt-1 text-lg font-bold">' + followUps.upcoming.length + '</div></div>' +
      '<div class="rounded-lg bg-stone-50 p-3"><div class="text-[10px] uppercase text-stone-500">Belum dijadwalkan</div><div class="mt-1 text-lg font-bold">' + followUps.unscheduledCount + '</div></div></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-red-700 mb-1">Terlambat</h3>' + followUpRows(followUps.overdue, 'terlambat') + '</div>' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-amber-700 mb-1">Jatuh tempo hari ini</h3>' + followUpRows(followUps.dueToday, 'jatuh tempo hari ini') + '</div>' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-stone-500 mb-1">Mendatang</h3>' + followUpRows(followUps.upcoming, 'dengan jadwal mendatang') + '</div></div>' +
      '<p class="mt-3 text-[10px] text-stone-400">Hanya status new, contacted, dan nego yang dihitung. Lead won/lost atau status tidak dikenal dikecualikan. Data kosong tidak dianggap sebagai jadwal.</p>' +
      '<button type="button" onclick="nav(\'leads\')" class="mt-3 text-xs font-semibold text-orange-700 underline underline-offset-2">Buka CRM untuk tindak lanjut</button></section>';

    const invoiceAging = metrics.invoiceAging;
    function invoiceRows(items, type) {
      if (!items.length) return '<p class="text-xs text-stone-400">Tidak ada invoice pada kategori ini.</p>';
      return items.slice(0, 6).map(function (item) {
        const detail = type === 'overdue'
          ? 'Terlambat ' + item.daysOverdue + ' hari · jatuh tempo ' + item.dueDate
          : type === 'dueToday'
            ? 'Jatuh tempo hari ini'
            : type === 'upcoming'
              ? 'Jatuh tempo ' + item.dueDate
              : 'Tanggal jatuh tempo belum diisi';
        return '<article class="flex items-start justify-between gap-3 py-2 border-b border-stone-100 last:border-0"><div class="min-w-0"><div class="text-xs font-semibold text-stone-800 break-words">' + escapeHtml(item.docNo) + '</div><div class="mt-1 text-[11px] text-stone-600 break-words">' + escapeHtml(item.client || 'Klien belum diisi') + (item.projectName ? ' · ' + escapeHtml(item.projectName) : '') + '</div><div class="mt-1 text-[10px] text-stone-500">' + escapeHtml(detail) + '</div></div><strong class="text-xs text-stone-900 whitespace-nowrap">' + formatRp(item.balance) + '</strong></article>';
      }).join('') + (items.length > 6 ? '<p class="pt-2 text-[10px] text-stone-400">+' + (items.length - 6) + ' invoice lainnya.</p>' : '');
    }
    const overdueBuckets = invoiceAging.overdueBuckets;
    const invoiceAgingSection =
      '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><div><h2 class="font-bold text-sm">Piutang Invoice & Aging</h2><p class="mt-1 text-[11px] text-stone-500">Posisi sisa tagihan per ' + escapeHtml(metrics.today) + ' · tidak dibatasi filter periode transaksi</p></div><span class="text-[10px] text-stone-400">Sumber: Invoices + Invoice_Payments</span></div>' +
      '<div class="grid grid-cols-2 xl:grid-cols-5 gap-2 mt-3">' +
      '<div class="rounded-lg bg-slate-50 p-3"><div class="text-[10px] uppercase text-slate-500">Total sisa tagihan</div><div class="mt-1 text-base sm:text-lg font-bold break-words">' + formatRp(invoiceAging.totalOutstanding) + '</div><div class="text-[10px] text-slate-500 mt-1">' + invoiceAging.outstandingCount + ' invoice terbuka</div></div>' +
      '<div class="rounded-lg bg-red-50 p-3"><div class="text-[10px] uppercase text-red-700">Terlambat</div><div class="mt-1 text-base sm:text-lg font-bold text-red-800 break-words">' + formatRp(invoiceAging.overdueBalance) + '</div><div class="text-[10px] text-red-700 mt-1">' + invoiceAging.overdueCount + ' invoice</div></div>' +
      '<div class="rounded-lg bg-amber-50 p-3"><div class="text-[10px] uppercase text-amber-700">Jatuh tempo hari ini</div><div class="mt-1 text-base sm:text-lg font-bold text-amber-800 break-words">' + formatRp(invoiceAging.dueTodayBalance) + '</div><div class="text-[10px] text-amber-700 mt-1">' + invoiceAging.dueTodayCount + ' invoice</div></div>' +
      '<div class="rounded-lg bg-emerald-50 p-3"><div class="text-[10px] uppercase text-emerald-700">Mendatang</div><div class="mt-1 text-base sm:text-lg font-bold text-emerald-800 break-words">' + formatRp(invoiceAging.upcomingBalance) + '</div><div class="text-[10px] text-emerald-700 mt-1">' + invoiceAging.upcomingCount + ' invoice</div></div>' +
      '<div class="rounded-lg bg-stone-50 p-3"><div class="text-[10px] uppercase text-stone-500">Tanpa jatuh tempo</div><div class="mt-1 text-base sm:text-lg font-bold break-words">' + formatRp(invoiceAging.unscheduledBalance) + '</div><div class="text-[10px] text-stone-500 mt-1">' + invoiceAging.unscheduledCount + ' invoice</div></div></div>' +
      '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 mt-4">' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-red-700 mb-1">Terlambat</h3>' + invoiceRows(invoiceAging.overdue, 'overdue') + '</div>' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-amber-700 mb-1">Jatuh tempo hari ini</h3>' + invoiceRows(invoiceAging.dueToday, 'dueToday') + '</div>' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-emerald-700 mb-1">Mendatang</h3>' + invoiceRows(invoiceAging.upcoming, 'upcoming') + '</div>' +
      '<div><h3 class="text-[11px] font-semibold uppercase text-stone-500 mb-1">Belum dijadwalkan</h3>' + invoiceRows(invoiceAging.unscheduled, 'unscheduled') + '</div></div>' +
      '<div class="grid grid-cols-3 gap-2 mt-4">' +
      '<div class="rounded-lg bg-red-50/70 p-2"><div class="text-[10px] text-red-700">1–7 hari</div><b class="block text-xs text-red-800">' + overdueBuckets.days1to7.count + ' · ' + formatRp(overdueBuckets.days1to7.balance) + '</b></div>' +
      '<div class="rounded-lg bg-amber-50/70 p-2"><div class="text-[10px] text-amber-700">8–30 hari</div><b class="block text-xs text-amber-800">' + overdueBuckets.days8to30.count + ' · ' + formatRp(overdueBuckets.days8to30.balance) + '</b></div>' +
      '<div class="rounded-lg bg-stone-50 p-2"><div class="text-[10px] text-stone-600">Lebih dari 30 hari</div><b class="block text-xs text-stone-800">' + overdueBuckets.days31Plus.count + ' · ' + formatRp(overdueBuckets.days31Plus.balance) + '</b></div></div>' +
      '<p class="mt-3 text-[10px] text-stone-400">Hanya invoice berstatus sent atau status pembayaran legacy yang dihitung. Draft dan cancelled dikecualikan. Sisa tagihan = total invoice dikurangi pembayaran pada ledger. Nilai invoice bukan kas masuk.</p>' +
      '<button type="button" onclick="nav(\'documents\')" class="mt-3 text-xs font-semibold text-orange-700 underline underline-offset-2">Buka Commercial Document Center</button></section>';

    const content = root.document.getElementById('bm-content');
    if (!content) return metrics;
    function comparisonCard(label, current, previous, formatter) {
      const change = previous === 0
        ? (current === 0 ? 'Tidak berubah · kedua periode 0' : 'Ada nilai saat ini · pembanding 0; persentase tidak terdefinisi')
        : ((current - previous) > 0 ? '+' : '') + (((current - previous) / Math.abs(previous)) * 100).toFixed(1) + '% vs periode sebelumnya';
      const tone = current > previous ? 'text-emerald-700' : current < previous ? 'text-red-700' : 'text-stone-500';
      return '<div class="rounded-lg bg-stone-50 p-3 min-w-0">' +
        '<div class="text-[10px] uppercase text-stone-500">' + escapeHtml(label) + '</div>' +
        '<div class="mt-1 text-base sm:text-lg font-bold text-stone-900 break-words">' + escapeHtml(formatter(current)) + '</div>' +
        '<div class="text-[10px] text-stone-500 mt-1">Sebelumnya: ' + escapeHtml(formatter(previous)) + '</div>' +
        '<div class="text-[10px] font-semibold mt-1 ' + tone + '">' + escapeHtml(change) + '</div></div>';
    }
    content.innerHTML =
      '<div class="grid grid-cols-2 xl:grid-cols-4 gap-3">' +
        metricCard('Lead masuk', String(metrics.leadCount), 'Jumlah lead berdasarkan tanggal dibuat.', 'Leads · tanggal') +
        metricCard('Pipeline aktif', formatRp(metrics.estimatedPipelineValue), 'Estimasi nilai lead aktif, bukan pendapatan.', 'Leads · value/status') +
        metricCard('Nilai deal menang', formatRp(metrics.wonContractValue), 'Nilai kontrak/estimasi lead menang, bukan kas diterima.', 'Leads · status won') +
        metricCard('Proyek aktif', String(metrics.activeProjectCount), 'Status plan, ongoing, dan review.', 'Projects · status saat ini') +
      '</div>' +
      followUpSection +
      invoiceAgingSection +
      '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><div><h2 class="font-bold text-sm">Perbandingan periode</h2><p class="mt-1 text-[11px] text-stone-500">Periode terpilih: ' + escapeHtml(metrics.period.startDate) + ' s.d. ' + escapeHtml(metrics.period.endDate) + ' · pembanding berdurasi sama: ' + escapeHtml(metrics.comparison.startDate) + ' s.d. ' + escapeHtml(metrics.comparison.endDate) + '</p></div><span class="text-[10px] text-stone-400">Sumber: Leads, Finance, Marketing Spend</span></div><div class="grid grid-cols-2 xl:grid-cols-4 gap-3 mt-3">' +
        comparisonCard('Lead masuk', metrics.leadCount, metrics.comparison.leadCount, function (value) { return String(value); }) +
        comparisonCard('Kas diterima', metrics.cashReceived, metrics.comparison.cashReceived, formatRp) +
        comparisonCard('Kas keluar', metrics.cashExpenses, metrics.comparison.cashExpenses, formatRp) +
        comparisonCard('Marketing Spend', metrics.marketingSpend, metrics.comparison.marketingSpend, formatRp) +
      '</div></section>' +
      '<div class="grid grid-cols-1 xl:grid-cols-2 gap-4">' +
        '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex items-center justify-between gap-3"><h2 class="font-bold text-sm">Market & Conversion</h2><span class="text-[10px] text-stone-400">Lead cohort</span></div><div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3"><div><div class="text-[11px] font-semibold uppercase text-stone-400 mb-2">Status lead</div>' + statusLabels + (metrics.leadCounts.unknown ? '<div class="text-xs text-amber-700 mt-2">' + metrics.leadCounts.unknown + ' status tidak dikenali.</div>' : '') + '</div><div><div class="text-[11px] font-semibold uppercase text-stone-400 mb-2">Sumber lead</div>' + sourceRows + '</div></div><p class="mt-3 text-[11px] text-stone-400">Status yang dihitung eksplisit: new, contacted, nego, won, lost. Win rate tidak ditampilkan sampai definisi cohort dan kualitas status tervalidasi.</p><button type="button" onclick="nav(\'leads\')" class="mt-3 text-xs font-semibold text-orange-700 underline underline-offset-2">Buka CRM</button></section>' +
        '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex items-center justify-between gap-3"><h2 class="font-bold text-sm">Acquisition & Campaign</h2><span class="text-[10px] text-stone-400">Platform-reported</span></div><div class="grid grid-cols-2 gap-3 mt-3">' +
          '<div class="rounded-lg bg-stone-50 p-3"><div class="text-[10px] uppercase text-stone-500">Spend tercatat</div><div class="mt-1 text-lg font-bold">' + formatRp(metrics.marketingSpend) + '</div></div>' +
          '<div class="rounded-lg bg-stone-50 p-3"><div class="text-[10px] uppercase text-stone-500">Lead dilaporkan</div><div class="mt-1 text-lg font-bold">' + metrics.reportedMarketingLeads + '</div></div>' +
          '<div class="rounded-lg bg-stone-50 p-3 col-span-2"><div class="text-[10px] uppercase text-stone-500">CPL tercatat</div><div class="mt-1 text-lg font-bold">' + (metrics.recordedCpl === null ? 'Belum tersedia' : formatRp(metrics.recordedCpl)) + '</div><div class="text-[10px] text-stone-500 mt-1">Spend Marketing Spend ÷ leadsGenerated. Bukan CPL qualified CRM.</div></div>' +
        '</div><div class="mt-3">' + campaignRows + '</div><p class="mt-3 text-[11px] text-stone-400">Tidak ada ROAS: campaign belum terhubung secara deterministik ke pembayaran invoice.</p></section>' +
        '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex items-center justify-between gap-3"><h2 class="font-bold text-sm">Delivery & Project Risk</h2><span class="text-[10px] text-stone-400">Status saat ini</span></div><div class="grid grid-cols-2 gap-4 mt-3"><div>' + projectRows + '</div><div><div class="text-[11px] font-semibold uppercase text-stone-400 mb-2">Proyek terlambat</div>' + overdueRows + '</div></div><p class="mt-3 text-[11px] text-stone-400">Status aktif: plan, ongoing, review. Status selain empat nilai yang dikenal ditampilkan sebagai pengecualian.</p><button type="button" onclick="nav(\'projects\')" class="mt-3 text-xs font-semibold text-orange-700 underline underline-offset-2">Buka Proyek</button></section>' +
        '<section class="bg-white rounded-xl border border-stone-200 p-4"><div class="flex items-center justify-between gap-3"><h2 class="font-bold text-sm">Finance & Cash</h2><span class="text-[10px] text-stone-400">Cash basis</span></div><div class="grid grid-cols-2 gap-3 mt-3">' +
          '<div class="rounded-lg bg-emerald-50 p-3"><div class="text-[10px] uppercase text-emerald-700">Kas diterima</div><div class="mt-1 text-lg font-bold text-emerald-800">' + formatRp(metrics.cashReceived) + '</div></div>' +
          '<div class="rounded-lg bg-red-50 p-3"><div class="text-[10px] uppercase text-red-700">Pengeluaran Finance</div><div class="mt-1 text-lg font-bold text-red-800">' + formatRp(metrics.cashExpenses) + '</div></div>' +
          '<div class="rounded-lg bg-stone-50 p-3 col-span-2"><div class="text-[10px] uppercase text-stone-500">Pergerakan kas bersih</div><div class="mt-1 text-lg font-bold">' + formatRp(metrics.netCashMovement) + '</div><div class="text-[10px] text-stone-500 mt-1">Kas diterima dikurangi pengeluaran pada Finance.</div></div>' +
        '</div><p class="mt-3 text-[11px] text-stone-400">Marketing Spend tidak ditambahkan ke pengeluaran Finance. Rekonsiliasi diperlukan untuk mencegah biaya iklan ganda.</p><button type="button" onclick="nav(\'finance\')" class="mt-3 text-xs font-semibold text-orange-700 underline underline-offset-2">Buka Finance</button></section>' +
      '</div>' +
      '<section class="space-y-3"><div class="flex items-center justify-between gap-3"><h2 class="font-bold text-sm">Prioritas Tindakan</h2><span class="text-[10px] text-stone-400">' + metrics.diagnostics.length + ' pengecualian</span></div><div class="grid grid-cols-1 md:grid-cols-2 gap-3">' + diagnostics + '</div></section>' +
      '<div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900"><strong>Batas interpretasi:</strong> nilai pipeline dan deal adalah estimasi/kontrak, bukan kas. Data leadsGenerated berasal dari laporan platform. ROAS, laba, margin, dan atribusi marketing-to-CRM belum ditampilkan sebagai KPI tervalidasi. Data kosong atau status tidak dikenal tidak dianggap nol atau dipetakan otomatis.</div>';

    return metrics;
  }

  const api = {
    LEAD_STATUS: LEAD_STATUS,
    PROJECT_STATUS: PROJECT_STATUS,
    dateKey: dateKey,
    currentDateKey: currentDateKey,
    defaultPeriod: defaultPeriod,
    filterByDateRange: filterByDateRange,
    mapLeadStatus: mapLeadStatus,
    mapProjectStatus: mapProjectStatus,
    groupCampaigns: groupCampaigns,
    buildFollowUpQueue: buildFollowUpQueue,
    buildInvoiceAging: buildInvoiceAging,
    calculateMetrics: calculateMetrics,
    renderBusinessMap: renderBusinessMap
  };
  if (root) {
    root.CSKBusinessMap = api;
    root.renderBusinessMap = renderBusinessMap;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null);
