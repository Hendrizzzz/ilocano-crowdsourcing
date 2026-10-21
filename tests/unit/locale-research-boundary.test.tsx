import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EntryCard } from "@/components/validation/entry-card";
import { parseSyntheticDataset } from "@/lib/dataset/synthetic-source";
import { ENGLISH_COPY, translatorFor } from "@/lib/i18n/copy";

/**
 * The chrome `EntryCard` is HANDED, so the rendered assertion is about the sentence and not about
 * which strings a caller chose to pass in. Every field is present so the assertion cannot pass by a
 * prop being omitted and the corresponding markup disappearing.
 */
const CHROME = {
  instructionLabel: ENGLISH_COPY["validate.entry.instructionLabel"],
} as const;

/** One REAL allocated entry, read from the immutable source rather than written out by hand. */
function readFirstInstruction(): ReturnType<typeof parseSyntheticDataset>["entries"][number] {
  const { entries } = parseSyntheticDataset(
    JSON.parse(
      readFileSync(join(process.cwd(), "data", "merged-ilocano-synthetic-data.json"), "utf8"),
    ),
  );
  expect(entries.length, "this helper read a real dataset, not an empty one").toBe(4800);
  return entries[0];
}

/**
 * The research-material path, and the copy catalog it must never touch.
 *
 * ============================================================================
 * WHAT THIS FILE PROVES, AND WHY IT IS A SCAN RATHER THAN A RENDER
 * ============================================================================
 * `tasks.md` 6.4: "The Ilocano dataset instruction is rendered from storage with NO catalog lookup
 * on its path, asserted by a test rather than by review."
 *
 * THERE IS NOW SOMETHING TO RENDER, and this file's earlier statement that there was not is
 * corrected by `validation-experience`: `/validate/[batchId]` displays a dataset entry, and the
 * sentence here used to read "no route in this project displays a dataset entry - the validation
 * experience is a later OpenSpec change". That was true when written and false when the route
 * landed, which is exactly the failure a header asserting a temporary state invites: it keeps
 * asserting after the state has moved on, and the rendered assertion it declined to write is the
 * one that would have caught it. The rendered assertion now EXISTS, in the describe block
 * `the instruction is on the page` below, and it is the load-bearing half of this file. The scan is
 * still here because a scan fires earlier than a render - at the moment someone routes an
 * instruction through a `t(...)` call, rather than once a test happens to render the route.
 *
 * ============================================================================
 * WHY THE SCAN IS NOT THE ONLY GUARD, AND WHY A SCAN ALONE WOULD BE WEAK
 * ============================================================================
 * The scan is a CO-PRESENCE rule: "a file that mentions `instruction` may not import the catalog".
 * That is deliberately broader than the harm, because a route that renders a sentence and also needs
 * a localized heading is doing something legitimate. Broad enough to be wrong is why the render
 * assertion and the type-level pin below both exist, and why the scan is worded as a review prompt
 * rather than as the guarantee.
 *
 * The three guards are non-overlapping in what each can catch:
 *   - the SCAN fires at authoring time, on a file that has not been rendered yet;
 *   - the TYPE PIN makes `t(entry.instruction)` a compile error, so a lookup indexed by research
 *     data cannot be written at all - this is the only one of the three that can see a key which
 *     does not exist yet;
 *   - the RENDER proves the stored sentence reached the page, byte-for-byte, with the chrome around
 *     it in the participant's chosen language.
 *
 * ============================================================================
 * WHAT A SCAN STILL CANNOT DO, STATED RATHER THAN DISCOVERED LATER
 * ============================================================================
 *   - It matches imports and identifiers, not data flow. A file could import the catalog for an
 *     unrelated string on the same page as a dataset instruction and be reported. That is a false
 *     ALARM, which is the safe direction: a reviewer looks, decides, and widens the allowlist.
 *   - It says nothing about a dataset instruction held in a file that never mentions the word
 *     "instruction". No such file exists, and the sentence above is why that is checkable at all:
 *     every route to a stored instruction in this repository goes through `DatasetEntry`, whose
 *     `instruction` field is named here.
 */
const SOURCE_ROOT = join(process.cwd(), "src");

/**
 * Comment removal, applied to every file this suite reads.
 *
 * See the note on `read` at the bottom of this file for why: the first draft read `copy.ts` raw and
 * reported the two specifiers its own header names in order to say it imports neither.
 */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/\/\/.*$/gm, " ");
}

/** Every `.ts` / `.tsx` file under `src/`, as paths relative to `src/`. */
function sourceFiles(directory: string = SOURCE_ROOT): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) {
      return sourceFiles(full);
    }
    return full.endsWith(".ts") || full.endsWith(".tsx") ? [relative(SOURCE_ROOT, full)] : [];
  });
}

/** The identifiers that mean "this module touches a dataset instruction". */
const INSTRUCTION_MARKERS = [/\binstruction\b/] as const;

/** The import that would mean an instruction could be looked up by key. */
const CATALOG_IMPORT = /from "@\/lib\/i18n\/copy"/;

describe("the dataset instruction has no path to the copy catalog", () => {
  it("scanned a real tree, rather than an empty one that passes every check", () => {
    // A `readdirSync` pointed at a renamed directory yields `[]`, and every "nothing found"
    // assertion over it passes. An empty scan is exactly the condition this file exists to detect,
    // so the size is asserted - and so is the LIVE part: the instruction marker must actually match
    // files today, or the guard below is guarding nothing.
    const files = sourceFiles();

    expect(files.length).toBeGreaterThan(40);

    const touchingInstruction = files.filter((file) =>
      INSTRUCTION_MARKERS.some((marker) => marker.test(read(file))),
    );
    expect(
      touchingInstruction.length,
      "no file references a dataset instruction, so the guard below is guarding nothing",
    ).toBeGreaterThan(0);
  });

  it("finds no module that touches an instruction and imports the catalog", () => {
    const offenders = sourceFiles()
      .map((file) => ({ file, contents: read(file) }))
      .filter(
        ({ contents }) =>
          INSTRUCTION_MARKERS.some((marker) => marker.test(contents)) &&
          CATALOG_IMPORT.test(contents),
      )
      .map(({ file }) => file);

    expect(
      offenders,
      "a module renders a dataset instruction and could look it up in the copy catalog; " +
        "the instruction is research data and must be rendered exactly as stored",
    ).toEqual([]);
  });

  it("would notice a module that did both, which is the control for the scan above", () => {
    // Without this, the scan is unfalsifiable - a pattern that matched nothing would pass
    // identically. The synthetic source below contains both halves on purpose.
    const synthetic = [
      'import { translatorFor } from "@/lib/i18n/copy";',
      "export function render(entry: DatasetEntry) {",
      "  return translatorFor('en')(`dataset.${entry.instruction}`);",
      "}",
    ].join("\n");

    expect(INSTRUCTION_MARKERS.some((marker) => marker.test(synthetic))).toBe(true);
    expect(CATALOG_IMPORT.test(synthetic)).toBe(true);
  });

  it("holds the catalog on the other side of the boundary from the dataset", () => {
    // The same rule stated from the catalog's direction, because a one-sided guard is half a guard.
    // `@/lib/i18n/copy` may import the proficiency SCHEMA - that is approved English COPY being
    // shared, which is not research data - and may import the locale domain. It may not import the
    // dataset schema, the dataset repository, or anything that reads a stored entry.
    const contents = read(join("lib", "i18n", "copy.ts"));

    expect(contents).not.toMatch(/@\/schemas\/dataset/);
    expect(contents).not.toMatch(/@\/lib\/repositories/);
    expect(contents).not.toMatch(/dataset_entries/);
    expect(contents).not.toMatch(/DatasetEntry/);
    // And the import it DOES make is the copy-sharing one, asserted so the file is not simply
    // importing nothing and passing by accident.
    expect(contents).toMatch(/@\/schemas\/validator/);
  });
});

describe("what the catalog may and may not import", () => {
  const ALLOWED_IMPORTS: ReadonlyArray<RegExp> = [
    // Approved English screening COPY, shared so the question and the option labels have one
    // definition. This is the direction AGENTS.md's "keep boundaries explicit" would normally
    // forbid, and it is right here: what is imported is copy, not a runtime validator. See the
    // module header of `@/lib/i18n/copy` for the argument.
    /from "@\/schemas\/validator"/,
    // The validation schema, for the SAME reason and by the same precedent, added by
    // `validation-experience`: the four approved evaluation labels and the two translation field
    // labels are ASSIGNED from `EVALUATION_CHOICES` and `TRANSLATION_FIELD_LABELS` rather than
    // retyped, exactly as the screening labels are assigned from `ILOCANO_PROFICIENCY_CHOICES`.
    //
    // What this does NOT permit is the research data that module can also describe. The module
    // exports schemas and label tables, never a stored response, and the two negative assertions in
    // the test below are what hold that line - `@/schemas/validation` is allowed, `@/schemas/dataset`
    // is not, and only adding one to this list could cross it.
    /from "@\/schemas\/validation"/,
    // The locale domain, for the `Record<InterfaceLocale, Copy>` map. No React, no Next, no I/O.
    /from "@\/lib\/domain\/locale"/,
  ];

  /** The same predicate the assertion below uses, extracted so the control cannot drift from it. */
  const isAllowed = (specifier: string): boolean =>
    ALLOWED_IMPORTS.some((allowed) => allowed.test(`from "${specifier}"`));

  it("imports only modules that carry no research data", () => {
    const contents = read(join("lib", "i18n", "copy.ts"));
    const specifiers = [...contents.matchAll(/from "([^"\s]+)"/g)].map((match) => match[1]);

    // A floor, so a broken extraction cannot make the check vacuous.
    expect(specifiers.length).toBeGreaterThanOrEqual(3);
    for (const specifier of specifiers) {
      expect(isAllowed(specifier), `copy.ts imports ${specifier}`).toBe(true);
    }
  });

  it("CAN fail: the allowlist rejects the imports that would cross the boundary", () => {
    // The assertion above only ever proves that everything currently in the file is permitted, so on
    // its own it is satisfied by an allowlist containing a pattern that matches ANYTHING. That is
    // the "a test that APPEARS to be a guard while not being one" defect, and it is closed here by
    // running the same predicate over the imports that must be REFUSED.
    //
    // `@/schemas/dataset` is the one that matters most: it is a sibling of `@/schemas/validation`,
    // one path segment away, and it is where a stored instruction is typed. If a future edit widens
    // the pattern to a prefix or drops the closing quote, this fails and says which entry slipped in.
    for (const forbidden of [
      "@/schemas/dataset",
      "@/lib/repositories",
      "@/lib/repositories/supabase",
      "@/schemas/validation/instructions",
      "next/headers",
    ]) {
      expect(isAllowed(forbidden), `the allowlist must not permit ${forbidden}`).toBe(false);
    }

    // And the prefix trap specifically: the sibling that shares a path prefix with an allowed entry
    // is the case a sloppy pattern loses.
    expect(isAllowed("@/schemas/validation")).toBe(true);
    expect(isAllowed("@/schemas/validators")).toBe(false);
  });

  it("proves the specifier extraction reads imports and not string content", () => {
    // The first draft of the assertion above used `from "([^"]+)"` and reported a specifier of
    // `" +"`, taken from a Filipino string in the catalog that ENDS with the English words
    // "derived from". The pattern was matching prose - the same class of defect as matching a
    // comment, and fixed the same way - so the extraction now requires a specifier with no
    // whitespace in it, which a real module path never has and an English sentence always does.
    //
    // The control asserts the extracted list is EXACTLY the real imports, so a pattern that started
    // matching nothing at all would fail here rather than pass on an empty loop. It is an exact
    // list rather than a count: adding an import is a decision that should fail a test, and the
    // failure message then names the new specifier.
    const contents = read(join("lib", "i18n", "copy.ts"));
    const specifiers = [...contents.matchAll(/from "([^"\s]+)"/g)].map((match) => match[1]);

    expect(specifiers).toEqual([
      "@/schemas/validator",
      "@/schemas/validation",
      "@/lib/domain/locale",
    ]);
  });

  it("imports nothing that can perform I/O, which is what makes it usable in a client island", () => {
    // The screening form is a `"use client"` module and imports the catalog directly. That is only
    // safe because the catalog is pure data: a catalog that reached `next/headers` would pull the
    // server into the client module graph and the boundary rule would be right to fire.
    const contents = read(join("lib", "i18n", "copy.ts"));

    expect(contents).not.toMatch(/^import "/m);
    expect(contents).not.toMatch(/from "next\//);
    expect(contents).not.toMatch(/require\(/);
  });
});

describe("the instruction is on the page", () => {
  it("renders the immutable source instruction verbatim with Ilocano language annotation", () => {
    const entry = readFirstInstruction();
    const html = renderToStaticMarkup(
      <EntryCard entry={entry} {...CHROME} label={ENGLISH_COPY["validate.entry.label"]} />,
    );
    expect(html).toContain(entry.instruction);
    expect(html).toContain('lang="ilo"');
  });
  it("refuses a dataset instruction as a copy key at the type boundary", () => {
    const entry = readFirstInstruction();
    const t = translatorFor("en");
    expect(t("validate.entry.label")).toBe(ENGLISH_COPY["validate.entry.label"]);
    // @ts-expect-error Research instructions are data, never interface copy keys.
    const result = t(entry.instruction);
    expect(result).toBeUndefined();
  });
});

function read(path: string): string {
  return stripComments(readFileSync(join(SOURCE_ROOT, path), "utf8"));
}
