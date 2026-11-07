"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import type { AuditSubjectType } from "@/db/schema/audit";

import { HistoryEvents } from "./history-events";
import { loadHistoryAction, type HistoryActionResult } from "./load-history";

export type HistoryDialogSection = {
  key: string;
  subjectType: AuditSubjectType;
  subjectId: string | null;
  label: string;
  labelValue?: string;
};

type SectionState = { status: "loading" } | { status: "unsaved" } | HistoryActionResult;

export function HistoryDialog({
  title,
  sections,
  onClose,
}: {
  title: string;
  sections: HistoryDialogSection[];
  onClose: () => void;
}): ReactNode {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const requestId = useRef(0);
  const [states, setStates] = useState<Record<string, SectionState>>(() =>
    Object.fromEntries(
      sections.map((section) => [
        section.key,
        section.subjectId === null
          ? ({ status: "unsaved" } satisfies SectionState)
          : ({ status: "loading" } satisfies SectionState),
      ]),
    ),
  );

  useEffect(() => {
    const current = requestId.current + 1;
    requestId.current = current;
    closeRef.current?.focus();

    const saved = sections.filter((section) => section.subjectId !== null);
    void Promise.all(
      saved.map(async (section) => {
        try {
          const result = await loadHistoryAction({
            subjectType: section.subjectType,
            subjectId: section.subjectId,
          });
          return [section.key, result] as const;
        } catch {
          return [
            section.key,
            { status: "error", message: "לא הצלחנו לטעון את ההיסטוריה. נסו שוב." },
          ] as const;
        }
      }),
    ).then((loaded) => {
      if (requestId.current !== current) {
        return;
      }
      setStates((previous) => ({ ...previous, ...Object.fromEntries(loaded) }));
    });

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      requestId.current += 1;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, sections]);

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
        className="relative flex max-h-[min(40rem,calc(100dvh-5rem))] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-surface p-4"
      >
        <div className="flex items-center gap-2">
          <h2 id={titleId} className="min-w-0 flex-1 text-xl font-semibold tracking-tight">
            {title}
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
        {sections.map((section) => (
          <section key={section.key} className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="text-base font-medium text-foreground">
              {section.label}
              {section.labelValue !== undefined ? (
                <>
                  {" "}
                  <bdi dir="ltr" className="tabular-nums">
                    {section.labelValue}
                  </bdi>
                </>
              ) : null}
            </h3>
            <SectionBody state={states[section.key] ?? { status: "loading" }} />
          </section>
        ))}
      </div>
    </div>,
    document.body,
  );
}

function SectionBody({ state }: { state: SectionState }): ReactNode {
  if (state.status === "unsaved") {
    return <p className="text-base leading-normal text-muted">אין היסטוריה למשטח שטרם נשמר.</p>;
  }
  return <HistoryEvents state={state} />;
}
