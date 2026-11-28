# Draft decisions: HL-101

- Pin `typescript` to `~6.0.3` (6.0.x). Why: `typescript-eslint` 8.x, which HL-103 adds, supports only `typescript <6.1.0`, and TypeScript 7 changed its API. Move to 7 when typescript-eslint supports it.
