"use client";

import { useState, type ReactNode } from "react";

import { HistoryDialog } from "@/features/audit/history-dialog";

import { secondaryButtonClassName } from "./classes";

export function SetHistoryButton({ setId }: { setId: string }): ReactNode {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={secondaryButtonClassName}
        onClick={() => {
          setOpen(true);
        }}
      >
        היסטוריה של הסט
      </button>
      {open ? (
        <HistoryDialog
          title="היסטוריית הסט"
          sections={[{ key: setId, subjectType: "pallet_set", subjectId: setId, label: "הסט" }]}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
