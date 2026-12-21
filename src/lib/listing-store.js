const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let Database;
try {
  Database = require('better-sqlite3');
} catch (err) {
  console.error(
    `ERROR [snedkerguiden] Cannot load better-sqlite3: ${err.message}. Run "npm install" (or "npm rebuild better-sqlite3") in the application root on the server.`
  );
  process.exit(1);
}

const APP_ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(APP_ROOT, 'data');
const LEGACY_DB_PATH = path.join(DATA_DIR, 'snedkerguiden.sqlite');
const LEGACY_JSON_PATH = path.join(DATA_DIR, 'directory.json');
const PRIVATE_DIR = path.join(APP_ROOT, '..', 'snedkerguiden-private');

function resolveDbPath() {
  const fromEnv = String(process.env.LISTING_DB_PATH || '').trim();
  if (fromEnv) return path.resolve(fromEnv);
  try {
    fs.mkdirSync(PRIVATE_DIR, { recursive: true });
    fs.accessSync(PRIVATE_DIR, fs.constants.W_OK);
    return path.join(PRIVATE_DIR, 'snedkerguiden.sqlite');
  } catch (err) {
    console.error(
      `ERROR [snedkerguiden] Cannot use private DB directory ${PRIVATE_DIR}: ${err.message}. Falling back to ${LEGACY_DB_PATH}.`
    );
    return LEGACY_DB_PATH;
  }
}

const DB_PATH = resolveDbPath();

const LISTING_COLUMNS = [
  'order_id',
  'slug',
  'company_name',
  'cvr',
  'specialty',
  'region',
  'city',
  'address',
  'phone',
  'email',
  'website',
  'opening_hours',
  'thumbnail',
  'rating',
  'review_count',
  'short_bio',
  'description',
  'plan',
  'price_dkk',
  'intro_price_dkk',
  'renewal_price_dkk',
  'payment_method',
  'status',
  'created_at',
  'paid_at',
  'expires_at',
  'transaction_ref',
  'manage_token_hash',
];

let db;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function ensureDbDir() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function copyIfExists(fromPath, toPath) {
  if (!fs.existsSync(fromPath) || fs.existsSync(toPath)) return;
  fs.copyFileSync(fromPath, toPath);
}

function migrateLegacyDbIfNeeded() {
  if (path.resolve(DB_PATH) === path.resolve(LEGACY_DB_PATH)) return;
  if (fs.existsSync(DB_PATH) || !fs.existsSync(LEGACY_DB_PATH)) return;
  ensureDbDir();
  copyIfExists(LEGACY_DB_PATH, DB_PATH);
  copyIfExists(`${LEGACY_DB_PATH}-wal`, `${DB_PATH}-wal`);
  copyIfExists(`${LEGACY_DB_PATH}-shm`, `${DB_PATH}-shm`);
  console.warn(
    `[snedkerguiden] Copied legacy SQLite from ${LEGACY_DB_PATH} to ${DB_PATH}. After verifying the site, delete data/snedkerguiden.sqlite* so a failed deny rule cannot expose the old files.`
  );
}

function runMigrations(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY
    );

    CREATE TABLE IF NOT EXISTS listings (
      order_id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      company_name TEXT NOT NULL,
      cvr TEXT DEFAULT '',
      specialty TEXT NOT NULL,
      region TEXT NOT NULL,
      city TEXT NOT NULL,
      address TEXT DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      website TEXT DEFAULT '',
      opening_hours TEXT DEFAULT '',
      thumbnail TEXT DEFAULT '',
      rating REAL,
      review_count INTEGER DEFAULT 0,
      short_bio TEXT DEFAULT '',
      description TEXT DEFAULT '',
      plan TEXT DEFAULT 'annual',
      price_dkk INTEGER DEFAULT 100,
      intro_price_dkk INTEGER DEFAULT 100,
      renewal_price_dkk INTEGER DEFAULT 100,
      payment_method TEXT DEFAULT 'mobilepay',
      status TEXT NOT NULL DEFAULT 'pending_payment',
      created_at TEXT NOT NULL,
      paid_at TEXT,
      expires_at TEXT,
      transaction_ref TEXT,
      manage_token_hash TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_listings_slug ON listings(slug);
    CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);

    CREATE TABLE IF NOT EXISTS payment_events (
      transaction_ref TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES listings(order_id)
    );
  `);

  const row = database.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
  const current = row?.v || 0;
  if (current < 1) {
    database.prepare('INSERT INTO schema_migrations (version) VALUES (1)').run();
  }

  // Keep the editorial seed profiles aligned with the specialty-based
  // thumbnail mapping without touching paid/user-created profiles.
  if (current < 2) {
    const thumbnailUpdates = [
      ['flintholm-snedkeri', '/images/thumbs/bord.jpg'],
      ['multiform-a-s', '/images/hero-snedker.jpg'],
      ['boform-a-s', '/images/hero-snedker.jpg'],
      ['uno-form', '/images/hero-snedker.jpg'],
      ['moebleriet-kim-terman', '/images/trae-proever.jpg'],
    ];
    const updateThumbnail = database.prepare(`
      UPDATE listings
      SET thumbnail = ?
      WHERE slug = ? AND transaction_ref = 'EDITORIAL-SEED'
    `);
    const updateThumbnails = database.transaction((items) => {
      for (const [slug, thumbnail] of items) updateThumbnail.run(thumbnail, slug);
    });
    updateThumbnails(thumbnailUpdates);
    database.prepare('INSERT INTO schema_migrations (version) VALUES (2)').run();
  }

  const cols = database.prepare('PRAGMA table_info(listings)').all();
  if (!cols.some((col) => col.name === 'payer_phone')) {
    database.exec("ALTER TABLE listings ADD COLUMN payer_phone TEXT DEFAULT ''");
  }
}

function rowToListing(row) {
  if (!row) return null;
  return {
    orderId: row.order_id,
    slug: row.slug,
    companyName: row.company_name,
    cvr: row.cvr || '',
    specialty: row.specialty,
    region: row.region,
    city: row.city,
    address: row.address || '',
    phone: row.phone,
    email: row.email,
    website: row.website || '',
    openingHours: row.opening_hours || '',
    thumbnail: row.thumbnail || '',
    rating: row.rating,
    reviewCount: row.review_count || 0,
    shortBio: row.short_bio || '',
    description: row.description || '',
    plan: row.plan || 'annual',
    priceDkk: row.price_dkk,
    introPriceDkk: row.intro_price_dkk,
    renewalPriceDkk: row.renewal_price_dkk,
    paymentMethod: row.payment_method || 'mobilepay',
    status: row.status,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    expiresAt: row.expires_at,
    transactionRef: row.transaction_ref,
    payerPhone: row.payer_phone || '',
  };
}

function listingToRow(listing) {
  return {
    order_id: listing.orderId,
    slug: listing.slug,
    company_name: listing.companyName,
    cvr: listing.cvr || '',
    specialty: listing.specialty,
    region: listing.region,
    city: listing.city,
    address: listing.address || '',
    phone: listing.phone,
    email: listing.email,
    website: listing.website || '',
    opening_hours: listing.openingHours || '',
    thumbnail: listing.thumbnail || '',
    rating: listing.rating ?? null,
    review_count: listing.reviewCount ?? 0,
    short_bio: listing.shortBio || '',
    description: listing.description || '',
    plan: listing.plan || 'annual',
    price_dkk: listing.priceDkk ?? 100,
    intro_price_dkk: listing.introPriceDkk ?? 100,
    renewal_price_dkk: listing.renewalPriceDkk ?? 100,
    payment_method: listing.paymentMethod || 'mobilepay',
    status: listing.status,
    created_at: listing.createdAt,
    paid_at: listing.paidAt,
    expires_at: listing.expiresAt,
    transaction_ref: listing.transactionRef,
    manage_token_hash: listing.manageTokenHash || null,
  };
}

function hashManageToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function importLegacyJson(database) {
  if (!fs.existsSync(LEGACY_JSON_PATH)) return 0;
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(LEGACY_JSON_PATH, 'utf8'));
  } catch {
    return 0;
  }
  const listings = Array.isArray(raw.listings) ? raw.listings : [];
  const insert = database.prepare(`
    INSERT OR IGNORE INTO listings (
      order_id, slug, company_name, cvr, specialty, region, city, address,
      phone, email, website, opening_hours, thumbnail, rating, review_count,
      short_bio, description, plan, price_dkk, intro_price_dkk, renewal_price_dkk,
      payment_method, status, created_at, paid_at, expires_at, transaction_ref, manage_token_hash
    ) VALUES (
      @order_id, @slug, @company_name, @cvr, @specialty, @region, @city, @address,
      @phone, @email, @website, @opening_hours, @thumbnail, @rating, @review_count,
      @short_bio, @description, @plan, @price_dkk, @intro_price_dkk, @renewal_price_dkk,
      @payment_method, @status, @created_at, @paid_at, @expires_at, @transaction_ref, @manage_token_hash
    )
  `);

  let count = 0;
  const tx = database.transaction((items) => {
    for (const item of items) {
      const row = listingToRow({
        ...item,
        introPriceDkk: item.introPriceDkk ?? 100,
        renewalPriceDkk: item.renewalPriceDkk ?? 100,
      });
      const result = insert.run(row);
      if (result.changes) count += 1;
    }
  });
  tx(listings);
  return count;
}

function getDb() {
  if (db) return db;
  ensureDataDir();
  migrateLegacyDbIfNeeded();
  ensureDbDir();
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  runMigrations(db);
  const count = db.prepare('SELECT COUNT(*) AS c FROM listings').get().c;
  if (count === 0) {
    importLegacyJson(db);
  }
  return db;
}

function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function isExpiredActive(listing) {
  if (listing.status !== 'active' || !listing.expiresAt) return false;
  return listing.expiresAt < todayDateString();
}

function markExpiredIfNeeded(slug) {
  const database = getDb();
  database
    .prepare(
      `UPDATE listings SET status = 'expired' WHERE slug = ? AND status = 'active' AND expires_at IS NOT NULL AND expires_at < ?`
    )
    .run(slug, todayDateString());
}

function getAllListingsRaw() {
  const database = getDb();
  const rows = database.prepare('SELECT * FROM listings ORDER BY created_at DESC').all();
  return rows.map(rowToListing);
}

function getListingByOrderId(orderId) {
  const database = getDb();
  const row = database.prepare('SELECT * FROM listings WHERE order_id = ?').get(orderId);
  return rowToListing(row);
}

function getListingBySlug(slug) {
  const database = getDb();
  const row = database.prepare('SELECT * FROM listings WHERE slug = ?').get(slug);
  const listing = rowToListing(row);
  if (listing && isExpiredActive(listing)) {
    markExpiredIfNeeded(slug);
    listing.status = 'expired';
  }
  return listing;
}

function getListingByManageTokenHash(tokenHash) {
  const database = getDb();
  const row = database.prepare('SELECT * FROM listings WHERE manage_token_hash = ?').get(tokenHash);
  return rowToListing(row);
}

function insertListing(listing, manageTokenHash) {
  const database = getDb();
  const row = listingToRow({ ...listing, manageTokenHash });
  row.manage_token_hash = manageTokenHash;
  database.prepare(`
    INSERT INTO listings (
      order_id, slug, company_name, cvr, specialty, region, city, address,
      phone, email, website, opening_hours, thumbnail, rating, review_count,
      short_bio, description, plan, price_dkk, intro_price_dkk, renewal_price_dkk,
      payment_method, status, created_at, paid_at, expires_at, transaction_ref, manage_token_hash
    ) VALUES (
      @order_id, @slug, @company_name, @cvr, @specialty, @region, @city, @address,
      @phone, @email, @website, @opening_hours, @thumbnail, @rating, @review_count,
      @short_bio, @description, @plan, @price_dkk, @intro_price_dkk, @renewal_price_dkk,
      @payment_method, @status, @created_at, @paid_at, @expires_at, @transaction_ref, @manage_token_hash
    )
  `).run(row);
}

function updateListingBySlug(slug, patch) {
  const database = getDb();
  const allowed = [
    'company_name',
    'phone',
    'email',
    'website',
    'opening_hours',
    'thumbnail',
    'short_bio',
    'description',
    'address',
  ];
  const sets = [];
  const params = { slug };
  for (const [key, col] of [
    ['companyName', 'company_name'],
    ['phone', 'phone'],
    ['email', 'email'],
    ['website', 'website'],
    ['openingHours', 'opening_hours'],
    ['thumbnail', 'thumbnail'],
    ['shortBio', 'short_bio'],
    ['description', 'description'],
    ['address', 'address'],
  ]) {
    if (patch[key] !== undefined && allowed.includes(col)) {
      sets.push(`${col} = @${col}`);
      params[col] = patch[key];
    }
  }
  if (sets.length === 0) return getListingBySlug(slug);
  database.prepare(`UPDATE listings SET ${sets.join(', ')} WHERE slug = @slug`).run(params);
  return getListingBySlug(slug);
}

function setListingStatus(slug, status) {
  const database = getDb();
  database.prepare('UPDATE listings SET status = ? WHERE slug = ?').run(status, slug);
  return getListingBySlug(slug);
}

function deleteListingBySlug(slug) {
  return setListingStatus(slug, 'deleted');
}

function recordPaymentEvent(transactionRef, orderId) {
  const database = getDb();
  database
    .prepare('INSERT INTO payment_events (transaction_ref, order_id, created_at) VALUES (?, ?, ?)')
    .run(transactionRef, orderId, new Date().toISOString());
}

function hasPaymentEvent(transactionRef) {
  if (!transactionRef) return false;
  const database = getDb();
  const row = database.prepare('SELECT 1 FROM payment_events WHERE transaction_ref = ?').get(transactionRef);
  return Boolean(row);
}

function activateListing(orderId, { paymentMethod, transactionRef } = {}) {
  const database = getDb();
  const listing = getListingByOrderId(orderId);
  if (!listing) return null;

  const txRef = transactionRef || `MANUAL-${orderId}-${Date.now()}`;
  if (hasPaymentEvent(txRef)) {
    return getListingByOrderId(orderId);
  }

  if (listing.status === 'active' && listing.transactionRef === txRef) {
    return listing;
  }

  const now = new Date();
  const expires = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  const paidAt = now.toISOString();
  const expiresAt = expires.toISOString().slice(0, 10);

  const tx = database.transaction(() => {
    recordPaymentEvent(txRef, orderId);
    database
      .prepare(
        `UPDATE listings SET status = 'active', paid_at = ?, expires_at = ?, transaction_ref = ?, payment_method = COALESCE(?, payment_method)
         WHERE order_id = ? AND status IN ('pending_payment', 'awaiting_transfer', 'paused', 'expired')`
      )
      .run(paidAt, expiresAt, txRef, paymentMethod || null, orderId);
  });
  tx();

  const updated = getListingByOrderId(orderId);
  if (updated && updated.status === 'active') return updated;

  if (listing.status === 'active') return listing;
  return null;
}

const PUBLIC_EXPORT_FIELDS = [
  'slug',
  'companyName',
  'cvr',
  'specialty',
  'region',
  'city',
  'address',
  'phone',
  'email',
  'website',
  'openingHours',
  'thumbnail',
  'rating',
  'reviewCount',
  'shortBio',
  'description',
];

function toPublicExportListing(listing) {
  const out = {};
  for (const field of PUBLIC_EXPORT_FIELDS) {
    out[field] = listing[field] == null ? (field === 'reviewCount' ? 0 : '') : listing[field];
  }
  if (listing.rating == null) out.rating = null;
  return out;
}

function exportPublicListings() {
  return getAllListingsRaw()
    .filter((item) => item && item.status === 'active' && !isExpiredActive(item))
    .map(toPublicExportListing);
}

function exportToJson() {
  return { listings: exportPublicListings() };
}

function setPayerPhone(orderId, phone) {
  const database = getDb();
  database.prepare('UPDATE listings SET payer_phone = ? WHERE order_id = ?').run(phone, orderId);
  return getListingByOrderId(orderId);
}

function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

module.exports = {
  getDb,
  closeDb,
  hashManageToken,
  importLegacyJson,
  getAllListingsRaw,
  getListingByOrderId,
  getListingBySlug,
  getListingByManageTokenHash,
  insertListing,
  updateListingBySlug,
  setListingStatus,
  deleteListingBySlug,
  activateListing,
  setPayerPhone,
  hasPaymentEvent,
  exportToJson,
  todayDateString,
  isExpiredActive,
  markExpiredIfNeeded,
  DB_PATH,
  LEGACY_DB_PATH,
  LEGACY_JSON_PATH,
  PRIVATE_DIR,
};
