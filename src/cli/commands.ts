// The built-in commands.
import { Registry } from "./registry.js";
import { versionCommand } from "./version.js";

/** A new registry with every built-in command. */
export function defaultRegistry(): Registry {
  return new Registry().register(versionCommand);
}
