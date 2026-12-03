"use client";

import { useActionState, type ReactNode } from "react";

import { ReferenceFields } from "@/features/reference-data/reference-fields";
import type { ReferenceActionState } from "@/features/reference-data/action-state";

import { completeImportTypesAction } from "./import-action";
import { ImportResult } from "./import-result";
import { primaryButtonClassName } from "./classes";
import { FormError } from "./form-error";
import {
  idleImportTypesActionState,
  type ImportTypesActionState,
  type ImportWaitingView,
} from "./import-state";

const sectionClassName = "flex flex-col gap-3 rounded-lg border border-border bg-background p-4";

export function ImportTypesForm({ waiting }: { waiting: ImportWaitingView[] }): ReactNode {
  const [state, formAction, pending] = useActionState(
    completeImportTypesAction,
    idleImportTypesActionState,
  );
  if (state.status === "done") {
    return <ImportResult result={state.result} />;
  }

  const packageNames = unique(waiting.flatMap((file) => file.missingPackageTypes));
  const palletNames = unique(waiting.flatMap((file) => file.missingPalletTypes));

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="sets" value={JSON.stringify(waiting.map((file) => file.parsed))} />
      {packageNames.length > 0 ? (
        <section className={sectionClassName}>
          <h2 className="text-base font-medium text-foreground">סוגי אריזה חדשים</h2>
          {packageNames.map((name, index) => (
            <ReferenceFields
              key={name}
              idPrefix={`import-package-${String(index)}`}
              nameScope={`packageType.${String(index)}.`}
              nameReadOnly
              defaultName={name}
              state={sectionState(state, `packageType:${name}`)}
              hasTare
              tareRequired={false}
              hasInventory
              hasPackageMeasures
              defaultInventory
              clearOnSuccess={false}
              disabled={pending}
            />
          ))}
        </section>
      ) : null}
      {palletNames.length > 0 ? (
        <section className={sectionClassName}>
          <h2 className="text-base font-medium text-foreground">סוגי משטח חדשים</h2>
          {palletNames.map((name, index) => (
            <ReferenceFields
              key={name}
              idPrefix={`import-pallet-${String(index)}`}
              nameScope={`palletType.${String(index)}.`}
              nameReadOnly
              defaultName={name}
              state={sectionState(state, `palletType:${name}`)}
              hasTare
              tareRequired
              hasInventory={false}
              hasPackageMeasures={false}
              clearOnSuccess={false}
              disabled={pending}
            />
          ))}
        </section>
      ) : null}
      <ul className="flex flex-col gap-2">
        {waiting.map((file, index) => (
          <li key={`${file.fileName}-${String(index)}`} className="text-base text-foreground">
            <bdi dir="ltr">{file.fileName}</bdi>
            <span>
              {" "}
              תעודה{" "}
              <bdi dir="ltr" className="tabular-nums">
                {file.referenceNumber}
              </bdi>
            </span>
          </li>
        ))}
      </ul>
      {state.status === "error" && state.section === undefined ? (
        <FormError id="import-types-error" message={state.message} />
      ) : null}
      <button type="submit" className={primaryButtonClassName} disabled={pending}>
        {pending ? "שומר…" : "שמירת הסוגים"}
      </button>
    </form>
  );
}

function sectionState(state: ImportTypesActionState, section: string): ReferenceActionState {
  if (state.status === "error" && state.section === section) {
    return {
      status: "error",
      message: state.message,
      ...(state.field === undefined ? {} : { field: state.field }),
    };
  }
  return { status: "idle" };
}

function unique(values: string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right, "he"));
}
