import { access, readFile } from "node:fs/promises";
import path from "node:path";
import type { ScanResult, Finding, Suggestion } from "./types.js";
const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;
export async function scanRepository(target: string): Promise<ScanResult> {
  const root = path.resolve(target), findings: Finding[] = [], suggestions: Suggestion[] = [];
  const readmePath = path.join(root, "README.md"), packagePath = path.join(root, "package.json");
  let readme = "";
  try { readme = await readFile(readmePath, "utf8"); } catch { findings.push({ code: "README_MISSING", severity: "error", message: "README.md was not found.", source: "README.md" }); }
  for (const match of readme.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
    const raw = match[1].trim(); if (/^(https?:|mailto:|#)/i.test(raw)) continue;
    try { await access(path.resolve(root, raw.split("#")[0])); } catch {
      findings.push({ code: "BROKEN_README_LINK", severity: "error", message: `README link does not resolve: ${raw}`, source: "README.md", line: lineOf(readme, match.index ?? 0) });
      suggestions.push({ findingCode: "BROKEN_README_LINK", file: "README.md", description: "Review the broken local link.", proposedChange: `Replace or remove ${raw}; no change was applied.` });
    }
  }
  try {
    const pkg = JSON.parse(await readFile(packagePath, "utf8")) as { scripts?: Record<string, string> };
    for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
      if (!command.trim() || /TODO|REPLACE_ME|does-not-exist/i.test(command)) {
        const code = command.trim() ? "SUSPICIOUS_SCRIPT" : "EMPTY_SCRIPT";
        findings.push({ code, severity: "warning", message: `Package script '${name}' needs review.`, source: "package.json" });
        suggestions.push({ findingCode: code, file: "package.json", description: "Review the package script.", proposedChange: `Verify scripts.${name}; no change was applied.` });
      }
    }
  } catch { findings.push({ code: "PACKAGE_JSON_INVALID_OR_MISSING", severity: "error", message: "package.json is missing or invalid JSON.", source: "package.json" }); }
  return { target: root, findings, suggestions };
}
