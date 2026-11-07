"use client";

import { useId, useRef, useState, type ReactNode } from "react";

import type { AuditSubjectType } from "@/db/schema/audit";

import { HistoryEvents } from "./history-events";
import { loadHistoryAction, type HistoryActionResult } from "./load-history";

type HistoryPanelProps = {
  subjectType: AuditSubjectType;
  subjectId: string;
  accessibleName: string;
};

type PanelState = { status: "idle" } | { status: "loading" } | HistoryActionResult;

const buttonClassName =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-input bg-surface px-4 text-base font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60";

export function HistoryPanel({
  subjectType,
  subjectId,
  accessibleName,
}: HistoryPanelProps): ReactNode {
  const panelId = useId();
  const requestId = useRef(0);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<PanelState>({ status: "idle" });

  async function handleToggle(): Promise<void> {
    if (open) {
      requestId.current += 1;
      setOpen(false);
      return;
    }

    const current = requestId.current + 1;
    requestId.current = current;
    setOpen(true);
    setState({ status: "loading" });
    try {
      const result = await loadHistoryAction({ subjectType, subjectId });
      if (requestId.current !== current) {
        return;
      }
      setState(result);
    } catch {
      if (requestId.current !== current) {
        return;
      }
      setState({ status: "error", message: "לא הצלחנו לטעון את ההיסטוריה. נסו שוב." });
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={accessibleName}
        onClick={() => {
          void handleToggle();
        }}
        className={buttonClassName}
      >
        היסטוריה
      </button>
      {open ? (
        <div id={panelId} role="region" aria-label={accessibleName} className="w-full">
          <HistoryEvents state={state.status === "idle" ? { status: "loading" } : state} />
        </div>
      ) : null}
    </div>
  );
}
