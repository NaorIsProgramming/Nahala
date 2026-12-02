# 17 — Ask for the new type’s tare

Status: not started. Excel-import task 4. Depends on 16. Do not start 18.

## Goal

One form on the import result asks once per new package type or pallet type. Submitting creates those types through `createReference`, then classifies and saves the held sets that do not conflict.

## Read first

- `docs/project/STATE.md`
- `docs/project/plans/pallet-set-excel-import.md` (Names, Confirming a conflict is out of scope here)
- `lib/services/reference-data.ts`, `lib/services/reference-input.ts`, `features/reference-data/reference-fields.tsx`
- The import service and result UI from tasks 15 and 16

## Acceptance

- A batch that needs a new pallet type creates no set until the form is submitted with a tare. The saved pallet’s tare equals that value.
- Leaving the package measurements empty creates the package type with empty measurements. The inventory checkbox starts checked.
- A second file that uses the same new name produces one section. An invalid tare creates nothing.
- `npm test`, `npm run typecheck`, and `npm run lint` pass. Browser, light and dark.

## Scope

One section per new name. The Hebrew name is filled in and not editable. Pallet tare is required. Package tare, package net weight, and the recommended count may be empty. Reuse `features/reference-data/reference-fields.tsx` only when that does not pull the table screen into this form.

The submit posts the held sets’ Hebrew names and numbers together with the type fields. The server checks the session and the reference write grant, validates with the existing reference schema, creates the types, and only then classifies the held sets.

## Constraints

- A new reference is saved. An identical active set is skipped. A different active set becomes a conflict and is not saved by this form.
- Closing or abandoning the form saves nothing and creates no type.
- A user who cannot write that table never sees a prompt. That file stays on the failure list.
- Do not invent a tare from the workbook. Do not insert a type with an empty pallet tare and correct it later.

## Security and performance

- The held payload is untrusted. Validate it again on the server. Do not trust ids from the client; resolve Hebrew names again.
- One invalid tare writes nothing, including the other types on the form.

## Do not touch

לעדכן לפי הקובץ. That is task 18. No migration.

## Report when done

Files changed, how the saved tare was checked, and the real test, typecheck, lint, and browser results. Do not start 18.
