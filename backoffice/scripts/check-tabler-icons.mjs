#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pickSource = readFileSync(join(root, 'src/app/icon/tabler-icons.pick.ts'), 'utf8');
const pickKeys = [...pickSource.matchAll(/^\s+(Icon[A-Za-z0-9]+),$/gm)].map((m) => m[1]);
const pickNames = new Set(
  pickKeys.map((key) =>
    key
      .replace(/^Icon/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([A-Za-z])(\d)/g, '$1-$2')
      .toLowerCase()
  )
);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      walk(full, out);
    } else if (entry.endsWith('.html')) out.push(full);
  }
  return out;
}

function extractNames(source) {
  const names = [];
  for (const tag of source.matchAll(/<i-tabler\b[^>]*>/g)) {
    const chunk = tag[0];
    for (const m of chunk.matchAll(/\bname\s*=\s*"([a-z0-9-]+)"/g)) names.push(m[1]);
    for (const m of chunk.matchAll(/\[name\]\s*=\s*"([^"]*)"/g)) {
      const expr = m[1];
      const single = /^'([a-z0-9-]+)'$/.exec(expr);
      if (single) {
        names.push(single[1]);
        continue;
      }
      // Only the ternary *branches* are icon names (ignore comparison literals like === 'rtmp').
      const tern = /\?\s*'([a-z0-9-]+)'\s*:\s*'([a-z0-9-]+)'/.exec(expr);
      if (tern) names.push(tern[1], tern[2]);
    }
  }
  return names;
}

const missing = new Set();
for (const file of walk(join(root, 'src/app'))) {
  const html = readFileSync(file, 'utf8');
  if (!html.includes('i-tabler')) continue;
  for (const name of extractNames(html)) {
    if (!pickNames.has(name)) missing.add(`${name}  ←  ${file.replace(root + '/', '')}`);
  }
}

if (missing.size) {
  console.error('Tabler icons used in templates but missing from TABLER_ICONS_PICK:\n');
  for (const line of [...missing].sort()) console.error('  -', line);
  process.exit(1);
}

console.log(`OK — ${pickNames.size} icons in pick; all template i-tabler names covered.`);
