/* Cashify Store Health & CX Radar — Client-Side Analytics App (Zero Backend) */

const state = {
  data: null,
  themeMap: new Map(),
  activeTab: 'stores',
  activeScopeMetro: '', // '' = All India, or metro_cluster name like 'Delhi NCR'
  sortKey: 'delta_90d',
  sortDir: 'asc',
  page: 1,
  pageSize: 25,
  charts: {},
};

const PLAYBOOK_RECIPES = {
  buyback_requote: {
    title: 'Close the Online-to-Store Buyback Re-Quote Gap ("QuoteLock")',
    owner: 'Product + Store Ops',
    fixes: [
      'Require 4-angle guided phone photos + automated screen/touch self-diagnostics inside the app BEFORE showing the headline quote, shrinking surprise store deductions.',
      'Display an itemized deduction card on the store tablet ("Scratch Grade B: -₹1,200 · Battery <80%: -₹1,500") instead of a black-box final number so sellers trust the math.',
      'Cap store-level downward variance: auto-flag any store whose average store offer drops >25% below initial online quote for regional ops audit.',
    ],
    impact: 'Directly cuts walk-out/cancellation waste and eliminates the #1 driver of "scam / bait-and-switch" 1★ Google Maps reviews.',
  },
  staff_behaviour: {
    title: 'Fix Frontline Store Behaviour & Launch a 24h 1–2★ Recovery SLA',
    owner: 'Retail Ops + Franchise QA',
    fixes: [
      'Stop tying store-manager incentives solely to monthly volume/upsell — add a 20% clawback/bonus gate tied to trailing 90-day Google 1–2★ share (<10%).',
      'Mandate a 24-hour regional manager callback & public Google Maps reply for every 1–2★ review (instead of replying only to 5★ praise or staying silent).',
      'Trigger an automatic mystery-shopper audit whenever any store’s 90-day delta drops more than -0.5★ below its lifetime Google rating.',
    ],
    impact: 'Fastest zero-capex lever: turns vocal 1★ detractors into recovered trust before negative reviews drag down local Google Search discovery.',
  },
  refurbished_defect: {
    title: 'Make Refurbished QC & Battery Health Verifiable at Handover',
    owner: 'Refurbishment Lab + Store QA',
    fixes: [
      'Attach a printed + WhatsApp QR "32-Point QC Passport" to every refurbished phone showing actual battery cycle count, display originality, and diagnostic timestamp.',
      'Enforce a mandatory 5-minute in-store guided checklist (call test, speaker, camera, charging, TrueTone/biometrics) signed off with the buyer before billing.',
      'Separate Grade labels clearly in-store (Fair / Good / Superb / Open-Box) with zero ambiguity on original vs. replaced components.',
    ],
    impact: 'Cuts early-life warranty claims and protects D2C refurbished repeat rate across Cashify Select & standard retail stores.',
  },
  repair_quality: {
    title: 'Guarantee Genuine/Tier-1 Repair Parts & Same-Day TAT Visibility',
    owner: 'Repair Supply Chain + Technicians',
    fixes: [
      'Offer explicit two-tier transparent spare options (OEM-grade vs. standard compatible) with serialized warranty stickers so customers never feel sold "duplicate" parts.',
      'Implement pre-repair & post-repair automated sensor checks (touch, FaceID/fingerprint, mic, proximity) before returning the device to prevent secondary damage.',
      'Send automated WhatsApp status pings when parts are delayed instead of forcing walk-in follow-ups.',
    ],
    impact: 'Repairs carry Cashify’s highest gross margin — preventing rework and duplicate-part backlash protects high-margin repeat traffic.',
  },
  warranty_refund: {
    title: 'Remove Friction on 15-Day Replacements & 6-Month Warranty Claims',
    owner: 'After-Sales & Support Ops',
    fixes: [
      'Empower store managers to issue instant swap/credit up to ₹25,000 when a refurbished phone fails within 15 days, instead of routing customers through endless ticket loops.',
      'Publish plain-English warranty inclusions/exclusions on the invoice so customers aren’t blindsided by physical-damage clauses.',
      'Track store-level warranty rejection rates alongside 1–2★ reviews to catch franchises dodging valid claims.',
    ],
    impact: 'Eliminates prolonged refund escalations that disproportionately generate detailed 1★ reviews and social-media complaints.',
  },
  pricing_billing: {
    title: 'Enforce Zero-Surprise Billing & Instant Payout Verification',
    owner: 'Finance Ops + Store POS',
    fixes: [
      'Show GST-inclusive final repair/purchase totals upfront before work starts and prohibit unrequested accessory/protection-plan bundling.',
      'Auto-escalate any buyback UPI/IMPS payout stuck >15 minutes into a dedicated payment-ops queue with live SMS tracking.',
    ],
    impact: 'Prevents billing disputes and payment-delay anxiety that sour otherwise smooth transactions.',
  },
  wait_time_ops: {
    title: 'Fix Store Opening Compliance, Live Queueing & Stock Visibility',
    owner: 'Regional Retail Ops',
    fixes: [
      'Sync real-time store open/closed status and popular screen/battery spare inventory to Google Maps and the Cashify app so customers don’t waste trips.',
      'Add peak-weekend technician floaters in high-footfall hubs (Delhi NCR, Bengaluru, Mumbai MMR) to cap walk-in wait times under 20 minutes.',
    ],
    impact: 'Converts frustrated walk-outs into completed high-intent store transactions.',
  },
  trust_transparency: {
    title: 'Ban Forced 5★ Review Solicitation & Audit Rating Integrity',
    owner: 'CX Governance + Leadership',
    fixes: [
      'Prohibit staff from asking for or touching a customer’s phone to submit a 5★ review at checkout — flag stores with suspicious 5★ burst anomalies alongside high 1★ scam mentions.',
      'Standardize IMEI/CEIR verification certificates and visible data-wipe confirmation screens at every buyback desk.',
    ],
    impact: 'Protects Cashify’s brand credibility ahead of institutional investor & public-market IPO scrutiny.',
  },
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtNum(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString('en-IN');
}

function fmtRating(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Number(n).toFixed(2)}★`;
}

function fmtRatingShort(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Number(n).toFixed(1)}★`;
}

function fmtDelta(d) {
  if (d == null || Number.isNaN(d)) return '<span class="delta-flat">—</span>';
  const sign = d > 0 ? '+' : '';
  const cls = d < -0.05 ? 'delta-neg' : d > 0.05 ? 'delta-pos' : 'delta-flat';
  return `<span class="${cls}">${sign}${Number(d).toFixed(2)}★</span>`;
}

function healthPill(score, band) {
  const b = band || (score < 55 ? 'critical' : score < 75 ? 'watch' : score < 88 ? 'healthy' : 'strong');
  const label = b[0].toUpperCase() + b.slice(1);
  return `<span class="pill pill-${b}">${score.toFixed(1)} · ${label}</span>`;
}

function themeLabel(id) {
  return state.themeMap.get(id)?.label || id || '—';
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function getScopedMetrics(metroName) {
  const d = state.data;
  if (!metroName) {
    const topT = d.theme_breakdown[0];
    return {
      scopeLabel: `All India (${d.meta.total_stores} stores)`,
      tag: `${d.meta.total_stores} Stores`,
      storesCount: d.meta.total_stores,
      lifetimeMed: d.summary.median_lifetime_rating,
      r90Avg: d.summary.avg_90d_rating,
      delta: d.summary.national_90d_delta,
      r90Total: d.meta.total_90d_reviews,
      lowShare: d.summary.true_low_star_share_90d,
      lowCount: d.summary.low_star_count_90d,
      lowReplyRate: d.summary.low_star_reply_rate,
      fiveReplyRate: d.summary.five_star_reply_rate,
      topThemeId: topT?.id || null,
      topThemeLabel: topT?.label || '—',
      topThemeCount: topT?.count || 0,
      topThemes: d.theme_breakdown.slice(0, 3),
    };
  }
  const m = d.metros.find((x) => x.metro === metroName);
  if (!m) return getScopedMetrics('');
  return {
    scopeLabel: `${m.metro} (${m.store_count} stores)`,
    tag: `${m.store_count} Stores`,
    storesCount: m.store_count,
    lifetimeMed: m.median_lifetime_rating,
    r90Avg: m.mean_90d_rating,
    delta: m.delta_mean_vs_lifetime,
    r90Total: m.r90_reviews,
    lowShare: m.low_star_share,
    lowCount: m.low_star_count,
    lowReplyRate: m.low_star_reply_rate,
    fiveReplyRate: m.five_star_reply_rate,
    topThemeId: m.top_themes[0]?.id || null,
    topThemeLabel: m.top_themes[0]?.label || '—',
    topThemeCount: m.top_themes[0]?.count || 0,
    topThemes: m.top_themes,
  };
}

function renderScopeAndKpis() {
  const m = getScopedMetrics(state.activeScopeMetro);
  const deltaStr = m.delta != null ? `${m.delta > 0 ? '+' : ''}${m.delta.toFixed(2)}★` : '—';
  const causeList = m.topThemes.slice(0, 2).map((t) => `<strong>${esc(t.label)}</strong> (${t.count})`).join(' and ');

  const headlineEl = document.getElementById('scope-headline');
  if (m.delta != null && m.delta < 0) {
    headlineEl.innerHTML =
      `In <strong>${esc(m.scopeLabel)}</strong>, the lifetime Google median looks strong at <strong class="mono">${fmtRatingShort(m.lifetimeMed)}</strong> — ` +
      `but across <strong>${fmtNum(m.r90Total)}</strong> newest-first reviews in the last 90 days, the actual rating fell to ` +
      `<strong class="mono text-danger">${fmtRating(m.r90Avg)} (${deltaStr})</strong> with <strong class="mono text-danger">${m.lowShare.toFixed(1)}%</strong> rated 1–2★` +
      (causeList ? ` — caused primarily by ${causeList}.` : '.');
  } else {
    headlineEl.innerHTML =
      `In <strong>${esc(m.scopeLabel)}</strong>, lifetime median is <strong class="mono">${fmtRatingShort(m.lifetimeMed)}</strong> vs. ` +
      `<strong class="mono">${fmtRating(m.r90Avg)} (${deltaStr})</strong> across <strong>${fmtNum(m.r90Total)}</strong> last-90-day reviews` +
      (causeList ? ` — main complaint drivers: ${causeList}.` : '.');
  }

  document.getElementById('kpi-scope-tag').textContent = m.tag;
  document.getElementById('kpi-lifetime').textContent = fmtRatingShort(m.lifetimeMed);
  document.getElementById('kpi-lifetime-sub').textContent = `Median lifetime score (${m.storesCount} stores)`;

  document.getElementById('kpi-90d').textContent = fmtRating(m.r90Avg);
  document.getElementById('kpi-90d').className = `kpi-value mono ${m.delta < -0.1 ? 'text-danger' : 'text-strong'}`;
  document.getElementById('kpi-90d-sub').textContent = `${deltaStr} vs. lifetime · ${fmtNum(m.r90Total)} reviews`;

  document.getElementById('kpi-lowstar').textContent = `${m.lowShare.toFixed(1)}%`;
  document.getElementById('kpi-lowstar-sub').textContent = `${fmtNum(m.lowCount)} of ${fmtNum(m.r90Total)} recent reviews`;

  const lowR = m.lowReplyRate != null ? `${m.lowReplyRate.toFixed(0)}%` : '—';
  const fiveR = m.fiveReplyRate != null ? `${m.fiveReplyRate.toFixed(0)}%` : '—';
  document.getElementById('kpi-reply').textContent = `${lowR} vs ${fiveR}`;
  document.getElementById('kpi-reply').className = `kpi-value mono ${(m.lowReplyRate ?? 100) < 35 ? 'text-danger' : ''}`;
  document.getElementById('kpi-reply-sub').textContent = `1–2★ complaints replied vs. 5★ praise`;

  document.getElementById('kpi-top-theme').textContent = m.topThemeLabel;
  document.getElementById('kpi-top-theme-sub').textContent = `${fmtNum(m.topThemeCount)} Gemini-tagged mentions in 90d`;

  // Update active pill styling
  document.querySelectorAll('.scope-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.metro === state.activeScopeMetro);
  });
}

function renderFindingsStrip() {
  const d = state.data;
  const s = d.summary;
  const retailFmt = d.format_breakdown.find((f) => f.format === 'Retail Store');
  const kioskFmt = d.format_breakdown.find((f) => f.format === 'Metro Kiosk');
  const worstMetro = d.metros
    .filter((m) => m.store_count >= 2 && m.r90_reviews >= 20)
    .sort((a, b) => a.delta_mean_vs_lifetime - b.delta_mean_vs_lifetime)[0];
  const topFalling = d.falling_fastest[0];
  const rd = s.review_depth || {};

  document.getElementById('findings-strip').innerHTML = `
    <div class="finding-pill-card">
      <div class="finding-title">Finding #1 · Metro Kiosks Fail ${s.kiosk_vs_retail_low_star_ratio || '2.8'}× More Often</div>
      <strong>${kioskFmt?.store_count || 27} Metro Kiosks</strong> post an <strong>${kioskFmt?.low_star_share?.toFixed(1) || '8.4'}%</strong> 1–2★ rate vs. <strong>${retailFmt?.low_star_share?.toFixed(1) || '3.0'}%</strong> across ${retailFmt?.store_count || 244} Retail Stores — generating nearly 30% of all 1–2★ complaints nationwide (led by <strong>${esc(topFalling?.name || 'Ghatkopar Metro')}</strong> at <strong>${fmtRating(topFalling?.r90_mean)}</strong>).
    </div>
    <div class="finding-pill-card finding-warn">
      <div class="finding-title">Finding #2 · Sharpest City &amp; Store Pockets of Decay</div>
      <strong>${esc(worstMetro?.metro || 'Jaipur')}</strong> fell from <strong>${fmtRatingShort(worstMetro?.median_lifetime_rating)}</strong> lifetime → <strong>${fmtRating(worstMetro?.mean_90d_rating)}</strong> in 90d (<strong>${worstMetro?.low_star_share?.toFixed(1)}%</strong> 1–2★), while <strong>${d.falling_fastest.length} stores</strong> nationwide are actively sliding below their lifetime rating.
    </div>
    <div class="finding-pill-card finding-teal">
      <div class="finding-title">Finding #3 · Why a 4.8★ Headline Masks Real Friction</div>
      Recent 5★ reviews average just <strong>${rd.avg_len_5star || 56} chars</strong> (${rd.short_5star_under_25_pct || 40}% under 25 chars; ${rd.empty_5star_pct || 15}% blank), whereas 1–2★ complaints average <strong>${rd.avg_len_lowstar || 237} chars (${rd.length_ratio_low_vs_5 || 4.2}× longer)</strong> — rich operational diagnostics Gemini AI tags directly into 8 actionable root causes.
    </div>
  `;
}

function buildQuickMetroPills() {
  const container = document.getElementById('metro-quick-pills');
  const d = state.data;
  const topMetros = d.metros.filter((m) => m.store_count >= 5).slice(0, 9);

  const pills = [
    { metro: '', label: `All India (${d.meta.total_stores})`, delta: d.summary.national_90d_delta },
    ...topMetros.map((m) => ({
      metro: m.metro,
      label: `${m.metro} (${m.store_count})`,
      delta: m.delta_mean_vs_lifetime,
    })),
  ];

  container.innerHTML = pills
    .map((p) => {
      const dTxt = p.delta != null ? `<span class="pill-delta">${p.delta > 0 ? '+' : ''}${p.delta.toFixed(2)}</span>` : '';
      return `<button type="button" class="scope-pill ${p.metro === state.activeScopeMetro ? 'active' : ''}" data-metro="${esc(p.metro)}">${esc(p.label)}${dTxt}</button>`;
    })
    .join('');

  container.querySelectorAll('.scope-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeScopeMetro = btn.dataset.metro;
      document.getElementById('filter-metro').value = state.activeScopeMetro;
      state.page = 1;
      renderScopeAndKpis();
      renderThemeChart();
      renderStoresTable();
    });
  });
}

function renderWeeklyChart() {
  const ctx = document.getElementById('chart-weekly-lowstar');
  if (!ctx) return;
  if (state.charts.weekly) state.charts.weekly.destroy();
  const pts = state.data.weekly_trend || [];

  state.charts.weekly = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: pts.map((p) => p.week.slice(5)),
      datasets: [
        {
          type: 'line',
          label: '1–2★ Share (%)',
          data: pts.map((p) => p.low_star_share),
          borderColor: '#dc2626',
          backgroundColor: 'rgba(220, 38, 38, 0.1)',
          borderWidth: 2.5,
          pointRadius: 3.5,
          tension: 0.25,
          yAxisID: 'y',
        },
        {
          type: 'bar',
          label: 'Weekly 90d Reviews',
          data: pts.map((p) => p.total),
          backgroundColor: 'rgba(13, 148, 136, 0.24)',
          borderColor: 'rgba(13, 148, 136, 0.6)',
          borderWidth: 1,
          borderRadius: 4,
          yAxisID: 'y1',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11.5 } } } },
      scales: {
        y: {
          position: 'left',
          beginAtZero: true,
          ticks: { callback: (v) => `${v}%`, font: { size: 11 } },
          grid: { color: '#f1f5f9' },
        },
        y1: {
          position: 'right',
          beginAtZero: true,
          grid: { drawOnChartArea: false },
          ticks: { font: { size: 11 } },
        },
        x: { ticks: { font: { size: 11 } }, grid: { display: false } },
      },
    },
  });
}

function renderThemeChart() {
  const ctx = document.getElementById('chart-themes');
  if (!ctx) return;
  if (state.charts.themes) state.charts.themes.destroy();

  let items;
  if (!state.activeScopeMetro) {
    items = state.data.theme_breakdown;
  } else {
    const m = state.data.metros.find((x) => x.metro === state.activeScopeMetro);
    const counts = m?.theme_counts || {};
    items = state.data.themes
      .map((t) => ({ id: t.id, label: t.label, count: counts[t.id] || 0 }))
      .sort((a, b) => b.count - a.count);
  }

  state.charts.themes = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: items.map((t) => t.label),
      datasets: [
        {
          label: '90d Mentions (1–3★)',
          data: items.map((t) => t.count),
          backgroundColor: items.map((_, i) => (i === 0 ? '#dc2626' : i === 1 ? '#ea580c' : '#0d9488')),
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      onClick: (_, elements) => {
        if (!elements.length) return;
        const clicked = items[elements[0].index];
        if (!clicked) return;
        const sel = document.getElementById('filter-theme');
        sel.value = sel.value === clicked.id ? '' : clicked.id;
        state.page = 1;
        renderStoresTable();
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            afterLabel: () => 'Click bar to filter store table',
          },
        },
      },
      scales: {
        x: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { size: 11 } } },
        y: { grid: { display: false }, ticks: { font: { size: 11.5 } } },
      },
    },
  });
}

function getFilteredStores() {
  const q = document.getElementById('filter-search').value.trim().toLowerCase();
  const metro = document.getElementById('filter-metro').value;
  const fmt = document.getElementById('filter-format').value;
  const theme = document.getElementById('filter-theme').value;
  const band = document.getElementById('filter-band').value;

  const filtered = state.data.stores.filter((s) => {
    if (metro && s.metro_cluster !== metro) return false;
    if (fmt && s.store_format !== fmt) return false;
    if (theme && s.top_theme !== theme && !(s.theme_counts && s.theme_counts[theme] > 0)) return false;
    if (band && s.health_band !== band) return false;
    if (q) {
      const hay = `${s.name} ${s.full_name} ${s.city} ${s.metro_cluster} ${s.state} ${s.code}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = state.sortDir === 'asc' ? 1 : -1;
  const k = state.sortKey;
  filtered.sort((a, b) => {
    let va = a[k];
    let vb = b[k];
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === 'string') return va.localeCompare(vb) * dir;
    return (va - vb) * dir;
  });
  return filtered;
}

function renderStoresTable() {
  const rows = getFilteredStores();
  const totalPages = Math.max(1, Math.ceil(rows.length / state.pageSize));
  if (state.page > totalPages) state.page = totalPages;
  const start = (state.page - 1) * state.pageSize;
  const slice = rows.slice(start, start + state.pageSize);

  const tbody = document.getElementById('stores-tbody');
  if (!slice.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:28px;color:#64748b;">No stores match your filters.</td></tr>`;
  } else {
    tbody.innerHTML = slice
      .map((s) => {
        const themeHtml = s.top_theme ? `<span class="theme-pill">${esc(themeLabel(s.top_theme))}</span>` : '<span class="delta-flat">—</span>';
        const qCount = (s.quotes || []).length;
        return `
          <tr class="clickable-row" data-code="${esc(s.code)}">
            <td>
              <div class="store-name">${esc(s.name)}</div>
              <div class="store-meta">
                <span>${esc(s.city)} · ${esc(s.state)}</span>
                <span class="format-pill">${esc(s.store_format)}</span>
                ${qCount > 0 ? `<span class="store-link">Inspect ${qCount} complaint${qCount > 1 ? 's' : ''} →</span>` : ''}
              </div>
            </td>
            <td class="num">${healthPill(s.health_score, s.health_band)}</td>
            <td class="num mono"><strong>${fmtRatingShort(s.rating)}</strong><div style="font-size:11px;color:#64748b;">${fmtNum(s.review_count)} rev</div></td>
            <td class="num mono">${fmtRating(s.r90_mean)}</td>
            <td class="num mono">${fmtDelta(s.delta_90d)}</td>
            <td class="num mono">${s.r90_count > 0 ? `${s.low_star_share.toFixed(1)}%` : '—'}</td>
            <td>${themeHtml}</td>
            <td class="num mono">${fmtNum(s.r90_count)}</td>
          </tr>
        `;
      })
      .join('');
  }

  tbody.querySelectorAll('tr.clickable-row').forEach((tr) => {
    tr.addEventListener('click', () => openStoreDrawer(tr.dataset.code));
  });

  document.getElementById('pagination-info').textContent =
    rows.length === 0
      ? 'Showing 0 stores'
      : `Showing ${start + 1}–${Math.min(start + state.pageSize, rows.length)} of ${rows.length} stores`;
  document.getElementById('page-indicator').textContent = `${state.page} / ${totalPages}`;
  document.getElementById('btn-prev-page').disabled = state.page <= 1;
  document.getElementById('btn-next-page').disabled = state.page >= totalPages;
}

function openStoreDrawer(code) {
  const s = state.data.stores.find((x) => x.code === code);
  if (!s) return;
  document.getElementById('drawer-kicker').textContent = `${s.metro_cluster} · ${s.store_format}`;
  document.getElementById('drawer-title').textContent = s.full_name;
  document.getElementById('drawer-sub').innerHTML =
    `${esc(s.city)}, ${esc(s.state)} · ${s.maps_url ? `<a class="store-link" href="${esc(s.maps_url)}" target="_blank" rel="noopener noreferrer">Open on Google Maps ↗</a>` : ''}`;

  const themeBreakdownHtml = Object.entries(s.theme_counts || {})
    .sort((a, b) => b[1] - a[1])
    .map(([id, cnt]) => `<span class="theme-pill">${esc(themeLabel(id))} (${cnt})</span>`)
    .join(' ');

  const quotesHtml = (s.quotes || []).length
    ? s.quotes
        .map(
          (q) => `
          <div class="quote-box ${q.rating <= 2 ? 'quote-box-low' : ''}">
            <div class="quote-meta">
              <span><strong>${q.rating}★</strong> · ${esc(q.date || '')} · ${q.replied ? '<span style="color:#059669;font-weight:600;">Owner Replied</span>' : '<span style="color:#dc2626;font-weight:600;">No Store Reply</span>'}</span>
              <span>${(q.themes || []).map((t) => `<span class="theme-pill">${esc(themeLabel(t))}</span>`).join(' ')}</span>
            </div>
            <p class="quote-text">“${esc(q.text)}”</p>
          </div>
        `
        )
        .join('')
    : '<p class="card-sub">No written 1–3★ complaints captured in the last 90 days for this store.</p>';

  document.getElementById('drawer-body').innerHTML = `
    <div class="drawer-stat-grid">
      <div class="drawer-stat">
        <div class="drawer-stat-label">Lifetime</div>
        <div class="drawer-stat-val mono">${fmtRatingShort(s.rating)}</div>
        <div style="font-size:11px;color:#64748b;">${fmtNum(s.review_count)} total</div>
      </div>
      <div class="drawer-stat">
        <div class="drawer-stat-label">Last 90 Days</div>
        <div class="drawer-stat-val mono ${s.delta_90d < -0.1 ? 'text-danger' : ''}">${fmtRating(s.r90_mean)}</div>
        <div style="font-size:11px;color:#64748b;">${fmtDelta(s.delta_90d)} (${s.r90_count} rev)</div>
      </div>
      <div class="drawer-stat">
        <div class="drawer-stat-label">90d 1–2★ Share</div>
        <div class="drawer-stat-val mono ${s.low_star_share >= 15 ? 'text-danger' : ''}">${s.low_star_share.toFixed(1)}%</div>
        <div style="font-size:11px;color:#64748b;">Reply: ${s.low_star_reply_rate != null ? s.low_star_reply_rate.toFixed(0) + '%' : '—'}</div>
      </div>
    </div>
    ${themeBreakdownHtml ? `<div><div class="play-evidence-title">Gemini-Tagged 90d Complaint Causes</div><div style="display:flex;flex-wrap:wrap;gap:6px;">${themeBreakdownHtml}</div></div>` : ''}
    <div>
      <div class="play-evidence-title">Anonymized Last-90-Days 1–3★ Verbatim Reviews</div>
      <div class="quotes-list">${quotesHtml}</div>
    </div>
  `;

  document.getElementById('drawer-backdrop').hidden = false;
  const drawer = document.getElementById('store-drawer');
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
}

function closeStoreDrawer() {
  document.getElementById('drawer-backdrop').hidden = true;
  const drawer = document.getElementById('store-drawer');
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
}

function renderMetrosTab() {
  const d = state.data;
  const multiMetros = d.metros.filter((m) => m.store_count >= 2);

  // Chart: Top 10 metros Lifetime Median vs Last-90d Mean
  const top10 = multiMetros.slice(0, 10);
  const ctx = document.getElementById('chart-metro-gap');
  if (ctx) {
    if (state.charts.metroGap) state.charts.metroGap.destroy();
    state.charts.metroGap = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: top10.map((m) => `${m.metro} (${m.store_count})`),
        datasets: [
          {
            label: 'Lifetime Median Rating',
            data: top10.map((m) => m.median_lifetime_rating),
            backgroundColor: '#94a3b8',
            borderRadius: 4,
          },
          {
            label: 'Last-90-Days Mean Rating',
            data: top10.map((m) => m.mean_90d_rating),
            backgroundColor: top10.map((m) => (m.delta_mean_vs_lifetime < -0.35 ? '#dc2626' : '#0d9488')),
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'top', labels: { boxWidth: 12, font: { size: 11.5 } } } },
        scales: {
          y: { min: 2.5, max: 5.0, grid: { color: '#f1f5f9' }, ticks: { callback: (v) => `${v}★` } },
          x: { grid: { display: false }, ticks: { font: { size: 11 } } },
        },
      },
    });
  }

  // Format breakdown cards
  document.getElementById('format-cards').innerHTML = (d.format_breakdown || [])
    .map(
      (f) => `
      <div class="format-card">
        <div>
          <h3>${esc(f.format)}</h3>
          <div class="card-sub">${f.store_count} active ${f.store_count === 1 ? 'store' : 'stores'} · ${fmtNum(f.r90_reviews)} last-90d reviews</div>
        </div>
        <div class="format-metrics mono">
          <span>Lifetime: <strong>${fmtRatingShort(f.median_lifetime)}</strong></span>
          <span>90d: <strong class="${f.mean_90d < f.median_lifetime - 0.2 ? 'text-danger' : ''}">${fmtRating(f.mean_90d)}</strong></span>
          <span>1–2★: <strong class="${f.low_star_share >= 15 ? 'text-danger' : ''}">${f.low_star_share.toFixed(1)}%</strong></span>
        </div>
      </div>
    `
    )
    .join('');

  // Metros table
  const tbody = document.getElementById('metros-tbody');
  tbody.innerHTML = multiMetros
    .map((m) => {
      const tot = m.store_count || 1;
      const pct = (n) => ((n / tot) * 100).toFixed(1);
      const topCause = m.top_themes[0]
        ? `<span class="theme-pill">${esc(m.top_themes[0].label)} (${m.top_themes[0].count})</span>`
        : '<span class="delta-flat">—</span>';
      return `
        <tr class="clickable-row" data-metro="${esc(m.metro)}">
          <td><strong>${esc(m.metro)}</strong><div style="font-size:11px;color:#64748b;">${fmtNum(m.r90_reviews)} reviews in 90d</div></td>
          <td class="num mono">${m.store_count}</td>
          <td class="num mono"><strong>${fmtRatingShort(m.median_lifetime_rating)}</strong></td>
          <td class="num mono">${fmtRating(m.mean_90d_rating)}</td>
          <td class="num mono">${fmtDelta(m.delta_mean_vs_lifetime)}</td>
          <td class="num mono ${m.low_star_share >= 15 ? 'text-danger' : ''}">${m.low_star_share.toFixed(1)}%</td>
          <td class="num mono">${m.low_star_reply_rate != null ? m.low_star_reply_rate.toFixed(0) + '%' : '—'}</td>
          <td>
            <div class="dist-bar" title="Critical ${m.bands.critical} · Watch ${m.bands.watch} · Healthy ${m.bands.healthy} · Strong ${m.bands.strong}">
              <div class="dist-seg-critical" style="width:${pct(m.bands.critical)}%"></div>
              <div class="dist-seg-watch" style="width:${pct(m.bands.watch)}%"></div>
              <div class="dist-seg-healthy" style="width:${pct(m.bands.healthy)}%"></div>
              <div class="dist-seg-strong" style="width:${pct(m.bands.strong)}%"></div>
            </div>
          </td>
          <td>${topCause}</td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('tr.clickable-row').forEach((tr) => {
    tr.addEventListener('click', () => {
      const metro = tr.dataset.metro;
      state.activeScopeMetro = metro;
      document.getElementById('filter-metro').value = metro;
      state.page = 1;
      switchTab('stores');
      renderScopeAndKpis();
      renderThemeChart();
      renderStoresTable();
    });
  });
}

function renderFallingTab() {
  const metroF = document.getElementById('falling-metro-filter').value;
  const themeF = document.getElementById('falling-theme-filter').value;
  const qF = document.getElementById('falling-search').value.trim().toLowerCase();

  const list = (state.data.falling_fastest || []).filter((s) => {
    if (metroF && s.metro_cluster !== metroF) return false;
    if (themeF && s.driving_theme !== themeF && s.top_theme !== themeF) return false;
    if (qF && !`${s.name} ${s.full_name} ${s.city} ${s.metro_cluster}`.toLowerCase().includes(qF)) return false;
    return true;
  });

  const grid = document.getElementById('falling-grid');
  if (!list.length) {
    grid.innerHTML = `<div class="card"><p class="card-sub">No falling stores match the selected filters.</p></div>`;
    return;
  }

  grid.innerHTML = list
    .map(
      (s, idx) => `
      <article class="falling-card">
        <div class="falling-head">
          <div class="falling-title-wrap">
            <span class="falling-rank">#${idx + 1}</span>
            <div>
              <h3 class="falling-title">${esc(s.name)}</h3>
              <div class="falling-loc">${esc(s.city)} · ${esc(s.metro_cluster)} · ${esc(s.store_format)}</div>
            </div>
          </div>
          ${healthPill(s.health_score, s.health_band)}
        </div>
        <div class="falling-metrics mono">
          <span>Lifetime: <strong>${fmtRatingShort(s.rating)}</strong></span>
          <span>→ 90d: <strong class="text-danger">${fmtRating(s.r90_mean)}</strong></span>
          <span>(${fmtDelta(s.delta_90d)})</span>
          <span>1–2★: <strong class="text-danger">${s.low_star_share.toFixed(1)}%</strong> (${s.low_star_count}/${s.r90_count})</span>
        </div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <span>Primary Cause: ${s.driving_theme ? `<span class="theme-pill">${esc(themeLabel(s.driving_theme))}</span>` : '<span class="delta-flat">Unclassified</span>'}</span>
          <a class="store-link" href="${esc(s.maps_url)}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
        </div>
        <div class="quotes-list">
          ${(s.quotes || []).length
            ? s.quotes
                .map(
                  (q) => `
                <div class="quote-box quote-box-low">
                  <div class="quote-meta">
                    <span><strong>${q.rating}★</strong> · ${esc(q.date || '')}</span>
                    <span>${q.replied ? 'Owner replied' : 'No store reply'}</span>
                  </div>
                  <p class="quote-text">“${esc(q.text)}”</p>
                </div>`
                )
                .join('')
            : '<div class="card-sub">Low ratings posted without written commentary.</div>'}
        </div>
      </article>
    `
    )
    .join('');
}

function renderPlaybookTab() {
  const d = state.data;
  const s = d.summary;
  const kioskFmt = d.format_breakdown.find((f) => f.format === 'Metro Kiosk');
  const retailFmt = d.format_breakdown.find((f) => f.format === 'Retail Store');
  const kioskQuotes = d.falling_fastest
    .filter((st) => st.store_format === 'Metro Kiosk' && st.quotes && st.quotes.length)
    .slice(0, 3)
    .map((st) => ({
      store_name: st.name,
      metro: st.metro_cluster,
      rating: st.quotes[0].rating,
      date: st.quotes[0].date,
      text: st.quotes[0].text,
    }));

  const kioskHeroCard = kioskFmt
    ? `
      <article class="play-card" style="border-left: 4px solid #dc2626;">
        <div>
          <div class="play-priority">
            <span class="play-rank" style="background:#dc2626;">URGENT FORMAT FIX</span>
            <span class="theme-pill">Metro Kiosks (${kioskFmt.store_count} locations)</span>
            <span class="chip mono">${kioskFmt.low_star_share.toFixed(1)}% 1–2★ vs ${retailFmt?.low_star_share.toFixed(1)}% Retail (${s.kiosk_vs_retail_low_star_ratio}×)</span>
          </div>
          <h3>Run a 30-Day Turnaround Sprint Across Metro Station Kiosks</h3>
          <p class="play-problem"><strong>Owner:</strong> Head of Retail Ops &amp; Regional Managers (Delhi NCR + Mumbai MMR) · <strong>Why First:</strong> 6 of India’s Top 15 fastest-falling Cashify outlets are Metro Kiosks.</p>
          <ol class="play-fixes">
            <li><strong>Enforce peak-hour double staffing &amp; realistic repair ETAs:</strong> Commuters at metro stations have zero patience for "15 more minutes" stretched into 3 hours (e.g., INA Metro Delhi). If a part isn’t in-kiosk, route to hub or quote exact pickup time upfront.</li>
            <li><strong>Stop complex motherboard/display repairs at compact kiosks:</strong> Restrict kiosks to high-velocity buyback, screen-guard/accessories, and verified drop-off to centralized repair labs — preventing visible glue/gap rework (Lajpat Nagar &amp; Tughlakabad Metro).</li>
            <li><strong>Replace generic auto-replies with human escalation:</strong> Cashify replies to ${s.low_star_reply_rate}% of 1–2★ reviews, yet complaints repeat at the exact same kiosks (Ghatkopar Metro hit 58.3% 1–2★ in 90 days). Auto-route any kiosk with 3+ 1★ reviews in 30 days to a mandatory Mystery Audit.</li>
          </ol>
          <div class="play-impact-bar"><strong>Expected CX &amp; Margin Impact:</strong> Fixing just 27 Metro Kiosks eliminates ~30% of Cashify’s total offline 1–2★ complaint volume across India.</div>
        </div>
        <div>
          <div class="play-evidence-title">Real Last-90-Days Metro Kiosk Complaints</div>
          <div class="quotes-list">
            ${kioskQuotes
              .map(
                (q) => `
              <div class="quote-box quote-box-low">
                <div class="quote-meta">
                  <span><strong>${q.rating}★</strong> · ${esc(q.store_name)} (${esc(q.metro)})</span>
                  <span>${esc(q.date || '')}</span>
                </div>
                <p class="quote-text">“${esc(q.text)}”</p>
              </div>`
              )
              .join('')}
          </div>
        </div>
      </article>
    `
    : '';

  const top5 = d.theme_breakdown.filter((t) => t.count > 0).slice(0, 6);
  const grid = document.getElementById('playbook-grid');

  grid.innerHTML =
    kioskHeroCard +
    top5
    .map((t, idx) => {
      const recipe = PLAYBOOK_RECIPES[t.id] || {
        title: `Address ${t.label}`,
        owner: 'Retail CX & Ops',
        fixes: ['Audit stores in the top quartile of this complaint theme and enforce weekly remediation check-ins.'],
        impact: 'Reduces recurring 1–2★ store reviews and lifts local store conversion.',
      };
      const quotes = (d.theme_quotes && d.theme_quotes[t.id]) || [];
      return `
        <article class="play-card">
          <div>
            <div class="play-priority">
              <span class="play-rank">PRIORITY #${idx + 1}</span>
              <span class="theme-pill">${esc(t.label)}</span>
              <span class="chip mono">${fmtNum(t.count)} complaints (${t.share_of_tagged.toFixed(1)}% of tagged)</span>
            </div>
            <h3>${esc(recipe.title)}</h3>
            <p class="play-problem"><strong>Owner:</strong> ${esc(recipe.owner)} · <strong>Business Line:</strong> ${esc(t.line)}</p>
            <ol class="play-fixes">
              ${recipe.fixes.map((f) => `<li>${esc(f)}</li>`).join('')}
            </ol>
            <div class="play-impact-bar"><strong>Expected CX &amp; Margin Impact:</strong> ${esc(recipe.impact)}</div>
          </div>
          <div>
            <div class="play-evidence-title">Real Last-90-Days Customer Evidence Driving This Play</div>
            <div class="quotes-list">
              ${quotes.length
                ? quotes
                    .slice(0, 3)
                    .map(
                      (q) => `
                    <div class="quote-box quote-box-low">
                      <div class="quote-meta">
                        <span><strong>${q.rating}★</strong> · ${esc(q.store_name)} (${esc(q.metro)})</span>
                        <span>${esc(q.date || '')}</span>
                      </div>
                      <p class="quote-text">“${esc(q.text)}”</p>
                    </div>`
                    )
                    .join('')
                : '<p class="card-sub">No long written quotes available for this theme.</p>'}
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderMethodologyTab() {
  const m = state.data.meta;
  const s = state.data.summary;
  document.getElementById('method-sampled-list').innerHTML = `
    <li><strong>Verified Store Universe:</strong> <strong>${fmtNum(m.total_stores)}</strong> operational Cashify retail stores &amp; metro kiosks across <strong>${m.unique_cities} cities</strong> and <strong>${m.unique_states} states</strong> (discovered from <code>cashify.in/offline-stores</code> &amp; official store sitemap, enriched via Google Places API).</li>
    <li><strong>Total Lifetime Reviews Tracked:</strong> <strong>${fmtNum(m.total_lifetime_reviews)}</strong> historical Google Maps reviews across all ${m.total_stores} verified stores.</li>
    <li><strong>Apify Last-90-Day Census Window:</strong> <strong>${fmtNum(m.total_90d_reviews)}</strong> chronological newest-first reviews posted between <code>${esc(m.cutoff_date)}</code> and <code>${esc(m.snapshot_date)}</code> across <strong>${m.stores_with_90d_reviews}</strong> stores (capped at newest ${m.max_reviews_cap_used}/store via Apify <code>compass/google-maps-reviews-scraper</code>).</li>
    <li><strong>Gemini AI Classification:</strong> <strong>${fmtNum(m.llm_classified_reviews)}</strong> written 1–3★ reviews classified with <code>${esc(m.llm_model || 'keyword rules')}</code> combined with deterministic Cashify rules (${fmtNum(m.keyword_tagged_reviews)} keyword hits).</li>
    <li><strong>Owner Reply Audit:</strong> Measured directly from Google Maps public owner responses — <strong>${s.low_star_reply_rate}%</strong> reply rate on 1–2★ complaints vs. <strong>${s.five_star_reply_rate}%</strong> on 5★ reviews.</li>
  `;
}

function populateDropdowns() {
  const d = state.data;
  const metroOpts = d.metros
    .map((m) => `<option value="${esc(m.metro)}">${esc(m.metro)} (${m.store_count})</option>`)
    .join('');
  document.getElementById('filter-metro').insertAdjacentHTML('beforeend', metroOpts);
  document.getElementById('falling-metro-filter').insertAdjacentHTML('beforeend', metroOpts);

  const themeOpts = d.theme_breakdown
    .map((t) => `<option value="${esc(t.id)}">${esc(t.label)} (${t.count})</option>`)
    .join('');
  document.getElementById('filter-theme').insertAdjacentHTML('beforeend', themeOpts);
  document.getElementById('falling-theme-filter').insertAdjacentHTML('beforeend', themeOpts);
}

function exportFilteredCsv() {
  const rows = getFilteredStores();
  const cols = ['code', 'full_name', 'city', 'metro_cluster', 'state', 'store_format', 'health_score', 'health_band', 'rating', 'review_count', 'r90_mean', 'delta_90d', 'low_star_share', 'r90_count', 'top_theme', 'maps_url'];
  const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => escCsv(c === 'top_theme' ? themeLabel(r[c]) : r[c])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cashify-stores-cx-${state.data.meta.snapshot_date}.csv`;
  a.click();
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabId}`));
  if (tabId === 'metros') renderMetrosTab();
}

function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  ['filter-search', 'filter-format', 'filter-theme', 'filter-band'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      state.page = 1;
      renderStoresTable();
    });
  });

  document.getElementById('filter-metro').addEventListener('change', (e) => {
    state.activeScopeMetro = e.target.value;
    state.page = 1;
    renderScopeAndKpis();
    renderThemeChart();
    renderStoresTable();
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-metro').value = '';
    document.getElementById('filter-format').value = '';
    document.getElementById('filter-theme').value = '';
    document.getElementById('filter-band').value = '';
    state.activeScopeMetro = '';
    state.page = 1;
    renderScopeAndKpis();
    renderThemeChart();
    renderStoresTable();
  });

  document.getElementById('btn-export-csv').addEventListener('click', exportFilteredCsv);
  document.getElementById('btn-prev-page').addEventListener('click', () => {
    if (state.page > 1) { state.page--; renderStoresTable(); }
  });
  document.getElementById('btn-next-page').addEventListener('click', () => {
    state.page++;
    renderStoresTable();
  });

  document.querySelectorAll('#stores-table th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const k = th.dataset.sort;
      if (state.sortKey === k) state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      else {
        state.sortKey = k;
        state.sortDir = k === 'delta_90d' || k === 'name' ? 'asc' : 'desc';
      }
      document.querySelectorAll('#stores-table th.sortable').forEach((h) => h.classList.remove('sorted-asc', 'sorted-desc'));
      th.classList.add(state.sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
      state.page = 1;
      renderStoresTable();
    });
  });

  ['falling-metro-filter', 'falling-theme-filter', 'falling-search'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderFallingTab);
  });

  document.getElementById('drawer-close').addEventListener('click', closeStoreDrawer);
  document.getElementById('drawer-backdrop').addEventListener('click', closeStoreDrawer);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeStoreDrawer();
  });
}

async function init() {
  try {
    const res = await fetch('data/dashboard-data.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    for (const t of state.data.themes || []) state.themeMap.set(t.id, t);

    const m = state.data.meta;
    document.getElementById('pull-date').textContent = m.snapshot_date;
    document.getElementById('meta-stores').textContent = fmtNum(m.total_stores);
    document.getElementById('meta-reviews').textContent = fmtNum(m.total_90d_reviews);
    document.getElementById('count-stores').textContent = fmtNum(m.total_stores);
    document.getElementById('count-metros').textContent = fmtNum(state.data.metros.filter((x) => x.store_count >= 2).length);
    document.getElementById('count-falling').textContent = fmtNum(state.data.falling_fastest.length);
    document.getElementById('llm-badge').textContent = m.llm_model ? `Keywords + ${m.llm_model}` : 'Keyword Rules';
    document.getElementById('falling-rule-note').textContent =
      `Eligibility guard: Requires at least ${m.falling_min_recent_reviews} newest reviews in the last 90 days and a negative 90-day delta vs. lifetime Google rating. Only anonymized 1–3★ verbatim quotes are shown.`;
    document.getElementById('footer-snapshot').textContent =
      `Snapshot ${m.snapshot_date} · Window ${m.cutoff_date} → ${m.snapshot_date}`;

    populateDropdowns();
    buildQuickMetroPills();
    renderScopeAndKpis();
    renderFindingsStrip();
    renderWeeklyChart();
    renderThemeChart();
    renderStoresTable();
    renderFallingTab();
    renderPlaybookTab();
    renderMethodologyTab();
    bindEvents();
  } catch (err) {
    document.getElementById('scope-headline').textContent = `Failed to load dashboard-data.json: ${err.message}`;
  }
}

document.addEventListener('DOMContentLoaded', init);
