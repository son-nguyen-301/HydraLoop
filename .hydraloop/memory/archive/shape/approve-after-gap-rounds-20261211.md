---
type: qa
scope: [shape, .hydraloop/specs/]
anchor: []
captured: 2026-12-11
freshness: 90d
source: run 20261129-0252-96d0, Son's answer in PR #391; run 20261129-0412-ddaf, Son's answer in PR #394; run 20261129-0941-0357, Son's answer in PR #403; run 20261129-1341-58f0, Son's answer in PR #414; run 20261130-1011-4943, Son's answer in PR #429; run 20261211-0536-a6f2, Son's answer in PR #432
---
# When shape review rounds run out with only gaps left, Son approves the stage as is
Six times now a stage still had "changes needed" after the last shape round, but the rounds found only gaps, no wrong direction, and every finding was applied: the HL-201 design, spec and plan (PR #391), the HL-202 design (PR #394), the HL-209 design (PR #403), the HL-109 test spec (PR #414), the HL-107 design (PR #429), and the HL-208 design (PR #432). Each time Son picked option (a), approve as is. In PR #403 that held even though round 2 added two optional fields the issue does not list, in PR #429 it held with a run ID format that differs from the issue's example, and in PR #432 it held with a new date default, a result shape and moved helpers the issue does not list. Still ask Son, as LOOP.md section 8 says. Give the same options with (a) as the pick, list each round's findings in one line each, say plainly that every finding is applied, and name any field, format or scope the rounds added beyond the issue. After the answer, the next run posts the approval marker and goes on from the next stage.
