#!/usr/bin/env node
/**
 * Fail if a server-only name or value appears in the browser bundle.
 * Run after `npm run build`:  npm run check:bundle
 */
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const STATIC_DIR = path.join(ROOT, ".next", "static");
const FORBIDDEN_NAMES = [
  "SARVAM_API_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "AANGAN_SECRET",
  "ELDER_TOKEN_PEPPER",
];
const FORBIDDEN_VALUES = [
  process.env.SARVAM_API_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  process.env.AANGAN_SECRET,
  process.env.ELDER_TOKEN_PEPPER,
]
  .map((value) => value?.trim())
  .filter((value) => value && value.length >= 8);

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await filesUnder(full)));
    else files.push(full);
  }
  return files;
}

async function main() {
  if (!(await exists(STATIC_DIR))) {
    console.error("No .next/static found. Run `npm run build` first.");
    process.exit(1);
  }
  const files = (await filesUnder(STATIC_DIR)).filter((file) => /\.(js|mjs|cjs|css|html|json|map)$/.test(file));
  const hits = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    for (const name of FORBIDDEN_NAMES) {
      if (text.includes(name)) hits.push({ file: path.relative(ROOT, file), term: name });
    }
    for (const value of FORBIDDEN_VALUES) {
      if (text.includes(value)) hits.push({ file: path.relative(ROOT, file), term: "server-only env value" });
    }
  }
  if (hits.length > 0) {
    console.error(`FAIL: ${hits.length} server-only marker(s) found in the client bundle:`);
    for (const hit of hits.slice(0, 20)) console.error(`  ${hit.file}: ${hit.term}`);
    process.exit(1);
  }
  console.log(`PASS: scanned ${files.length} client bundle files; no server-only names or values found.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
