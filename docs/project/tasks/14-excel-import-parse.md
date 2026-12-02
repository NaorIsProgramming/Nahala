# 14 — Parse an Agroline batch

Status: done. Excel-import task 1. Depends on nothing. Do not start 15.

## Goal

Read Agroline `.xlsx` bytes into typed pallet sets. Group one batch by the reference number in the file name, keep the highest generate number, and list every other file as skipped or failed. Do not touch the database.

## Read first

- `docs/project/STATE.md`
- `docs/project/plans/pallet-set-excel-import.md` (File, Names, Skipped files, Risks)
- `lib/kilograms.ts`, `lib/reference-limits.ts`, `lib/pallet-sets/kinds.ts`
- The Hebrew id tables in the plan’s source note: farmer, yield, package type, pallet type. Store Hebrew names only.

## Acceptance

- `npm test` covers a valid `A` file, a `B`/`C` transit code, a blank weight, a bad header, an unknown id, and a row past 500.
- A lower generate number is skipped with the kept file’s name. Both files in a tie are skipped, and an older file beside that tie is skipped with the tie reason. When the newest file is invalid, it is a failure and each older file is skipped with the newer file’s name.
- `npm run typecheck` passes.
- No screen, no Server Action, and no migration.

## Scope

`lib/pallet-sets/agroline-lookups.ts` holds the bundled ids and Hebrew names. `lib/pallet-sets/excel-import.ts` is the batch function. A zip or sheet helper next to it is fine when it keeps a file under ~250 lines. Tests live in `lib/pallet-sets/excel-import.test.ts`. `exceljs` is the parser dependency, pinned exactly, server-only import.

## Constraints

- One file is `{reference}_{revision}_{farmerId}_{stage}.xlsx`. `stage` is `A`, `B`, or `C`. Column A is `1` for `A` and `2` for `B` or `C`.
- The worksheet is `גיליון1`. Row 1 is the note’s headers. Columns B, E, and G are empty. Column J is `1`. Column D matches the file-name reference. Column C is `dd/mm/yyyy` on every row.
- Column F is displayed kilogram text, parsed with `parseKilogramsToGrams` and `PALLET_GROSS_WEIGHT_MAX_GRAMS`. A blank weight is a failure, not zero. Name the row and the field.
- An id missing from the bundled table fails that file. A file may have at most 500 data rows. The batch accepts at most 100 files and 8 MB. Each file is at most 1 MB.
- Do not fall back to an older file when the newest is invalid or when the highest generate number is tied.
- Skip reasons, in Hebrew: `נבחר קובץ חדש יותר`, `אותו מספר תעודה ואותו מספר העתק כמו קובץ אחר`, `מספר ההעתק הגבוה ביותר כפול, ולכן עותק זה לא נבחר`, and `הקובץ החדש יותר לא יובא, ולכן עותק זה לא נבחר`.

## Security and performance

- The bytes are untrusted. Cap the count, the compressed size, and the inflated size before ExcelJS parses the archive. ExcelJS loads the zip in memory and does not fetch external links; still reject external-link parts, embeddings, and macro parts, and reject XML with a doctype or an external relationship.
- Do not write the workbook to disk. Stop at the row cap. Parse chosen files one at a time.
- Do not return parser exception text to the caller.

## Do not touch

Screens, services, schema, and grants. Do not create growers or sets.

## Report when done

Files changed, commands run with real results, and anything left for task 15. Do not start 15.
