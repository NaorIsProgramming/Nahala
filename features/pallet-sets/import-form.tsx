"use client";

import { useActionState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { importPalletSetsAction } from "./import-action";
import { ImportResult } from "./import-result";
import { idleImportActionState, type ImportActionState } from "./import-state";
import { primaryButtonClassName } from "./classes";
import { FormError } from "./form-error";

export function ImportPalletSetsForm(): ReactNode {
  const [state, formAction, pending] = useActionState(
    importPalletSetsAction,
    idleImportActionState,
  );

  return (
    <>
      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <label htmlFor="pallet-set-excel-files" className="text-base font-medium text-foreground">
          קבצי אקסל
        </label>
        <input
          id="pallet-set-excel-files"
          name="files"
          type="file"
          accept=".xlsx"
          multiple
          required
          aria-describedby={state.status === "error" ? "pallet-set-import-error" : undefined}
          className="max-w-full text-base text-foreground file:me-3 file:inline-flex file:min-h-11 file:items-center file:rounded-md file:border file:border-input file:bg-surface file:px-4 file:text-base file:font-medium file:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
        <button type="submit" className={primaryButtonClassName} disabled={pending}>
          {pending ? "מייבא…" : "ייבוא מאקסל"}
        </button>
      </form>
      <ImportOutcome state={state} />
    </>
  );
}

function ImportOutcome({ state }: { state: ImportActionState }): ReactNode {
  if (state.status === "idle" || typeof document === "undefined") {
    return null;
  }
  const slot = document.getElementById("pallet-set-import-result");
  if (slot === null) {
    return null;
  }
  const outcome =
    state.status === "error" ? (
      <FormError id="pallet-set-import-error" message={state.message} />
    ) : (
      <ImportResult result={state.result} />
    );
  return createPortal(outcome, slot);
}
