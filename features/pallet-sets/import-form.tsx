"use client";

import { X } from "lucide-react";
import { useActionState, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { importPalletSetsAction } from "./import-action";
import { ImportResult } from "./import-result";
import { idleImportActionState, type ImportActionState } from "./import-state";
import { primaryButtonClassName, secondaryButtonClassName } from "./classes";
import { FormError } from "./form-error";

export function ImportPalletSetsForm(): ReactNode {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(
    importPalletSetsAction,
    idleImportActionState,
  );
  const close = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <>
      <button type="button" className={secondaryButtonClassName} onClick={() => setOpen(true)}>
        ייבוא מאקסל
      </button>
      {open ? (
        <ImportDialog state={state} formAction={formAction} pending={pending} onClose={close} />
      ) : null}
    </>
  );
}

function ImportDialog({
  state,
  formAction,
  pending,
  onClose,
}: {
  state: ImportActionState;
  formAction: (formData: FormData) => void;
  pending: boolean;
  onClose: () => void;
}): ReactNode {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 py-10">
      <button
        type="button"
        aria-label="סגירה"
        className="absolute inset-0 bg-foreground/20"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[min(40rem,calc(100dvh-5rem))] w-full max-w-3xl flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-surface p-4"
      >
        <div className="flex items-center gap-2">
          <h2 id={titleId} className="min-w-0 flex-1 text-xl font-semibold tracking-tight">
            ייבוא מאקסל
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="סגירה"
            onClick={onClose}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X aria-hidden="true" className="size-5" strokeWidth={2} />
          </button>
        </div>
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
        {state.status === "error" ? (
          <FormError id="pallet-set-import-error" message={state.message} />
        ) : null}
        {state.status === "done" ? <ImportResult result={state.result} /> : null}
      </div>
    </div>,
    document.body,
  );
}
