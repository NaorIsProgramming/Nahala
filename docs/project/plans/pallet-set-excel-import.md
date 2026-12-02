# Pallet set Excel import

Status: approved. Tasks 1–3 are done (`docs/project/tasks/14-excel-import-parse.md`, `docs/project/tasks/15-excel-import-save.md`, `docs/project/tasks/16-excel-import-screen.md`). Next is task 4 (`docs/project/tasks/17-excel-import-types.md`).

## Goal

On מיון ראשוני, a signed-in user who can write sets can choose many Agroline `.xlsx` files and import them as pallet sets. One file is one set. When several files share a reference number, only the file with the highest generate number is imported. Every file that is skipped appears in the result by its file name and the reason.

A reference Nahala does not have yet is saved immediately. A file that matches the active set is skipped. A file that differs from the active set is not saved until the user confirms that one set. A file that needs a new package type or pallet type is not saved until the user enters that type’s טרה and its other details.

## Non-goals

- The HTML report, `reference.yaml`, and the phone counters. The generate number in the file name is not stored. Nahala keeps its own revision.
- An external-code column on growers or types. Matching uses the Hebrew name.
- Updating a voided set, un-void, package balances, and linking a C set to A pallets.
- `/api/v1` and API keys. The import service takes an actor so a later route can call it.
- Storing the workbook after the request.
- A folder picker. The control accepts many files. One file is a batch of one.

## Decisions already made

- Group the batch by the reference number in the file name. Import the highest generate number. If two files tie on the same reference and the same number, skip that reference. Do not fall back to an older file when the newest one is invalid. Every skipped file is its own row: the file name the browser sent, and one Hebrew reason. A skipped file is not reported as an error.
- Match farmer, yield, package, and pallet type by the Hebrew name from the lookup tables in the Excel note. A missing grower or yield type is created when this user may write that table. A missing package type or pallet type is not created until this user fills its טרה and the other details that type’s screen already edits. If they may not write that table, the file fails.
- A blank weight or a blank package count fails that file. Name the row and the field. A blank weight is not zero. Continue with the other references.
- One bad file does not stop the batch.

## Design

### File

`{reference}_{revision}_{farmerId}_{stage}.xlsx`

`reference`, `revision`, and `farmerId` are positive integers. `stage` is `A`, `B`, or `C` (כניסה למיון ראשוני, כניסה למיון סופי, העברה למיון סופי). The farmer id is looked up in the bundled table. The sheet does not contain the farmer name. The reference range in the note is not checked.

One worksheet, named `גיליון1`. Row 1 must be the headers from the note. Each later row is one pallet, in sheet order. A fully empty row fails the file. Columns B, E, and G must be empty. Column J must be `1`. Column A is `1` for stage `A` and `2` for `B` or `C`, the same on every row. Column D equals the reference in the file name, the same on every row. Column C is `dd/mm/yyyy`, the same on every row, and becomes `received_on`. Column F is gross kilograms, read as displayed text and parsed with `parseKilogramsToGrams` and the pallet gross-weight cap (three decimal places, integer grams). Column I is the package count. Columns H, K, L, and M are the yield id, pallet-type id, package-type id, and pallet number.

An id that is not in the bundled table fails that file. The table is the one in the Excel note (not the older `lookups.md` snapshot), stored as a TypeScript module. Hebrew names only.

A file may contain at most 500 data rows, the same cap as one pallet save. The batch accepts at most 100 files and 8 MB. Each file must be a real xlsx zip and at most 1 MB. The parser stops at the row cap.

### Names

Compare and create with the exact Hebrew name.

| Table | When the active name is missing |
| --- | --- |
| Grower | Create the name when the set is saved, if this user may write growers. No extra prompt. The table has no weight. |
| Yield type | Create the name when the set is saved, if this user may write yield types. No extra prompt. |
| Package type | Hold every set that uses it. Ask once for טרה (ק״ג), משקל נטו (ק״ג), כמות מומלצת במשטח מלא, and נספר במלאי המגדל. The three measurements can be left empty. The inventory checkbox starts checked. |
| Pallet type | Hold every set that uses it. Ask once for טרה (ק״ג). The tare is required, as on the pallet-type screen. |

The same new name is one prompt, even when several files use it. The fields and the validation are the ones `createReference` already uses. Nothing on the type is invented from the workbook.

Those sets stay unsaved until the user submits the prompts. The submit creates the types with the entered values, then classifies the held sets: a new reference is saved, an identical active set is skipped, and a different active set becomes a conflict. The pallet save therefore stores the tare the user just entered. A tare filled in later would leave these active pallets on the old tare until someone saves them again.

Closing the prompt without submitting saves nothing and creates no type. Sets that do not use a new package type or pallet type are classified in the first request.

An inactive row with that name is not a match and is not reactivated. Fail that file and name the inactive row. The user turns it back on from the table screen.

Growers and yield types are created through `createReference` only when the set is actually saved. A skipped identical file, a dismissed conflict, and an abandoned type prompt create nothing. A set that fails after the name was created can leave that name in place. It is an ordinary active row and can be deactivated from the table screen.

### Skipped files

The result has a list titled קבצים שדולגו. One row per skipped file. The name is shown in `<bdi dir="ltr">`. The reason is Hebrew. One file has one reason. The row does not collapse several files into their reference number. Two selected files can share a name, and then the list has two rows.

| Reason | When |
| --- | --- |
| נבחר קובץ חדש יותר, and that file’s name | This file’s generate number is lower, and the highest file was accepted for classification. |
| אותו מספר תעודה ואותו מספר העתק כמו קובץ אחר, and the other names | This file ties the highest generate number. Every file in the tie is listed. |
| מספר ההעתק הגבוה ביותר כפול, ולכן עותק זה לא נבחר | This file is older, and the highest number is a tie. |
| הקובץ החדש יותר לא יובא, ולכן עותק זה לא נבחר, and the newer file’s name | This file is older, and the newest file failed. The newer file is on the failure list with its own reason. It is not replaced by this copy. |
| הסט כבר קיים באותו תוכן | This is the chosen file, and the active set already matches it. |

A file that is waiting for a type prompt, waiting for conflict confirmation, or rejected for a broken sheet is not on this list. A rejection is one row on the failure list, with the file name and the reason, including the row and the field when a weight or a package count is blank.

### What happens to each chosen file

Load the active set with that reference number. A voided set does not count. A set this user cannot see is not opened and is not diffed. If the insert then hits the unique reference, the file fails with the existing “reference taken” result.

| Active set | Result |
| --- | --- |
| None | Save now, through `createPalletSet`. |
| Same kind, grower name, date, and the same pallets | Skip. Report that it is already there. Write nothing. |
| Anything else, and the user can write both the current set and the file’s grower and kind | Do not write. Show a diff and wait for confirmation of this set. |
| Anything else, and the user cannot write it | Show that it differs and that this account cannot update it. Write nothing. |

Two pallets are the same when the pallet number, yield name, package name, pallet-type name, package count, and gross weight match. Row order does not matter. Matching is by pallet number. A number only in the file is an add. A number only in the set is a removal. A shared number with different fields is a change, and the existing pallet keeps its UUID.

A pallet number that belongs to a different active set of that grower fails that file with the existing pallet-number conflict. It is not a review.

### Confirming a conflict

The result lists created sets (with a link), the skipped-file list, failures, conflicts, and one form for the new package and pallet types. Each conflict shows the reference and the header and pallet differences. The actions are להשאיר את הקיים and לעדכן לפי הקובץ. There is no “update all”.

The type form is one section per new name, with the Hebrew name filled in and not editable. Submitting it posts the held sets’ Hebrew names and numbers together with the type fields. The server checks the session and the reference write grant, validates the fields, creates the types, and only then classifies the held sets. An invalid tare writes nothing. A user who cannot write that table never sees a prompt for it. The file is listed as failed.

לעדכן לפי הקובץ posts the parsed Hebrew names and numbers, not database ids. The server checks the session, validates again, resolves the names again, reloads the active set, and writes only when that set still differs. Header changes and pallet adds, updates, and removals run in one transaction, reusing the existing net-weight, audit, and revision checks. A revision mismatch writes nothing and asks the user to import again.

The raw file is not kept. Refreshing the result page drops unconfirmed conflicts. The user selects the files again.

### Screen

מיון ראשוני, next to סט חדש, only when this user can write some set. The control is a real file input with `multiple`, limited to `.xlsx`, and a submit button labeled ייבוא מאקסל. The voided list has no import. The form uses `useActionState`. Expected failures stay on the result in Hebrew. Numbers and dates sit in `<bdi dir="ltr">`.

The Server Action body limit is raised from the default 1 MB to 8 MB via `experimental.serverActions.bodySizeLimit`. The installed Next.js 16.4.3 types put that key on `experimental.serverActions`. The docs checked for this plan are Next.js 16.4.5. The action still rejects a batch over 100 files, a file over 1 MB, and a body that is not the expected file field.

This adds the `exceljs` dependency (MIT, server-only import). SheetJS is not used.

## Risks

- The upload is untrusted. Authenticate, then cap the count, the bytes, and the rows before trusting cells. Parse on the server. Do not write the file to disk. Do not follow a sheet link or an external workbook part.
- A hidden set must not appear in a diff. Reference-taken is the same result the user already gets from a colliding number.
- Creating a grower or a type from a file uses the reference write check inside `createReference`. A pallet-set grant alone cannot invent names.
- Raising the Server Action body limit to 8 MB applies to every action, not only import. The packing-house app is signed in and self-hosted. The import action still enforces its own caps.
- `exceljs` expands a zip. The 1 MB file cap and the 500-row stop are the bounds. If a file still expands without bound, stop the parse and fail that file.
- Import writes sets one at a time, on the same tables. Do not run those writes in parallel.
- A held set is saved only after its new package and pallet types exist, so the first save uses the tare from the prompt. Do not insert those types with an empty or zero tare and correct them afterward.

## Tasks

### 1. Parse a batch and keep the newest file

Done. Pure module, no database. Read one workbook into a typed set, reject a file that breaks the format, group by reference, and keep the highest generate number.

Files: `lib/pallet-sets/agroline-lookups.ts`, `lib/pallet-sets/excel-import.ts`, `lib/pallet-sets/excel-import.test.ts`, `package.json`, `package-lock.json`.

Acceptance: `npm test` covers a valid `A` file, a `B`/`C` transit code, a blank weight, a bad header, an unknown id, and a row past 500. A lower generate number is returned as skipped with the kept file’s name. Both files in a tie are skipped, and an older file beside that tie is skipped with the tie reason. When the newest file is invalid, it is a failure and each older file is skipped with the newer file’s name. `npm run typecheck` passes.

Depends on: none.

### 2. Save new sets and classify the rest

Done. `importPalletSets` saves a new reference, skips an identical set, and returns conflicts and missing package or pallet types without writing them.

Service `importPalletSets(actor, files)` in `lib/services/pallet-sets.ts` (or `lib/services/pallet-set-import.ts` if that file would pass ~250 lines). It uses the parser, `createReference`, and `createPalletSet`. It returns created, skipped files with reasons, failed files with reasons, and conflicts. It does not apply a conflict.

Files: the service, `lib/services/pallet-set-import.test.ts`, and the parser module if a type needs exporting.

Acceptance: tests on local Postgres. A new file creates the set and a missing grower when the actor may write growers. The same file again is skipped and does not add a second set. A changed weight is returned as a conflict and the stored set is unchanged. A missing package type or pallet type returns the set as waiting and creates no type. An actor without reference write does not gain a grower or a type. A second, older revision is one skipped row naming the file that was kept. An identical chosen file is one skipped row whose reason is that the set is already there. `npm test` and `npm run typecheck` pass.

Depends on: task 1.

### 3. Import from מיון ראשוני

Done. The list shows ייבוא מאקסל. Submitting shows the Hebrew summary. Conflicts are listed as waiting, with their diff, and cannot be applied yet. New package and pallet types are named and cannot be filled in yet.

Files: `features/pallet-sets/pallet-set-list.tsx`, a small client file input, a Server Action, `next.config.ts`.

Acceptance: a user who cannot write sets does not see the control. A batch with one new file and one bad file creates the good set and shows the bad file’s name and reason in Hebrew. A batch with an older copy shows that file under קבצים שדולגו with the reason. Body limit in config is `8mb`. `npm run typecheck` and `npm run lint` pass.

Depends on: task 2.

### 4. Ask for the new type’s tare and details

One form on the import result, one section per new package type or pallet type. Submitting creates those types through `createReference`, then classifies and saves the held sets. Pallet tare is required. Package tare, package net weight, and the recommended count may be empty. The inventory checkbox starts checked.

Files: the import service, the result UI, `features/reference-data/reference-fields.tsx` only if a field can be reused without pulling the table screen into this form.

Acceptance: a batch that needs a new pallet type creates no set until the form is submitted with a tare. The saved pallet’s tare equals that value. Leaving the package measurements empty creates the package type with empty measurements. A second file that uses the same new name produces one section. An invalid tare creates nothing. `npm test`, `npm run typecheck`, and `npm run lint` pass.

Depends on: task 3.

### 5. Confirm one conflicting set

לעדכן לפי הקובץ writes that set in one transaction. להשאיר את הקיים writes nothing. A stale revision writes nothing.

Files: the import service, the result UI, a service test for the apply.

Acceptance: applying a weight change updates that pallet and keeps its id. Dismissing leaves the set unchanged. A set saved by someone else between the summary and the confirm is rejected. A user who can read the set and cannot write it sees the diff and no update button. A held set that differs from the active set after its types are created is confirmed here, not saved by the type form. `npm test`, `npm run typecheck`, and `npm run lint` pass.

Depends on: task 4.
