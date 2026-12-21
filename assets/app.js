/* Cashify Delhi NCR 60-Day Uncapped Store Health & CX Census (vs. Direct Peer Grest) */

const state = {
  data: null,
  themeMap: new Map(),
  activeTab: 'stores',
  activeScope: 'all', // 'all' | 'retail' | 'kiosk' | 'delhi' | 'satellites'
  sortKey: 'low_star_share',
  sortDir: 'desc',
  page: 1,
  pageSize: 30,
  charts: {},
};

const PLAYBOOK_RECIPES = {
  staff_behaviour: {
    title: 'Fix Frontline Store Behaviour & Tie Manager Incentives to 1–2★ Share',
    owner: 'Delhi NCR Retail Ops + Area Managers',
    fixes: [
      'Move store-manager bonuses away from pure transaction volume — add a 20% incentive gate tied to keeping trailing 60-day 1–2★ share below 3%.',
      'Upgrade Cashify’s verified 85% reply strength from templated Google Maps apologies into a closed-loop 24-hour area-manager callback on every 1–2★ complaint.',
      'Run targeted coaching & mystery-shopper audits at directional high-friction stores (Dwarka Sec 7, Indirapuram, Sushant Lok, Omaxe Street Faridabad).',
    ],
    impact: 'Directly addresses 54% of all Gemini-tagged complaints in Delhi NCR with zero hardware capex.',
  },
  trust_transparency: {
    title: 'Eliminate "Bait-and-Switch" Perception & Protect Rating Credibility',
    owner: 'CX Governance + Product',
    fixes: [
      'Stop aggressive checkout solicitation of 1-word 5★ reviews (32.4% of recent 5★ reviews are under 25 characters) — focus on verifiable post-service NPS instead.',
      'Display live CEIR/IMEI verification certificates, transparent diagnostic checklists, and itemized billing screens facing the customer at every desk.',
    ],
    impact: 'Closes the trust gap behind 26% of all tagged complaints ahead of Cashify’s public-market spotlight.',
  },
  wait_time_ops: {
    title: 'Fix Queueing, Repair TAT & Live Store-Hours/Stock Accuracy',
    owner: 'NCR Regional Retail Ops',
    fixes: [
      'Sync real-time store open/closed status and fast-moving screen/battery stock to Google Maps and the Cashify app so walk-ins aren’t turned away (flagged at Jail Road Delhi & Huda Metro).',
      'Quote conservative, binding repair pickup times with automated WhatsApp status updates instead of repeated "15 more minutes" delays.',
    ],
    impact: 'Cuts frustration walk-outs at high-footfall retail hubs and metro commuter kiosks.',
  },
  buyback_requote: {
    title: 'Deploy "QuoteLock" Pre-Visit Diagnostics to Shrink Store Re-Quotes',
    owner: 'Product + Buyback Pricing Ops',
    fixes: [
      'Require 4-angle guided photos + automated screen/touch diagnostics in the app BEFORE showing a headline buyback quote.',
      'Show a customer-facing itemized deduction card on the store tablet ("Screen micro-scratch: -₹1,200") instead of an unexplained slashed offer — immediately relevant in the Malviya Nagar cluster (both Retail & Metro Kiosk top NCR on buyback re-quotes).',
    ],
    impact: 'Eliminates the #1 directional complaint driver at Cashify’s two highest-friction Delhi stores.',
  },
  pricing_billing: {
    title: 'Enforce Upfront GST-Inclusive Quotes & Instant Payout Tracking',
    owner: 'Finance Ops + Store POS',
    fixes: [
      'Show all-inclusive final repair/purchase totals before work starts and ban unrequested accessory/protection upsells (flagged at Sec 14 Gurgaon & Hauz Khas Metro).',
      'Auto-escalate any buyback UPI/IMPS transfer delayed >15 minutes into a priority payment desk with live SMS status.',
    ],
    impact: 'Removes checkout surprises and payout anxiety across high-ticket buybacks.',
  },
  refurbished_defect: {
    title: 'Hand Over a Verifiable "32-Point QC & Battery Passport" With Every Device',
    owner: 'Refurbishment Lab + Store QA',
    fixes: [
      'Include a QR-scannable lab report showing true battery cycle count, display originality, and sensor pass/fail status before billing.',
      'Mandate a 5-minute buyer-signed handover test (call, mic, speaker, camera, charging, biometrics) to cut early-life returns.',
    ],
    impact: 'Protects D2C refurbished repeat rate and cuts 15-day replacement losses.',
  },
  repair_quality: {
    title: 'Standardize Tier-1 Spare Parts & Pre/Post-Repair Diagnostic Sign-Off',
    owner: 'Repair Supply Chain + Technicians',
    fixes: [
      'Offer clear two-tier spare transparency (OEM-grade vs. standard compatible) with serialized warranty stickers so customers never feel sold duplicate parts.',
      'Route complex display/motherboard repairs away from tiny metro kiosks into full-service hub labs to prevent glue/gap rework.',
    ],
    impact: 'Protects Cashify’s highest-margin service line from rework and trust erosion.',
  },
  warranty_refund: {
    title: 'Empower Instant Store-Level Swaps Within 15 Days',
    owner: 'After-Sales & Support Ops',
    fixes: [
      'Give Delhi NCR store managers authority to issue instant swaps/credits up to ₹25,000 for verified DOA/15-day defects rather than slow ticket escalations.',
      'Print plain-English warranty inclusions/exclusions on the invoice so customers know exact coverage upfront.',
    ],
    impact: 'Stops prolonged warranty disputes from turning into detailed 1★ Google Maps reviews.',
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

function themeLabel(id) {
  return state.themeMap.get(id)?.label || id || '—';
}

function statusAndConfBadge(s) {
  if (s.health_band === 'low_sample' || s.r90_count < (state.data?.meta?.falling_min_recent_reviews || 20)) {
    return `<span class="pill pill-neutral">Low Sample (n=${s.r90_count})</span>`;
  }
  const b = s.health_band;
  const label = b[0].toUpperCase() + b.slice(1);
  const volTxt = s.confidence === 'high' ? 'Directional · n≥40' : 'Directional · n=20–39';
  const confCls = s.confidence === 'high' ? 'conf-high' : 'conf-moderate';
  return `<div style="display:inline-flex;flex-direction:column;align-items:flex-end;gap:3px;">
    <span class="pill pill-${b}">${s.health_score.toFixed(1)} · ${label}</span>
    <span class="conf-pill ${confCls}">${volTxt}</span>
  </div>`;
}

function filterStoresByScope(scope) {
  const stores = state.data.stores;
  if (scope === 'retail') return stores.filter((s) => s.store_format === 'Retail Store');
  if (scope === 'kiosk') return stores.filter((s) => s.store_format === 'Metro Kiosk');
  if (scope === 'delhi') return stores.filter((s) => s.city === 'Delhi');
  if (scope === 'satellites') return stores.filter((s) => s.city !== 'Delhi');
  return stores;
}

function renderScopeAndKpis() {
  const d = state.data;
  const p = d.peer_benchmark;
  const retailFmt = d.format_breakdown.find((f) => f.format === 'Retail Store');
  const kioskFmt = d.format_breakdown.find((f) => f.format === 'Metro Kiosk');
  const arr = filterStoresByScope(state.activeScope);

  const scopeLabels = {
    all: `All Delhi NCR (${arr.length} stores)`,
    retail: `Cashify Retail Stores (${arr.length} stores)`,
    kiosk: `Cashify Metro Kiosks (${arr.length} kiosks)`,
    delhi: `Delhi Only (${arr.length} stores)`,
    satellites: `NCR Satellite Cities Pooled (${arr.length} stores: Noida, Gurugram, Ghaziabad, Faridabad)`,
  };
  const label = scopeLabels[state.activeScope] || scopeLabels.all;

  const totRevs = arr.reduce((a, s) => a + s.r90_count, 0);
  const totLow = arr.reduce((a, s) => a + s.low_star_count, 0);
  const lowShare = totRevs > 0 ? Math.round((totLow / totRevs) * 1000) / 10 : 0;

  // Aggregate theme counts & reply rate within scope
  const tCounts = {};
  let lowRepliedSum = 0;
  let lowCountWithReplyInfo = 0;
  for (const s of arr) {
    for (const [k, v] of Object.entries(s.theme_counts || {})) tCounts[k] = (tCounts[k] || 0) + v;
    if (s.low_star_count > 0 && s.low_star_reply_rate != null) {
      lowRepliedSum += Math.round((s.low_star_reply_rate / 100) * s.low_star_count);
      lowCountWithReplyInfo += s.low_star_count;
    }
  }
  const topThemes = Object.entries(tCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => ({ id, label: themeLabel(id), count }));
  const totTagged = topThemes.reduce((a, t) => a + t.count, 0);
  const topT = topThemes[0];
  const lowReplyPct = state.activeScope === 'all'
    ? d.summary.low_star_reply_rate
    : (lowCountWithReplyInfo > 0 ? Math.round((lowRepliedSum / lowCountWithReplyInfo) * 100) : null);

  const peerCompareTxt = p
    ? ` — outperforming direct offline peer <strong>${esc(p.name)} (${p.low_star_share.toFixed(1)}%</strong> across ${p.store_count} NCR stores, n=${p.r60_reviews})`
    : '';
  const kioskNote = state.activeScope === 'all'
    ? `, while <strong>Metro Kiosks (${kioskFmt.low_star_share.toFixed(1)}%)</strong> fail <strong class="mono text-danger">${d.summary.kiosk_vs_retail_low_star_ratio.toFixed(1)}× more often</strong> than <strong>Retail Stores (${retailFmt.low_star_share.toFixed(1)}%)</strong>.`
    : (topT ? `, led by <strong>${esc(topT.label)}</strong> (${topT.count}).` : '.');

  document.getElementById('scope-headline').innerHTML =
    `Across <strong>${esc(label)}</strong> (<strong>${fmtNum(totRevs)}</strong> uncapped reviews over 60 days), ` +
    `1–2★ complaint share is <strong class="mono">${lowShare.toFixed(1)}%</strong> (${fmtNum(totLow)} complaints)` +
    peerCompareTxt + kioskNote;

  // Update scoped KPI tiles (keeping Peer + Format split always visible as high-power anchors!)
  if (p) {
    const peerRatio = lowShare > 0 ? (p.low_star_share / lowShare).toFixed(1) : '—';
    const better = lowShare <= p.low_star_share;
    document.getElementById('kpi-peer-tag').textContent = better ? `${peerRatio}× Cleaner` : 'Peer Gap';
    document.getElementById('kpi-peer-tag').className = `kpi-tag ${better ? 'kpi-tag-strength' : 'kpi-tag-danger'}`;
    document.getElementById('kpi-peer').textContent = `${lowShare.toFixed(1)}% vs ${p.low_star_share.toFixed(1)}%`;
    document.getElementById('kpi-peer').className = `kpi-value mono ${better ? 'text-strong' : 'text-danger'}`;
    document.getElementById('kpi-peer-sub').textContent = `Selected cohort vs Grest (${p.store_count} NCR stores, n=${p.r60_reviews})`;
  }

  document.getElementById('kpi-scope-tag').textContent = `${arr.length} Stores · 0 Capped`;
  document.getElementById('kpi-base').textContent = `${fmtNum(totRevs)}`;
  document.getElementById('kpi-base-sub').textContent = `${fmtNum(totLow)} low-star (${(totLow / Math.max(1, arr.length)).toFixed(1)}/store avg · directional)`;

  document.getElementById('kpi-reply').textContent = lowReplyPct != null ? `${Math.round(lowReplyPct)}% on 1–2★` : '—';
  document.getElementById('kpi-reply-sub').textContent = p
    ? `vs ${p.low_star_reply_rate.toFixed(0)}% at peer Grest · strong discipline`
    : `vs ${d.summary.five_star_reply_rate.toFixed(0)}% on 5★`;

  document.getElementById('kpi-top-theme').textContent = topT?.label || '—';
  document.getElementById('kpi-top-theme-sub').textContent = topT
    ? `${fmtNum(topT.count)} Gemini mentions (${totTagged ? ((topT.count / totTagged) * 100).toFixed(1) : 0}% of tagged)`
    : 'No tagged complaints';

  document.querySelectorAll('#scope-quick-pills .scope-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.scope === state.activeScope);
  });
}

function bindQuickPills() {
  document.querySelectorAll('#scope-quick-pills .scope-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeScope = btn.dataset.scope;
      // Sync dropdown filters cleanly
      const citySel = document.getElementById('filter-city');
      const fmtSel = document.getElementById('filter-format');
      citySel.value = state.activeScope === 'delhi' ? 'Delhi' : '';
      fmtSel.value = state.activeScope === 'retail' ? 'Retail Store' : state.activeScope === 'kiosk' ? 'Metro Kiosk' : '';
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
          label: 'Weekly 1–2★ Share (%)',
          data: pts.map((p) => p.low_star_share),
          borderColor: '#dc2626',
          backgroundColor: 'rgba(220, 38, 38, 0.1)',
          borderWidth: 2.5,
          pointRadius: 4,
          tension: 0.2,
          yAxisID: 'y',
        },
        {
          type: 'bar',
          label: 'Weekly Total Reviews (Uncapped)',
          data: pts.map((p) => p.total),
          backgroundColor: 'rgba(13, 148, 136, 0.24)',
          borderColor: 'rgba(13, 148, 136, 0.65)',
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
        y: { position: 'left', beginAtZero: true, suggestedMax: 6, ticks: { callback: (v) => `${v}%`, font: { size: 11 } }, grid: { color: '#f1f5f9' } },
        y1: { position: 'right', beginAtZero: true, suggestedMax: 750, grid: { drawOnChartArea: false }, ticks: { font: { size: 11 } } },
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
  if (state.activeScope === 'all') {
    items = state.data.theme_breakdown;
  } else {
    const arr = filterStoresByScope(state.activeScope);
    const counts = {};
    for (const s of arr) {
      for (const [k, v] of Object.entries(s.theme_counts || {})) counts[k] = (counts[k] || 0) + v;
    }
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
          label: '60d Mentions (1–3★)',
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
        tooltip: { callbacks: { afterLabel: () => 'Click bar to filter store table' } },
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
  const city = document.getElementById('filter-city').value;
  const fmt = document.getElementById('filter-format').value;
  const theme = document.getElementById('filter-theme').value;
  const conf = document.getElementById('filter-conf').value;

  const minFloor = state.data.meta.falling_min_recent_reviews || 20;
  const highFloor = state.data.meta.high_conf_min_reviews || 40;

  let base = state.activeScope === 'satellites' && !city
    ? state.data.stores.filter((s) => s.city !== 'Delhi')
    : state.data.stores;

  const filtered = base.filter((s) => {
    if (city && s.city !== city) return false;
    if (fmt && s.store_format !== fmt) return false;
    if (theme && s.top_theme !== theme && !(s.theme_counts && s.theme_counts[theme] > 0)) return false;
    if (conf === 'eligible' && s.r90_count < minFloor) return false;
    if (conf === 'high' && s.r90_count < highFloor) return false;
    if (conf === 'low' && s.r90_count >= minFloor) return false;
    if (q) {
      const hay = `${s.name} ${s.full_name} ${s.city} ${s.store_format} ${s.code}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = state.sortDir === 'asc' ? 1 : -1;
  const k = state.sortKey;
  filtered.sort((a, b) => {
    if (k === 'low_star_share' && conf === '') {
      const ae = a.r90_count >= minFloor ? 1 : 0;
      const be = b.r90_count >= minFloor ? 1 : 0;
      if (ae !== be) return be - ae;
    }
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
        const replyTxt = s.low_star_reply_rate != null ? `${s.low_star_reply_rate.toFixed(0)}%` : '—';
        return `
          <tr class="clickable-row" data-code="${esc(s.code)}">
            <td>
              <div class="store-name">${esc(s.name)}</div>
              <div class="store-meta">
                <span>${esc(s.city)}</span>
                <span class="format-pill">${esc(s.store_format)}</span>
                ${qCount > 0 ? `<span class="store-link">Inspect ${qCount} complaint${qCount > 1 ? 's' : ''} →</span>` : ''}
              </div>
            </td>
            <td class="num">${statusAndConfBadge(s)}</td>
            <td class="num mono"><strong>${fmtRatingShort(s.rating)}</strong><div style="font-size:11px;color:#64748b;">${fmtNum(s.review_count)} rev</div></td>
            <td class="num mono">${fmtRating(s.r90_mean)}</td>
            <td class="num mono ${s.low_star_share >= 5 ? 'text-danger' : ''}"><strong>${s.r90_count > 0 ? `${s.low_star_share.toFixed(1)}%` : '—'}</strong><div style="font-size:11px;color:#64748b;">${s.low_star_count} of ${s.r90_count}</div></td>
            <td class="num mono">${replyTxt}</td>
            <td>${themeHtml}</td>
            <td class="num mono"><strong>${fmtNum(s.r90_count)}</strong></td>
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
      : `Showing ${start + 1}–${Math.min(start + state.pageSize, rows.length)} of ${rows.length} Delhi NCR stores (directional store-level base)`;
  document.getElementById('page-indicator').textContent = `${state.page} / ${totalPages}`;
  document.getElementById('btn-prev-page').disabled = state.page <= 1;
  document.getElementById('btn-next-page').disabled = state.page >= totalPages;
}

function openStoreDrawer(code) {
  const s = state.data.stores.find((x) => x.code === code);
  if (!s) return;
  const confLabel = s.r90_count >= 40 ? 'Directional (n≥40 total reviews)' : s.r90_count >= 20 ? 'Directional (n=20–39 total reviews)' : 'Low Sample (n<20 — interpret cautiously)';
  document.getElementById('drawer-kicker').textContent = `${s.city} · ${s.store_format} · ${confLabel}`;
  document.getElementById('drawer-title').textContent = s.full_name;
  document.getElementById('drawer-sub').innerHTML =
    `${esc(s.city)}, Delhi NCR · ${s.maps_url ? `<a class="store-link" href="${esc(s.maps_url)}" target="_blank" rel="noopener noreferrer">Open on Google Maps ↗</a>` : ''}`;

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
    : '<p class="card-sub">No written 1–3★ complaints posted in this 60-day uncapped census.</p>';

  document.getElementById('drawer-body').innerHTML = `
    <div class="drawer-stat-grid">
      <div class="drawer-stat">
        <div class="drawer-stat-label">Lifetime</div>
        <div class="drawer-stat-val mono">${fmtRatingShort(s.rating)}</div>
        <div style="font-size:11px;color:#64748b;">${fmtNum(s.review_count)} total</div>
      </div>
      <div class="drawer-stat">
        <div class="drawer-stat-label">60-Day Avg</div>
        <div class="drawer-stat-val mono">${fmtRating(s.r90_mean)}</div>
        <div style="font-size:11px;color:#64748b;">n = ${s.r90_count} uncapped</div>
      </div>
      <div class="drawer-stat">
        <div class="drawer-stat-label">60d 1–2★ (Dir.)</div>
        <div class="drawer-stat-val mono ${s.low_star_share >= 5 ? 'text-danger' : ''}">${s.low_star_share.toFixed(1)}%</div>
        <div style="font-size:11px;color:#64748b;">${s.low_star_count} low-star · Reply ${s.low_star_reply_rate != null ? s.low_star_reply_rate.toFixed(0) + '%' : '—'}</div>
      </div>
    </div>
    ${themeBreakdownHtml ? `<div><div class="play-evidence-title">Gemini-Tagged 60d Complaint Causes</div><div style="display:flex;flex-wrap:wrap;gap:6px;">${themeBreakdownHtml}</div></div>` : ''}
    <div>
      <div class="play-evidence-title">Anonymized Last-60-Days 1–3★ Verbatim Reviews</div>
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

function renderPeerAndFormatsTab() {
  const d = state.data;
  const retailFmt = d.format_breakdown.find((f) => f.format === 'Retail Store');
  const kioskFmt = d.format_breakdown.find((f) => f.format === 'Metro Kiosk');
  const p = d.peer_benchmark;

  const ctx = document.getElementById('chart-peer-format');
  if (ctx) {
    if (state.charts.peerFormat) state.charts.peerFormat.destroy();
    const labels = p
      ? [
          `Cashify Retail (38 · n=${retailFmt.r90_reviews})`,
          `Grest Retail (5 · n=${p.retail_reviews})`,
          `Cashify Kiosks (22 · n=${kioskFmt.r90_reviews})`,
          `Grest Kiosks (3 · n=${p.kiosk_reviews})`,
        ]
      : [`Cashify Retail (38)`, `Cashify Kiosks (22)`];
    const values = p
      ? [retailFmt.low_star_share, p.retail_low_star_share, kioskFmt.low_star_share, p.kiosk_low_star_share]
      : [retailFmt.low_star_share, kioskFmt.low_star_share];
    const colors = p ? ['#0d9488', '#64748b', '#dc2626', '#991b1b'] : ['#0d9488', '#dc2626'];

    state.charts.peerFormat = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: '60d 1–2★ Complaint Share (%)',
            data: values,
            backgroundColor: colors,
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, suggestedMax: 10, grid: { color: '#f1f5f9' }, ticks: { callback: (v) => `${v}%` } },
          x: { grid: { display: false }, ticks: { font: { size: 11 } } },
        },
      },
    });
  }

  // Sub-city scorecard with explicit Small Cluster (<10 stores) badges
  const tbody = document.getElementById('subcities-tbody');
  tbody.innerHTML = d.sub_cities
    .map((c) => {
      const isSmall = c.store_count < 10;
      const clusterBadge = isSmall
        ? `<span class="small-cluster-badge">Small Cluster (${c.store_count} stores · High Noise)</span>`
        : `<span class="large-cluster-badge">Large Cluster (${c.store_count} stores)</span>`;
      const topCause = c.top_themes[0]
        ? `<span class="theme-pill">${esc(c.top_themes[0].label)} (${c.top_themes[0].count})</span>`
        : '<span class="delta-flat">—</span>';
      return `
        <tr class="clickable-row" data-city="${esc(c.city)}">
          <td><strong>${esc(c.city)}</strong></td>
          <td>${clusterBadge}</td>
          <td class="num mono">${c.store_count} <span style="color:#64748b;">(${c.retail_count}R / ${c.kiosk_count}K)</span></td>
          <td class="num mono">${fmtNum(c.r90_reviews)}</td>
          <td class="num mono ${!isSmall && c.low_star_share >= 3 ? 'text-danger' : ''}"><strong>${c.low_star_share.toFixed(1)}%</strong> (${c.low_star_count})</td>
          <td class="num mono text-strong">${c.low_star_reply_rate != null ? c.low_star_reply_rate.toFixed(0) + '%' : '—'}</td>
          <td>${topCause}</td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('tr.clickable-row').forEach((tr) => {
    tr.addEventListener('click', () => {
      const city = tr.dataset.city;
      document.getElementById('filter-city').value = city;
      state.activeScope = city === 'Delhi' ? 'delhi' : 'all';
      state.page = 1;
      switchTab('stores');
      renderScopeAndKpis();
      renderThemeChart();
      renderStoresTable();
    });
  });
}

function renderFallingTab() {
  const cityF = document.getElementById('falling-city-filter').value;
  const themeF = document.getElementById('falling-theme-filter').value;
  const qF = document.getElementById('falling-search').value.trim().toLowerCase();

  const lp = state.data.summary.low_sample_kiosks_pooled;
  document.getElementById('low-sample-note').textContent = lp
    ? `Directional note: With 100 total 1–2★ reviews across 60 stores (1.7/store avg), treat single-store ranks as directional leads for regional managers. The ${lp.store_count} smaller Metro Kiosks with n < 20 are excluded here; pooled together (n = ${lp.reviews}), they post ${lp.low_star_share.toFixed(1)}% 1–2★.`
    : '';

  const list = (state.data.falling_fastest || []).filter((s) => {
    if (cityF && s.city !== cityF) return false;
    if (themeF && s.driving_theme !== themeF && s.top_theme !== themeF) return false;
    if (qF && !`${s.name} ${s.full_name} ${s.city}`.toLowerCase().includes(qF)) return false;
    return true;
  });

  const grid = document.getElementById('falling-grid');
  if (!list.length) {
    grid.innerHTML = `<div class="card"><p class="card-sub">No watchlist stores match the selected filters.</p></div>`;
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
              <div class="falling-loc">${esc(s.city)} · ${esc(s.store_format)}</div>
            </div>
          </div>
          ${statusAndConfBadge(s)}
        </div>
        <div class="falling-metrics mono">
          <span>60d 1–2★: <strong class="text-danger">${s.low_star_share.toFixed(1)}%</strong> (${s.low_star_count}/${s.r90_count})</span>
          <span>Lifetime: <strong>${fmtRatingShort(s.rating)}</strong> → 60d: <strong>${fmtRating(s.r90_mean)}</strong></span>
          <span>1–2★ Reply: <strong class="text-strong">${s.low_star_reply_rate != null ? s.low_star_reply_rate.toFixed(0) + '%' : '—'}</strong></span>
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
  const p = d.peer_benchmark;
  const kioskFmt = d.format_breakdown.find((f) => f.format === 'Metro Kiosk');
  const retailFmt = d.format_breakdown.find((f) => f.format === 'Retail Store');
  const kioskQuotes = d.stores
    .filter((st) => st.store_format === 'Metro Kiosk' && st.quotes && st.quotes.length)
    .sort((a, b) => b.low_star_count - a.low_star_count)
    .slice(0, 3)
    .map((st) => ({
      store_name: st.name,
      city: st.city,
      rating: st.quotes[0].rating,
      date: st.quotes[0].date,
      text: st.quotes[0].text,
    }));

  const kioskHeroCard = kioskFmt
    ? `
      <article class="play-card" style="border-left: 4px solid #dc2626;">
        <div>
          <div class="play-priority">
            <span class="play-rank" style="background:#dc2626;">#1 STRUCTURAL FIX</span>
            <span class="theme-pill">Metro Kiosks (${kioskFmt.store_count} NCR kiosks)</span>
            <span class="chip mono">${kioskFmt.low_star_share.toFixed(1)}% vs ${retailFmt?.low_star_share.toFixed(1)}% Retail (${s.kiosk_vs_retail_low_star_ratio}×)</span>
          </div>
          <h3>Run a 30-Day Turnaround Sprint Across Delhi NCR’s 22 Metro Kiosks</h3>
          <p class="play-problem"><strong>Owner:</strong> Delhi NCR Retail Ops Head · <strong>Why First:</strong> Metro Kiosks account for just 14.6% of NCR reviews yet generate <strong>31% of all 1–2★ complaints (${kioskFmt.low_star_count}/${s.low_star_count_90d})</strong>${p ? ` — erasing Cashify’s edge over direct peer Grest (${p.low_star_share.toFixed(1)}% overall, ${p.kiosk_low_star_share.toFixed(1)}% at Grest kiosks).` : '.'}</p>
          <ol class="play-fixes">
            <li><strong>Stop complex display/motherboard repairs inside cramped station kiosks:</strong> Restrict metro kiosks to high-velocity buyback, accessories, and hub-lab drop-off — eliminating visible glue/gap rework and long commuter waits.</li>
            <li><strong>Audit the South Delhi Malviya Nagar cluster first:</strong> Directional leads show both <em>Malviya Nagar Retail (7/45)</em> and <em>Malviya Nagar Metro (3/21)</em> topping NCR on buyback re-quote frustration.</li>
            <li><strong>Convert 85% reply discipline into human escalation:</strong> Cashify already beats peer Grest 85% vs 0% on public replies — pair that strength with an automatic mystery audit whenever any kiosk hits 3+ 1–2★ reviews in 30 days.</li>
          </ol>
          <div class="play-impact-bar"><strong>Expected CX &amp; Margin Impact:</strong> Bringing Metro Kiosk 1–2★ share down to Retail Store levels (1.9%) cuts total Delhi NCR offline complaint volume by ~20% in one quarter.</div>
        </div>
        <div>
          <div class="play-evidence-title">Real Uncapped 60-Day Metro Kiosk Evidence</div>
          <div class="quotes-list">
            ${kioskQuotes
              .map(
                (q) => `
              <div class="quote-box quote-box-low">
                <div class="quote-meta">
                  <span><strong>${q.rating}★</strong> · ${esc(q.store_name)} (${esc(q.city)})</span>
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

  const topThemes = d.theme_breakdown.filter((t) => t.count > 0).slice(0, 6);
  document.getElementById('playbook-grid').innerHTML =
    kioskHeroCard +
    topThemes
      .map((t, idx) => {
        const recipe = PLAYBOOK_RECIPES[t.id] || {
          title: `Address ${t.label}`,
          owner: 'Retail CX & Ops',
          fixes: ['Audit stores in the top quartile of this complaint theme.'],
          impact: 'Reduces recurring 1–2★ reviews.',
        };
        const quotes = (d.theme_quotes && d.theme_quotes[t.id]) || [];
        return `
          <article class="play-card">
            <div>
              <div class="play-priority">
                <span class="play-rank">PLAY #${idx + 1}</span>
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
              <div class="play-evidence-title">Real 60-Day Delhi NCR Customer Evidence</div>
              <div class="quotes-list">
                ${quotes.length
                  ? quotes
                      .slice(0, 3)
                      .map(
                        (q) => `
                      <div class="quote-box quote-box-low">
                        <div class="quote-meta">
                          <span><strong>${q.rating}★</strong> · ${esc(q.store_name)} (${esc(q.city)})</span>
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
  const p = state.data.peer_benchmark;
  document.getElementById('method-sampled-list').innerHTML = `
    <li><strong>Cashify Delhi NCR Universe:</strong> All <strong>${m.total_stores}</strong> verified operational Cashify stores — <strong>${m.retail_stores} Retail Stores</strong> and <strong>${m.metro_kiosks} Metro Kiosks</strong> (<code>${fmtNum(m.total_lifetime_reviews)}</code> lifetime reviews).</li>
    <li><strong>Uncapped 60-Day Apify Census:</strong> <strong>${fmtNum(m.total_90d_reviews)}</strong> consecutive newest-first Cashify reviews posted <code>${esc(m.cutoff_date)}</code> → <code>${esc(m.snapshot_date)}</code> (<strong>${m.stores_at_cap}</strong> of 60 stores hit the 250-review cap; 8 complete weeks steady at <code>${m.weekly_volume_min}–${m.weekly_volume_max}</code> reviews/week).</li>
    ${p ? `<li><strong>Direct Offline Peer Benchmark (${esc(p.name)}):</strong> All <strong>${p.store_count}</strong> operational Grest Delhi NCR outlets (${p.retail_store_count} retail + ${p.kiosk_store_count} metro kiosks, incl. INA &amp; Central Secretariat Metro) scraped over the exact same uncapped 60-day window — <strong>${p.r60_reviews}</strong> reviews, <strong>${p.low_star_share.toFixed(1)}%</strong> 1–2★ (Retail ${p.retail_low_star_share.toFixed(1)}% vs Kiosk ${p.kiosk_low_star_share.toFixed(1)}%), <strong>${p.low_star_reply_rate.toFixed(0)}%</strong> 1–2★ reply rate.</li>` : ''}
    <li><strong>Gemini AI Classification:</strong> <strong>${fmtNum(m.llm_classified_reviews)}</strong> written 1–3★ Cashify reviews classified with <code>${esc(m.llm_model || 'keyword rules')}</code> combined with Cashify keyword rules (${fmtNum(m.keyword_tagged_reviews)} hits).</li>
    <li><strong>Verified Owner Reply Strength:</strong> Cashify replies to <strong>${s.low_star_reply_rate}%</strong> of 1–2★ complaints (${s.low_star_replied_count}/${s.low_star_count_90d}) vs. <strong>${s.five_star_reply_rate}%</strong> of 5★ reviews${p ? ` — compared to <strong>${p.low_star_reply_rate.toFixed(0)}%</strong> at direct peer Grest` : ''}.</li>
  `;
}

function populateDropdowns() {
  const d = state.data;
  const cityOpts = d.sub_cities
    .map((c) => `<option value="${esc(c.city)}">${esc(c.city)} (${c.store_count}${c.store_count < 10 ? ' · small' : ''})</option>`)
    .join('');
  document.getElementById('filter-city').insertAdjacentHTML('beforeend', cityOpts);
  document.getElementById('falling-city-filter').insertAdjacentHTML('beforeend', cityOpts);

  const themeOpts = d.theme_breakdown
    .map((t) => `<option value="${esc(t.id)}">${esc(t.label)} (${t.count})</option>`)
    .join('');
  document.getElementById('filter-theme').insertAdjacentHTML('beforeend', themeOpts);
  document.getElementById('falling-theme-filter').insertAdjacentHTML('beforeend', themeOpts);
}

function exportFilteredCsv() {
  const rows = getFilteredStores();
  const cols = ['code', 'full_name', 'city', 'store_format', 'confidence', 'health_score', 'health_band', 'rating', 'review_count', 'r90_mean', 'low_star_share', 'low_star_count', 'r90_count', 'low_star_reply_rate', 'top_theme', 'maps_url'];
  const escCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [cols.join(','), ...rows.map((r) => cols.map((c) => escCsv(c === 'top_theme' ? themeLabel(r[c]) : r[c])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cashify-delhi-ncr-60d-census-${state.data.meta.snapshot_date}.csv`;
  a.click();
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tabId}`));
  if (tabId === 'subcities') renderPeerAndFormatsTab();
}

function bindEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  ['filter-search', 'filter-format', 'filter-theme', 'filter-conf'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      state.page = 1;
      renderStoresTable();
    });
  });

  document.getElementById('filter-city').addEventListener('change', () => {
    state.activeScope = document.getElementById('filter-city').value === 'Delhi' ? 'delhi' : 'all';
    state.page = 1;
    renderScopeAndKpis();
    renderThemeChart();
    renderStoresTable();
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-city').value = '';
    document.getElementById('filter-format').value = '';
    document.getElementById('filter-theme').value = '';
    document.getElementById('filter-conf').value = '';
    state.activeScope = 'all';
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
        state.sortDir = k === 'name' ? 'asc' : 'desc';
      }
      document.querySelectorAll('#stores-table th.sortable').forEach((h) => h.classList.remove('sorted-asc', 'sorted-desc'));
      th.classList.add(state.sortDir === 'asc' ? 'sorted-asc' : 'sorted-desc');
      state.page = 1;
      renderStoresTable();
    });
  });

  ['falling-city-filter', 'falling-theme-filter', 'falling-search'].forEach((id) => {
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
    const res = await fetch('data/dashboard-data.json?v=4');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    for (const t of state.data.themes || []) state.themeMap.set(t.id, t);

    populateDropdowns();
    bindQuickPills();
    renderScopeAndKpis();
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
