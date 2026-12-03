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

export type ImportHeldPalletView = {
  palletNumber: number;
  yieldName: string;
  packageTypeName: string;
  palletTypeName: string;
  packageAmount: number;
  grossWeightGrams: number;
};

export type ImportHeldSetView = {
  fileName: string;
  referenceNumber: number;
  revision: number;
  growerName: string;
  kind: "A" | "B" | "C";
  receivedOn: string;
  pallets: ImportHeldPalletView[];
};

export type ImportWaitingView = {
  fileName: string;
  referenceNumber: number;
  missingPackageTypes: string[];
  missingPalletTypes: string[];
  parsed: ImportHeldSetView;
};

export type ImportTypesField =
  | "name"
  | "tareKilograms"
  | "netWeightKilograms"
  | "recommendedPackageAmount"
  | "countsInGrowerInventory";

export type ImportTypesActionState =
  | { status: "idle" }
  | { status: "error"; message: string; field?: ImportTypesField; section?: string }
  | { status: "done"; result: ImportDoneView };

export const idleImportTypesActionState: ImportTypesActionState = { status: "idle" };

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
