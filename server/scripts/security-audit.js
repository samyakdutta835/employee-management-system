import { spawnSync } from 'node:child_process';

// Prisma 6's CLI is also installed through the client peer dependency. These
// advisories affect its configuration tooling. Reassess before the deadline.
const accepted = new Set([
  'https://github.com/advisories/GHSA-ggr8-5vv4-36mx',
  'https://github.com/advisories/GHSA-7589-6fvf-x4pw',
]);
const tooling = new Set(['prisma', '@prisma/config', 'deepmerge-ts', 'effect']);
const deadline = Date.parse('2027-02-01T00:00:00Z');
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this check with npm run security:audit.');
const result = spawnSync(process.execPath, [npm, 'audit', '--json'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
let report;
try { report = JSON.parse(result.stdout); } catch { throw new Error('Dependency audit failed to return a report.'); }
if (report.error || !report.vulnerabilities) throw new Error('Dependency audit could not complete.');
let failed = false;
for (const [name, vulnerability] of Object.entries(report.vulnerabilities)) {
  if (!['high', 'critical'].includes(vulnerability.severity)) continue;
  const known = vulnerability.severity === 'high' && tooling.has(name) && vulnerability.via.length > 0 && vulnerability.via.every((via) => typeof via === 'string' ? tooling.has(via) : accepted.has(via.url));
  if (!known || Date.now() >= deadline) {
    console.error(`Unresolved ${vulnerability.severity} advisory: ${name}`);
    failed = true;
  } else console.warn(`Temporary Prisma tooling exception: ${name} (review before 2027-02-01).`);
}
if (failed) process.exitCode = 1;
