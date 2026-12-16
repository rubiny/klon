const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '..', '..', 'site.config.json');

function envListingsFreeOverride() {
  const raw = process.env.LISTINGS_FREE;
  if (raw === undefined || raw === '') return null;
  const v = String(raw).trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(v)) return false;
  return true;
}

function configListingsFree() {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    if (typeof cfg.listingsFree === 'boolean') return cfg.listingsFree;
  } catch {
    /* missing config */
  }
  return null;
}

/** @returns {boolean} When true, new listings publish without payment (intro period). */
function isListingsFree() {
  const fromEnv = envListingsFreeOverride();
  if (fromEnv !== null) return fromEnv;
  const fromConfig = configListingsFree();
  if (fromConfig !== null) return fromConfig;
  return false;
}

module.exports = {
  isListingsFree,
};