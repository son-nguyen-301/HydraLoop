// The schema for ~/.hydraloop/config.yaml, the owner's global file. It is a
// pure data check: it reads no file. The loader (load-global.ts) does that.
//
// Every key is optional and no default is filled, so HL-206 can tell the
// owner's value from a built-in default. Unknown keys are kept (D-012).

import { z } from "zod";
import { command, line, lines, login, positiveInt, timeZone } from "./kinds.js";
import { BLOCK_KEYS, modelsSchema, notifySchema } from "./schema.js";

export const GITHUB_TRANSPORTS = ["rest"] as const;

export const personSchema = z.looseObject({
  name: line.optional(),
  github: login.optional(),
  style: command.optional(),
  timezone: timeZone.optional(),
});

export const githubSchema = z.looseObject({
  transport: z.enum(GITHUB_TRANSPORTS).optional(),
});

export const defaultsSchema = z.looseObject({
  review_rounds: positiveInt.optional(),
  daily_limit: positiveInt.optional(),
  stale_lock_minutes: positiveInt.optional(),
  max_new_issues: z.number().int().min(0).optional(),
});

export const agentSchema = z.looseObject({
  command,
});

/** Agent name to its block. A name is lower case: claude-code. */
export const agentsSchema = z.record(
  z.string().regex(/^[a-z][a-z0-9-]*$/, "must be a lower-case name such as claude-code"),
  agentSchema,
);

export const globalConfigSchema = z.looseObject({
  version: positiveInt.optional(),
  person: personSchema.optional(),
  approvers: z.array(login).optional(),
  notify: notifySchema.optional(),
  github: githubSchema.optional(),
  defaults: defaultsSchema.optional(),
  agents: agentsSchema.optional(),
  models: modelsSchema.optional(),
  never: lines.optional(),
});

/** The parsed global file. No defaults are filled. */
export type GlobalConfig = z.infer<typeof globalConfigSchema>;

/** What the global file may hold. */
export type GlobalConfigInput = z.input<typeof globalConfigSchema>;

/** The top-level keys the global schema knows. */
export const GLOBAL_CONFIG_KEYS: readonly string[] = Object.freeze(
  Object.keys(globalConfigSchema.shape),
);

/** The global object blocks. agents is a map of blocks, not one block. */
export type GlobalBlockName = "person" | "notify" | "github" | "defaults" | "models";

/** The known keys of each global object block. notify is its block form. */
export const GLOBAL_BLOCK_KEYS: Readonly<Record<GlobalBlockName, readonly string[]>> = Object.freeze({
  person: Object.freeze(Object.keys(personSchema.shape)),
  notify: BLOCK_KEYS.notify,
  github: Object.freeze(Object.keys(githubSchema.shape)),
  defaults: Object.freeze(Object.keys(defaultsSchema.shape)),
  models: BLOCK_KEYS.models,
});

/** The known keys of each agent block in agents. */
export const GLOBAL_AGENT_KEYS: readonly string[] = Object.freeze(Object.keys(agentSchema.shape));
