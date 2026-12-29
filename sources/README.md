# Source register

## Official 1404 building-works price book

The repository stores the source edition of the Iranian base schedule of rates for building works
(فهرست‌بهای واحد پایه رشته ابنیه ۱۴۰۴) under `sources/`:

- `sources/mabhas-15.pdf`
- `sources/mabhas4-96.pdf`

The implemented price-book package keeps a staged, machine-readable dataset under
`packages/pricebook/data/`. Its provenance is bound to the applicable source PDF by a SHA-256
checksum, and package tests verify the binding and dataset invariants.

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

The source PDFs are third-party publication material and are not covered by any license applied to
original CostGenius code or documentation. Verify the publisher's terms before redistribution or
embedding extracted content in another release. Do not treat the repository's code license as a
license for these source documents.
