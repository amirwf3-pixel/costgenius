# Source register

## Official 1404 building-works price book

The official Iranian base schedule of rates for building works (فهرست‌بهای واحد پایه رشته ابنیه
۱۴۰۴) is stored as a PDF at the repository root. Its exact SHA-256 is
`5a27ad66a934482c56e9aefb807f31375bd121f59e81baf27ecab445eb1924dc`. The staged, machine-readable dataset under `packages/pricebook/data/` and every
row-level source reference carry this same hash. A package test recomputes the digest from the
checked-in PDF bytes and fails if the source file changes. A checksum match proves file identity,
not the correctness of every transcription or the legal right to redistribute the source.

## Additional reference documents

The files `sources/mabhas-15.pdf` and `sources/mabhas4-96.pdf` are separate Iranian National
Building Code reference documents (Topics 15 and 4). They are **not** the 1404 schedule of rates
and are not the source file for the staged price-book dataset. Their presence does not imply that
CostGenius currently performs regulatory-compliance checking.

## Data handling rules

- Preserve the exact source edition and publication identity.
- Keep source wording, item code, unit, page/location, and provenance together.
- Do not silently normalize, infer, or replace missing rates.
- Separate source values from coefficients, user inputs, quantities, and calculated totals.
- Treat incomplete or externally dependent rows as such; never fabricate a price.
- Keep older editions separate rather than overwriting the active edition.

## Verification boundary

A dataset test can establish structural and checksum consistency. It does not by itself establish
that every transcription, interpretation, coefficient, or contractual application has been
independently reviewed. The status attached to each price-book row remains authoritative.

## Rights

The price-book PDF and the additional reference PDFs are third-party publication material. They are
not covered by any license applied to original CostGenius code or documentation. Verify the
publisher's terms before redistribution or embedding extracted content in another release. Do not
treat the repository's code license as a license for these source documents.
