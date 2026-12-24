# Remediation and gameplay report

Work started from `4980e98` on `main`. This report records what was reproduced, what changed and what was measured. It grows with each commit.

## Tickets

| Ticket | Status | Evidence |
| --- | --- | --- |
| R3 · Slot damage stays local | Fixed | `save-slots.test.cjs`, browser groups `damaged-slots`, `blocked-storage`, `headset-save` |
| R4 · One decision across tabs | Fixed for cooperating tabs with IndexedDB | `save-slots.test.cjs`, browser groups `tab-race`, `without-journal` |

## Defects found during the work

**A Web Lock alone does not protect a save.** The first R4 repair used Web Locks, as the ticket suggested. The real two-tab test still lost an update. One tab spent Focus and the next lock holder then accepted the same miss over it. Chrome keeps a copy of `localStorage` in each process, so a tab can hold the lock and still read the record from before the last write. Measured in Chrome 159 on this computer, with 250 handovers per row:

| Page | Stale read under a Web Lock | Stale record in an IndexedDB transaction |
| --- | --- | --- |
| `file://` | 9 | 0 |
| `http://127.0.0.1` | 5 | 0 |

Decisions now take turns in an IndexedDB transaction that also hands each tab the previous commit. The save keys and format did not change. The unit tests include a device whose tabs lag behind each other. Removing the journal check makes that test fail.

**Known limits.** An older build of the game does not use the journal, and neither does a browser without IndexedDB. Two such tabs can still settle one check twice. The game then keeps this tab's copy and asks which expedition to keep. One case is not detected. Two records with the same specialty whose first check used different dice look like a new expedition, and the newer record is shown.
