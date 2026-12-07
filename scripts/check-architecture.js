#!/usr/bin/env node
/**
 * Architecture Guard — Lego-Block Enforcement
 *
 * Zero-dependency script that scans src/ for import violations:
 *   1. Cross-feature imports (e.g., features/brainlover importing from features/freebrainer)
 *   2. Circular dependencies within feature folders
 *   3. Pro isolation: any feature outside features/pro/ importing from features/pro/
 *   4. Stripe imports outside features/pro/ (AGENTS.md §13.6)
 *   5. Always-allow policies (USING (true)) in new Pro migrations 55+ (§13.4)
 *
 * Run locally:  node scripts/check-architecture.js
 * Run in CI:    npm run arch:check
 *
 * Exits with code 1 if violations found, 0 if clean.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SRC_DIR = path.resolve(__dirname, "..", "src");
const FEATURES_DIR = path.join(SRC_DIR, "features");

// Allowed shared layers that any feature can import from
const SHARED_LAYERS = [
  "src/components/shared",
  "src/components/ui",
  "src/lib",
  "src/hooks",
  "src/contexts",
  "src/types",
  "src/locales",
  // AGENTS.md §2 documents features/shared/ as "Cross-role shared features" —
  // it is a shared layer, not a peer feature.
  "features/shared",
];

// Legacy cross-feature debt discovered when the Pro isolation rules were added
// (2026-12-02). Recorded in scripts/arch-baseline.json so the check FAILS ONLY
// ON NEW violations (ratchet). Do not add entries by hand — run:
//   node scripts/check-architecture.js --update-baseline
// after consciously accepting a violation (and preferably fix it instead).
const BASELINE_PATH = path.resolve(__dirname, "arch-baseline.json");
const updateBaseline = process.argv.includes("--update-baseline");
const knownViolations = new Set(
  fs.existsSync(BASELINE_PATH)
    ? JSON.parse(fs.readFileSync(BASELINE_PATH, "utf-8"))
    : []
);

const fingerprint = (v) =>
  [v.type, v.file || "", v.importPath || ""].join("|");

const FEATURE_FOLDERS = fs
  .readdirSync(FEATURES_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const violations = [];

/**
 * Resolve an import path to a normalized form relative to src/.
 * Handles @/ alias and relative paths.
 */
function resolveImportPath(importPath, fromFile) {
  let resolved;

  if (importPath.startsWith("@/")) {
    resolved = importPath.slice(2); // strip @/
  } else if (importPath.startsWith(".")) {
    const fromDir = path.dirname(fromFile);
    resolved = path.relative(SRC_DIR, path.resolve(fromDir, importPath));
  } else {
    return null; // external package, skip
  }

  // Normalize and strip file extensions
  resolved = resolved.replace(/\.(ts|tsx|js|jsx)$/, "");
  resolved = resolved.replace(/\\/g, "/");
  return resolved;
}

/**
 * Extract all import paths from a file's content.
 */
function extractImports(content) {
  const imports = [];
  const lines = content.split("\n");

  for (const line of lines) {
    const match = line.match(
      /(?:import\s+.*?from\s+|export\s+.*?from\s+|require\s*\(\s*)["']([^"']+)["']/
    );
    if (match) {
      imports.push(match[1]);
    }
  }

  return imports;
}

/**
 * Get the feature folder name from a file path, if it's inside features/.
 */
function getFeatureName(filePath) {
  const relPath = path.relative(SRC_DIR, filePath).replace(/\\/g, "/");
  if (relPath.startsWith("features/")) {
    const parts = relPath.split("/");
    return parts[1]; // features/<name>/...
  }
  return null;
}

/**
 * Check if an import path is a shared layer (always allowed).
 */
function isSharedLayer(importPath) {
  return SHARED_LAYERS.some((layer) => importPath.startsWith(layer));
}

/**
 * Get the feature folder name from an import path, if it points into features/.
 */
function getImportFeatureName(importPath) {
  if (importPath.startsWith("features/")) {
    const parts = importPath.split("/");
    return parts[1];
  }
  return null;
}

/**
 * Recursively scan a directory for .ts and .tsx files.
 */
function scanDirectory(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanDirectory(fullPath));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      results.push(fullPath);
    }
  }

  return results;
}

/**
 * Build a dependency map: file -> array of imported file paths (within features only).
 */
function buildDependencyMap() {
  const files = scanDirectory(SRC_DIR);
  const depMap = new Map(); // file -> [{ importPath, rawImport, feature }]
  const fileToFeature = new Map();

  for (const file of files) {
    const content = fs.readFileSync(file, "utf-8");
    const imports = extractImports(content);
    const sourceFeature = getFeatureName(file);

    if (sourceFeature) {
      fileToFeature.set(file, sourceFeature);
    }

    for (const rawImport of imports) {
      // Stripe only in Pro (AGENTS.md §13.6): external stripe packages may
      // only be imported from files inside src/features/pro/stripe/.
      // Checked BEFORE the resolve bail-out because stripe is an external package.
      if (
        /^(stripe|@stripe\/)/.test(rawImport) &&
        !path.relative(FEATURES_DIR, file).startsWith(`pro${path.sep}stripe${path.sep}`)
      ) {
        violations.push({
          type: "stripe-outside-pro",
          file: path.relative(SRC_DIR, file),
          importPath: rawImport,
          message: `❌ Stripe outside Pro (AGENTS.md §13.6): ${rawImport} imported from ${path.relative(SRC_DIR, file)}. Stripe may only live in src/features/pro/stripe/.`,
        });
        continue;
      }

      const resolved = resolveImportPath(rawImport, file);
      if (!resolved) continue;

      const importFeature = getImportFeatureName(resolved);

      // Pro isolation (AGENTS.md §13.1): no feature may import features/pro
      // except pro itself. Reported separately from generic cross-feature so
      // the message names the rule; the generic check skips it to avoid
      // double-reporting.
      if (sourceFeature && importFeature === "pro" && sourceFeature !== "pro") {
        violations.push({
          type: "pro-isolation",
          file: path.relative(SRC_DIR, file),
          importPath: resolved,
          sourceFeature,
          importFeature,
          message: `❌ Pro isolation violation (AGENTS.md §13.1): features/${sourceFeature} imports from features/pro. Pro code must not leak into free-tier features — share via src/components/shared/ or src/lib/ instead.`,
        });
        continue;
      }

      // Cross-feature violation: feature A imports from feature B (not shared)
      if (
        sourceFeature &&
        importFeature &&
        sourceFeature !== importFeature &&
        !isSharedLayer(resolved)
      ) {
        violations.push({
          type: "cross-feature",
          file: path.relative(SRC_DIR, file),
          importPath: resolved,
          sourceFeature,
          importFeature,
          message: `❌ Cross-feature import: features/${sourceFeature} imports from features/${importFeature}. Use src/components/shared/ or src/lib/ instead.`,
        });
      }
    }
  }

  return { depMap, fileToFeature };
}

/**
 * Detect circular dependencies between feature folders.
 */
function detectCircularDependencies(fileToFeature) {
  // Build feature-level graph
  const featureGraph = new Map(); // feature -> Set of features it imports from

  for (const [file, sourceFeature] of fileToFeature) {
    const content = fs.readFileSync(file, "utf-8");
    const imports = extractImports(content);

    if (!featureGraph.has(sourceFeature)) {
      featureGraph.set(sourceFeature, new Set());
    }

    for (const rawImport of imports) {
      const resolved = resolveImportPath(rawImport, file);
      if (!resolved) continue;

      const importFeature = getImportFeatureName(resolved);
      if (
        importFeature &&
        importFeature !== sourceFeature &&
        !isSharedLayer(resolved)
      ) {
        featureGraph.get(sourceFeature).add(importFeature);
      }
    }
  }

  // DFS cycle detection
  const visited = new Set();
  const recursionStack = new Set();
  const cycles = [];

  function dfs(feature, path) {
    visited.add(feature);
    recursionStack.add(feature);

    const deps = featureGraph.get(feature) || new Set();
    for (const dep of deps) {
      if (!visited.has(dep)) {
        dfs(dep, [...path, dep]);
      } else if (recursionStack.has(dep)) {
        const cycleStart = path.indexOf(dep);
        cycles.push([...path.slice(cycleStart), dep]);
      }
    }

    recursionStack.delete(feature);
  }

  for (const feature of featureGraph.keys()) {
    if (!visited.has(feature)) {
      dfs(feature, [feature]);
    }
  }

  for (const cycle of cycles) {
    violations.push({
      type: "circular",
      message: `🔄 Circular dependency detected: ${cycle.join(" → ")}`,
    });
  }
}

/**
 * Scan new Pro migrations (55+) for always-allow policies.
 * Legacy migrations (01–54) used permissive policies that must not regress,
 * so the rule applies only to files numbered 55 and above (AGENTS.md §13.4).
 */
function scanProMigrations() {
  const migrationsDir = path.resolve(__dirname, "..", "supabase", "migrations");
  if (!fs.existsSync(migrationsDir)) return;

  for (const name of fs.readdirSync(migrationsDir)) {
    if (!name.endsWith(".sql")) continue;
    const number = parseInt(name, 10);
    if (Number.isNaN(number) || number < 55) continue;

    const content = fs.readFileSync(path.join(migrationsDir, name), "utf-8");
    if (/USING\s*\(\s*true\s*\)/i.test(content)) {
      violations.push({
        type: "permissive-rls",
        file: `supabase/migrations/${name}`,
        message: `❌ Permissive RLS in Pro migration (AGENTS.md §13.4): ${name} contains an always-allow policy (USING (true)). New Pro tables must be org-scoped.`,
      });
    }
  }
}

// ── Main ──

console.log("🔍 Checking architecture (Lego-Block model)...\n");
console.log(`   Features: ${FEATURE_FOLDERS.join(", ")}\n`);

const { fileToFeature } = buildDependencyMap();
detectCircularDependencies(fileToFeature);
scanProMigrations();

// ── Baseline (ratchet) ──
// Known legacy violations are recorded so they don't block CI; anything new fails.

if (updateBaseline) {
  const fingerprints = violations.map(fingerprint).sort();
  fs.writeFileSync(BASELINE_PATH, JSON.stringify(fingerprints, null, 2) + "\n");
  console.log(`📝 Baseline updated: ${fingerprints.length} known violation(s) written to scripts/arch-baseline.json\n`);
  process.exit(0);
}

const newViolations = violations.filter((v) => !knownViolations.has(fingerprint(v)));
const legacyCount = violations.length - newViolations.length;

if (legacyCount > 0) {
  console.log(`⚠️  ${legacyCount} known legacy violation(s) in baseline (not failing — see scripts/arch-baseline.json)\n`);
}

if (newViolations.length === 0) {
  console.log("✅ No NEW architecture violations found.\n");
  console.log("   All feature imports go through shared layers.");
  console.log("   No circular dependencies detected.");
  console.log("   No permissive RLS in Pro migrations 55+.");
  process.exit(0);
}

console.log(`❌ Found ${newViolations.length} NEW architecture violation(s):\n`);

for (const v of newViolations) {
  console.log(`  ${v.message}`);
  if (v.file) console.log(`     File: ${v.file}`);
  if (v.importPath) console.log(`     Import: ${v.importPath}`);
  console.log("");
}

console.log(
  "\nFix: Move shared logic to src/components/shared/ or src/lib/ and import from there."
);
process.exit(1);
