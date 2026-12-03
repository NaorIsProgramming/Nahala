"use client";

import { CircleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";

import { REFERENCE_NAME_MAX_LENGTH } from "@/lib/reference-limits";

import type { ReferenceActionState } from "./action-state";
import { nextFieldValues, type ReferenceFormValues } from "./form-values";

const fieldClassName =
  "min-h-11 w-full rounded-md border border-input bg-surface px-3 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60";

export function FormError({ id, message }: { id: string; message: string }): ReactNode {
  return (
    <p
      id={id}
      role="alert"
      className="flex items-start gap-2 text-base leading-normal text-danger"
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2} />
      {message}
    </p>
  );
}

export function ReferenceFields({
  idPrefix,
  state,
  hasTare,
  tareRequired,
  hasInventory,
  hasPackageMeasures,
  defaultName,
  defaultTare,
  defaultNetWeight,
  defaultRecommended,
  defaultInventory,
  clearOnSuccess,
  disabled,
  nameScope = "",
  nameReadOnly = false,
}: {
  idPrefix: string;
  state: ReferenceActionState;
  hasTare: boolean;
  tareRequired: boolean;
  hasInventory: boolean;
  hasPackageMeasures: boolean;
  defaultName?: string;
  defaultTare?: string | null;
  defaultNetWeight?: string | null;
  defaultRecommended?: string | null;
  defaultInventory?: boolean | null;
  clearOnSuccess: boolean;
  disabled: boolean;
  nameScope?: string;
  nameReadOnly?: boolean;
}): ReactNode {
  const errorId = `${idPrefix}-error`;
  const hasError = state.status === "error";
  const nameInvalid = hasError && state.field === "name";
  const tareInvalid = hasError && state.field === "tareKilograms";
  const netInvalid = hasError && state.field === "netWeightKilograms";
  const recommendedInvalid = hasError && state.field === "recommendedPackageAmount";
  const describedBy = hasError ? errorId : undefined;
  const [values, setValues] = useState<ReferenceFormValues>(() => ({
    name: defaultName ?? "",
    tareKilograms: defaultTare ?? "",
    netWeightKilograms: defaultNetWeight ?? "",
    recommendedPackageAmount: defaultRecommended ?? "",
    countsInGrowerInventory: defaultInventory !== false,
  }));
  const [seenState, setSeenState] = useState(state);
  let shown = values;
  if (state !== seenState) {
    shown = nextFieldValues(values, state, clearOnSuccess);
    setSeenState(state);
    setValues(shown);
  }

  return (
    <>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${idPrefix}-name`} className="text-base font-medium text-foreground">
          שם
        </label>
        <input
          id={`${idPrefix}-name`}
          name={`${nameScope}name`}
          required
          maxLength={REFERENCE_NAME_MAX_LENGTH}
          autoComplete="off"
          value={shown.name}
          onChange={(event) => {
            setValues((current) => ({ ...current, name: event.target.value }));
          }}
          readOnly={nameReadOnly}
          disabled={disabled}
          aria-invalid={nameInvalid}
          aria-describedby={nameInvalid ? describedBy : undefined}
          className={fieldClassName}
        />
      </div>
      {hasTare ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${idPrefix}-tare`} className="text-base font-medium text-foreground">
            טרה (ק״ג)
          </label>
          <input
            id={`${idPrefix}-tare`}
            name={`${nameScope}tareKilograms`}
            required={tareRequired}
            inputMode="decimal"
            autoComplete="off"
            dir="ltr"
            value={shown.tareKilograms}
            onChange={(event) => {
              setValues((current) => ({
                ...current,
                tareKilograms: event.target.value,
              }));
            }}
            disabled={disabled}
            aria-invalid={tareInvalid}
            aria-describedby={tareInvalid ? describedBy : undefined}
            className={`${fieldClassName} tabular-nums`}
          />
        </div>
      ) : null}
      {hasPackageMeasures ? (
        <>
          <div className="flex flex-col gap-2">
            <label
              htmlFor={`${idPrefix}-net`}
              className="text-base font-medium text-foreground"
            >
              משקל נטו (ק״ג)
            </label>
            <input
              id={`${idPrefix}-net`}
              name={`${nameScope}netWeightKilograms`}
              inputMode="decimal"
              autoComplete="off"
              dir="ltr"
              value={shown.netWeightKilograms}
              onChange={(event) => {
                setValues((current) => ({
                  ...current,
                  netWeightKilograms: event.target.value,
                }));
              }}
              disabled={disabled}
              aria-invalid={netInvalid}
              aria-describedby={netInvalid ? describedBy : undefined}
              className={`${fieldClassName} tabular-nums`}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label
              htmlFor={`${idPrefix}-recommended`}
              className="text-base font-medium text-foreground"
            >
              כמות מומלצת במשטח מלא
            </label>
            <input
              id={`${idPrefix}-recommended`}
              name={`${nameScope}recommendedPackageAmount`}
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              value={shown.recommendedPackageAmount}
              onChange={(event) => {
                setValues((current) => ({
                  ...current,
                  recommendedPackageAmount: event.target.value,
                }));
              }}
              disabled={disabled}
              aria-invalid={recommendedInvalid}
              aria-describedby={recommendedInvalid ? describedBy : undefined}
              className={`${fieldClassName} tabular-nums`}
            />
          </div>
        </>
      ) : null}
      {hasInventory ? (
        <label className="flex min-h-11 items-center gap-3 text-base text-foreground">
          <input
            type="checkbox"
            name={`${nameScope}countsInGrowerInventory`}
            value="true"
            checked={shown.countsInGrowerInventory}
            onChange={(event) => {
              setValues((current) => ({
                ...current,
                countsInGrowerInventory: event.target.checked,
              }));
            }}
            disabled={disabled}
            className="size-5 accent-primary"
          />
          נספר במלאי המגדל
        </label>
      ) : null}
      {hasError && state.message ? <FormError id={errorId} message={state.message} /> : null}
    </>
  );
}
