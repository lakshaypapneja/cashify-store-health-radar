#!/usr/bin/env node
/**
 * 5-prerender-html.mjs
 * Pre-renders every visible hero figure, KPI tile, Core Findings strip,
 * directional peer cards, reconciled theme subtitle, directional caveat, and
 * initial Page 1 of the store table directly into index.html (zero dashes / Loading).
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const fmtNum = (n) => Number(n).toLocaleString('en-IN');
const esc = (str) => String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function buildPrerenderBlocks(dash) {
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

  const delhiStores = dash.stores.filter((x) => x.city === 'Delhi');
  const satStores = dash.stores.filter((x) => x.city !== 'Delhi');
  const delhiRevs = delhiStores.reduce((a, x) => a + x.r90_count, 0);
  const delhiLow = delhiStores.reduce((a, x) => a + x.low_star_count, 0);
  const satRevs = satStores.reduce((a, x) => a + x.r90_count, 0);
  const satLow = satStores.reduce((a, x) => a + x.low_star_count, 0);

  const kioskShareOfComplaints = Math.round((kioskFmt.low_star_count / s.low_star_count_90d) * 100);
  const kioskShareOfReviews = ((kioskFmt.r90_reviews / m.total_90d_reviews) * 100).toFixed(1);

  const scopeHeadlineHtml =
    `Across the full ${kioskFmt.r90_reviews}-review Metro Kiosk population, Cashify’s <strong>${kioskFmt.store_count} Delhi NCR Metro Kiosks</strong> post a ` +
    `<strong class="mono text-danger">${kioskFmt.low_star_share.toFixed(1)}% 1–2★ rate (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) — ${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× Cashify’s ${retailFmt.store_count} Retail Stores (${retailFmt.low_star_share.toFixed(1)}%, ${retailFmt.low_star_count}/${fmtNum(retailFmt.r90_reviews)})</strong>. ` +
    `Meanwhile, Cashify runs at roughly half directional peer <strong>Grest’s</strong> rate in both formats (<strong>${retailFmt.low_star_share.toFixed(1)}% vs ${p.retail_low_star_share.toFixed(1)}%</strong> retail; <strong>${kioskFmt.low_star_share.toFixed(1)}% vs ${p.kiosk_low_star_share.toFixed(1)}%</strong> kiosks, Grest n=${p.r60_reviews}) and replies to ` +
    `<strong class="text-strong">${s.low_star_reply_rate.toFixed(0)}% of 1–2★ and ${s.five_star_reply_rate.toFixed(1)}% of 5★</strong> (vs. Grest’s <strong>${p.low_star_reply_rate.toFixed(0)}% and ${p.five_star_reply_rate.toFixed(1)}%</strong>): ` +
    `<strong>the stores respond — the kiosks are where the operational habit breaks.</strong>`;

  const scopePillsHtml = [
    `<button type="button" class="scope-pill active" data-scope="all">All Delhi NCR (${m.stores_with_90d_reviews}/${m.total_stores})<span class="pill-delta">${s.true_low_star_share_90d.toFixed(1)}% 1–2★</span></button>`,
    `<button type="button" class="scope-pill" data-scope="kiosk">Metro Kiosks (${kioskFmt.store_count})<span class="pill-delta">${kioskFmt.low_star_share.toFixed(1)}% 1–2★</span></button>`,
    `<button type="button" class="scope-pill" data-scope="retail">Retail Stores (${retailFmt.store_count})<span class="pill-delta">${retailFmt.low_star_share.toFixed(1)}% 1–2★</span></button>`,
    `<button type="button" class="scope-pill" data-scope="delhi">Delhi Only (${delhiStores.length})<span class="pill-delta">${((delhiLow / delhiRevs) * 100).toFixed(1)}% 1–2★</span></button>`,
    `<button type="button" class="scope-pill" data-scope="satellites">NCR Satellites Pooled (${satStores.length})<span class="pill-delta">${((satLow / satRevs) * 100).toFixed(1)}% 1–2★</span></button>`,
  ].join('');

  // Note: 6.4× appears ONCE ONLY here, explicitly attached to its 14 complaints across 115 reviews.
  const findingsStripHtml = `
    <div class="finding-pill-card">
      <div class="finding-title">Finding #1 · Metro Kiosks Fail ${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× More Often (Full n=${kioskFmt.r90_reviews} Base)</div>
      All <strong>${kioskFmt.store_count} Cashify Metro Kiosks</strong> post a <strong>${kioskFmt.low_star_share.toFixed(1)}%</strong> 1–2★ rate (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) vs. <strong>${retailFmt.low_star_share.toFixed(1)}%</strong> across ${retailFmt.store_count} Retail Stores (${retailFmt.low_star_count}/${fmtNum(retailFmt.r90_reviews)}) — generating <strong>${kioskShareOfComplaints}% of all NCR complaints</strong> from ${kioskShareOfReviews}% of reviews. Within that, the ${lp.store_count} lowest-volume kiosks pooled reach ${lp.low_star_share.toFixed(1)}% (${lp.vs_retail_ratio.toFixed(1)}× Retail, on a small base of <strong>${lp.low_star_count} complaints across ${lp.reviews} reviews</strong>).
    </div>
    <div class="finding-pill-card finding-teal">
      <div class="finding-title">Finding #2 · Roughly Half Grest’s Rate in Both Formats + ${s.low_star_reply_rate.toFixed(0)}% vs ${p.low_star_reply_rate.toFixed(0)}% Replies</div>
      Against directional peer <strong>Grest (n=${p.r60_reviews}, ${p.store_count} NCR stores, ${p.low_star_count} complaints)</strong>, Cashify runs at roughly <strong>half Grest’s 1–2★ rate in both formats</strong> — <strong>${retailFmt.low_star_share.toFixed(1)}% vs. ${p.retail_low_star_share.toFixed(1)}%</strong> retail and <strong>${kioskFmt.low_star_share.toFixed(1)}% vs. ${p.kiosk_low_star_share.toFixed(1)}%</strong> kiosks (directional) — while replying to <strong>${s.low_star_reply_rate.toFixed(0)}% of 1–2★ and ${s.five_star_reply_rate.toFixed(1)}% of 5★</strong> vs. Grest’s <strong>${p.low_star_reply_rate.toFixed(0)}% and ${p.five_star_reply_rate.toFixed(1)}%</strong>.
    </div>
    <div class="finding-pill-card finding-warn">
      <div class="finding-title">Finding #3 · Reconciled Root Causes (${tr.unique_tagged_complaints} Unique Tagged 1–3★ · ${tr.total_theme_mentions} Multi-Label Tags)</div>
      Of <strong>${tr.total_1_to_3_star}</strong> total 1–3★ reviews, <strong>${tr.written_1_to_3_star_ge15}</strong> had ≥15-char text and <strong>${tr.unique_tagged_complaints}</strong> received ≥1 theme tag (${tr.both_matched} both + ${tr.gemini_only} Gemini-only + ${tr.keyword_only} keyword-only). Led by <strong>${esc(topTheme.label)} (${topTheme.count}/${tr.unique_tagged_complaints} = ${topTheme.share_of_tagged.toFixed(1)}%)</strong>; 1–2★ reviews average <strong>${rd.avg_len_lowstar} chars (${rd.length_ratio_low_vs_5}× 5★)</strong>.
    </div>
`;

  const directionalNoteHtml =
    `<strong>Directional Store-Level Base:</strong> <strong>${m.stores_with_90d_reviews} of ${m.total_stores}</strong> Delhi NCR stores posted reviews in the 60-day window (<em>Janakpuri West Metro</em> had 0). With <strong>${s.low_star_count_90d}</strong> total 1–2★ reviews across ${m.total_stores} stores (<strong>${s.avg_low_star_per_store} low-star reviews per store</strong>), individual store rows are <strong>directional operational leads</strong> — the statistical weight sits in the full pooled Format split (<strong>Metro Kiosks ${kioskFmt.low_star_share.toFixed(1)}% [${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}] vs. Retail ${retailFmt.low_star_share.toFixed(1)}% [${retailFmt.low_star_count}/${fmtNum(retailFmt.r90_reviews)}]</strong>).`;

  const themeChartSubHtml =
    `Denominator = <strong>${tr.unique_tagged_complaints} unique tagged 1–3★ reviews</strong> (of ${tr.total_1_to_3_star} total 1–3★; ${tr.written_1_to_3_star_ge15} written ≥15 chars). Multi-label: <strong>${tr.total_theme_mentions} total tags</strong> (${tr.avg_tags_per_tagged_review}/review; shares sum to >100%).`;

  const formatCardsHtml = `
  <div class="format-card" style="border-left:4px solid #dc2626;">
    <div>
      <h3>Cashify Metro Kiosks (${kioskFmt.store_count} NCR kiosks · n=${fmtNum(kioskFmt.r90_reviews)})</h3>
      <div class="card-sub"><strong>${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× Retail 1–2★ rate</strong> · yet still roughly half directional peer Grest’s kiosk rate (${p.kiosk_low_star_share.toFixed(1)}%, ${p.kiosk_low_star_count}/${p.kiosk_reviews})</div>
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
      <div class="card-sub">Half directional peer Grest’s retail rate (${p.retail_low_star_share.toFixed(1)}%, ${p.retail_low_star_count}/${p.retail_reviews}) · Top cause: <strong>${esc(retailFmt.top_theme_label)}</strong></div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${retailFmt.mean_90d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-strong">${retailFmt.low_star_share.toFixed(1)}%</strong> (${retailFmt.low_star_count}/${retailFmt.r90_reviews})</span>
      <span>1–2★ Reply: <strong class="text-strong">${retailFmt.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
  <div class="format-card" style="border-left:4px solid #475569;background:#f8fafc;">
    <div>
      <h3>Directional Peer: Grest (${p.store_count} NCR stores · n=${p.r60_reviews})</h3>
      <div class="card-sub">Small directional base (${p.low_star_count} total complaints across ${p.retail_store_count}R / ${p.kiosk_store_count}K) · Retail ${p.retail_low_star_share.toFixed(1)}% vs Kiosks ${p.kiosk_low_star_share.toFixed(1)}% · <strong>5★ Reply: ${p.five_star_reply_rate.toFixed(1)}%</strong></div>
    </div>
    <div class="format-metrics mono">
      <span>60d Avg: <strong>${p.mean_60d.toFixed(2)}★</strong></span>
      <span>1–2★: <strong class="text-danger">${p.low_star_share.toFixed(1)}%</strong> (${p.low_star_count}/${p.r60_reviews})</span>
      <span>1–2★ Reply: <strong class="text-danger">${p.low_star_reply_rate.toFixed(0)}%</strong></span>
    </div>
  </div>
`;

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

  return {
    'pull-date': m.snapshot_date,
    'meta-stores': `${m.stores_with_90d_reviews} of ${m.total_stores}`,
    'meta-reviews': fmtNum(m.total_90d_reviews),
    'count-stores': `${m.stores_with_90d_reviews}/${m.total_stores}`,
    'count-falling': fmtNum(dash.falling_fastest.length),
    'scope-headline': scopeHeadlineHtml,
    'scope-quick-pills': scopePillsHtml,
    'kpi-kiosk-tag': `${s.kiosk_vs_retail_low_star_ratio.toFixed(2)}× Higher`,
    'kpi-kiosk': `${kioskFmt.low_star_share.toFixed(1)}% vs ${retailFmt.low_star_share.toFixed(1)}%`,
    'kpi-kiosk-sub': `All ${kioskFmt.store_count} kiosks (${kioskFmt.low_star_count}/${kioskFmt.r90_reviews}) vs ${retailFmt.store_count} retail (${retailFmt.low_star_count}/${fmtNum(retailFmt.r90_reviews)})`,
    'kpi-reply': `${s.low_star_reply_rate.toFixed(0)}% vs ${p.low_star_reply_rate.toFixed(0)}%`,
    'kpi-reply-sub': `1–2★ replied (5★: ${s.five_star_reply_rate.toFixed(1)}% vs ${p.five_star_reply_rate.toFixed(1)}% at Grest, n=${p.r60_reviews})`,
    'kpi-peer-tag': `Directional (n=${p.r60_reviews})`,
    'kpi-peer': `~Half Grest’s Rate`,
    'kpi-peer-sub': `Retail ${retailFmt.low_star_share.toFixed(1)}% vs ${p.retail_low_star_share.toFixed(1)}% · Kiosks ${kioskFmt.low_star_share.toFixed(1)}% vs ${p.kiosk_low_star_share.toFixed(1)}% (${p.low_star_count} Grest complaints)`,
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
    'falling-rule-note': `Prompt-to-look floor (stated plainly): Requires n ≥ ${m.falling_min_recent_reviews} reviews AND (≥4.0% 1–2★ share — meaning as few as 1 complaint at n=20 like Neelam Chowk 1/20, or 2 at n=44 like Hauz Khas — OR a ≥0.15★ drop vs. lifetime). Directional operational leads only; zero 4★ or 5★ quotes shown.`,
    'footer-snapshot': `Delhi NCR 60d Uncapped Census (${m.cutoff_date} → ${m.snapshot_date}) · Cashify n=${fmtNum(m.total_90d_reviews)} (${m.stores_with_90d_reviews}/${m.total_stores} stores) vs Grest n=${fmtNum(p.r60_reviews)} (${p.store_count} stores)`,
  };
}

export function applyPrerenderBlocks(html, blocks) {
  let out = html;
  let updated = 0;
  const missingMarkers = [];
  for (const [key, val] of Object.entries(blocks)) {
    const startTag = `<!--PRERENDER:${key}:start-->`;
    const endTag = `<!--PRERENDER:${key}:end-->`;
    const wrapped = `${startTag}${val}${endTag}`;
    const legacyMarker = `<!--PRERENDER:${key}-->`;
    const blockRe = new RegExp(`<!--PRERENDER:${key}:start-->[\\s\\S]*?<!--PRERENDER:${key}:end-->`, 'g');

    if (blockRe.test(out)) {
      out = out.replace(blockRe, () => wrapped);
      updated++;
    } else if (out.includes(legacyMarker)) {
      out = out.replaceAll(legacyMarker, wrapped);
      updated++;
    } else {
      missingMarkers.push(key);
    }
  }
  return { html: out, updated, missingMarkers };
}

function main() {
  const ROOT = process.cwd();
  const dash = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/dashboard-data.json'), 'utf8'));
  const blocks = buildPrerenderBlocks(dash);
  const currentHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const { html, updated, missingMarkers } = applyPrerenderBlocks(currentHtml, blocks);

  fs.writeFileSync(path.join(ROOT, 'index.html'), html);
  console.log(`[5-prerender-html] Pre-rendered ${updated}/${Object.keys(blocks).length} idempotent blocks directly into index.html.`);
  if (missingMarkers.length) {
    console.error('  Missing markers:', missingMarkers);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
