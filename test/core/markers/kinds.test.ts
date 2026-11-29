// Acceptance tests for HL-209 items 1 to 7 and 9: the marker kinds and the
// fields each one carries. The cases come from issue #31, and from
// .hydraloop/specs/HL-209/spec.md and design.md ("The kinds", "The fields",
// "The table").
//
// The expected kinds and fields are written out here from the issue text.
// They are never read from the code. Item 8 (the types) is in kinds-types.test.ts.
import { describe, expect, it } from "vitest";
import * as core from "../../../src/core/index.js";
import {
  COMMON_MARKER_FIELDS,
  MARKER_KINDS,
  MARKER_TABLE,
  isMarkerKind,
  markerFields,
} from "../../../src/core/markers/kinds.js";
import type { MarkerField, MarkerKind, MarkerKindInfo } from "../../../src/core/markers/kinds.js";

/** The 14 kinds of the issue, in the design's fixed order (LOOP.md section 0). */
const KINDS = [
  "claim",
  "investigated",
  "design-approved",
  "spec-approved",
  "plan-approved",
  "tests-approved",
  "built",
  "proved",
  "review",
  "fixed",
  "needs-ask",
  "parked",
  "landed",
  "verify-failed",
] as const;

/** The kinds with no own fields: everything but review, fixed, needs-ask, parked and landed. */
const NO_OWN_FIELDS = [
  "claim",
  "investigated",
  "design-approved",
  "spec-approved",
  "plan-approved",
  "tests-approved",
  "built",
  "proved",
  "verify-failed",
] as const;

/** A field as the test compares it: no `what` text, and `values` only when the field has it. */
interface FieldShape {
  name: string;
  type: string;
  required: boolean;
  requiredOnRead: boolean;
  values?: string[];
}

const RUN: FieldShape = { name: "run", type: "run", required: true, requiredOnRead: true };
const AT: FieldShape = { name: "at", type: "time", required: true, requiredOnRead: false };

/** The own fields of each kind, from the issue and design.md "The fields", in order. */
const OWN_FIELDS: Record<(typeof KINDS)[number], FieldShape[]> = {
  claim: [],
  investigated: [],
  "design-approved": [],
  "spec-approved": [],
  "plan-approved": [],
  "tests-approved": [],
  built: [],
  proved: [],
  review: [
    { name: "round", type: "count", required: true, requiredOnRead: false },
    {
      name: "stage",
      type: "choice",
      required: false,
      requiredOnRead: false,
      values: ["design", "spec", "plan", "tests"],
    },
  ],
  fixed: [{ name: "round", type: "count", required: true, requiredOnRead: false }],
  "needs-ask": [
    { name: "who", type: "choice", required: true, requiredOnRead: false, values: ["owner", "approver"] },
    { name: "for", type: "choice", required: false, requiredOnRead: false, values: ["question", "merge"] },
  ],
  parked: [{ name: "approver", type: "login", required: true, requiredOnRead: false }],
  landed: [
    { name: "pr", type: "count", required: true, requiredOnRead: false },
    { name: "decisions", type: "decisions", required: false, requiredOnRead: false },
  ],
  "verify-failed": [],
};

const FIELD_TYPES = ["run", "time", "count", "choice", "login", "decisions"];
const FIELD_KEYS = ["name", "required", "requiredOnRead", "type", "values", "what"];

/** A field without its `what` text, with a plain copy of `values` when it has the key. */
function shape(field: MarkerField): FieldShape {
  const out: FieldShape = {
    name: field.name,
    type: field.type,
    required: field.required,
    requiredOnRead: field.requiredOnRead,
  };
  if ("values" in field) {
    out.values = field.values === undefined ? undefined : [...field.values];
  }
  return out;
}

/** True for a string with text that is all on one line. */
function isOneLine(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "" && !/[\r\n]/.test(value);
}

describe("item 1: MARKER_KINDS", () => {
  it("holds exactly the 14 kinds of the issue, in the design's order", () => {
    expect(Array.isArray(MARKER_KINDS)).toBe(true);
    expect([...MARKER_KINDS]).toEqual([...KINDS]);
    expect(MARKER_KINDS).toHaveLength(14);
  });

  it("names each kind once", () => {
    expect(new Set(MARKER_KINDS).size).toBe(MARKER_KINDS.length);
  });

  it.each(KINDS)("has %s", (kind) => {
    expect(MARKER_KINDS).toContain(kind);
  });

  it("has no other kind, not even stop or note from LOOP.md", () => {
    for (const kind of MARKER_KINDS) {
      expect(KINDS as readonly string[]).toContain(kind);
    }
    expect(MARKER_KINDS as readonly string[]).not.toContain("stop");
    expect(MARKER_KINDS as readonly string[]).not.toContain("note");
  });
});

describe("item 2: isMarkerKind", () => {
  it.each(KINDS)("%s is a kind", (kind) => {
    expect(isMarkerKind(kind)).toBe(true);
  });

  const NOT_KINDS: [string, unknown][] = [
    ["stop", "stop"],
    ["note", "note"],
    ["Claim", "Claim"],
    ["CLAIM", "CLAIM"],
    ["' claim'", " claim"],
    ["'claim '", "claim "],
    ["'claim\\n'", "claim\n"],
    ["'' (empty)", ""],
    ["approved", "approved"],
    ["runner:claim", "runner:claim"],
    ["hydraloop:claim", "hydraloop:claim"],
    ["needs_ask", "needs_ask"],
    ["toString", "toString"],
    ["__proto__", "__proto__"],
    ["constructor", "constructor"],
    ["hasOwnProperty", "hasOwnProperty"],
    ["length", "length"],
    ["0", "0"],
    ["the number 0", 0],
    ["the number 1", 1],
    ["null", null],
    ["undefined", undefined],
    ["true", true],
    ["an object", { kind: "claim" }],
    ["an empty object", {}],
    ["an array", ["claim"]],
    ["an empty array", []],
    ["a String object", new String("claim")],
    ["a symbol", Symbol("claim")],
  ];

  it.each(NOT_KINDS)("%s is not a kind", (_shown, value) => {
    expect(isMarkerKind(value)).toBe(false);
  });

  it("agrees with MARKER_KINDS for every kind", () => {
    for (const kind of MARKER_KINDS) {
      expect(isMarkerKind(kind)).toBe(true);
    }
  });
});

describe("item 3: run and at on every kind", () => {
  it("COMMON_MARKER_FIELDS is exactly run then at", () => {
    expect(COMMON_MARKER_FIELDS.map(shape)).toStrictEqual([RUN, AT]);
  });

  it.each(KINDS)("%s starts with run (run) then at (time), both required on write", (kind) => {
    const fields = markerFields(kind);
    expect(fields.length).toBeGreaterThanOrEqual(2);
    expect(shape(fields[0] as MarkerField)).toStrictEqual(RUN);
    expect(shape(fields[1] as MarkerField)).toStrictEqual(AT);
  });

  it.each(KINDS)("%s is COMMON_MARKER_FIELDS then its own fields", (kind) => {
    expect(markerFields(kind)).toEqual([...COMMON_MARKER_FIELDS, ...MARKER_TABLE[kind].fields]);
  });

  it("run is the only field that must be there on read", () => {
    for (const kind of KINDS) {
      const onRead = markerFields(kind)
        .filter((field) => field.requiredOnRead)
        .map((field) => field.name);
      expect(onRead).toEqual(["run"]);
      for (const field of MARKER_TABLE[kind].fields) {
        expect(field.requiredOnRead).toBe(false);
      }
    }
    expect(COMMON_MARKER_FIELDS.filter((field) => field.requiredOnRead).map((field) => field.name)).toEqual([
      "run",
    ]);
  });
});

describe("item 4: the own fields of each kind", () => {
  it.each(KINDS)("%s has the fields of the issue", (kind) => {
    expect(MARKER_TABLE[kind].fields.map(shape)).toStrictEqual(OWN_FIELDS[kind]);
    expect(markerFields(kind).map(shape)).toStrictEqual([RUN, AT, ...OWN_FIELDS[kind]]);
  });

  it("review has round (count) and an optional stage of design, spec, plan or tests", () => {
    expect(MARKER_TABLE.review.fields.map(shape)).toStrictEqual([
      { name: "round", type: "count", required: true, requiredOnRead: false },
      {
        name: "stage",
        type: "choice",
        required: false,
        requiredOnRead: false,
        values: ["design", "spec", "plan", "tests"],
      },
    ]);
  });

  it("fixed has round (count)", () => {
    expect(MARKER_TABLE.fixed.fields.map(shape)).toStrictEqual([
      { name: "round", type: "count", required: true, requiredOnRead: false },
    ]);
  });

  it("needs-ask has who (owner or approver) and an optional for (question or merge)", () => {
    expect(MARKER_TABLE["needs-ask"].fields.map(shape)).toStrictEqual([
      { name: "who", type: "choice", required: true, requiredOnRead: false, values: ["owner", "approver"] },
      { name: "for", type: "choice", required: false, requiredOnRead: false, values: ["question", "merge"] },
    ]);
  });

  it("parked has approver (login)", () => {
    expect(MARKER_TABLE.parked.fields.map(shape)).toStrictEqual([
      { name: "approver", type: "login", required: true, requiredOnRead: false },
    ]);
  });

  it("landed has pr (count) and optional decisions (decisions)", () => {
    expect(MARKER_TABLE.landed.fields.map(shape)).toStrictEqual([
      { name: "pr", type: "count", required: true, requiredOnRead: false },
      { name: "decisions", type: "decisions", required: false, requiredOnRead: false },
    ]);
  });

  it.each(NO_OWN_FIELDS)("%s has an empty own-field list, not a missing one", (kind) => {
    expect(Array.isArray(MARKER_TABLE[kind].fields)).toBe(true);
    expect(MARKER_TABLE[kind].fields).toHaveLength(0);
    expect(markerFields(kind).map((field) => field.name)).toEqual(["run", "at"]);
  });

  it("only decisions, stage and for are optional on write", () => {
    const optional = new Set<string>();
    for (const kind of KINDS) {
      for (const field of markerFields(kind)) {
        if (!field.required) {
          optional.add(`${kind}.${field.name}`);
        }
      }
    }
    expect([...optional].sort()).toEqual(["landed.decisions", "needs-ask.for", "review.stage"]);
  });
});

describe("item 5: field rules", () => {
  it.each(KINDS)("%s: values is there and non-empty only on a choice field", (kind) => {
    for (const field of markerFields(kind)) {
      if (field.type === "choice") {
        expect(Array.isArray(field.values)).toBe(true);
        expect(field.values?.length).toBeGreaterThanOrEqual(1);
        for (const value of field.values ?? []) {
          expect(isOneLine(value)).toBe(true);
          expect(value).toBe(value.trim());
        }
        expect(new Set(field.values).size).toBe(field.values?.length);
      } else {
        expect("values" in field).toBe(false);
      }
    }
  });

  it.each(KINDS)("%s: no field name repeats", (kind) => {
    const names = markerFields(kind).map((field) => field.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(KINDS)("%s: no own field is named run, at, kind or legacy", (kind) => {
    for (const field of MARKER_TABLE[kind].fields) {
      expect(["run", "at", "kind", "legacy"]).not.toContain(field.name);
    }
  });

  it.each(KINDS)("%s: every field has a name, a known type and a non-empty what", (kind) => {
    for (const field of markerFields(kind)) {
      expect(isOneLine(field.name)).toBe(true);
      expect(field.name).toMatch(/^[a-z]+$/);
      expect(FIELD_TYPES).toContain(field.type);
      expect(typeof field.required).toBe("boolean");
      expect(typeof field.requiredOnRead).toBe("boolean");
      expect(typeof field.what).toBe("string");
      expect(field.what.trim()).not.toBe("");
      for (const key of Object.keys(field)) {
        expect(FIELD_KEYS).toContain(key);
      }
    }
  });

  it("COMMON_MARKER_FIELDS follow the same rules", () => {
    for (const field of COMMON_MARKER_FIELDS) {
      expect("values" in field).toBe(false);
      expect(field.what.trim()).not.toBe("");
    }
  });
});

describe("item 6: MARKER_TABLE rows", () => {
  it("has one row per kind, keyed by kind, in MARKER_KINDS order", () => {
    expect(Object.keys(MARKER_TABLE)).toEqual([...KINDS]);
    expect(Object.keys(MARKER_TABLE)).toEqual([...MARKER_KINDS]);
  });

  it.each(KINDS)("%s: the row's kind is its key", (kind) => {
    expect(Object.prototype.hasOwnProperty.call(MARKER_TABLE, kind)).toBe(true);
    expect(MARKER_TABLE[kind].kind).toBe(kind);
  });

  it.each(KINDS)("%s: the row has only kind, writer, readers and fields", (kind) => {
    expect(Object.keys(MARKER_TABLE[kind]).sort()).toEqual(["fields", "kind", "readers", "writer"]);
  });

  it.each(KINDS)("%s: writer is one line of text", (kind) => {
    const row: MarkerKindInfo = MARKER_TABLE[kind];
    expect(isOneLine(row.writer)).toBe(true);
  });

  it.each(KINDS)("%s: readers holds one or more lines of text", (kind) => {
    const row: MarkerKindInfo = MARKER_TABLE[kind];
    expect(Array.isArray(row.readers)).toBe(true);
    expect(row.readers.length).toBeGreaterThanOrEqual(1);
    for (const reader of row.readers) {
      expect(isOneLine(reader)).toBe(true);
    }
  });

  it("has no row for stop, note or a prototype key", () => {
    for (const key of ["stop", "note", "toString", "__proto__", "constructor"]) {
      expect(Object.prototype.hasOwnProperty.call(MARKER_TABLE, key)).toBe(false);
    }
  });
});

describe("item 7: everything is frozen", () => {
  /** A plain copy of every export, to check that a failed write changed nothing. */
  function snapshot(): string {
    return JSON.stringify({
      kinds: MARKER_KINDS,
      common: COMMON_MARKER_FIELDS,
      table: MARKER_TABLE,
      fields: KINDS.map((kind) => markerFields(kind)),
    });
  }

  it("MARKER_KINDS, COMMON_MARKER_FIELDS and MARKER_TABLE are frozen", () => {
    expect(Object.isFrozen(MARKER_KINDS)).toBe(true);
    expect(Object.isFrozen(COMMON_MARKER_FIELDS)).toBe(true);
    expect(Object.isFrozen(MARKER_TABLE)).toBe(true);
    for (const field of COMMON_MARKER_FIELDS) {
      expect(Object.isFrozen(field)).toBe(true);
    }
  });

  it.each(KINDS)("%s: the row, its lists, its fields and their values are frozen", (kind) => {
    const row = MARKER_TABLE[kind];
    expect(Object.isFrozen(row)).toBe(true);
    expect(Object.isFrozen(row.readers)).toBe(true);
    expect(Object.isFrozen(row.fields)).toBe(true);
    for (const field of row.fields) {
      expect(Object.isFrozen(field)).toBe(true);
      if (field.values !== undefined) {
        expect(Object.isFrozen(field.values)).toBe(true);
      }
    }
  });

  it.each(KINDS)("%s: markerFields gives the same frozen list on each call", (kind) => {
    const fields = markerFields(kind);
    expect(markerFields(kind)).toBe(fields);
    expect(Object.isFrozen(fields)).toBe(true);
    for (const field of fields) {
      expect(Object.isFrozen(field)).toBe(true);
      if (field.values !== undefined) {
        expect(Object.isFrozen(field.values)).toBe(true);
      }
    }
  });

  it("a write throws TypeError and changes nothing", () => {
    const before = snapshot();
    const kinds = MARKER_KINDS as unknown as string[];
    const common = COMMON_MARKER_FIELDS as unknown as Record<string, unknown>[];
    const table = MARKER_TABLE as unknown as Record<string, Record<string, unknown>>;
    const review = MARKER_TABLE.review;
    const reviewFields = review.fields as unknown as Record<string, unknown>[];
    const round = review.fields[0] as unknown as Record<string, unknown>;
    const stageValues = (review.fields[1] as MarkerField).values as unknown as string[];
    const claim = table.claim as Record<string, unknown>;
    const claimFields = MARKER_TABLE.claim.fields as unknown as unknown[];
    const readers = MARKER_TABLE.claim.readers as unknown as string[];
    const allReview = markerFields("review") as unknown as unknown[];
    const allClaim = markerFields("claim") as unknown as Record<string, unknown>[];

    const writes: (() => unknown)[] = [
      () => kinds.push("stop"),
      () => {
        kinds[0] = "stop";
      },
      () => {
        kinds.length = 0;
      },
      () => common.push({ name: "kind" }),
      () => {
        (common[0] as Record<string, unknown>).requiredOnRead = false;
      },
      () => {
        (common[1] as Record<string, unknown>).name = "time";
      },
      () => {
        table.stop = { kind: "stop" };
      },
      () => {
        table.claim = {};
      },
      () => delete table.claim,
      () => {
        claim.writer = "someone else";
      },
      () => {
        claim.fields = [];
      },
      () => readers.push("a new reader"),
      () => {
        readers[0] = "a new reader";
      },
      () => claimFields.push({ name: "round" }),
      () => reviewFields.pop(),
      () => {
        round.required = false;
      },
      () => {
        round.values = ["1"];
      },
      () => delete round.what,
      () => stageValues.push("ui"),
      () => {
        stageValues[0] = "ui";
      },
      () => allReview.push({ name: "extra" }),
      () => allClaim.splice(0, 1),
      () => {
        (allClaim[0] as Record<string, unknown>).name = "id";
      },
    ];

    for (const write of writes) {
      expect(write).toThrow(TypeError);
    }
    expect(snapshot()).toBe(before);
    expect([...MARKER_KINDS]).toEqual([...KINDS]);
    expect(isMarkerKind("stop")).toBe(false);
    expect(MARKER_TABLE.review.fields.map(shape)).toStrictEqual(OWN_FIELDS.review);
    expect(markerFields("claim").map(shape)).toStrictEqual([RUN, AT]);
  });
});

describe("item 9: core exports", () => {
  it("src/core/index.ts gives the same objects as kinds.ts", () => {
    expect(core.MARKER_KINDS).toBe(MARKER_KINDS);
    expect(core.MARKER_TABLE).toBe(MARKER_TABLE);
    expect(core.COMMON_MARKER_FIELDS).toBe(COMMON_MARKER_FIELDS);
    expect(core.isMarkerKind).toBe(isMarkerKind);
    expect(core.markerFields).toBe(markerFields);
  });

  it("the index exports work as the module ones do", () => {
    const kind: MarkerKind = "landed";
    expect(core.isMarkerKind(kind)).toBe(true);
    expect(core.markerFields(kind)).toBe(markerFields(kind));
  });
});
