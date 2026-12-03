import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { pallets } from "@/db/schema";
import { canWriteSet, type Actor } from "@/lib/access";
import type { PalletKind } from "@/lib/access-types";
import {
  readExcelImportBatch,
  type AgrolineImportFile,
  type ExcelImportNotice,
  type ParsedAgrolineSet,
} from "@/lib/pallet-sets/excel-import";

import {
  diffImportedSet,
  duplicatePalletNumbers,
  type ImportHeaderChange,
  type ImportPalletChange,
} from "./pallet-set-import-diff";
import {
  activeIds,
  blockedCreates,
  ensureNamed,
  inactiveItems,
  inactiveReason,
  loadCatalog,
  missingNames,
  permissionReason,
  requiredId,
  resolveFile,
  type NameCatalog,
  type ResolvedFile,
  type ResolvedName,
} from "./pallet-set-import-names";
import {
  palletNumbersDuplicate,
  palletNumbersTaken,
  readOnly,
  type PalletSetFailure,
} from "./pallet-set-input";
import { createPalletSet, getActivePalletSetByReferenceNumber } from "./pallet-sets";

const ALREADY_IMPORTED = "הסט כבר קיים באותו תוכן";

export type { ImportHeaderChange, ImportPalletChange };

export type ImportedPalletSet = {
  fileName: string;
  id: string;
  referenceNumber: number;
  revision: number;
};

export type PalletSetImportConflict = {
  fileName: string;
  setId: string;
  revision: number;
  referenceNumber: number;
  canUpdate: boolean;
  header: ImportHeaderChange[];
  pallets: ImportPalletChange[];
  parsed: ParsedAgrolineSet;
};

export type PalletSetImportWaiting = {
  fileName: string;
  referenceNumber: number;
  missingPackageTypes: string[];
  missingPalletTypes: string[];
  parsed: ParsedAgrolineSet;
};

export type ImportPalletSetsResult =
  | { ok: false; reason: string }
  | {
      ok: true;
      created: ImportedPalletSet[];
      skipped: ExcelImportNotice[];
      failed: ExcelImportNotice[];
      conflicts: PalletSetImportConflict[];
      waiting: PalletSetImportWaiting[];
    };

export async function importPalletSets(
  actor: Actor,
  files: readonly AgrolineImportFile[],
): Promise<ImportPalletSetsResult> {
  const batch = await readExcelImportBatch(files);
  if (!batch.ok) {
    return batch;
  }

  const classified = await classifyParsedSets(actor, batch.chosen);
  return {
    ok: true,
    created: classified.created,
    skipped: [...batch.skipped, ...classified.skipped],
    failed: [...batch.failed, ...classified.failed],
    conflicts: classified.conflicts,
    waiting: classified.waiting,
  };
}

export async function classifyParsedSets(
  actor: Actor,
  chosen: readonly ParsedAgrolineSet[],
): Promise<{
  created: ImportedPalletSet[];
  skipped: ExcelImportNotice[];
  failed: ExcelImportNotice[];
  conflicts: PalletSetImportConflict[];
  waiting: PalletSetImportWaiting[];
}> {
  const skipped: ExcelImportNotice[] = [];
  const failed: ExcelImportNotice[] = [];
  const created: ImportedPalletSet[] = [];
  const conflicts: PalletSetImportConflict[] = [];
  const waiting: PalletSetImportWaiting[] = [];
  const catalog = await loadCatalog(chosen);

  for (const parsed of chosen) {
    const outcome = await classifyChosen(actor, parsed, catalog);
    if (outcome.type === "created") {
      created.push(outcome.created);
    } else if (outcome.type === "skipped") {
      skipped.push(outcome.notice);
    } else if (outcome.type === "failed") {
      failed.push(outcome.notice);
    } else if (outcome.type === "conflict") {
      conflicts.push(outcome.conflict);
    } else {
      waiting.push(outcome.waiting);
    }
  }

  return { created, skipped, failed, conflicts, waiting };
}

type ClassifyOutcome =
  | { type: "created"; created: ImportedPalletSet }
  | { type: "skipped"; notice: ExcelImportNotice }
  | { type: "failed"; notice: ExcelImportNotice }
  | { type: "conflict"; conflict: PalletSetImportConflict }
  | { type: "waiting"; waiting: PalletSetImportWaiting };

async function classifyChosen(
  actor: Actor,
  parsed: ParsedAgrolineSet,
  catalog: NameCatalog,
): Promise<ClassifyOutcome> {
  const resolved = resolveFile(parsed, catalog);
  const inactive = inactiveItems(resolved);
  if (inactive.length > 0) {
    return fail(parsed.fileName, inactiveReason(inactive));
  }

  const duplicates = duplicatePalletNumbers(parsed.pallets.map((pallet) => pallet.palletNumber));
  if (duplicates.length > 0) {
    return fail(parsed.fileName, numberReason(palletNumbersDuplicate(duplicates)));
  }

  const blocked = blockedCreates(actor, resolved);
  if (blocked.length > 0) {
    return fail(parsed.fileName, permissionReason(blocked));
  }

  const missingPackageTypes = missingNames(resolved.packages);
  const missingPalletTypes = missingNames(resolved.palletTypes);
  if (missingPackageTypes.length > 0 || missingPalletTypes.length > 0) {
    return {
      type: "waiting",
      waiting: {
        fileName: parsed.fileName,
        referenceNumber: parsed.referenceNumber,
        missingPackageTypes,
        missingPalletTypes,
        parsed,
      },
    };
  }

  const current = await getActivePalletSetByReferenceNumber(actor, parsed.referenceNumber);
  if (!current.ok) {
    return saveNewSet(actor, parsed, resolved, catalog);
  }

  const difference = diffImportedSet(
    {
      kind: current.data.kind,
      growerName: current.data.growerName,
      receivedOn: current.data.receivedOn,
      pallets: current.data.pallets.map((pallet) => ({
        id: pallet.id,
        palletNumber: pallet.palletNumber,
        yieldName: pallet.yieldTypeName,
        packageTypeName: pallet.packageTypeName,
        palletTypeName: pallet.palletTypeName,
        packageAmount: pallet.packageAmount,
        grossWeightGrams: pallet.grossWeightGrams,
      })),
    },
    parsed,
  );
  if ("duplicatePalletNumbers" in difference) {
    return fail(parsed.fileName, numberReason(palletNumbersDuplicate(difference.duplicatePalletNumbers)));
  }
  if (difference.identical) {
    return {
      type: "skipped",
      notice: { fileName: parsed.fileName, reason: ALREADY_IMPORTED, reasonFileNames: [] },
    };
  }

  const canUpdate = canUpdateImportedSet(actor, current.data.growerId, current.data.kind, parsed.kind, resolved.grower);
  if (canUpdate && resolved.grower.status === "active") {
    const taken = await palletNumbersOnOtherSets(
      resolved.grower.id,
      parsed.pallets.map((pallet) => pallet.palletNumber),
      current.data.id,
    );
    if (taken.length > 0) {
      return fail(parsed.fileName, numberReason(palletNumbersTaken(resolved.grower.id, taken)));
    }
  }

  return {
    type: "conflict",
    conflict: {
      fileName: parsed.fileName,
      setId: current.data.id,
      revision: current.data.revision,
      referenceNumber: parsed.referenceNumber,
      canUpdate,
      header: difference.header,
      pallets: difference.pallets,
      parsed,
    },
  };
}

async function saveNewSet(
  actor: Actor,
  parsed: ParsedAgrolineSet,
  resolved: ResolvedFile,
  catalog: NameCatalog,
): Promise<ClassifyOutcome> {
  if (!canWriteDestination(actor, resolved.grower, parsed.kind)) {
    return fail(parsed.fileName, readOnly().message);
  }

  const growerId = await ensureNamed(actor, "growers", parsed.growerName, resolved.grower, catalog.growers);
  if (!growerId.ok) {
    return fail(parsed.fileName, growerId.reason);
  }

  const yieldIds = new Map<string, string>();
  for (const yieldName of resolved.yields) {
    const yieldId = await ensureNamed(actor, "yield_types", yieldName.name, yieldName, catalog.yieldTypes);
    if (!yieldId.ok) {
      return fail(parsed.fileName, yieldId.reason);
    }
    yieldIds.set(yieldName.name, yieldId.id);
  }

  const packageIds = activeIds(resolved.packages);
  const palletTypeIds = activeIds(resolved.palletTypes);
  const saved = await createPalletSet(actor, {
    kind: parsed.kind,
    referenceNumber: parsed.referenceNumber,
    growerId: growerId.id,
    receivedOn: parsed.receivedOn,
    pallets: parsed.pallets.map((pallet) => ({
      palletNumber: pallet.palletNumber,
      yieldTypeId: requiredId(yieldIds, pallet.yieldName),
      packageTypeId: requiredId(packageIds, pallet.packageTypeName),
      palletTypeId: requiredId(palletTypeIds, pallet.palletTypeName),
      packageAmount: pallet.packageAmount,
      grossWeightGrams: pallet.grossWeightGrams,
    })),
  });
  if (!saved.ok) {
    return fail(parsed.fileName, numberReason(saved));
  }
  return {
    type: "created",
    created: {
      fileName: parsed.fileName,
      id: saved.data.id,
      referenceNumber: parsed.referenceNumber,
      revision: saved.data.revision,
    },
  };
}

function canUpdateImportedSet(
  actor: Actor,
  currentGrowerId: string,
  currentKind: PalletKind,
  nextKind: PalletKind,
  grower: ResolvedName,
): boolean {
  if (!canWriteSet(actor, currentGrowerId, currentKind)) {
    return false;
  }
  return canWriteDestination(actor, grower, nextKind);
}

function canWriteDestination(actor: Actor, grower: ResolvedName, kind: PalletKind): boolean {
  if (grower.status === "active") {
    return canWriteSet(actor, grower.id, kind);
  }
  // The grower row does not exist yet, so a grant for one existing grower cannot cover it.
  return actor.grants.some((grant) => {
    if (grant.scope === "global") {
      return grant.access === "write";
    }
    return (
      grant.scope === "palletSets" &&
      grant.access === "write" &&
      grant.growerId === null &&
      (grant.kind === null || grant.kind === kind)
    );
  });
}

async function palletNumbersOnOtherSets(
  growerId: string,
  numbers: number[],
  exceptSetId: string,
): Promise<number[]> {
  if (numbers.length === 0) {
    return [];
  }
  const rows = await db
    .select({ palletNumber: pallets.palletNumber })
    .from(pallets)
    .where(
      and(
        eq(pallets.growerId, growerId),
        eq(pallets.voided, false),
        inArray(pallets.palletNumber, [...new Set(numbers)]),
        sql`${pallets.setId} <> ${exceptSetId}`,
      ),
    );
  return uniqueTexts(rows.map((row) => row.palletNumber)).sort((left, right) => left - right);
}

function uniqueTexts<T extends string | number>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function numberReason(failure: PalletSetFailure): string {
  if (failure.palletNumbers && failure.palletNumbers.length > 0) {
    return `${failure.message}: ${failure.palletNumbers.join(", ")}`;
  }
  return failure.message;
}

function fail(fileName: string, reason: string): ClassifyOutcome {
  return { type: "failed", notice: { fileName, reason, reasonFileNames: [] } };
}
