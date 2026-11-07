"use client";

import { useState, type ReactNode } from "react";

import { HistoryDialog, type HistoryDialogSection } from "@/features/audit/history-dialog";

import { secondaryButtonClassName } from "./classes";

type SelectedPallet = {
  id: string | null;
  palletNumber: string;
};

export function PalletHistoryButton({
  pallets,
  disabled,
}: {
  pallets: SelectedPallet[];
  disabled: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  if (pallets.length === 0) {
    return null;
  }

  const sections: HistoryDialogSection[] = pallets.map((pallet, index) => {
    const number = pallet.palletNumber.trim();
    return {
      key: pallet.id ?? `new-${index}`,
      subjectType: "pallet",
      subjectId: pallet.id,
      label: number.length > 0 ? "משטח" : "משטח בלי מספר",
      ...(number.length > 0 ? { labelValue: number } : {}),
    };
  });

  return (
    <>
      <button
        type="button"
        className={secondaryButtonClassName}
        disabled={disabled}
        onClick={() => {
          setOpen(true);
        }}
      >
        היסטוריה
      </button>
      {open ? (
        <HistoryDialog
          title="היסטוריית משטחים"
          sections={sections}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
