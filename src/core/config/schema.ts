// The schema for hydraloop.yaml, the repo config. It is a pure data check:
// it reads no file and parses no YAML. The loader (HL-202) does that.
//
// Unknown keys are kept at every level, so a newer file still loads in an
// older core. REPO_CONFIG_KEYS and BLOCK_KEYS list the known keys, so the
// loader can warn on each unknown key with its path.

import { z } from "zod";

// The value lists.

export const TRIGGERS = ["claude-routine", "github-actions", "local"] as const;
export const PLANNING_MODES = ["queue", "sprint"] as const;
export const NOTIFY_CHANNELS = ["agent-push", "ntfy", "telegram", "none"] as const;
export const ON_FAIL_ACTIONS = ["stop-and-alert"] as const;
export const MERGE_METHODS = ["squash", "merge", "rebase"] as const;
export const WAIT_FOR_KINDS = ["release", "deploy"] as const;

// The value kinds.

/** One line with at least one non-space character. */
const line = z.string().regex(/^[^\r\n]*\S[^\r\n]*$/, "must be one line of text");

/** A line with no space at the start or end. */
const command = z
  .string()
  .regex(/^\S(?:[^\r\n]*\S)?$/, "must be one command line with no space at the start or end");

/** Whole seconds (1 or more), or a whole number with s, m or h: 60s, 30m, 2h. */
const duration = z.union([
  z.number().int().min(1),
  z.string().regex(/^[1-9][0-9]*[smh]$/, "must be a duration such as 60s, 30m or 2h"),
]);

/** A model written as agent/model, for example claude-code/sonnet. */
const model = z.string().regex(/^[^\s/]+\/[^\s/]+$/, "must be agent/model");

const positiveInt = z.number().int().min(1);
const lines = z.array(line);
const commands = z.array(command);

// One sub-schema per block. Later tasks extend these by name.

const notifyBlockSchema = z.looseObject({
  channel: z.enum(NOTIFY_CHANNELS),
  server: line.optional(),
  topic: line.optional(),
  chat_id: line.optional(),
});

/** A channel name, or a block with a channel and its settings. */
export const notifySchema = z.union([z.enum(NOTIFY_CHANNELS), notifyBlockSchema]);

export const rulesSchema = z.looseObject({
  hard: lines.optional(),
  conventions: lines.optional(),
  design_system: line.nullable().optional(),
  principles: line.nullable().optional(),
  tool_check_after: positiveInt.optional(),
});

export const limitsSchema = z.looseObject({
  daily: positiveInt.default(30),
  review_rounds: positiveInt.default(3),
  stale_lock_minutes: positiveInt.default(90),
  max_new_issues: z.number().int().min(0).default(3),
});

export const mergeSchema = z.looseObject({
  method: z.enum(MERGE_METHODS).optional(),
  wait_for_ci: z.boolean().default(true),
  owner_paths: lines.optional(),
});

/** A checked shape only. E14 gives it meaning. */
export const modelsSchema = z.looseObject({
  default: model.optional(),
  effort: z.record(line, line).optional(),
  roles: z.record(line, model).optional(),
  advisor: z
    .union([
      model,
      z.looseObject({
        model: model.optional(),
        when: lines.optional(),
        max_per_run: positiveInt.optional(),
      }),
    ])
    .optional(),
  escalate: z
    .looseObject({
      to: model.optional(),
      when: lines.optional(),
    })
    .optional(),
  fallback: z.array(model).optional(),
});

export const memorySchema = z.looseObject({
  dir: line.default(".hydraloop/memory"),
});

export const shapeSchema = z.looseObject({
  review_rounds: positiveInt.default(2),
  ui_paths: lines.optional(),
  approver_approves: lines.optional(),
  migration_paths: lines.optional(),
  service_paths: lines.optional(),
});

export const runSchema = z.looseObject({
  start: command,
  wait_for: line.optional(),
  timeout: duration.optional(),
  seed: command.optional(),
  stop: command.optional(),
});

export const smokeSchema = lines;

export const opsSchema = z.looseObject({
  setup: command.optional(),
  ready_line: line.optional(),
  allow: commands.optional(),
  never: lines.optional(),
});

export const beforeBuildSchema = commands;

export const afterMergeSchema = z.looseObject({
  wait_for: z.enum(WAIT_FOR_KINDS),
  poll: command.optional(),
  every: duration.optional(),
  timeout: duration.optional(),
  done_when: z.union([line, z.record(z.string(), z.unknown())]).optional(),
  on_fail: z.enum(ON_FAIL_ACTIONS).optional(),
});

// The whole repo file.

export const repoConfigSchema = z.looseObject({
  runbook: z.union([line, z.number()]).optional(),
  // A part made only of dots ("..") is not a name: it would change a REST path.
  repo: z
    .string()
    .regex(/^(?!\.+\/)[A-Za-z0-9_.-]+\/(?!\.+$)[A-Za-z0-9_.-]+$/, "must be owner/name"),
  owner: command,
  id: z.string().regex(/^[A-Z]{2,5}$/, "must be 2 to 5 capital letters"),
  runner: line.optional(),
  person: line.optional(),
  workdir: line.optional(),
  base: line.optional(),
  approvers: lines.optional(),
  notify: notifySchema.optional(),
  branch: z.string().regex(/^[a-z]+$/, "must be one lower-case word").optional(),
  found_id_start: positiveInt.optional(),
  trigger: z.enum(TRIGGERS).optional(),
  setup: commands.optional(),
  checks: commands.optional(),
  rules: rulesSchema.optional(),
  guard_paths: lines.optional(),
  live: lines.optional(),
  limits: limitsSchema.prefault({}),
  planning: z.enum(PLANNING_MODES).optional(),
  merge: mergeSchema.prefault({}),
  models: modelsSchema.optional(),
  memory: memorySchema.prefault({}),
  shape: shapeSchema.prefault({}),
  run: runSchema.optional(),
  smoke: smokeSchema.optional(),
  ops: opsSchema.optional(),
  before_build: beforeBuildSchema.optional(),
  after_merge: afterMergeSchema.optional(),
  never: lines.optional(),
  paused: z.boolean().optional(),
});

/** The parsed config, with the defaults filled. */
export type RepoConfig = z.infer<typeof repoConfigSchema>;

/** What a file may hold, before the defaults. */
export type RepoConfigInput = z.input<typeof repoConfigSchema>;

/** The top-level keys the schema knows. */
export const REPO_CONFIG_KEYS: readonly string[] = Object.freeze(
  Object.keys(repoConfigSchema.shape),
);

const blockKeys = (shape: object): readonly string[] => Object.freeze(Object.keys(shape));

/** The top-level object blocks, in the order of BLOCK_KEYS. */
export type BlockName =
  | "notify"
  | "rules"
  | "limits"
  | "merge"
  | "models"
  | "memory"
  | "shape"
  | "run"
  | "ops"
  | "after_merge";

/** The known keys of each top-level object block. notify is its block form. */
export const BLOCK_KEYS: Readonly<Record<BlockName, readonly string[]>> = Object.freeze({
  notify: blockKeys(notifyBlockSchema.shape),
  rules: blockKeys(rulesSchema.shape),
  limits: blockKeys(limitsSchema.shape),
  merge: blockKeys(mergeSchema.shape),
  models: blockKeys(modelsSchema.shape),
  memory: blockKeys(memorySchema.shape),
  shape: blockKeys(shapeSchema.shape),
  run: blockKeys(runSchema.shape),
  ops: blockKeys(opsSchema.shape),
  after_merge: blockKeys(afterMergeSchema.shape),
});
