# CostGenius

**A source-grounded workspace for quantity takeoff and construction cost estimation.**

CostGenius targets transparent, reproducible quantity takeoff (متره) and cost estimation (برآورد) for Iranian building works.

> **Branch status:** the current `main` branch is still the initial source/research foundation. A substantially expanded implementation is proposed in [draft PR #1](https://github.com/amirwf3-pixel/costgenius/pull/1), including a TypeScript monorepo, calculation and price-book packages, a web/API stack, takeoff workflows, and reporting. That work is **not yet integrated into `main`**. GitHub currently reports the PR as non-mergeable because the branches have diverged. The latest recorded CI run failed at the formatting check; the branch was subsequently updated, so a fresh passing run is still required.

## Current `main` branch contents

- A source directory with provenance and rights-handling notes.
- A copy of the **1404 Iranian building works base schedule of rates** PDF.
- This project overview and the initial repository foundation.

The source document is a reference input. Its publication, effective date, applicable amendments, usage rights, and item-level interpretation must be checked before using it as a basis for an estimate.

## Intended engineering principles

- **No invented rates:** every rate must have a traceable source or be explicitly user-entered.
- **No hidden arithmetic:** quantities and totals should expose their calculation basis.
- **Units are explicit:** incompatible dimensions must be rejected, not silently converted.
- **Time matters:** every schedule-of-rates dataset must identify its edition and effective period.
- **Estimates are not tenders:** generated quantities and prices require project-specific review.

For the implementation proposed in PR #1, see its [architecture](https://github.com/amirwf3-pixel/costgenius/blob/arena/01a0ce41-costgenius/ARCHITECTURE.md), [project scope](https://github.com/amirwf3-pixel/costgenius/blob/arena/01a0ce41-costgenius/PROJECT_SCOPE.md), and [deployment notes](https://github.com/amirwf3-pixel/costgenius/blob/arena/01a0ce41-costgenius/DEPLOYMENT.md).

## License and source material

No project license is currently declared on `main`. Unless and until a license is added, all rights to original project material are reserved by the repository owner.

The included schedule-of-rates PDF is third-party publication material and is **not** covered by any future license applied to original CostGenius code or documentation. Its reuse and redistribution terms must be assessed separately.
