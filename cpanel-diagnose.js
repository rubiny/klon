'use strict';

const fs = require('fs');
const path = require('path');

const root = __dirname;

console.log('cwd:', process.cwd());
console.log('node:', process.version);

const envPath = path.join(root, '.env');
let dotenvLoaded = false;
try {
  const result = require('dotenv').config({ path: envPath });
  dotenvLoaded = Boolean(result.parsed);
} catch (err) {
  console.log('dotenv load error:', err.message);
}
console.log('dotenv loaded:', dotenvLoaded);

function envSet(name) {
  const v = process.env[name];
  return typeof v === 'string' && v.length > 0;
}

console.log('SESSION_SECRET set:', envSet('SESSION_SECRET'));
console.log('ADMIN_PASSWORD set:', envSet('ADMIN_PASSWORD'));
console.log('NODE_ENV:', process.env.NODE_ENV || '(not set)');
console.log(
  'LISTINGS_FREE:',
  process.env.LISTINGS_FREE !== undefined ? process.env.LISTINGS_FREE : '(not set)'
);
console.log('MOBILEPAY_NUMBER present:', envSet('MOBILEPAY_NUMBER'));

try {
  require('better-sqlite3');
  console.log('better-sqlite3: ok');
} catch (err) {
  console.log('better-sqlite3:', err.message);
}

const dataDir = path.join(root, 'data');
const probe = path.join(dataDir, '.cpanel-diagnose-write-test');
try {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(probe, 'ok', 'utf8');
  fs.unlinkSync(probe);
  console.log('data/ write: ok');
} catch (err) {
  console.log('data/ write:', err.message);
}