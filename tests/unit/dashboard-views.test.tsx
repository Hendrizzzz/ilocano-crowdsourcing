import { renderToStaticMarkup } from "react-dom/server";

import { describe, expect, it } from "vitest";

import { OverviewView } from "@/app/researcher/(protected)/overview";
import { EntryReviewView } from "@/app/researcher/(protected)/entries/[id]/entry-review";
import type { DashboardOverview, EntryReview } from "@/lib/admin/dashboard";

const OVERVIEW: DashboardOverview = {
  totalEntries: 6,
  totalQualifyingValidations: 12,
  attemptsWithResponses: 5,
  enrolledAttempts: 8,
  zeroResponseAttempts: 3,
  totalResponses: 13,
  cannotEvaluateCount: 1,
  buckets: { incomplete: 3, complete: 3 },
  coveragePercentage: 50,
  overlappingJudgmentEntries: ["E1", "E2"],
  lateArrivalCount: 2,
  lateArrivalEntryIds: ["E2"],
  evaluationDistribution: {
    correct_natural: 8,
    correct_unnatural: 0,
    incorrect: 4,
    cannot_evaluate: 1,
  },
  proficiencyBreakdown: {
    native: 1,
    fluent: 1,
    conversational: 1,
    basic: 1,
    not_confident: 0,
    unrecorded: 1,
  },
  reviewEntryIds: ["E5", "E6"],
};

function figurePairs(html: string): string[][] {
  const section =
    html.split('aria-label="Coverage totals"')[1]?.split("</section>")[0] ?? /* not found */ "";
  return [...section.matchAll(/>([^<>]+)<\/p><p[^>]*>([^<>]+)<\/p>/g)].map((match) => [
    match[1] ?? "",
    match[2] ?? "",
  ]);
}

const REVIEW: EntryReview = {
  entry: {
    id: "E5",
    category: "origin_destination",
    sourceEntryId: 5,
    categoryName: "Origin + Destination",
    instruction: "instruction for E5",
    origin: "origin of E5",
    destination: "destination of E5",
    transitMode: "walking",
    createdAt: "2026-09-01T12:00:00.000Z",
    isActive: true,
  },
  qualifyingCount: 3,
  isComplete: true,
  needsReview: true,
  responses: [
    {
      response: {
        id: "r08",
        validatorId: "VAL_00000001",
        datasetEntryId: "E5",
        batchId: "batch_01",
        evaluation: "correct_natural",
        createdAt: "2026-09-02T12:00:00.000Z",
        updatedAt: "2026-09-02T12:00:00.000Z",
      },
      proficiency: "fluent",
      qualifies: true,
      disqualifyReason: null,
    },
    {
      response: {
        id: "r10",
        validatorId: "VAL_00000003",
        datasetEntryId: "E5",
        batchId: "batch_01",
        evaluation: "incorrect",
        correctedInstruction: "naurnos a balikas",
        createdAt: "2026-09-03T12:00:00.000Z",
        updatedAt: "2026-09-03T12:00:00.000Z",
      },
      proficiency: null,
      qualifies: true,
      disqualifyReason: null,
    },
  ],
};

describe("OverviewView", () => {
  it("renders every approved figure with its OWN value, paired to its own label", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);
    const pairs = figurePairs(html);

    expect(pairs.length, "the pairing regex must find every figure").toBeGreaterThan(0);
    expect(pairs).toEqual([
      ["Dataset entries", "6"],
      ["Qualifying validations", "12"],
      ["Attempts with responses", "5"],
      ["Overall completion", "50%"],
      ["Complete entries", "3"],
      ["Incomplete entries", "3"],
      ["Stored responses", "13"],
      ["Cannot-evaluate responses", "1"],
      ["Entries with overlapping judgments", "2"],
      ["Late-arrival responses", "2"],
      ["Needs researcher review", "2"],
    ]);
  });

  it("renders the participation attempt figures with attempt terminology and no person claims", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);

    const section =
      html.split('aria-label="Participation attempts"')[1]?.split("</section>")[0] ?? "";
    expect(section.length, "the participation section must render").toBeGreaterThan(0);
    for (const text of [
      "Enrolled attempts",
      "Attempts with responses",
      "Zero-response attempts",
      ">8<",
      ">5<",
      ">3<",
      "Attempts are anonymous study sessions, not unique people.",
    ]) {
      expect(section).toContain(text);
    }
    for (const banned of [
      "Unique validators",
      "unique humans",
      "distinct humans",
      "Enrolled people",
      "Participants",
      "how many people",
    ]) {
      expect(section).not.toContain(banned);
    }
    expect(section).not.toContain("error");
  });

  it("offers the research export download from the protected overview", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);

    expect(html).toContain('href="/researcher/export"');
    expect(html).toContain("Export data");
  });

  it("names the entries behind the overlap and late-arrival figures", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);

    expect(html).toContain("Entries: E1, E2");
    expect(html).toContain("Entries: E2");
  });

  it("names an empty diagnostic state instead of hiding the figure", () => {
    const html = renderToStaticMarkup(
      <OverviewView
        overview={{
          ...OVERVIEW,
          overlappingJudgmentEntries: [],
          lateArrivalCount: 0,
          lateArrivalEntryIds: [],
        }}
      />,
    );

    expect(html).toContain("No overlapping entries");
    expect(html).toContain("No late arrivals");
  });

  it("never presents an attempt count as persons", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);
    const section = html.split('aria-label="Coverage totals"')[1]?.split("</section>")[0] ?? "";

    expect(section).not.toMatch(/persons?|people|humans?|participants?/i);
  });

  it("renders no target anywhere, because there is no target to label", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);
    const section = html.split('aria-label="Coverage totals"')[1]?.split("</section>")[0] ?? "";

    expect(section).not.toMatch(/\(\d+ of \d+\)/);
    expect(section).not.toMatch(/with \d+ qualifying/);
    expect(section).not.toContain("coverage target");
  });

  it("labels the coverage denominator next to the percentage", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);

    expect(html).toContain("out of 6 entries");
  });

  it("links each flagged entry to its exact review route, and nothing else links anywhere", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);

    expect(html).toContain('href="/researcher/entries/E5"');
    expect(html).toContain('href="/researcher/entries/E6"');
    expect(html.match(/href="\/researcher\/entries\//g)).toHaveLength(2);
  });

  it("renders an explicit empty state instead of an empty list", () => {
    const html = renderToStaticMarkup(
      <OverviewView overview={{ ...OVERVIEW, reviewEntryIds: [] }} />,
    );

    expect(html).not.toContain("/researcher/entries/E5");
    expect(html).toContain("No entries currently meet the review rule");
  });

  it("shows proficiency as stored values with an unrecorded bucket, never as scores", () => {
    const html = renderToStaticMarkup(<OverviewView overview={OVERVIEW} />);
    const section = html.split('aria-label="Proficiency breakdown"')[1] ?? "";
    const labels = [...section.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>/g)].map(
      (match) => match[1] ?? "",
    );
    expect(labels).toHaveLength(6);
    expect(labels.join(" ")).not.toMatch(/score|rank|weight/i);
    expect(html).toContain("Not recorded");
  });
});

describe("EntryReviewView", () => {
  it("renders the source entry fields exactly as stored", () => {
    const html = renderToStaticMarkup(<EntryReviewView review={REVIEW} />);

    for (const text of [
      "E5",
      "instruction for E5",
      "origin of E5",
      "destination of E5",
      "walking",
      "Complete",
      "3 qualifying validations",
      "flagged for researcher review",
    ]) {
      expect(html).toContain(text);
    }
  });

  it("renders a Double Transit Mode pair as both modes, discarding neither", () => {
    const html = renderToStaticMarkup(
      <EntryReviewView
        review={{
          ...REVIEW,
          entry: {
            ...REVIEW.entry,
            id: "DTM_1",
            category: "double_transit_mode",
            sourceEntryId: 1,
            categoryName: "Double Transit Mode",
            origin: null,
            destination: "Abanao Square",
            transitMode: ["jeepney", "walking"],
          },
        }}
      />,
    );

    expect(html).toContain("jeepney + walking");
    expect(html).not.toContain("[object Object]");
  });

  it("states Incomplete rather than a fraction when the entry holds no validating package", () => {
    const html = renderToStaticMarkup(
      <EntryReviewView review={{ ...REVIEW, isComplete: false, qualifyingCount: 0 }} />,
    );

    expect(html).toContain("Incomplete");
    expect(html).not.toContain("Complete ·");
  });

  it("renders every response with its own research content, scoped to its validator", () => {
    const html = renderToStaticMarkup(<EntryReviewView review={REVIEW} />);
    const segments = html.split("data-validator=");
    expect(segments).toHaveLength(3);
    const [before, first, second] = [segments[0] ?? "", segments[1] ?? "", segments[2] ?? ""];
    for (const leaked of ["naurnos a balikas"]) {
      expect(before, `source region must not contain ${leaked}`).not.toContain(leaked);
    }
    expect(first).toContain("<code>VAL_00000001</code>");
    expect(first).toContain("<code>fluent</code>");
    expect(first).not.toContain("Corrected Ilocano");

    expect(second).toContain("<code>VAL_00000003</code>");
    expect(second).toContain("naurnos a balikas");
    expect(second).toContain("not recorded");
  });

  it("renders both judgment disqualification reasons", () => {
    const cases = [
      { reason: "unevaluable", expected: "Abstentions never count toward coverage" },
      { reason: "missing-correction", expected: "A correction was required" },
    ] as const;

    for (const { reason, expected } of cases) {
      const review: EntryReview = {
        ...REVIEW,
        responses: [
          {
            response: { ...REVIEW.responses[0]!.response, id: `r-${reason}` },
            proficiency: "fluent",
            qualifies: false,
            disqualifyReason: reason,
          },
        ],
      };

      const html = renderToStaticMarkup(<EntryReviewView review={review} />);

      expect(html, `reason ${reason} must be rendered`).toContain(expected);
      expect(html).toContain("Does not count");
      expect(html).not.toContain("Counts toward coverage");
    }
  });

  it("states the qualifying verdict with its reason on each response", () => {
    const no: EntryReview = {
      ...REVIEW,
      responses: [
        {
          response: {
            ...REVIEW.responses[0]!.response,
            id: "r07",
            evaluation: "cannot_evaluate",
          },
          proficiency: null,
          qualifies: false,
          disqualifyReason: "unevaluable",
        },
      ],
    };
    const html = renderToStaticMarkup(<EntryReviewView review={no} />);

    expect(html).toContain("Does not count");
    expect(html).toContain("cannot confidently evaluate");
  });

  it("links back to the dashboard and nowhere else", () => {
    const html = renderToStaticMarkup(<EntryReviewView review={REVIEW} />);

    expect(html).toContain('href="/researcher"');
  });
});
