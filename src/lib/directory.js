const crypto = require('crypto');
const { slugify } = require('./content');
const { normalizeHttpUrl } = require('./url-sanitize');
const store = require('./listing-store');
const { isListingsFree } = require('./listings-free');
const { saveListingPhotos } = require('./listing-uploads');

const REGIONS = [
  'København & Sjælland',
  'Aarhus & Østjylland',
  'Odense & Fyn',
  'Aalborg & Nordjylland',
  'Syd- & Sønderjylland',
  'Hele Danmark',
];

const SPECIALTIES = [
  'Møbelsnedker',
  'Bygningssnedker',
  'Tømrer',
  'Snedkerkøkken',
  'Trædrejning & Restaurering',
];

const DEFAULT_THUMBNAILS = [
  { url: '/images/thumbs/skab.jpg', label: 'Indbygget skab' },
  { url: '/images/thumbs/bord.jpg', label: 'Massivt spisebord' },
  { url: '/images/thumbs/trappe.jpg', label: 'Trappe & reol' },
  { url: '/images/hero-snedker.jpg', label: 'Snedkerkøkken' },
  { url: '/images/trae-proever.jpg', label: 'Træsorter & olie' },
];

const THUMBNAILS_BY_SPECIALTY = {
  'Møbelsnedker': '/images/thumbs/bord.jpg',
  'Bygningssnedker': '/images/thumbs/trappe.jpg',
  'Tømrer': '/images/thumbs/trappe.jpg',
  'Snedkerkøkken': '/images/hero-snedker.jpg',
  'Trædrejning & Restaurering': '/images/trae-proever.jpg',
};

const CITY_COORDS = {
  københavn: [55.6761, 12.5683],
  frederiksberg: [55.6789, 12.5346],
  aarhus: [56.1629, 10.2039],
  odense: [55.4038, 10.4024],
  aalborg: [57.0488, 9.9217],
  esbjerg: [55.4765, 8.4594],
  randers: [56.4607, 10.0364],
  kolding: [55.4904, 9.4722],
  horsens: [55.8607, 9.8503],
  vejle: [55.7093, 9.5357],
  roskilde: [55.6415, 12.0803],
  helsingør: [56.0361, 12.6136],
  silkeborg: [56.1697, 9.5451],
  hedehusene: [55.6504, 12.1986],
  brabrand: [56.156, 10.108],
  allerød: [55.868, 12.357],
  farsø: [56.772, 9.34],
  kibæk: [56.033, 8.855],
};

const REGION_COORDS = {
  'København & Sjælland': [55.6761, 12.5683],
  'Aarhus & Østjylland': [56.1629, 10.2039],
  'Odense & Fyn': [55.4038, 10.4024],
  'Aalborg & Nordjylland': [57.0488, 9.9217],
  'Syd- & Sønderjylland': [55.4904, 9.4722],
  'Hele Danmark': [56.0, 10.0],
};

/** Single paid listing tier — 100 DKK intro (first year) and renewal */
const PLANS = {
  annual: {
    id: 'annual',
    name: 'Årlig listing',
    introPriceDkk: 100,
    renewalPriceDkk: 100,
    priceDkk: 100,
    period: 'år',
    features: [
      'Egen SEO-optimeret profilside med kort',
      'Visning i kataloget med telefon & e-mail',
      'Opdater profilen selv via sikkert link',
    ],
  },
  /** @deprecated legacy seed/display only */
  basis: {
    id: 'basis',
    name: 'Basis Firmaprofil',
    introPriceDkk: 100,
    renewalPriceDkk: 100,
    priceDkk: 100,
    period: 'år',
    features: [],
  },
  pro: {
    id: 'pro',
    name: 'Fremhævet profil',
    introPriceDkk: 100,
    renewalPriceDkk: 100,
    priceDkk: 100,
    period: 'år',
    features: [],
  },
};

const LISTING_PLAN_ID = 'annual';

/** @returns {string|null} Eight-digit CVR or null if invalid */
function normalizeCvr(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length !== 8) return null;
  return digits;
}

/** Tekst på bankoverførslen. Altid ansøgnings-id, så indbetalingen kan matches. */
function paymentMessageForListing(listing) {
  return listing && listing.orderId ? String(listing.orderId) : '';
}

function getAnnualPlanMeta() {
  if (isListingsFree()) {
    return {
      ...PLANS.annual,
      introPriceDkk: 0,
      renewalPriceDkk: PLANS.annual.renewalPriceDkk,
      priceDkk: 0,
    };
  }
  return { ...PLANS.annual };
}

function getMapCoords(item) {
  const cityLower = String(item.city || '').toLowerCase();
  for (const [key, coords] of Object.entries(CITY_COORDS)) {
    if (cityLower.includes(key)) return coords;
  }
  return REGION_COORDS[item.region] || [56.0, 10.0];
}

function getDefaultThumbnail(specialty) {
  return THUMBNAILS_BY_SPECIALTY[specialty] || DEFAULT_THUMBNAILS[0].url;
}

function pickRandomThumbnail() {
  const idx = Math.floor(Math.random() * DEFAULT_THUMBNAILS.length);
  return DEFAULT_THUMBNAILS[idx].url;
}

const WEEKDAY_INDEX = {
  man: 1,
  tir: 2,
  tirs: 2,
  ons: 3,
  tor: 4,
  tors: 4,
  fre: 5,
  lør: 6,
  lor: 6,
  søn: 0,
  son: 0,
};

function dayInRange(day, start, end) {
  if (start <= end) return day >= start && day <= end;
  return day >= start || day <= end;
}

function parseClockMinutes(value) {
  const match = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function getOpenStatus(openingHours, now = new Date()) {
  const text = String(openingHours || '').trim();
  if (!text || text.toLowerCase().includes('aftale')) {
    return { label: 'Efter aftale', isOpen: false };
  }

  const day = now.getDay();
  const minutesNow = now.getHours() * 60 + now.getMinutes();
  let parsedAny = false;
  let openNow = false;

  for (const part of text.split(/\s*,\s*/)) {
    const match = part.match(
      /^(\p{L}+)(?:\s*[–-]\s*(\p{L}+))?\s+(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})$/u
    );
    if (!match) continue;
    const startDay = WEEKDAY_INDEX[match[1].toLowerCase()];
    const endDay = match[2] ? WEEKDAY_INDEX[match[2].toLowerCase()] : startDay;
    const from = parseClockMinutes(match[3]);
    const to = parseClockMinutes(match[4]);
    if (startDay == null || endDay == null || from == null || to == null || from >= to) continue;
    parsedAny = true;
    if (dayInRange(day, startDay, endDay) && minutesNow >= from && minutesNow < to) {
      openNow = true;
    }
  }

  if (!parsedAny) return { label: 'Se åbningstider', isOpen: false };
  return openNow
    ? { label: 'Åben nu', isOpen: true }
    : { label: 'Lukket nu', isOpen: false };
}

function isPublicListing(item) {
  if (!item || item.status !== 'active') return false;
  if (item.status === 'deleted') return false;
  if (store.isExpiredActive(item)) {
    store.markExpiredIfNeeded(item.slug);
    return false;
  }
  return true;
}

const SEARCH_STOP_WORDS = new Set(['i', 'og', 'for', 'paa', 'til', 'med', 'af', 'en', 'et', 'the']);

function normalizeDirectoryText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function editDistanceAtMostOne(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

function directorySearchScore(item, query) {
  const tokens = normalizeDirectoryText(query)
    .split(/\s+/)
    .filter((token) => token.length > 1 && !SEARCH_STOP_WORDS.has(token));
  if (!tokens.length) return 0;

  const fields = [
    { value: item.companyName, weight: 12 },
    { value: item.city, weight: 10 },
    { value: item.region, weight: 7 },
    { value: item.specialty, weight: 6 },
    { value: item.address, weight: 5 },
    { value: `${item.shortBio || ''} ${item.description || ''} ${item.website || ''}`, weight: 2 },
  ].map((field) => ({ ...field, words: normalizeDirectoryText(field.value).split(/\s+/).filter(Boolean) }));

  let score = 0;
  for (const token of tokens) {
    let best = 0;
    for (const field of fields) {
      for (const word of field.words) {
        if (word === token) best = Math.max(best, field.weight + 5);
        else if (token.length >= 3 && word.startsWith(token)) best = Math.max(best, field.weight + 2);
        else if (token.length >= 5 && editDistanceAtMostOne(token, word)) best = Math.max(best, field.weight - 1);
      }
    }
    if (!best) return -1;
    score += best;
  }
  return score;
}

function getListings({ includePending = false, region = '', specialty = '', query = '' } = {}) {
  store.getDb();
  const listings = store.getAllListingsRaw();
  const q = String(query || '').trim();

  const filtered = listings.map((item) => {
    if (item.status === 'deleted') return false;
    if (!includePending && !isPublicListing(item)) return false;
    if (includePending && item.status === 'deleted') return false;
    // "Hele Danmark" is a listing coverage value, not a restrictive filter.
    // The catalog's empty region option already means "all regions".
    if (region && region !== 'Hele Danmark' && item.region !== region) return false;
    if (specialty && item.specialty !== specialty) return false;
    const searchScore = q ? directorySearchScore(item, q) : 0;
    return searchScore < 0 ? false : { item, searchScore };
  }).filter(Boolean);

  filtered.sort((a, b) => {
    if (b.searchScore !== a.searchScore) return b.searchScore - a.searchScore;
    const aPro = a.item.plan === 'pro' ? 1 : 0;
    const bPro = b.item.plan === 'pro' ? 1 : 0;
    if (bPro !== aPro) return bPro - aPro;
    return (b.item.createdAt || '').localeCompare(a.item.createdAt || '');
  });

  return filtered.map(({ item }) => item);
}

function getListingBySlug(slug, { includePending = false } = {}) {
  const clean = slugify(slug);
  const item = store.getListingBySlug(clean);
  if (!item || item.status === 'deleted') return null;
  if (!includePending && !isPublicListing(item)) return null;
  return item;
}

function getListingByOrderId(orderId) {
  return store.getListingByOrderId(orderId);
}

function sanitizeThumbnailUrl(thumbnail) {
  const custom = String(thumbnail || '').trim();
  if (!custom) return '';
  const relative = normalizeHttpUrl(custom, { allowRelative: true });
  return relative;
}

function createPendingListing(input) {
  const companyName = String(input.companyName || '').trim();
  const city = String(input.city || '').trim();
  const phone = String(input.phone || '').trim();
  const email = String(input.email || '').trim();

  if (!companyName || !city || !phone || !email) {
    throw new Error('Udfyld venligst alle obligatoriske felter (Firmanavn, By, Telefon og E-mail).');
  }

  const all = store.getAllListingsRaw();
  const baseSlug = slugify(companyName);
  let slug = baseSlug;
  let counter = 2;
  while (all.some((l) => l.slug === slug)) {
    slug = `${baseSlug}-${counter++}`;
  }

  const specialty = SPECIALTIES.includes(input.specialty) ? input.specialty : SPECIALTIES[0];
  const region = REGIONS.includes(input.region) ? input.region : REGIONS[0];
  const plan = LISTING_PLAN_ID;
  const planMeta = getAnnualPlanMeta();
  const cvrRaw = String(input.cvr || '').trim();
  const cvr = cvrRaw ? normalizeCvr(cvrRaw) : '';
  if (cvrRaw && !cvr) {
    throw new Error('CVR skal være 8 cifre, eller lad feltet stå tomt.');
  }
  const orderId = `SG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const photoUrls = saveListingPhotos(orderId, input.photoFiles || []);

  const customThumb = sanitizeThumbnailUrl(input.customThumbnail);
  const selectedThumb = sanitizeThumbnailUrl(input.thumbnail);
  const thumbnail = photoUrls[0] || customThumb || selectedThumb || getDefaultThumbnail(specialty);
  const website = normalizeHttpUrl(input.website);

  const shortBio =
    String(input.shortBio || '').trim() ||
    `Erfaren ${specialty.toLowerCase()} i ${city} – kontakt os for et uforpligtende tilbud.`;

  const manageToken = crypto.randomBytes(32).toString('base64url');
  const manageTokenHash = store.hashManageToken(manageToken);

  const listing = {
    orderId,
    slug,
    companyName,
    cvr: cvr || '',
    specialty,
    region,
    city,
    address: String(input.address || '').trim(),
    phone,
    email,
    website,
    openingHours: String(input.openingHours || '').trim() || 'Efter aftale',
    thumbnail,
    rating: null,
    reviewCount: 0,
    shortBio,
    description: String(input.description || '').trim(),
    plan,
    priceDkk: planMeta.introPriceDkk,
    introPriceDkk: planMeta.introPriceDkk,
    renewalPriceDkk: planMeta.renewalPriceDkk,
    paymentMethod: 'mobilepay',
    status: 'pending_payment',
    createdAt: now,
    paidAt: null,
    expiresAt: null,
    transactionRef: null,
  };

  store.insertListing(listing, manageTokenHash);

  return { listing, manageToken, freePublish: false };
}

function confirmPaymentAndPublish(orderId, { paymentMethod, transactionRef } = {}) {
  return store.activateListing(orderId, { paymentMethod, transactionRef });
}

function normalizePayerPhone(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

function recordPayerPhone(orderId, phone) {
  const listing = store.getListingByOrderId(orderId);
  if (!listing) return null;
  if (listing.status !== 'pending_payment' && listing.status !== 'awaiting_transfer') return listing;
  const normalized = normalizePayerPhone(phone);
  if (!normalized) {
    throw new Error('Angiv telefonnummeret, du sendte MobilePay fra (mindst 8 cifre).');
  }
  return store.setPayerPhone(orderId, normalized);
}

function getListingForManageToken(token) {
  const hash = store.hashManageToken(token);
  const item = store.getListingByManageTokenHash(hash);
  if (!item || item.status === 'deleted') return null;
  return item;
}

function updateListingByManageToken(token, patch) {
  const item = getListingForManageToken(token);
  if (!item) return null;
  const sanitized = {
    companyName: patch.companyName !== undefined ? String(patch.companyName).trim() : undefined,
    phone: patch.phone !== undefined ? String(patch.phone).trim() : undefined,
    email: patch.email !== undefined ? String(patch.email).trim() : undefined,
    website: patch.website !== undefined ? normalizeHttpUrl(patch.website) : undefined,
    openingHours: patch.openingHours !== undefined ? String(patch.openingHours).trim() : undefined,
    thumbnail: patch.thumbnail !== undefined ? sanitizeThumbnailUrl(patch.thumbnail) || getDefaultThumbnail(item.specialty) : undefined,
    shortBio: patch.shortBio !== undefined ? String(patch.shortBio).trim() : undefined,
    description: patch.description !== undefined ? String(patch.description).trim() : undefined,
    address: patch.address !== undefined ? String(patch.address).trim() : undefined,
  };
  if (sanitized.companyName === '') throw new Error('Firmanavn må ikke være tomt.');
  return store.updateListingBySlug(item.slug, sanitized);
}

function deleteListingByManageToken(token) {
  const item = getListingForManageToken(token);
  if (!item) return false;
  store.deleteListingBySlug(item.slug);
  return true;
}

function toggleListingStatus(slug) {
  const item = store.getListingBySlug(slug);
  if (!item) return null;
  if (item.status === 'pending_payment' || item.status === 'awaiting_transfer') return item;
  const next = item.status === 'active' ? 'paused' : 'active';
  if (next === 'active' && store.isExpiredActive(item)) {
    return store.setListingStatus(slug, 'expired');
  }
  return store.setListingStatus(slug, next);
}

function deleteListing(slug) {
  return store.deleteListingBySlug(slug);
}

function exportDirectoryJson(targetPath) {
  return store.exportToJson(targetPath);
}

function checkoutPriceDkk(listing) {
  const fallback = getAnnualPlanMeta().introPriceDkk;
  if (!listing) return fallback;
  if (isListingsFree()) return 0;
  return listing.introPriceDkk ?? listing.priceDkk ?? fallback;
}

module.exports = {
  REGIONS,
  SPECIALTIES,
  DEFAULT_THUMBNAILS,
  getDefaultThumbnail,
  PLANS,
  LISTING_PLAN_ID,
  getMapCoords,
  getOpenStatus,
  pickRandomThumbnail,
  getListings,
  getListingBySlug,
  getListingByOrderId,
  createPendingListing,
  confirmPaymentAndPublish,
  recordPayerPhone,
  getListingForManageToken,
  updateListingByManageToken,
  deleteListingByManageToken,
  toggleListingStatus,
  deleteListing,
  exportDirectoryJson,
  checkoutPriceDkk,
  getAnnualPlanMeta,
  isListingsFree,
  sanitizeThumbnailUrl,
  normalizeHttpUrl,
  isPublicListing,
  normalizeCvr,
  paymentMessageForListing,
};
