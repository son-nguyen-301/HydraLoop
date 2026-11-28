# Draft decisions: HL-105

- (D-007 at land) Use commander, pinned to `~14.0.3` (14.0.x), as the CLI argument parser. Why: commander 15 needs Node 22.12 or newer, and this package supports Node 20. Commander 14 needs Node 20, has no dependencies and ships its own types. Move to commander 15 when the package drops Node 20.
