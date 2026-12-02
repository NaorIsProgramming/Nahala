# 16 — Import from מיון ראשוני

Status: not started. Excel-import task 3. Depends on 15. Do not start 17.

## Goal

A signed-in user who can write some set can submit many `.xlsx` files from מיון ראשוני and see the Hebrew summary. Conflicts and new package or pallet types are listed and cannot be completed yet.

## Read first

- `docs/project/STATE.md`
- `docs/project/plans/pallet-set-excel-import.md` (Screen, and the Server Action body limit)
- `docs/project/tasks/15-excel-import-save.md`
- `features/pallet-sets/pallet-set-list.tsx`, an existing Server Action in that feature, `next.config.ts`
- `.cursor/rules/brand-design.mdc`

Look up the installed Next.js docs for `experimental.serverActions.bodySizeLimit` and `useActionState` before writing them. The installed Next.js is 16.4.3. The plan checked 16.4.5 and recorded that the key is `experimental.serverActions.bodySizeLimit`.

## Acceptance

- A user who cannot write sets does not see the control. The voided list has no import.
- A batch with one new file and one bad file creates the good set and shows the bad file’s name and reason in Hebrew. A batch with an older copy shows that file under קבצים שדולגו with the reason.
- The body limit in config is `8mb`. The action still rejects more than 100 files, a file over 1 MB, and a body that is not the expected file field.
- Browser, light and dark. `npm run typecheck` and `npm run lint` pass. `security-reviewer` has reviewed the action.

## Scope

The list shows ייבוא מאקסל next to סט חדש, only when this user can write some set. The control is a real file input with `multiple`, limited to `.xlsx`, and a submit button. The form uses `useActionState`. The action calls `importPalletSets`.

## Constraints

- Hebrew, RTL, logical utilities, tokens, both themes. File names, numbers, and dates sit in `<bdi dir="ltr">`.
- Expected failures stay on the result in Hebrew. Do not show parser exception text.
- Conflicts show the reference and the diff and have no update button yet. New package and pallet types are named and have no inputs yet.
- Do not store the workbook.

## Security and performance

- `auth.api.getSession` (the project helper in `lib/session.ts`) before any parse. Reject a signed-out caller.
- Raising the body limit applies to every Server Action. Keep the import action’s own caps.
- The client component is only the file input. The result can stay a server-rendered view.

## Do not touch

Conflict apply, the tare form’s submit, schema, and `/api/v1`.

## Report when done

Files changed, the real browser, typecheck, and lint results, and the config key you set. Do not start 17.
