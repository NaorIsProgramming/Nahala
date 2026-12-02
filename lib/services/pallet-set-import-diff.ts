import type { PalletKind } from "@/lib/access-types";
import type { ParsedAgrolinePallet } from "@/lib/pallet-sets/excel-import";

export type ImportHeaderField = "kind" | "growerName" | "receivedOn";

export type ImportHeaderChange = {
  field: ImportHeaderField;
  from: string;
  to: string;
};

export type ImportPalletSnapshot = {
  palletNumber: number;
  yieldName: string;
  packageTypeName: string;
  palletTypeName: string;
  packageAmount: number;
  grossWeightGrams: number;
};

export type ImportPalletField = Exclude<keyof ImportPalletSnapshot, "palletNumber">;

export type ImportPalletChange =
  | { change: "add"; pallet: ImportPalletSnapshot }
  | { change: "remove"; palletId: string; pallet: ImportPalletSnapshot }
  | {
      change: "update";
      palletId: string;
      palletNumber: number;
      fields: { field: ImportPalletField; from: string | number; to: string | number }[];
    };

export type ImportSetSnapshot = {
  kind: PalletKind;
  growerName: string;
  receivedOn: string;
  pallets: (ImportPalletSnapshot & { id: string })[];
};

export type ImportDifference =
  | { identical: true }
  | { identical: false; header: ImportHeaderChange[]; pallets: ImportPalletChange[] }
  | { identical: false; duplicatePalletNumbers: number[] };

const PALLET_FIELDS = [
  "yieldName",
  "packageTypeName",
  "palletTypeName",
  "packageAmount",
  "grossWeightGrams",
] as const satisfies readonly ImportPalletField[];

/** Compare by pallet number. Row order is ignored. A stored duplicate number is reported. */
export function diffImportedSet(
  current: ImportSetSnapshot,
  incoming: {
    kind: PalletKind;
    growerName: string;
    receivedOn: string;
    pallets: readonly ParsedAgrolinePallet[];
  },
): ImportDifference {
  const header: ImportHeaderChange[] = [];
  if (current.kind !== incoming.kind) {
    header.push({ field: "kind", from: current.kind, to: incoming.kind });
  }
  if (current.growerName !== incoming.growerName) {
    header.push({ field: "growerName", from: current.growerName, to: incoming.growerName });
  }
  if (current.receivedOn !== incoming.receivedOn) {
    header.push({ field: "receivedOn", from: current.receivedOn, to: incoming.receivedOn });
  }

  const stored = new Map<number, ImportPalletSnapshot & { id: string }>();
  const storedDuplicates: number[] = [];
  for (const pallet of current.pallets) {
    if (stored.has(pallet.palletNumber)) {
      storedDuplicates.push(pallet.palletNumber);
    }
    stored.set(pallet.palletNumber, pallet);
  }
  if (storedDuplicates.length > 0) {
    return { identical: false, duplicatePalletNumbers: uniqueSorted(storedDuplicates) };
  }

  const pallets: ImportPalletChange[] = [];
  const incomingNumbers = new Set<number>();
  for (const pallet of incoming.pallets) {
    incomingNumbers.add(pallet.palletNumber);
    const existing = stored.get(pallet.palletNumber);
    if (!existing) {
      pallets.push({ change: "add", pallet: snapshot(pallet) });
      continue;
    }
    const fields = changedFields(existing, pallet);
    if (fields.length > 0) {
      pallets.push({
        change: "update",
        palletId: existing.id,
        palletNumber: pallet.palletNumber,
        fields,
      });
    }
  }
  for (const pallet of stored.values()) {
    if (!incomingNumbers.has(pallet.palletNumber)) {
      pallets.push({ change: "remove", palletId: pallet.id, pallet: snapshot(pallet) });
    }
  }

  pallets.sort((left, right) => palletNumberOf(left) - palletNumberOf(right));
  if (header.length === 0 && pallets.length === 0) {
    return { identical: true };
  }
  return { identical: false, header, pallets };
}

export function duplicatePalletNumbers(numbers: readonly number[]): number[] {
  const seen = new Set<number>();
  const duplicates: number[] = [];
  for (const number of numbers) {
    if (seen.has(number)) {
      duplicates.push(number);
    }
    seen.add(number);
  }
  return uniqueSorted(duplicates);
}

function changedFields(
  current: ImportPalletSnapshot,
  incoming: ParsedAgrolinePallet,
): { field: ImportPalletField; from: string | number; to: string | number }[] {
  const fields: { field: ImportPalletField; from: string | number; to: string | number }[] = [];
  for (const field of PALLET_FIELDS) {
    if (current[field] !== incoming[field]) {
      fields.push({ field, from: current[field], to: incoming[field] });
    }
  }
  return fields;
}

function snapshot(pallet: ImportPalletSnapshot): ImportPalletSnapshot {
  return {
    palletNumber: pallet.palletNumber,
    yieldName: pallet.yieldName,
    packageTypeName: pallet.packageTypeName,
    palletTypeName: pallet.palletTypeName,
    packageAmount: pallet.packageAmount,
    grossWeightGrams: pallet.grossWeightGrams,
  };
}

function palletNumberOf(change: ImportPalletChange): number {
  if (change.change === "update") {
    return change.palletNumber;
  }
  return change.pallet.palletNumber;
}

function uniqueSorted(numbers: readonly number[]): number[] {
  return [...new Set(numbers)].sort((left, right) => left - right);
}
