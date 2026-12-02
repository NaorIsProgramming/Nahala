# 18 — Confirm one conflicting set

Status: not started. Excel-import task 5. Depends on 17.

## Goal

לעדכן לפי הקובץ writes that one set in one transaction. להשאיר את הקיים writes nothing. A stale revision writes nothing.

## Read first

- `docs/project/STATE.md`
- `docs/project/plans/pallet-set-excel-import.md` (Confirming a conflict)
- The import service, the result UI, and `lib/services/pallet-sets.ts` header and pallet writes
- `lib/services/audit.ts` only to confirm the existing audit write is reused

## Acceptance

- Applying a weight change updates that pallet and keeps its id. Dismissing leaves the set unchanged.
- A set saved by someone else between the summary and the confirm is rejected and nothing is written.
- A user who can read the set and cannot write it sees the diff and no update button.
- A held set that differs from the active set after its types are created is confirmed here, not saved by the type form.
- `npm test`, `npm run typecheck`, and `npm run lint` pass. Browser, light and dark. `security-reviewer` has reviewed the action.

## Scope

The confirm posts the parsed Hebrew names and numbers, not database ids. The server checks the session, validates again, resolves the names again, reloads the active set, and writes only when that set still differs. Header changes and pallet adds, updates, and removals run in one transaction and reuse the existing net-weight, audit, and revision checks.

There is no “update all”.

## Constraints

- The raw file is not kept. A revision mismatch asks the user to import again.
- A hidden set must not appear in the diff.
- Do not run set writes in parallel.

## Security and performance

- The confirm body is untrusted. Scope the reload with `scopeForSets` and `canWriteSet`. A set the actor cannot see is `NOT_FOUND`.
- One transaction for that set. Do not write the header and the pallets as two requests that can leave a partial update.

## Do not touch

`/api/v1`, un-void, and package balances. No migration unless a missing index is found. If you add one, `migration-reviewer` reads it before migrate.

## Report when done

Files changed, how the kept pallet id and the stale revision were checked, and the real test, typecheck, lint, and browser results.
