# Frozen Web 3.9.0 promotion — owner only

Do not merge or move main until the owner explicitly approves and the final exact-archive acceptance workflow is successful. This branch is based on the verified 3.9.0 source. The frozen publication workflow replaces the old 3.8.0 schedule/push publication and requires a manual owner dispatch from main with PRODUCTION_APPROVAL_ENABLED=true and the exact confirmation string. Never deploy from the candidate branch. Check that the old scheduled/push Pages runs are no longer in progress before dispatch. The archive is not rebuilt.

Candidate: artifact 17824302743 from run 51723880737; tar SHA-256 91e3dfdcb583215100c87227d7a65e5954d0724365b722f02d582c5cc84a4f09.
Rollback: artifact 17824716674 from run 51723880737; tar SHA-256 d6e85e2626f6745c32ee83968bb9622814af227963b2bc10c2a52544394f245a.
Both artifacts expire; retain verified backups privately before expiry, and do not claim indefinite rollback availability. The browser's public snapshot freshness is limited to 24h; the exact freeze is for the initial publication, not a long-term backup refresh strategy. Reintroduce a separately verified scheduled refresh after release acceptance, ensuring it cannot deploy old code or bypass release approval.

After deployment verify noname-stats.ru/build-info.json, sw.js, mobile guest/owner flows, live data and network fallback. If required, use action restore with the full backup SHA-256. No database or gateway changes.
