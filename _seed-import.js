const fs = require('fs');
const store = require('./src/lib/listing-store');
const { getMapCoords } = require('./src/lib/directory');

const data = JSON.parse(fs.readFileSync('data/directory.json', 'utf8'));
const slugs = data.listings.map((item) => item.slug);
if (new Set(slugs).size !== slugs.length) {
  throw new Error('duplicate slug in directory.json');
}

const db = store.getDb();
const added = store.importLegacyJson(db);
const rows = db
  .prepare(
    "SELECT slug, company_name, city, region FROM listings WHERE order_id LIKE 'SG-ED%' ORDER BY order_id"
  )
  .all();
console.log('inserted', added);
console.log('total editorial', rows.length);
for (const row of rows) {
  const coords = getMapCoords({ city: row.city, region: row.region });
  console.log(`${row.slug} | ${row.city} | ${coords.join(',')}`);
}
store.closeDb();
