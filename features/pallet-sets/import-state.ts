export type ImportNoticeView = {
  fileName: string;
  reason: string;
  reasonFileNames: string[];
};

export type ImportHeaderField = "kind" | "growerName" | "receivedOn";

export type ImportHeaderChangeView = {
  field: ImportHeaderField;
  from: string;
  to: string;
};

export type ImportPalletField =
  | "yieldName"
  | "packageTypeName"
  | "palletTypeName"
  | "packageAmount"
  | "grossWeightGrams";

export type ImportPalletFieldChangeView = {
  field: ImportPalletField;
  from: string | number;
  to: string | number;
};

export type ImportPalletChangeView =
  | {
      change: "add" | "remove";
      palletNumber: number;
      yieldName: string;
      packageTypeName: string;
      palletTypeName: string;
      packageAmount: number;
      grossWeightGrams: number;
    }
  | {
      change: "update";
      palletNumber: number;
      fields: ImportPalletFieldChangeView[];
    };

export type ImportConflictView = {
  fileName: string;
  referenceNumber: number;
  canUpdate: boolean;
  header: ImportHeaderChangeView[];
  pallets: ImportPalletChangeView[];
};

export type ImportWaitingView = {
  fileName: string;
  referenceNumber: number;
  missingPackageTypes: string[];
  missingPalletTypes: string[];
};

export type ImportCreatedView = {
  fileName: string;
  id: string;
  referenceNumber: number;
};

export type ImportDoneView = {
  created: ImportCreatedView[];
  skipped: ImportNoticeView[];
  failed: ImportNoticeView[];
  conflicts: ImportConflictView[];
  waiting: ImportWaitingView[];
};

export type ImportActionState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; result: ImportDoneView };

export const idleImportActionState: ImportActionState = { status: "idle" };
