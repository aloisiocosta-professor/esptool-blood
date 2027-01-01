# PR #30 review correction evidence
Reviewed head 04519d1ea1f42655a6e83ba7e8b03d10d6605bee. Findings 5118208339 and 5118208347 reproduced in three explicit fake-port regressions before changing source; red.log shows unexpected signal writes after disconnect or during malformed sparse plan. Related setRTS workaround race also reproduced. Corrections:
- Recheck terminal after awaited RTS, before any subsequent DTR in both baud restore and explicit RTS workaround. In-flight RTS cannot be undone; no newly scheduled DTR after disconnect.
- Validate every reset-plan index, including sparse holes, before exclusive action. No signal changes on invalid sparse plan.
- Node and Chrome share 20 checks (17 prior plus three regression cases), existing serial 13 and async session 27 remain required. Dedicated baseline pipeline now uses pipefail.
No physical hardware involved.

Corrected, integrated candidate exact SHA 76f30150086a2090dc8d4466632f7800924ceb38, tree 7d2ea27db0ccd1cdf3e6630f7ae2bf45bd4651cb, parents 04519d1 and develop 8b59fb8438d5b6ba9ceb1294210d4db080e4dd60. Eleven separate command manifests PASS; full Blood native/UBSan 140/140 after flash-plan integration, 20 lifecycle including three new regressions, 13 serial and 27 async, old serial and flash provenance verified. Exact source and logs checked by tools/verify-lifecycle-review-provenance.py, CI required at final head.
