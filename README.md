# CostGenius

**A source-grounded workspace for quantity takeoff and construction cost estimation.**

CostGenius is an early-stage project focused on organizing the engineering data and workflows needed for building quantity takeoff (متره) and cost estimation (برآورد), with an initial focus on Iranian building works and official schedule-of-rates references.

> **Project stage:** research and repository foundation. This repository does not yet contain a released calculation engine or a usable estimating application. The presence of a source document is not evidence that its items, rates, or formulas have been implemented or verified.

## Current repository contents

- A source directory reserved for reference material and provenance notes.
- A copy of the **1404 Iranian building works base schedule of rates** PDF.
- A project repository intended to evolve into a transparent, reproducible estimating workflow.

The source document is provided as a reference input. Its publication, effective date, applicable amendments, usage rights, and item-level interpretation must be checked before using it as a basis for an estimate.

## Intended direction

The project is intended to develop around these capabilities:

1. Structured work-item catalogue with source and edition metadata.
2. Explicit quantity takeoff formulas, units, and measurable dimensions.
3. Separation of quantities, base rates, coefficients, and calculated totals.
4. Traceable rate provenance and effective-date handling.
5. Exportable, reviewable BOQ and cost-estimate documents.
6. Validation tests for formulas, units, rounding, and representative examples.

These are development goals, not claims about functionality currently available in this repository.

## Engineering principles

- **No invented rates:** every rate must have a traceable source or be explicitly user-entered.
- **No hidden arithmetic:** quantities and totals should expose their calculation basis.
- **Units are explicit:** incompatible dimensions must be rejected, not silently converted.
- **Time matters:** every schedule-of-rates dataset must identify its edition and effective period.
- **Estimates are not tenders:** generated quantities and prices require project-specific review.

## Current status and next steps

The repository is currently a source/research foundation. The next implementation milestone should establish a versioned data model for work items, units, rate sources, and quantity formulas before adding a user interface or claiming calculation coverage.

## License and source material

No project license is currently declared. Unless and until a license is added, all rights to original project material are reserved by the repository owner.

The included schedule-of-rates PDF is a third-party/publication source document and is **not** covered by any future license applied to original CostGenius code or documentation. Its reuse and redistribution terms must be assessed separately.
