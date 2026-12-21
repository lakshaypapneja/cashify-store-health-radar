#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders every visible hero figure, KPI tile, Core Findings strip,
 * directional peer cards, reconciled theme subtitle, directional caveat, and
 * initial Page 1 of the store table directly into index.html (zero dashes / Loading).
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dashboard-data.json'), 'utf8'));
const m = dash.meta;
const s = dash.summary;
const p = dash.peer_benchmark;
const tr = m.tagging_reconciliation;
const retailFmt = dash.format_breakdown.find((f) => f.format === 'Retail Store');
const kioskFmt = dash.format_breakdown.find((f) => f.format === 'Metro Kiosk');
const topTheme = dash.theme_breakdown[0];
const rd = s.review_depth || {};
const lp = s.low_sample_kiosks_pooled || {};
const themeMap = new Map(dash.themes.map((t) => [t.id, t.label]));

const fmtNum = (n) => Number(n).toLocaleString('en-IN');
const esc = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const delhiStores = dash.stores.filter((x) => x.city === 'Delhi');
const satStores = dash.stores.filter((x) => x.city !== 'Delhi');
const delhiRevs = delhiStores.reduce((a, x) => a + x.r90_count, 0);
const delhiLow = delhiStores.reduce((a, x) => a + x.low_star_count, 0);
const satRevs = satStores.reduce((a, x) => a + x.r90_count, 0);
const satLow = satStores.reduce((a, x) => a + x.low_star_count, 0);

const scopeHeadlineHtml =
  `Cashify’s <strong>${kioskFmt.store_count} Delhi NCR Metro Kiosks</strong> post a <strong class="mono text-danger">${kioskFmt.low_star_share.toFixed(1)}% 1–2★ rate (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) — ${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× Retail Stores (${retailFmt.low_star_share.toFixed(1)}%)</strong>, ` +
  `and the <strong>${lp.store_count} pooled low-sample kiosks hit <span class="mono text-danger">${lp.low_star_share.toFixed(1)}% (${lp.vs_retail_ratio.toFixed(1)}× Retail)</span></strong>. ` +
  `Yet Cashify replies to <strong class="text-strong">${s.low_star_reply_rate.toFixed(0)}% of 1–2★ and ${s.five_star_reply_rate.toFixed(1)}% of 5★ reviews</strong> ` +
  `(vs. <strong>${p.low_star_reply_rate.toFixed(0)}% and ${p.five_star_reply_rate.toFixed(1)}%</strong> at directional peer Grest, n=${p.r60_reviews}): ` +
  `<strong>the stores respond — the kiosks are where the operational habit breaks.</strong>`;

const scopePillsHtml = [
  `<button type="button" class="scope-pill active" data-scope="all">All Delhi NCR (${m.stores_with_90d_reviews}/${m.total_stores})<span class="pill-delta">${s.true_low_star_share_90d.toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="kiosk">Metro Kiosks (${kioskFmt.store_count})<span class="pill-delta">${kioskFmt.low_star_share.toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="retail">Retail Stores (${retailFmt.store_count})<span class="pill-delta">${retailFmt.low_star_share.toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="delhi">Delhi Only (${delhiStores.length})<span class="pill-delta">${((delhiLow / delhiRevs) * 100).toFixed(1)}% 1–2★</span></button>`,
  `<button type="button" class="scope-pill" data-scope="satellites">NCR Satellites Pooled (${satStores.length})<span class="pill-delta">${((satLow / satRevs) * 100).toFixed(1)}% 1–2★</span></button>`,
].join('');

const findingsStripHtml = `
    <div class="finding-pill-card">
      <div class="finding-title">Finding #1 · Metro Kiosks Fail ${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× More Often (Low-Sample Kiosks: ${lp.vs_retail_ratio.toFixed(1)}×)</div>
      <strong>${kioskFmt.store_count} Cashify Metro Kiosks</strong> post a <strong>${kioskFmt.low_star_share.toFixed(1)}%</strong> 1–2★ rate (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) vs. <strong>${retailFmt.low_star_share.toFixed(1)}%</strong> across ${retailFmt.store_count} Retail Stores — 14.6% of reviews generating <strong>31% of all NCR 1–2★ complaints</strong>. Pooled across the <strong>${lp.store_count} low-sample kiosks (n=${lp.reviews})</strong>, 1–2★ spikes to <strong>${lp.low_star_share.toFixed(1)}%</strong>.
    </div>
    <div class="finding-pill-card finding-teal">
      <div class="finding-title">Finding #2 · Reply Habit Differentiator (${s.low_star_reply_rate.toFixed(0)}% / ${s.five_star_reply_rate.toFixed(1)}% vs. Grest ${p.low_star_reply_rate.toFixed(0)}% / ${p.five_star_reply_rate.toFixed(1)}%)</div>
      Across <strong>Cashify (n=${fmtNum(m.total_90d_reviews)})</strong> vs. directional peer <strong>Grest (n=${p.r60_reviews}, 8 NCR stores)</strong>, Cashify’s standout strength is response discipline: <strong>${s.low_star_reply_rate.toFixed(0)}%</strong> on 1–2★ and <strong>${s.five_star_reply_rate.toFixed(1)}%</strong> on 5★ vs. Grest’s <strong>0%</strong> and <strong>${p.five_star_reply_rate.toFixed(1)}%</strong>. Together with Finding #1, the story is crisp: <strong>stores respond, and kiosks are where execution breaks.</strong>
    </div>
    <div class="finding-pill-card finding-warn">
      <div class="finding-title">Finding #3 · Reconciled Root Causes (${tr.unique_tagged_complaints} Unique Tagged 1–3★ · ${tr.total_theme_mentions} Multi-Label Tags)</div>
      Of <strong>${tr.total_1_to_3_star}</strong> total 1–3★ reviews, <strong>${tr.written_1_to_3_star_ge15}</strong> had ≥15-char text and <strong>${tr.unique_tagged_complaints}</strong> received ≥1 theme tag (${tr.both_matched} both + ${tr.gemini_only} Gemini-only + ${tr.keyword_only} keyword-only). Led by <strong>${esc(topTheme.label)} (${topTheme.count}/${tr.unique_tagged_complaints} = ${topTheme.share_of_tagged.toFixed(1)}%)</strong>; 1–2★ reviews average <strong>${rd.avg_len_lowstar} chars (${rd.length_ratio_low_vs_5}× 5★)</strong>.
    </div>
`;

const directionalNoteHtml =
  `<strong>Directional Store-Level Base:</strong> <strong>${m.stores_with_90d_reviews} of ${m.total_stores}</strong> Delhi NCR stores posted reviews in the 60-day window (<em>Janakpuri West Metro</em> had 0). With <strong>${s.low_star_count_90d}</strong> total 1–2★ reviews across 60 stores (<strong>${s.avg_low_star_per_store} low-star reviews per store</strong>), individual store rows are <strong>directional operational leads</strong> — the high-power signals sit in the pooled Format gap (<strong>Metro Kiosks 4.9% [31/632] vs. Retail 1.9% [69/3,693]</strong>) and the <strong>12 pooled low-sample kiosks (12.2% [14/115])</strong>.`;

const themeChartSubHtml =
  `Denominator = <strong>${tr.unique_tagged_complaints} unique tagged 1–3★ reviews</strong> (of ${tr.total_1_to_3_star} total 1–3★; ${tr.written_1_to_3_star_ge15} written ≥15 chars). Multi-label: <strong>${tr.total_theme_mentions} total tags</strong> (${tr.avg_tags_per_tagged_review}/review; shares sum to >100%).`;

const formatCardsHtml = `
  <div class="format-card" style="border-left:4px solid #dc2626;">
    <div>
      <h3>Cashify Metro Kiosks (${kioskFmt.store_count} NCR kiosks · n=${fmtNum(kioskFmt.r90_reviews)})</h3>
      <div class="card-sub"><strong>${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× Retail 1–2★ rate</strong> · 12 pooled low-sample kiosks hit <strong>${lp.low_star_share.toFixed(1)}% (${lp.low_star_count}/${lp.reviews}, ${lp.vs_retail_ratio.toFixed(1)}× Retail)</strong></div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${kioskFmt.mean_90d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-danger">${kioskFmt.low_star_share.toFixed(1)}%</strong> (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews})</span>
      <span>1–2★ Reply: <strong class="text-strong">${kioskFmt.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
  <div class="format-card" style="border-left:4px solid #0d9488;">
    <div>
      <h3>Cashify Retail Stores (${retailFmt.store_count} NCR stores · n=${fmtNum(retailFmt.r90_reviews)})</h3>
      <div class="card-sub">Core retail execution holds tight · Top cause: <strong>${esc(retailFmt.top_theme_label)}</strong></div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${retailFmt.mean_90d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-strong">${retailFmt.low_star_share.toFixed(1)}%</strong> (${retailFmt.low_star_count}/${retailFmt.r90_reviews})</span>
      <span>1–2★ Reply: <strong class="text-strong">${retailFmt.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
  <div class="format-card" style="border-left:4px solid #475569;background:#f8fafc;">
    <div>
      <h3>Directional Peer: Grest (8 NCR stores · n=${p.r60_reviews})</h3>
      <div class="card-sub">Small directional like-for-like base (${p.retail_store_count}R / ${p.kiosk_store_count}K, same 60d window) · Retail ${p.retail_low_star_share.toFixed(1)}% vs Kiosks ${p.kiosk_low_star_share.toFixed(1)}% · <strong>5★ Reply: ${p.five_star_reply_rate.toFixed(1)}%</strong></div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${p.mean_60d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-danger">${p.low_star_share.toFixed(1)}%</strong> (${p.low_star_count}/${p.r60_reviews})</span>
      <span>1–2★ Reply: <strong class="text-danger">${p.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
`;

// Pre-render Page 1 (top 30 rows) of stores-tbody
const minFloor = m.falling_min_recent_reviews || 20;
const initialSorted = [...dash.stores].sort((a, b) => {
  const ae = a.r90_count >= minFloor ? 1 : 0;
  const be = b.r90_count >= minFloor ? 1 : 0;
  if (ae !== be) return be - ae;
  return b.low_star_share - a.low_star_share || b.r90_count - a.r90_count;
});
const storesTbodyHtml = initialSorted.slice(0, 30).map((st) => {
  const bandCell = st.r90_count === 0
    ? `<span class="pill pill-neutral">0 Reviews (60d)</span>`
    : st.r90_count < minFloor
      ? `<span class="pill pill-neutral">Low Sample (n=${st.r90_count})</span>`
      : `<div style="display:inline-flex;flex-direction:column;align-items:flex-end;gap:3px;"><span class="pill pill-${st.health_band}">${st.health_score.toFixed(1)} · ${st.health_band[0].toUpperCase() + st.health_band.slice(1)}</span><span class="conf-pill ${st.confidence === 'high' ? 'conf-high' : 'conf-moderate'}">${st.confidence === 'high' ? 'Directional · n≥40' : 'Directional · n=20–39'}</span></div>`;
  const themeHtml = st.top_theme ? `<span class="theme-pill">${esc(themeMap.get(st.top_theme) || st.top_theme)}</span>` : '<span class="delta-flat">None</span>';
  const qCount = (st.quotes || []).length;
  const replyTxt = st.low_star_reply_rate != null ? `${st.low_star_reply_rate.toFixed(0)}%` : 'N/A';
  return `<tr class="clickable-row" data-code="${esc(st.code)}">
    <td><div class="store-name">${esc(st.name)}</div><div class="store-meta"><span>${esc(st.city)}</span><span class="format-pill">${esc(st.store_format)}</span>${qCount > 0 ? `<span class="store-link">Inspect ${qCount} complaint${qCount > 1 ? 's' : ''} →</span>` : ''}</div></td>
    <td class="num">${bandCell}</td>
    <td class="num mono"><strong>${st.rating.toFixed(1)}★</strong><div style="font-size:11px;color:#64748b;">${fmtNum(st.review_count)} rev</div></td>
    <td class="num mono">${st.r90_mean != null ? st.r90_mean.toFixed(2) + '★' : 'N/A'}</td>
    <td class="num mono ${st.low_star_share >= 5 ? 'text-danger' : ''}"><strong>${st.r90_count > 0 ? st.low_star_share.toFixed(1) + '%' : 'N/A'}</strong><div style="font-size:11px;color:#64748b;">${st.low_star_count} of ${st.r90_count}</div></td>
    <td class="num mono">${replyTxt}</td>
    <td>${themeHtml}</td>
    <td class="num mono"><strong>${fmtNum(st.r90_count)}</strong></td>
  </tr>`;
}).join('\n');

const replacements = {
  'pull-date': m.snapshot_date,
  'meta-stores': `${m.stores_with_90d_reviews} of ${m.total_stores}`,
  'meta-reviews': fmtNum(m.total_90d_reviews),
  'count-stores': `${m.stores_with_90d_reviews}/${m.total_stores}`,
  'count-falling': fmtNum(dash.falling_fastest.length),
  'scope-headline': scopeHeadlineHtml,
  'scope-pills': scopePillsHtml,
  'kpi-kiosk-tag': `${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× Higher`,
  'kpi-kiosk': `${kioskFmt.low_star_share.toFixed(1)}% vs ${retailFmt.low_star_share.toFixed(1)}%`,
  'kpi-kiosk-sub': `22 Metro Kiosks (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) vs 38 Retail (${retailFmt.low_star_count}/${retailFmt.r90_reviews})`,
  'kpi-lowkiosk-tag': `${lp.vs_retail_ratio.toFixed(1)}× Retail`,
  'kpi-lowkiosk': `${lp.low_star_share.toFixed(1)}% 1–2★`,
  'kpi-lowkiosk-sub': `${lp.low_star_count} of ${lp.reviews} reviews across ${lp.store_count} low-volume kiosks`,
  'kpi-reply': `${s.low_star_reply_rate.toFixed(0)}% vs ${p.low_star_reply_rate.toFixed(0)}%`,
  'kpi-reply-sub': `1–2★ replied (5★: ${s.five_star_reply_rate.toFixed(1)}% vs ${p.five_star_reply_rate.toFixed(1)}% at Grest, n=${p.r60_reviews})`,
  'kpi-top-theme': esc(topTheme.label),
  'kpi-top-theme-sub': `${topTheme.count} of ${tr.unique_tagged_complaints} tagged 1–3★ (${topTheme.share_of_tagged.toFixed(1)}% · multi-label)`,
  'kpi-scope-tag': `${m.stores_with_90d_reviews} of ${m.total_stores} Active`,
  'kpi-base': fmtNum(m.total_90d_reviews),
  'kpi-base-sub': `${s.low_star_count_90d} low-star (${s.avg_low_star_per_store}/store · 0 capped)`,
  'findings-strip': findingsStripHtml,
  'theme-chart-sub': themeChartSubHtml,
  'llm-badge': m.llm_model ? `Multi-Label · ${tr.unique_tagged_complaints} Tagged` : 'Keyword Rules',
  'directional-note': directionalNoteHtml,
  'stores-tbody': storesTbodyHtml,
  'pagination-info': `Showing 1–30 of ${m.total_stores} stores (${m.stores_with_90d_reviews} of ${m.total_stores} with 60d reviews · directional store-level base)`,
  'format-cards': formatCardsHtml,
  'falling-rule-note': `Strict floor: Requires n ≥ ${m.falling_min_recent_reviews} uncapped reviews in 60 days AND (1–2★ share ≥ 4.0% OR rating drop ≤ -0.15★). Individual store percentages are directional leads (avg ${s.avg_low_star_per_store} low-star/store across 60 stores). Zero 4★ or 5★ quotes shown.`,
  'footer-snapshot': `Delhi NCR 60d Uncapped Census (${m.cutoff_date} → ${m.snapshot_date}) · Cashify n=${fmtNum(m.total_90d_reviews)} (59/60 stores) vs Grest n=${fmtNum(p.r60_reviews)} (8 stores)`,
};

let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
let missingMarkers = [];
for (const [key, val] of Object.entries(replacements)) {
  const marker = `<!--PRERENDER:${key}-->`;
  if (html.includes(marker)) {
    html = html.replaceAll(marker, val);
  } else {
    missingMarkers.push(key);
  }
}

fs.writeFileSync(path.join(ROOT, 'index.html'), html);
console.log(`[5-prerender-html] Pre-rendered ${Object.keys(replacements).length - missingMarkers.length}/${Object.keys(replacements).length} blocks directly into index.html.`);
if (missingMarkers.length) {
  console.error('  Missing markers:', missingMarkers);
  process.exit(1);
}
