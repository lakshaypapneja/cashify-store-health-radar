#!/usr/bin/env node
/**
 * 1-scrape-stores.mjs
 * Discovers all active Cashify offline retail stores & kiosks across India from
 * cashify.in/offline-stores (paginated) and cross-checks against Cashify's official
 * offline_store sitemap. Strips all phone numbers / author PII at ingestion.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });

const SNAPSHOT_DATE = process.env.SNAPSHOT_DATE || new Date().toISOString().slice(0, 10);
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const CITY_NORMALIZATION = {
  bangalore: 'Bengaluru',
  bengaluru: 'Bengaluru',
  gurgaon: 'Gurugram',
  gurugram: 'Gurugram',
  'new delhi': 'Delhi',
  delhi: 'Delhi',
  'delhi ncr': 'Delhi',
  noida: 'Noida',
  'greater noida': 'Greater Noida',
  ghaziabad: 'Ghaziabad',
  faridabad: 'Faridabad',
  mumbai: 'Mumbai',
  'navi mumbai': 'Navi Mumbai',
  thane: 'Thane',
  hyderabad: 'Hyderabad',
  secunderabad: 'Hyderabad',
  pune: 'Pune',
  'pimpri chinchwad': 'Pune',
  'pimpri-chinchwad': 'Pune',
  chennai: 'Chennai',
  kolkata: 'Kolkata',
  howrah: 'Kolkata',
  calcutta: 'Kolkata',
  ahmedabad: 'Ahmedabad',
  jaipur: 'Jaipur',
  lucknow: 'Lucknow',
  chandigarh: 'Chandigarh',
  mohali: 'Mohali',
  panchkula: 'Panchkula',
  zirakpur: 'Zirakpur',
  mysore: 'Mysuru',
  mysuru: 'Mysuru',
  bhubaneshwar: 'Bhubaneswar',
  bhubaneswar: 'Bhubaneswar',
  cochin: 'Kochi',
  kochi: 'Kochi',
  trivandrum: 'Thiruvananthapuram',
  mangalore: 'Mangaluru',
  mangaluru: 'Mangaluru',
  belgaum: 'Belagavi',
  belagavi: 'Belagavi',
  allahabad: 'Prayagraj',
  prayagraj: 'Prayagraj',
  banaras: 'Varanasi',
  varanasi: 'Varanasi',
  baroda: 'Vadodara',
  vadodara: 'Vadodara',
  vizag: 'Visakhapatnam',
  visakhapatnam: 'Visakhapatnam',
};

const DELHI_NCR_CITIES = new Set(['Delhi', 'Gurugram', 'Noida', 'Greater Noida', 'Ghaziabad', 'Faridabad']);
const MUMBAI_MMR_CITIES = new Set(['Mumbai', 'Navi Mumbai', 'Thane', 'Kalyan', 'Dombivli', 'Badlapur', 'Vasai', 'Virar', 'Mira Bhayandar', 'Panvel', 'Ulhasnagar', 'Bhiwandi']);
const TRICITY_CITIES = new Set(['Chandigarh', 'Mohali', 'Panchkula', 'Zirakpur']);

// First 2 digits of Indian pincode -> State/UT
const PIN_PREFIX_TO_STATE = {
  '11': 'Delhi',
  '12': 'Haryana',
  '13': 'Haryana',
  '14': 'Punjab',
  '15': 'Punjab',
  '16': 'Chandigarh',
  '17': 'Himachal Pradesh',
  '18': 'Jammu & Kashmir',
  '19': 'Jammu & Kashmir',
  '20': 'Uttar Pradesh',
  '21': 'Uttar Pradesh',
  '22': 'Uttar Pradesh',
  '23': 'Uttar Pradesh',
  '24': 'Uttar Pradesh',
  '25': 'Uttar Pradesh',
  '26': 'Uttarakhand',
  '27': 'Uttar Pradesh',
  '28': 'Uttar Pradesh',
  '30': 'Rajasthan',
  '31': 'Rajasthan',
  '32': 'Rajasthan',
  '33': 'Rajasthan',
  '34': 'Rajasthan',
  '36': 'Gujarat',
  '37': 'Gujarat',
  '38': 'Gujarat',
  '39': 'Gujarat',
  '40': 'Maharashtra',
  '41': 'Maharashtra',
  '42': 'Maharashtra',
  '43': 'Maharashtra',
  '44': 'Maharashtra',
  '45': 'Madhya Pradesh',
  '46': 'Madhya Pradesh',
  '47': 'Madhya Pradesh',
  '48': 'Madhya Pradesh',
  '49': 'Chhattisgarh',
  '50': 'Telangana',
  '51': 'Andhra Pradesh',
  '52': 'Andhra Pradesh',
  '53': 'Andhra Pradesh',
  '56': 'Karnataka',
  '57': 'Karnataka',
  '58': 'Karnataka',
  '59': 'Karnataka',
  '60': 'Tamil Nadu',
  '61': 'Tamil Nadu',
  '62': 'Tamil Nadu',
  '63': 'Tamil Nadu',
  '64': 'Tamil Nadu',
  '67': 'Kerala',
  '68': 'Kerala',
  '69': 'Kerala',
  '70': 'West Bengal',
  '71': 'West Bengal',
  '72': 'West Bengal',
  '73': 'West Bengal',
  '74': 'West Bengal',
  '75': 'Odisha',
  '76': 'Odisha',
  '77': 'Odisha',
  '78': 'Assam',
  '79': 'North East',
  '80': 'Bihar',
  '81': 'Bihar',
  '82': 'Jharkhand',
  '83': 'Jharkhand',
  '84': 'Bihar',
  '85': 'Bihar',
};

const CITY_TO_STATE = {
  Delhi: 'Delhi',
  Gurugram: 'Haryana',
  Faridabad: 'Haryana',
  Noida: 'Uttar Pradesh',
  'Greater Noida': 'Uttar Pradesh',
  Ghaziabad: 'Uttar Pradesh',
  Meerut: 'Uttar Pradesh',
  Agra: 'Uttar Pradesh',
  Lucknow: 'Uttar Pradesh',
  Kanpur: 'Uttar Pradesh',
  Varanasi: 'Uttar Pradesh',
  Prayagraj: 'Uttar Pradesh',
  Bareilly: 'Uttar Pradesh',
  Ayodhya: 'Uttar Pradesh',
  Bengaluru: 'Karnataka',
  Mysuru: 'Karnataka',
  Mangaluru: 'Karnataka',
  Belagavi: 'Karnataka',
  Mumbai: 'Maharashtra',
  'Navi Mumbai': 'Maharashtra',
  Thane: 'Maharashtra',
  Pune: 'Maharashtra',
  Nagpur: 'Maharashtra',
  Nashik: 'Maharashtra',
  Hyderabad: 'Telangana',
  Chennai: 'Tamil Nadu',
  Coimbatore: 'Tamil Nadu',
  Madurai: 'Tamil Nadu',
  Kolkata: 'West Bengal',
  Asansol: 'West Bengal',
  Siliguri: 'West Bengal',
  Ahmedabad: 'Gujarat',
  Surat: 'Gujarat',
  Vadodara: 'Gujarat',
  Rajkot: 'Gujarat',
  Vapi: 'Gujarat',
  Jaipur: 'Rajasthan',
  Jodhpur: 'Rajasthan',
  Udaipur: 'Rajasthan',
  Kota: 'Rajasthan',
  Ajmer: 'Rajasthan',
  Alwar: 'Rajasthan',
  Patna: 'Bihar',
  Bhagalpur: 'Bihar',
  Purnia: 'Bihar',
  Muzaffarpur: 'Bihar',
  Gaya: 'Bihar',
  Bhopal: 'Madhya Pradesh',
  Indore: 'Madhya Pradesh',
  Gwalior: 'Madhya Pradesh',
  Jabalpur: 'Madhya Pradesh',
  Chandigarh: 'Chandigarh',
  Mohali: 'Punjab',
  Ludhiana: 'Punjab',
  Amritsar: 'Punjab',
  Jalandhar: 'Punjab',
  Patiala: 'Punjab',
  Bathinda: 'Punjab',
  Panchkula: 'Haryana',
  Ambala: 'Haryana',
  Karnal: 'Haryana',
  Panipat: 'Haryana',
  Rohtak: 'Haryana',
  Hisar: 'Haryana',
  Sirsa: 'Haryana',
  Dehradun: 'Uttarakhand',
  Haridwar: 'Uttarakhand',
  Haldwani: 'Uttarakhand',
  Bhubaneswar: 'Odisha',
  Cuttack: 'Odisha',
  Berhampur: 'Odisha',
  Ranchi: 'Jharkhand',
  Jamshedpur: 'Jharkhand',
  Dhanbad: 'Jharkhand',
  Raipur: 'Chhattisgarh',
  Bilaspur: 'Chhattisgarh',
  Guwahati: 'Assam',
  Kochi: 'Kerala',
  Thiruvananthapuram: 'Kerala',
  Kozhikode: 'Kerala',
  Visakhapatnam: 'Andhra Pradesh',
  Vijayawada: 'Andhra Pradesh',
  Guntur: 'Andhra Pradesh',
  Tirupati: 'Andhra Pradesh',
  Kangra: 'Himachal Pradesh',
  Una: 'Himachal Pradesh',
  Shimla: 'Himachal Pradesh',
  Jammu: 'Jammu & Kashmir',
  Srinagar: 'Jammu & Kashmir',
  Goa: 'Goa',
};

function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&#8211;/g, '–')
    .replace(/&#8217;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#038;/g, '&')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function titleCase(str) {
  return String(str || '')
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

function normalizeCity(rawCity, slug, address) {
  let c = String(rawCity || '').trim();
  if (!c && slug) {
    const m = slug.match(/-in-([a-z0-9-]+)$/i);
    if (m) c = m[1].replace(/-/g, ' ');
  }
  const low = c.toLowerCase().trim();
  if (CITY_NORMALIZATION[low]) return CITY_NORMALIZATION[low];
  // Check address hints if city is generic
  const addrLow = String(address || '').toLowerCase();
  if (!c) {
    for (const [k, v] of Object.entries(CITY_NORMALIZATION)) {
      if (addrLow.includes(k)) return v;
    }
  }
  return titleCase(c || 'Unknown');
}

function inferMetroCluster(city) {
  if (DELHI_NCR_CITIES.has(city)) return 'Delhi NCR';
  if (MUMBAI_MMR_CITIES.has(city)) return 'Mumbai MMR';
  if (TRICITY_CITIES.has(city)) return 'Chandigarh Tricity';
  return city;
}

function inferState(city, pincode, address) {
  if (CITY_TO_STATE[city]) return CITY_TO_STATE[city];
  const pin = String(pincode || '').replace(/\D/g, '');
  if (pin.length === 6) {
    if (pin.startsWith('248') || pin.startsWith('249') || pin.startsWith('262') || pin.startsWith('263')) return 'Uttarakhand';
    if (pin.startsWith('160')) return city === 'Mohali' ? 'Punjab' : 'Chandigarh';
    if (pin.startsWith('134')) return 'Haryana';
    const st = PIN_PREFIX_TO_STATE[pin.slice(0, 2)];
    if (st) return st;
  }
  const addr = String(address || '');
  const stateNames = [
    'Maharashtra', 'Karnataka', 'Delhi', 'Haryana', 'Uttar Pradesh', 'Telangana',
    'Tamil Nadu', 'West Bengal', 'Gujarat', 'Rajasthan', 'Bihar', 'Madhya Pradesh',
    'Punjab', 'Chandigarh', 'Uttarakhand', 'Odisha', 'Jharkhand', 'Chhattisgarh',
    'Assam', 'Kerala', 'Andhra Pradesh', 'Himachal Pradesh', 'Jammu & Kashmir', 'Goa', 'Puducherry',
  ];
  for (const s of stateNames) {
    if (addr.toLowerCase().includes(s.toLowerCase())) return s;
  }
  return 'Other';
}

function inferStoreFormat(name, slug, address) {
  const hay = `${name} ${slug} ${address}`.toLowerCase();
  if (hay.includes('cashify select')) return 'Cashify Select';
  if (hay.includes('kiosk') || hay.includes('metro station') || /\bmetro\b/.test(slug.toLowerCase())) return 'Metro Kiosk';
  return 'Retail Store';
}

function extractOfflineStoreObjects(html) {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)].map((m) => m[1]);
  const full = chunks
    .map((c) => {
      try {
        return JSON.parse(`"${c}"`);
      } catch {
        return c;
      }
    })
    .join('\n');

  const results = [];
  let searchFrom = 0;
  const marker = '"type":"offline_store"';
  while (true) {
    const idx = full.indexOf(marker, searchFrom);
    if (idx < 0) break;
    searchFrom = idx + marker.length;

    // Walk backward to the enclosing '{'
    let start = -1;
    let depth = 0;
    for (let i = idx; i >= 0; i--) {
      if (full[i] === '}') depth++;
      else if (full[i] === '{') {
        if (depth === 0) {
          start = i;
          break;
        }
        depth--;
      }
    }
    if (start < 0) continue;

    // Walk forward to matching '}'
    let end = -1;
    depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < full.length; i++) {
      const ch = full[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            end = i + 1;
            break;
          }
        }
      }
    }
    if (end < 0) continue;

    try {
      const obj = JSON.parse(full.slice(start, end));
      if (obj && obj.type === 'offline_store' && (obj.slug || obj.url)) {
        results.push(obj);
      }
    } catch {
      // ignore malformed fragment
    }
  }
  return results;
}

function toCleanStore(raw) {
  const slug = String(raw.slug || '').trim() || String(raw.url || '').replace(/^\/offline-stores\//, '').replace(/\/$/, '');
  const title = decodeHtml(raw.title?.rendered || raw.name || slug.replace(/-/g, ' '));
  const address = decodeHtml(raw.offlineStoreAddress || '');
  const city = normalizeCity(raw.offlineStoreCity, slug, address);
  const metroCluster = inferMetroCluster(city);
  const pincode = String(raw.offlineStorePincode || '').replace(/\D/g, '').slice(0, 6) || null;
  const state = inferState(city, pincode, address);
  const [latStr, lngStr] = String(raw.offlineStoreLatlong || '').split(',');
  const lat = Number.isFinite(Number(latStr)) && latStr?.trim() ? Number(latStr.trim()) : null;
  const lng = Number.isFinite(Number(lngStr)) && lngStr?.trim() ? Number(lngStr.trim()) : null;
  const mapsUrl = String(raw.storeDirection || '').trim() || null;
  const launchDate = raw.date ? String(raw.date).slice(0, 10) : null;
  const storeFormat = inferStoreFormat(title, slug, address);

  return {
    store_code: `CSH-${raw.id || slug.toUpperCase()}`,
    cms_id: raw.id || null,
    slug,
    name: title,
    city,
    metro_cluster: metroCluster,
    state,
    store_format: storeFormat,
    address,
    pincode,
    lat,
    lng,
    launch_date: launchDate,
    store_url: `https://www.cashify.in/offline-stores/${slug}`,
    maps_url: mapsUrl,
  };
}

async function fetchHtml(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(15000),
      });
      if (res.status === 404) return { status: 404, html: '' };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, html: await res.text() };
    } catch (err) {
      if (attempt === 3) return { status: 0, html: '', error: err.message };
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  return { status: 0, html: '' };
}

async function main() {
  console.log('[1-scrape-stores] Paginating cashify.in/offline-stores...');
  const bySlug = new Map();

  // 1. Paginate /offline-stores and /offline-stores/page/N
  for (let page = 1; page <= 40; page++) {
    const url = page === 1
      ? 'https://www.cashify.in/offline-stores'
      : `https://www.cashify.in/offline-stores/page/${page}`;
    const { status, html } = await fetchHtml(url);
    if (status === 404 || !html) {
      console.log(`  Page ${page}: HTTP ${status} — stopping pagination.`);
      break;
    }
    const objs = extractOfflineStoreObjects(html);
    let added = 0;
    for (const o of objs) {
      const clean = toCleanStore(o);
      if (clean.slug && !bySlug.has(clean.slug)) {
        bySlug.set(clean.slug, clean);
        added++;
      }
    }
    console.log(`  Page ${page}: found ${objs.length} raw objects, +${added} new (total=${bySlug.size})`);
    if (added === 0 && page > 1) break;
  }

  // 2. Cross-check against Cashify's official offline_store sitemap
  console.log('\n[1-scrape-stores] Cross-checking official offline_store sitemap...');
  const smRes = await fetchHtml('https://smp.cashify.in/uzi1/cashify/gadgetpro/sitemap/offline_store-0-5000.xml');
  const smUrls = [...smRes.html.matchAll(/<(?:ns2:)?loc>([^<]+)<\/(?:ns2:)?loc>/g)].map((m) => m[1].trim());
  const missingFromPages = smUrls.filter((u) => {
    const slug = u.replace(/^https?:\/\/[^/]+\/offline-stores\//, '').replace(/\/$/, '');
    return slug && !bySlug.has(slug);
  });
  console.log(`  Sitemap URLs: ${smUrls.length} | Missing from paginated list: ${missingFromPages.length}`);

  // Fetch missing individual store pages in batches of 6
  for (let i = 0; i < missingFromPages.length; i += 6) {
    const batch = missingFromPages.slice(i, i + 6);
    await Promise.all(
      batch.map(async (u) => {
        const slug = u.replace(/^https?:\/\/[^/]+\/offline-stores\//, '').replace(/\/$/, '');
        const { status, html } = await fetchHtml(u);
        if (status !== 200 || !html) return;
        const objs = extractOfflineStoreObjects(html);
        const match = objs.find((o) => o.slug === slug) || objs[0];
        if (match) {
          const clean = toCleanStore(match);
          if (clean.slug && !bySlug.has(clean.slug)) {
            bySlug.set(clean.slug, clean);
          }
        }
      })
    );
  }

  const stores = [...bySlug.values()].sort((a, b) => (b.launch_date || '').localeCompare(a.launch_date || ''));
  const withMapsUrl = stores.filter((s) => s.maps_url).length;
  const byMetro = {};
  for (const s of stores) byMetro[s.metro_cluster] = (byMetro[s.metro_cluster] || 0) + 1;
  const topMetros = Object.entries(byMetro).sort((a, b) => b[1] - a[1]).slice(0, 12);

  const payload = {
    meta: {
      snapshot_date: SNAPSHOT_DATE,
      pulled_at: new Date().toISOString(),
      source: 'cashify.in/offline-stores + offline_store-0-5000.xml',
      total_stores: stores.length,
      with_maps_url: withMapsUrl,
      unique_cities: new Set(stores.map((s) => s.city)).size,
      unique_states: new Set(stores.map((s) => s.state)).size,
      privacy_guarantee: 'Zero store manager phone numbers, staff names, or customer PII stored.',
    },
    stores,
  };

  const datedPath = path.join(SNAPSHOTS_DIR, `stores-${SNAPSHOT_DATE}.json`);
  const latestPath = path.join(DATA_DIR, 'stores-latest.json');
  fs.writeFileSync(datedPath, JSON.stringify(payload, null, 2));
  fs.writeFileSync(latestPath, JSON.stringify(payload, null, 2));

  console.log('\n[1-scrape-stores] COMPLETE:');
  console.log(`  - Total active Cashify stores discovered: ${stores.length}`);
  console.log(`  - With direct Google Maps URL:            ${withMapsUrl} (${((withMapsUrl / stores.length) * 100).toFixed(1)}%)`);
  console.log(`  - Cities / States:                        ${payload.meta.unique_cities} cities across ${payload.meta.unique_states} states`);
  console.log(`  - Formats:                                Retail=${stores.filter((s) => s.store_format === 'Retail Store').length}, Metro Kiosk=${stores.filter((s) => s.store_format === 'Metro Kiosk').length}, Select=${stores.filter((s) => s.store_format === 'Cashify Select').length}`);
  console.log(`  - Top Metro Clusters:                     ${topMetros.map(([k, v]) => `${k} (${v})`).join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
