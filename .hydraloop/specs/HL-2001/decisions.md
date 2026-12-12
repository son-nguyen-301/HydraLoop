# HL-2001 draft decisions

- The `help` command name and the global flags (`--json`, `--repo`, `--verbose`, `--version`, `--help`, `-V`, `-h`, and the `--no-` forms of the long ones) are reserved. `Registry.register` and `Registry.group` throw on them with a message that names the clash. Handlers get the version `runCli` resolved as `ctx.version`; the `version` command prints it, so `version` and `--version` have one source. Adds to D-036, replaces nothing.
