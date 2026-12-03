import "server-only";

import { z } from "zod";

import { canWriteReference, type Actor } from "@/lib/access";
import type { ParsedAgrolineSet } from "@/lib/pallet-sets/excel-import";
import {
  PALLET_GROSS_WEIGHT_MAX_GRAMS,
  RECOMMENDED_PACKAGE_AMOUNT_MAX,
  REFERENCE_NAME_MAX_LENGTH,
} from "@/lib/reference-limits";

import { classifyParsedSets } from "./pallet-set-import";
import { isCalendarDate } from "./pallet-set-input";
import { loadCatalog, missingNames, resolveFile } from "./pallet-set-import-names";
import { createReference } from "./reference-data";
import {
  readCreateReference,
  type CreateReferenceInput,
  type ReferenceField,
} from "./reference-input";

const MAX_HELD_SETS = 100;
const MAX_HELD_PALLETS = 500;
const POSTGRES_INT_MAX = 2_147_483_647;

const INVALID_REQUEST = "הבקשה אינה תקינה";
const FORBIDDEN = "אין הרשאה לבצע את הפעולה";

const heldPalletSchema = z.strictObject({
  palletNumber: z.number().int().positive().max(POSTGRES_INT_MAX),
  yieldName: z.string().trim().min(1).max(REFERENCE_NAME_MAX_LENGTH),
  packageTypeName: z.string().trim().min(1).max(REFERENCE_NAME_MAX_LENGTH),
  palletTypeName: z.string().trim().min(1).max(REFERENCE_NAME_MAX_LENGTH),
  packageAmount: z.number().int().positive().max(RECOMMENDED_PACKAGE_AMOUNT_MAX),
  grossWeightGrams: z.number().int().min(0).max(PALLET_GROSS_WEIGHT_MAX_GRAMS),
});

const heldSetSchema = z.strictObject({
  fileName: z.string().trim().min(1).max(255),
  referenceNumber: z.number().int().positive().max(POSTGRES_INT_MAX),
  revision: z.number().int().positive().max(POSTGRES_INT_MAX),
  growerName: z.string().trim().min(1).max(REFERENCE_NAME_MAX_LENGTH),
  kind: z.enum(["A", "B", "C"]),
  receivedOn: z.string().refine(isCalendarDate),
  pallets: z.array(heldPalletSchema).max(MAX_HELD_PALLETS),
});

const heldSetsSchema = z.array(heldSetSchema).min(1).max(MAX_HELD_SETS);

export type HeldPackageTypeInput = {
  name: string;
  tareKilograms: string;
  netWeightKilograms: string;
  recommendedPackageAmount: string;
  countsInGrowerInventory: boolean;
};

export type HeldPalletTypeInput = {
  name: string;
  tareKilograms: string;
};

export type CompleteImportedTypesResult =
  | Awaited<ReturnType<typeof classifyParsedSets>> & { ok: true }
  | {
      ok: false;
      reason: string;
      field?: ReferenceField;
      section?: string;
    };

export async function completeImportedTypes(
  actor: Actor,
  input: {
    sets: unknown;
    packageTypes: readonly HeldPackageTypeInput[];
    palletTypes: readonly HeldPalletTypeInput[];
  },
): Promise<CompleteImportedTypesResult> {
  const sets = heldSetsSchema.safeParse(input.sets);
  if (!sets.success) {
    return { ok: false, reason: INVALID_REQUEST };
  }

  const catalog = await loadCatalog(sets.data);
  const missingPackages = new Set<string>();
  const missingPallets = new Set<string>();
  for (const parsed of sets.data) {
    const resolved = resolveFile(parsed, catalog);
    for (const name of missingNames(resolved.packages)) {
      missingPackages.add(name);
    }
    for (const name of missingNames(resolved.palletTypes)) {
      missingPallets.add(name);
    }
  }

  if (
    (missingPackages.size > 0 && !canWriteReference(actor, "package_types")) ||
    (missingPallets.size > 0 && !canWriteReference(actor, "pallet_types"))
  ) {
    return { ok: false, reason: FORBIDDEN };
  }

  const pending: CreateReferenceInput[] = [];
  for (const name of [...missingPallets].sort()) {
    const posted = input.palletTypes.find((item) => item.name === name);
    if (posted === undefined) {
      return { ok: false, reason: INVALID_REQUEST, field: "tareKilograms", section: `palletType:${name}` };
    }
    const parsed = readCreateReference("pallet_types", posted);
    if (!parsed.ok) {
      return {
        ok: false,
        reason: parsed.message,
        ...(parsed.field === undefined ? {} : { field: parsed.field }),
        section: `palletType:${name}`,
      };
    }
    pending.push(parsed.data);
  }
  for (const name of [...missingPackages].sort()) {
    const posted = input.packageTypes.find((item) => item.name === name);
    if (posted === undefined) {
      return { ok: false, reason: INVALID_REQUEST, section: `packageType:${name}` };
    }
    const parsed = readCreateReference("package_types", posted);
    if (!parsed.ok) {
      return {
        ok: false,
        reason: parsed.message,
        ...(parsed.field === undefined ? {} : { field: parsed.field }),
        section: `packageType:${name}`,
      };
    }
    pending.push(parsed.data);
  }

  for (const create of pending) {
    const created = await createReference(actor, create);
    if (!created.ok) {
      return {
        ok: false,
        reason: created.message,
        ...(created.field === undefined ? {} : { field: created.field }),
        section: `${create.table === "pallet_types" ? "palletType" : "packageType"}:${create.name}`,
      };
    }
  }

  const classified = await classifyParsedSets(actor, sets.data satisfies ParsedAgrolineSet[]);
  return { ok: true, ...classified };
}
