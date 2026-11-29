# Draft decisions: HL-205

These get D-numbers when the task lands.

1. **The global file `~/.hydraloop/config.yaml` fills no defaults, and every key is optional. An empty global file is a valid empty config.** Why: HL-206 records where each value came from (repo, global or default), and a default filled here would look like the owner's own value. From HL-205.
2. **The HydraLoop home folder is `HYDRALOOP_HOME` when it is set and not blank, else `~/.hydraloop`. A relative `person.style` resolves against it, and `~` against the user's home. A missing global file gives null, and a style file problem is only a warning.** Why: tests and other machines move the folder with one variable, and a local run without a global file is normal. From HL-205.

## Landed

Draft 1 is D-014 and draft 2 is D-015 in `.hydraloop/DECISIONS.md`.
