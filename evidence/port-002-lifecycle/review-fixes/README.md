# PR #30 review correction evidence
Reviewed head 04519d1ea1f42655a6e83ba7e8b03d10d6605bee. Findings 5118208339 and 5118208347 reproduced in three explicit fake-port regressions before changing source; red.log shows unexpected signal writes after disconnect or during malformed sparse plan. Related setRTS workaround race also reproduced. Corrections:
- Recheck terminal after awaited RTS, before any subsequent DTR in both baud restore and explicit RTS workaround. In-flight RTS cannot be undone; no newly scheduled DTR after disconnect.
- Validate every reset-plan index, including sparse holes, before exclusive action. No signal changes on invalid sparse plan.
- Node and Chrome share 20 checks (17 prior plus three regression cases), existing serial 13 and async session 27 remain required. Dedicated baseline pipeline now uses pipefail.
No physical hardware involved.
