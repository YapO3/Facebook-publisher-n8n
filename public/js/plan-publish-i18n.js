// [RULE: publish.plan-records]
(function () {
  'use strict';

  const messages = {
    en: {
      viewPlan: 'Plan data', title: 'Plan publishing data', language: 'Language', loading: 'Loading plan records…',
      loadError: 'Could not load this plan.', noPlan: 'Plan not found.', planId: 'Plan ID', status: 'Status',
      version: 'Version', versions: 'Saved content versions', publicationCount: 'Publications', created: 'Created',
      updated: 'Updated', archived: 'Archived', noPublications: 'This plan has no publication records yet.',
      publication: 'Publication', account: 'Account', target: 'Published to', publishedAt: 'Published at',
      result: 'Result', postUrl: 'Facebook Post / Listing URL', saveLink: 'Save link', fetchMetrics: 'Fetch latest data',
      linkNotCaptured: 'Link not captured. Paste the Post URL to enable data fetching.', linkSaved: 'Post link saved.',
      linkInvalid: 'Enter a valid Facebook Post URL.', saving: 'Saving…', saved: 'Saved', fetching: 'Fetching…',
      metrics: 'Latest available data', reactions: 'Reactions', comments: 'Comments', shares: 'Shares', views: 'Views',
      lastChecked: 'Checked', noMetrics: 'No metrics fetched yet.', unavailable: 'Unavailable', fetchFailed: 'Fetch failed',
      content: 'Published content snapshot', noContent: 'No content snapshot is available.', versionsEmpty: 'No saved versions.',
      openPost: 'Open Post', backDrafts: 'Back to Drafts', historyId: 'History record', empty: 'No plan was selected.',
      planList: 'Saved plans', noPlans: 'No saved plans are available.', choosePlan: 'View plan data', planDataTab: 'Plan Data', active: 'Active',
      statusPosted: 'Posted', statusUploaded: 'Uploaded · Not published', statusTest: 'Test mode', statusFailed: 'Failed', statusPartial: 'Partial', statusCheckpoint: 'Checkpoint',
      localeEnglish: 'English', localeMalay: 'Bahasa Melayu', localeChinese: 'English fallback',
      errorAccount: 'This saved account is unavailable.', errorWindow: 'Configure this account Window before fetching metrics.',
      errorUrlRequired: 'Save a Facebook Post URL first.', errorGeneric: 'The request could not be completed.'
    },
    ms: {
      viewPlan: 'Data pelan', title: 'Data penerbitan pelan', language: 'Bahasa', loading: 'Memuatkan rekod pelan…',
      loadError: 'Rekod pelan tidak dapat dimuatkan.', noPlan: 'Pelan tidak ditemui.', planId: 'ID pelan', status: 'Status',
      version: 'Versi', versions: 'Versi kandungan tersimpan', publicationCount: 'Penerbitan', created: 'Dicipta',
      updated: 'Dikemas kini', archived: 'Diarkibkan', noPublications: 'Pelan ini belum mempunyai rekod penerbitan.',
      publication: 'Penerbitan', account: 'Akaun', target: 'Dihantar ke', publishedAt: 'Masa diterbitkan',
      result: 'Keputusan', postUrl: 'URL Hantaran / Penyenaraian Facebook', saveLink: 'Simpan pautan', fetchMetrics: 'Ambil data terkini',
      linkNotCaptured: 'Pautan belum direkodkan. Tampal URL Hantaran untuk mengambil data.', linkSaved: 'Pautan hantaran disimpan.',
      linkInvalid: 'Masukkan URL Hantaran Facebook yang sah.', saving: 'Menyimpan…', saved: 'Disimpan', fetching: 'Mengambil…',
      metrics: 'Data terkini yang tersedia', reactions: 'Reaksi', comments: 'Komen', shares: 'Perkongsian', views: 'Tontonan',
      lastChecked: 'Disemak', noMetrics: 'Data belum diambil.', unavailable: 'Tidak tersedia', fetchFailed: 'Pengambilan gagal',
      content: 'Snapshot kandungan diterbitkan', noContent: 'Snapshot kandungan tiada.', versionsEmpty: 'Tiada versi tersimpan.',
      openPost: 'Buka Hantaran', backDrafts: 'Kembali ke Drafts', historyId: 'Rekod History', empty: 'Tiada pelan dipilih.',
      planList: 'Pelan tersimpan', noPlans: 'Tiada pelan tersimpan.', choosePlan: 'Lihat data pelan', planDataTab: 'Data Pelan', active: 'Aktif',
      statusPosted: 'Diterbitkan', statusUploaded: 'Dimuat naik · Belum diterbitkan', statusTest: 'Mod ujian', statusFailed: 'Gagal', statusPartial: 'Sebahagian', statusCheckpoint: 'Checkpoint',
      localeEnglish: 'English', localeMalay: 'Bahasa Melayu', localeChinese: 'English fallback',
      errorAccount: 'Akaun tersimpan tidak tersedia.', errorWindow: 'Konfigurasi Account Window sebelum mengambil data.',
      errorUrlRequired: 'Simpan URL Hantaran Facebook dahulu.', errorGeneric: 'Permintaan tidak dapat diselesaikan.'
    }
  };

  function selectedLocale() {
    const query = new URLSearchParams(location.search).get('lang');
    let saved = '';
    try { saved = localStorage.getItem('publisherLanguage') || ''; } catch (_) {}
    const candidate = String(query || saved || navigator.language || document.documentElement.lang || 'en').toLowerCase();
    return candidate.startsWith('ms') ? 'ms' : 'en';
  }

  window.planPublishLocale = selectedLocale;
  window.planPublishText = function (key, values = {}) {
    const locale = selectedLocale();
    const template = messages[locale]?.[key] || messages.en[key] || key;
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) => String(values[name] ?? ''));
  };

  window.planPublishPageText = function (key, values = {}) {
    const template = messages.en[key] || key;
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (_, name) => String(values[name] ?? ''));
  };

  window.planPublishSetLocale = function (locale) {
    const normalized = ['en', 'ms'].includes(locale) ? locale : 'en';
    try { localStorage.setItem('publisherLanguage', normalized); } catch (_) {}
    const url = new URL(location.href);
    url.searchParams.set('lang', normalized);
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    translatePlanTab();
    return normalized;
  };

  function translatePlanTab() {
    document.querySelectorAll('a[data-nav-tab="plan-data"] span:last-child').forEach(element => {
      element.textContent = messages.en.planDataTab;
    });
  }
  window.addEventListener('publisher:route-mounted', translatePlanTab);
  translatePlanTab();
})();
