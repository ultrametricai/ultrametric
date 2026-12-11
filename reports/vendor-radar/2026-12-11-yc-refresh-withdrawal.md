# YC directory refresh withdrawal

The incoming refresh from [PR #885](https://github.com/ultrametricai/ultrametric/pull/885) was withdrawn after review found changed company descriptions paired with old category assignments. Ambral changed from customer-success software to evaluating and serving AI models while retaining `ai-customer-support`; Hyperdesk and Bitboard show the same mismatch between new descriptions and prior classifications.

The directory map and dependent queue are restored byte-for-byte to accepted commit `a9bccfd291c818125de7952f2562818e9247d62f`. The proposed triage report is withdrawn with its queue. Their original contents remain available at source commit `1cf3cebf161f8640453ff83fcb20b9491f138514` in ancestry. The adjacent JSON record pins both versions by content hash.

No replacement classification or queue score is assigned. No new evidence was acquired and no model calls were made. The existing generator still preserves classifications by slug; correcting that behavior remains separate work. This withdrawal does not revalidate the older baseline.
