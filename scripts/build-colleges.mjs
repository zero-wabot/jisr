// Regenerates src/data/colleges.js from the GradBuddy college list.
// Run with: node scripts/build-colleges.mjs > /tmp/colleges.json
// (the Arabic names and aliases are hand written, see src/data/colleges.js)

const res = await fetch('https://plan.gradbuddy.io/v1/colleges');
if (!res.ok) throw new Error('GradBuddy colleges endpoint returned ' + res.status);
const all = await res.json();

const rows = all
  .filter((c) => (c.degrees || []).includes('bachelors'))
  .map((c) => ({ id: c.unit_id, name: c.name, short: c.short_name, state: c.state, city: c.city, sector: c.sector }));

console.error(`bachelors-granting colleges: ${rows.length}`);
console.log(JSON.stringify(rows, null, 0));
