import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = ["app", "components", "lib", "api"].flatMap((d) => sourceFiles(join(ROOT, d)));

describe("Cardano wording", () => {
  it("uses batch terminology, never checkpoints", () => {
    const offenders = files.filter((f) => /checkpoint/i.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(ROOT, f))).toEqual([]);
  });

  it("has no trace of the removed proof endpoint or receipt UI", () => {
    const offenders = files.filter((f) => /getBalanceProof|\/proof\b|merkle|download receipt/i.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(ROOT, f))).toEqual([]);
  });
});
