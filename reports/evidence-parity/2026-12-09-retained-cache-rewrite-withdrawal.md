# Retained-cache rewrite withdrawal

PR [#871](https://github.com/ultrametricai/ultrametric/pull/871) proposed replacing saved judge responses with published retained verdicts while preserving the judge input hashes, then removing the retention origins. The incoming rewrite is withdrawn under the instruction to remove unsupported incoming changes and preserve the accepted baseline.

The reviewed submission is commit `666df26b694efdf2000da1315ed324b80ac4fe9d`. The accepted baseline is `aff89ba6a2a9148e4ba3d3e356cf82424e8d9160`. The [review](https://github.com/ultrametricai/ultrametric/pull/871#pullrequestreview-6252584306) records the evidence-preservation issue. The accompanying JSON records the arena counts and restored-path digest.

All incoming paths are restored to the baseline bytes: saved judge responses, retention ledgers, the wave-11 publication holds and the census. The proposed script, its tests and its authorization claim are withdrawn together. The submitted rewrite and follow-up remain in Git ancestry for inspection.

Published evidence, verdicts and rankings are unchanged. This correction assigns no replacement grade, performs no model call and does not activate the dormant cell-withdrawal planner. The five wave-11 publication holds remain; a repair that preserves raw responses and authenticates retained origins is still needed before those publications can proceed.
