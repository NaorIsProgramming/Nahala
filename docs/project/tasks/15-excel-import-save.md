# 15 — Save new sets and classify the rest

Status: not started. Excel-import task 2. Depends on 14. Do not start 16.

## Goal

`importPalletSets(actor, files)` turns a parsed batch into created sets, skipped files, failed files, and conflicts. It saves a new reference. It does not apply a conflict or ask for a tare.

## Read first

- `docs/project/STATE.md`
- `docs/project/plans/pallet-set-excel-import.md` (Names, What happens to each chosen file)
- `docs/project/tasks/14-excel-import-parse.md`
- `lib/pallet-sets/excel-import.ts`, `lib/services/pallet-sets.ts`, `lib/services/reference-data.ts`, `lib/access.ts`
- `lib/services/pallet-sets.test.ts` for the local Postgres test setup

## Acceptance

- Tests on local Postgres. A new file creates the set and a missing grower when the actor may write growers. The same file again is skipped and does not add a second set. A changed weight is a conflict and the stored set is unchanged.
- A missing package type or pallet type returns the set as waiting and creates no type. An actor without that reference write does not gain a grower or a type.
- A second, older revision is one skipped row naming the file that was kept. An identical chosen file is one skipped row whose reason is that the set is already there.
- `npm test` and `npm run typecheck` pass.

## Scope

Prefer `lib/services/pallet-set-import.ts` when `lib/services/pallet-sets.ts` would pass ~250 lines. The service calls the task 14 parser, `createReference`, and `createPalletSet`. It checks the actor inside the service.

## Constraints

- Match grower, yield, package, and pallet type by the exact Hebrew name. Create a missing grower or yield type only when the set is actually saved and the actor may write that table. Do not create a package type or pallet type in this task.
- An inactive row with that name is not a match. Fail that file and name the inactive row.
- A voided set does not count. A set this actor cannot see is not opened and is not diffed. A unique-reference collision is the existing reference-taken failure.
- Two pallets match on pallet number, yield name, package name, pallet-type name, package count, and gross weight. Row order does not matter.
- A pallet number that belongs to a different active set of that grower is the existing pallet-number conflict, not a review.
- Writes run one set at a time, not in parallel. Growers and yield types are created through `createReference` only for a set that is saved.

## Security and performance

- Authenticate nothing here; the caller will. The service still receives an actor and scopes every read with `scopeForSets` and the reference write checks.
- Do not log file bytes. Do not keep the workbook after the call returns.

## Do not touch

The מיון ראשוני screen, `next.config.ts`, conflict apply, and the tare prompt. No migration.

## Report when done

Files changed, the real test and typecheck results, and any case the plan did not decide. Do not start 16.
