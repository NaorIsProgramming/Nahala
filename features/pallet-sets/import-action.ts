"use server";

import { revalidatePath } from "next/cache";

import { getActor } from "@/lib/access";
import { getSession } from "@/lib/session";
import { importPalletSets, type ImportPalletSetsResult } from "@/lib/services/pallet-set-import";
import { completeImportedTypes } from "@/lib/services/pallet-set-import-types";
import type { ImportPalletChange } from "@/lib/services/pallet-set-import-diff";

import { readImportForm } from "./import-files";
import { readImportTypesForm } from "./import-type-fields";
import type {
  ImportActionState,
  ImportDoneView,
  ImportNoticeView,
  ImportPalletChangeView,
  ImportTypesActionState,
  ImportTypesField,
} from "./import-state";
import { canWriteAnySet } from "./visibility";

const SIGN_IN_MESSAGE = "יש להתחבר מחדש";
const NO_WRITE_MESSAGE = "החשבון הזה לא יכול לייבא סטים.";
const FAILED_MESSAGE = "לא הצלחנו לייבא. נסו שוב.";

export async function importPalletSetsAction(
  _previous: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const session = await getSession();
  if (!session) {
    return { status: "error", message: SIGN_IN_MESSAGE };
  }

  const actor = await getActor();
  if (!actor || !canWriteAnySet(actor)) {
    return { status: "error", message: NO_WRITE_MESSAGE };
  }

  const read = await readImportForm(formData);
  if (!read.ok) {
    return { status: "error", message: read.message };
  }

  let imported: ImportPalletSetsResult;
  try {
    imported = await importPalletSets(actor, read.files);
  } catch (error) {
    console.error("pallet set import failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: FAILED_MESSAGE };
  }

  if (!imported.ok) {
    return { status: "error", message: imported.reason };
  }

  if (imported.created.length > 0) {
    revalidatePath("/app/pallet-sets");
    revalidatePath("/app/growers");
    revalidatePath("/app/yield-types");
  }

  return { status: "done", result: toDoneView(imported) };
}

export async function completeImportTypesAction(
  _previous: ImportTypesActionState,
  formData: FormData,
): Promise<ImportTypesActionState> {
  const session = await getSession();
  if (!session) {
    return { status: "error", message: SIGN_IN_MESSAGE };
  }

  const actor = await getActor();
  if (!actor || !canWriteAnySet(actor)) {
    return { status: "error", message: NO_WRITE_MESSAGE };
  }

  const read = readImportTypesForm(formData);
  if (!read.ok) {
    return { status: "error", message: read.message };
  }

  try {
    const completed = await completeImportedTypes(actor, read);
    if (!completed.ok) {
      return {
        status: "error",
        message: completed.reason,
        ...(completed.field === undefined ? {} : { field: completed.field satisfies ImportTypesField }),
        ...(completed.section === undefined ? {} : { section: completed.section }),
      };
    }
    if (completed.created.length > 0) {
      revalidatePath("/app/pallet-sets");
      revalidatePath("/app/growers");
      revalidatePath("/app/yield-types");
    }
    revalidatePath("/app/package-types");
    revalidatePath("/app/pallet-types");
    return { status: "done", result: toDoneView(completed) };
  } catch (error) {
    console.error("pallet set import types failed", error instanceof Error ? error.name : "unknown");
    return { status: "error", message: FAILED_MESSAGE };
  }
}

function toDoneView(result: Extract<ImportPalletSetsResult, { ok: true }>): ImportDoneView {
  return {
    created: result.created.map((created) => ({
      fileName: created.fileName,
      id: created.id,
      referenceNumber: created.referenceNumber,
    })),
    skipped: result.skipped.map(toNotice),
    failed: result.failed.map(toNotice),
    conflicts: result.conflicts.map((conflict) => ({
      fileName: conflict.fileName,
      referenceNumber: conflict.referenceNumber,
      canUpdate: conflict.canUpdate,
      header: conflict.header.map((change) => ({
        field: change.field,
        from: change.from,
        to: change.to,
      })),
      pallets: conflict.pallets.map(toPalletChange),
    })),
    waiting: result.waiting.map((waiting) => ({
      fileName: waiting.fileName,
      referenceNumber: waiting.referenceNumber,
      missingPackageTypes: [...waiting.missingPackageTypes],
      missingPalletTypes: [...waiting.missingPalletTypes],
      parsed: {
        fileName: waiting.parsed.fileName,
        referenceNumber: waiting.parsed.referenceNumber,
        revision: waiting.parsed.revision,
        growerName: waiting.parsed.growerName,
        kind: waiting.parsed.kind,
        receivedOn: waiting.parsed.receivedOn,
        pallets: waiting.parsed.pallets.map((pallet) => ({
          palletNumber: pallet.palletNumber,
          yieldName: pallet.yieldName,
          packageTypeName: pallet.packageTypeName,
          palletTypeName: pallet.palletTypeName,
          packageAmount: pallet.packageAmount,
          grossWeightGrams: pallet.grossWeightGrams,
        })),
      },
    })),
  };
}

function toNotice(notice: {
  fileName: string;
  reason: string;
  reasonFileNames: readonly string[];
}): ImportNoticeView {
  return {
    fileName: notice.fileName,
    reason: notice.reason,
    reasonFileNames: [...notice.reasonFileNames],
  };
}

function toPalletChange(change: ImportPalletChange): ImportPalletChangeView {
  if (change.change === "update") {
    return {
      change: "update",
      palletNumber: change.palletNumber,
      fields: change.fields.map((field) => ({
        field: field.field,
        from: field.from,
        to: field.to,
      })),
    };
  }
  return {
    change: change.change,
    palletNumber: change.pallet.palletNumber,
    yieldName: change.pallet.yieldName,
    packageTypeName: change.pallet.packageTypeName,
    palletTypeName: change.pallet.palletTypeName,
    packageAmount: change.pallet.packageAmount,
    grossWeightGrams: change.pallet.grossWeightGrams,
  };
}
