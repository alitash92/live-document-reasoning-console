#!/usr/bin/env node
/**
 * ReasonTrace — deterministic fixture demo
 *
 *   node scripts/demo.mjs
 *
 * Loads fixtures/reason-trace-run.json and COMPUTES every headline metric
 * from the data — nothing is hardcoded. Proves "numbers from code, not HTML."
 *
 * Zero external dependencies. Node 18+ (uses import, fs/promises, structuredClone).
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = JSON.parse(
  readFileSync(resolve(ROOT, "fixtures", "reason-trace-run.json"), "utf8")
);

// ── ANSI helpers ─────────────────────────────────────────────────────────────
const C = {
  reset:   "\x1b[0m",
  bold:    "\x1b[1m",
  dim:     "\x1b[90m",
  green:   "\x1b[32m",
  cyan:    "\x1b[36m",
  yellow:  "\x1b[33m",
  magenta: "\x1b[35m",
  red:     "\x1b[31m",
};
const line  = (ch = "─") => console.log(ch.repeat(72));
const say   = (s = "")   => console.log(s);
const pad   = (s, n)     => String(s).padEnd(n);
const rpad  = (s, n)     => String(s).padStart(n);
const fmtMs = (ms)       => `${(ms / 1000).toFixed(1)}s`;
const fmtUsd = (n)       => `$${n.toFixed(4)}`;

// ── DERIVE TOTALS FROM FIXTURE — this is the assertion ────────────────────────
const phases = fixture.phases;

const totalDurationMs  = phases.reduce((sum, p) => sum + p.durationMs, 0);
const totalTokensIn    = phases.reduce((sum, p) => sum + p.tokensIn,   0);
const totalTokensOut   = phases.reduce((sum, p) => sum + p.tokensOut,  0);
const totalTokens      = totalTokensIn + totalTokensOut;
const totalCostUsd     = phases.reduce((sum, p) => sum + p.costUsd,    0);
const finalConfidence  = fixture.document.finalConfidence;

const fieldCount       = fixture.document.extractedFields.length;
const repairedFields   = fixture.document.extractedFields.filter(f => f.phaseRepairedIn !== null);
const humanFlagged     = fixture.document.humanFlaggedFields;

// ── PRINT ─────────────────────────────────────────────────────────────────────
say();
say(`${C.bold}${C.magenta}REASONTRACE — Live Document Reasoning Console${C.reset}`);
say(`${C.dim}deterministic fixture run #001 · replay mode · no API keys · no GPU${C.reset}`);
line("═");

// Phase waterfall
say(`${C.bold}PHASE TRACE${C.reset}   ${C.dim}${fixture._meta.document}${C.reset}`);
say();
say(
  `  ${C.dim}${pad("phase", 28)} ${pad("engine/model", 30)} ${rpad("duration", 9)} ${rpad("tokens", 8)} ${rpad("cost", 10)} status${C.reset}`
);
line("─");

for (const p of phases) {
  const model   = p.model ? p.model.replace("claude-3-haiku-20240307", "haiku-3").replace("claude-3-5-sonnet-20241022", "sonnet-3.5") : p.engine;
  const tokens  = p.tokensIn + p.tokensOut;
  const costStr = p.costUsd > 0 ? fmtUsd(p.costUsd) : "—";
  const tokenStr= tokens > 0   ? String(tokens)       : "—";
  const status  = p.status === "ok" ? `${C.green}ok${C.reset}` : `${C.red}${p.status}${C.reset}`;

  say(
    `  ${pad(p.phase, 28)} ${pad(model, 30)} ${C.cyan}${rpad(fmtMs(p.durationMs), 9)}${C.reset}` +
    ` ${rpad(tokenStr, 8)} ${rpad(costStr, 10)} ${status}`
  );
}

line("─");
say(
  `  ${C.bold}${pad("TOTAL", 28)} ${pad("", 30)} ${C.cyan}${rpad(fmtMs(totalDurationMs), 9)}${C.reset}` +
  ` ${rpad(totalTokens, 8)} ${rpad(fmtUsd(totalCostUsd), 10)}${C.reset}`
);

// Extracted fields
say();
line("═");
say(`${C.bold}EXTRACTED FIELDS${C.reset}   ${C.dim}${fixture._meta.documentType} · ${fieldCount} fields${C.reset}`);
say();
say(`  ${C.dim}${pad("field", 28)} ${rpad("conf", 6)}  engine${C.reset}`);
line("─");

for (const f of fixture.document.extractedFields) {
  const confColor = f.confidence >= 0.90 ? C.green : f.confidence >= 0.80 ? C.yellow : C.red;
  const repairTag = f.phaseRepairedIn ? ` ${C.yellow}[repaired]${C.reset}` : "";
  const humanTag  = f.humanReviewRequired ? ` ${C.red}[→ human]${C.reset}` : "";
  const engineShort = f.engine.replace("claude-3-5-sonnet-20241022", "sonnet-3.5").replace("PaddleOCR + Textract (merged, full agreement)", "paddle+textract");

  say(
    `  ${pad(f.field, 28)} ${confColor}${rpad(f.confidence.toFixed(2), 6)}${C.reset}  ` +
    `${C.dim}${engineShort}${C.reset}${repairTag}${humanTag}`
  );
}

// Summary
say();
line("═");
say(`${C.bold}RUN SUMMARY${C.reset}`);
say();
say(`  end-to-end duration  ${C.cyan}${C.bold}${fmtMs(totalDurationMs)}${C.reset}  ${C.dim}(Σ durationMs across ${phases.length} phases)${C.reset}`);
say(`  total tokens         ${C.cyan}${C.bold}${totalTokens.toLocaleString()}${C.reset}  ${C.dim}(${totalTokensIn.toLocaleString()} in + ${totalTokensOut.toLocaleString()} out)${C.reset}`);
say(`  total cost           ${C.cyan}${C.bold}${fmtUsd(totalCostUsd)}${C.reset}  ${C.dim}(Σ costUsd across LLM phases)${C.reset}`);
say(`  final confidence     ${C.cyan}${C.bold}${finalConfidence.toFixed(2)}${C.reset}  ${C.dim}(judge score post-repair)${C.reset}`);
say();
say(`  fields extracted     ${fieldCount}`);
say(`  fields repaired      ${repairedFields.length}  ${C.dim}(${repairedFields.map(f => f.field).join(", ")})${C.reset}`);
say(`  human-review flags   ${humanFlagged.length}  ${C.dim}(${humanFlagged.join(", ")})${C.reset}`);
say(`  routing decision     ${C.green}${fixture.document.routingDecision}${C.reset} → ${fixture.document.routingQueue}`);
say();

// Assertion block — the contract this script proves
line("─");
say(`${C.dim}Assertions (computed vs canonical)${C.reset}`);

const assert = (label, got, want, fmt = String) => {
  const pass = Math.abs(got - want) < 0.0001;
  const icon = pass ? `${C.green}✓${C.reset}` : `${C.red}✗${C.reset}`;
  say(`  ${icon}  ${pad(label, 26)} got ${C.bold}${fmt(got)}${C.reset}  want ${fmt(want)}`);
  if (!pass) process.exitCode = 1;
};

assert("end-to-end (s)",     totalDurationMs / 1000, 9.6,   v => v.toFixed(1) + "s");
assert("total tokens",        totalTokens,            14210, v => v.toLocaleString());
assert("total cost (usd)",    totalCostUsd,           0.037930, v => "$" + v.toFixed(6));
assert("final confidence",    finalConfidence,        0.96,  v => v.toFixed(2));

line();
say(`${C.dim}deterministic fixture run #001 · reason-trace-run.json${C.reset}`);
say();
