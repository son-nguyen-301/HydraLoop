---
type: pattern
scope: [.hydraloop/specs/, review, reader run]
anchor: []
captured: 2026-12-12
source: run 20261212-0742-5d9d, PR #478
---
# A local bare origin for a reader needs receive.shallowUpdate, because the worktree is shallow
The cloud checkout is shallow, so `git push <bare> HEAD:refs/heads/main` into a new bare repo failed with "shallow update not allowed". Run `git -C <bare> config receive.shallowUpdate true` and `git -C <bare> symbolic-ref HEAD refs/heads/main` first; then the push and the clone work. Also ask the reader for a `commit:` line with no list number in front, or the proof's line match misses it.
