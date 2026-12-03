import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { THEMES, validateRoot, ValidationError, type Root } from "../src/schema.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const dataPath = resolve(repoRoot, "data/prayers.json");
const load = (): any => JSON.parse(readFileSync(dataPath, "utf8"));

const req = (over: Record<string, unknown> = {}) => ({
  id: "bro-test",
  status: "active",
  visibility: "public",
  source: "manual",
  created_at: "2026-11-19T00:00:00.000Z",
  te_status: "human",
  name: { en: "Bro Test", te: "సహోదరుడు టెస్ట్" },
  ...over,
});
const listSlide = (requests: unknown[], over: Record<string, unknown> = {}) => ({
  id: "brothers",
  num: 6,
  title: { en: "Brothers", te: "సహోదరులు" },
  theme: "s-blue",
  glow: "#5f8cff",
  layout: "list",
  timer_seconds: 300,
  requests,
  ...over,
});
const root = (slides: unknown[]) => ({ version: 1, updated_at: "2026-11-19T00:00:00.000Z", slides });
const expectInvalid = (data: unknown, pattern: RegExp) => {
  expect(() => validateRoot(data)).toThrow(ValidationError);
  expect(() => validateRoot(data)).toThrow(pattern);
};

describe("data/prayers.json", () => {
  it("validates against the schema", () => {
    const data: Root = validateRoot(load());
    expect(data.version).toBe(1);
    expect(data.slides.length).toBeGreaterThan(0);
  });

  it("has the same slides, in the same order, as the sections of main:index.html", () => {
    const html = execFileSync("git", ["-C", repoRoot, "show", "main:index.html"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const mainOrder = [...html.matchAll(/<section class="slide [^"]*" id="(hdr-\d+)"/g)].map((m) => m[1]);
    expect(mainOrder.length).toBeGreaterThan(0);
    expect(load().slides.map((s: any) => `hdr-${s.num}`)).toEqual(mainOrder);
  });

  it("stores Telugu as literal characters, 2-space indent, trailing newline", () => {
    const raw = readFileSync(dataPath, "utf8");
    expect(raw).not.toMatch(/\\u0c[0-9a-f]{2}/i);
    expect(raw).toContain("ప్రార్థన");
    expect(raw.endsWith("}\n")).toBe(true);
    expect(raw.startsWith('{\n  "version": 1')).toBe(true);
  });

  it("round-trips through validateRoot unchanged", () => {
    const data = load();
    expect(validateRoot(data)).toEqual(data);
  });
});

describe("schema rejects invalid data", () => {
  it("accepts a minimal valid document", () => {
    expect(() => validateRoot(root([listSlide([req()])]))).not.toThrow();
  });

  it("rejects empty te when te_status is human", () => {
    expectInvalid(root([listSlide([req({ name: { en: "Bro Test", te: "" } })])]), /te must not be empty/);
  });

  it("allows empty te when te_status is needs_review", () => {
    expect(() => validateRoot(root([listSlide([req({ te_status: "needs_review", name: { en: "Bro Test", te: "" } })])]))).not.toThrow();
  });

  it("rejects missing te key", () => {
    expectInvalid(root([listSlide([req({ name: { en: "Bro Test" } })])]), /te/);
  });

  it("rejects both text and name", () => {
    expectInvalid(root([listSlide([req({ text: { en: "Pray", te: "ప్రార్థించండి" } })])]), /exactly one of `text` or `name`/);
  });

  it("rejects neither text nor name", () => {
    const r = req();
    delete (r as any).name;
    expectInvalid(root([listSlide([r])]), /exactly one of `text` or `name`/);
  });

  it("rejects duplicate request ids across slides", () => {
    const s2 = listSlide([req()], { id: "sisters", num: 5 });
    expectInvalid(root([listSlide([req()]), s2]), /duplicate request id "bro-test"/);
  });

  it("rejects duplicate slide ids and nums", () => {
    expectInvalid(root([listSlide([]), listSlide([], { num: 7 })]), /duplicate slide id "brothers"/);
    expectInvalid(root([listSlide([]), listSlide([], { id: "other" })]), /duplicate slide num 6/);
  });

  it("rejects the removed three-col layout and request `children`", () => {
    expectInvalid(root([listSlide([req()], { layout: "three-col" })]), /layout/);
    expectInvalid(root([listSlide([req({ children: [{ en: "Eric", te: "ఎరిక్" }] })])]), /children/);
    expectInvalid(
      root([listSlide([req()], { columns: { parents: { en: "P", te: "ప" }, children: { en: "C", te: "పి" }, prayer: { en: "Q", te: "ప్ర" } } })]),
      /columns/,
    );
  });

  it("every theme is a CSS class defined in index.html", () => {
    const html = readFileSync(resolve(repoRoot, "index.html"), "utf8");
    for (const t of THEMES) expect(html, t).toContain(`.${t}{`);
  });

  it("rejects a bad status", () => {
    expectInvalid(root([listSlide([req({ status: "deleted" })])]), /status/);
  });

  it("rejects unknown fields and bad ids", () => {
    expectInvalid(root([listSlide([req({ colour: "red" })])]), /colour/);
    expectInvalid(root([listSlide([req({ id: "Bad Id" })])]), /slug/);
  });
});
