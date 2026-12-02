import "server-only";

import type { PalletKind } from "@/lib/access-types";
import { agrolineGrowerName } from "@/lib/pallet-sets/agroline-lookups";
import { ExcelImportFileError } from "@/lib/pallet-sets/excel-import-error";
import {
  readAgrolineSheet,
  type ParsedAgrolinePallet,
} from "@/lib/pallet-sets/excel-import-sheet";

export type { ParsedAgrolinePallet };

export const EXCEL_IMPORT_MAX_FILES = 100;
export const EXCEL_IMPORT_MAX_BATCH_BYTES = 8 * 1024 * 1024;
export const EXCEL_IMPORT_MAX_FILE_BYTES = 1024 * 1024;

const FILE_NAME_PATTERN = /^([1-9]\d*)_([1-9]\d*)_([1-9]\d*)_([ABC])\.xlsx$/;
const FILE_NAME_MAX_LENGTH = 255;
const POSTGRES_INT_MAX = 2_147_483_647;
const BAD_FILE_NAME = "שם הקובץ אינו בפורמט תעודה_העתק_מגדל_שלב.xlsx";

export type AgrolineImportFile = {
  name: string;
  bytes: Uint8Array;
};

export type ParsedAgrolineSet = {
  fileName: string;
  referenceNumber: number;
  revision: number;
  growerName: string;
  kind: PalletKind;
  receivedOn: string;
  pallets: ParsedAgrolinePallet[];
};

export type ExcelImportNotice = {
  fileName: string;
  reason: string;
  reasonFileNames: readonly string[];
};

export type ExcelImportBatchResult =
  | { ok: false; reason: string }
  | {
      ok: true;
      chosen: ParsedAgrolineSet[];
      skipped: ExcelImportNotice[];
      failed: ExcelImportNotice[];
    };

type NamedFile = AgrolineImportFile & {
  referenceNumber: number;
  revision: number;
  farmerId: number;
  kind: PalletKind;
};

export async function readExcelImportBatch(
  files: readonly AgrolineImportFile[],
): Promise<ExcelImportBatchResult> {
  if (files.length > EXCEL_IMPORT_MAX_FILES) {
    return { ok: false, reason: "אפשר לייבא עד 100 קבצים בבת אחת" };
  }

  let totalBytes = 0;
  for (const file of files) {
    totalBytes += file.bytes.byteLength;
    if (totalBytes > EXCEL_IMPORT_MAX_BATCH_BYTES) {
      return { ok: false, reason: "אפשר לייבא עד 8 מ״ב בבת אחת" };
    }
  }

  const failed: ExcelImportNotice[] = [];
  const skipped: ExcelImportNotice[] = [];
  const chosen: ParsedAgrolineSet[] = [];
  const groups = new Map<number, NamedFile[]>();

  for (const file of files) {
    if (file.name.length > FILE_NAME_MAX_LENGTH) {
      failed.push({
        fileName: file.name.slice(0, FILE_NAME_MAX_LENGTH),
        reason: BAD_FILE_NAME,
        reasonFileNames: [],
      });
      continue;
    }
    const named = parseFileName(file);
    if (named === null) {
      failed.push({ fileName: file.name, reason: BAD_FILE_NAME, reasonFileNames: [] });
      continue;
    }
    const group = groups.get(named.referenceNumber);
    if (group) {
      group.push(named);
    } else {
      groups.set(named.referenceNumber, [named]);
    }
  }

  for (const group of groups.values()) {
    await classifyGroup(group, chosen, skipped, failed);
  }

  return { ok: true, chosen, skipped, failed };
}

async function classifyGroup(
  group: readonly NamedFile[],
  chosen: ParsedAgrolineSet[],
  skipped: ExcelImportNotice[],
  failed: ExcelImportNotice[],
): Promise<void> {
  const maxRevision = Math.max(...group.map((file) => file.revision));
  const newest = group.filter((file) => file.revision === maxRevision);
  const older = group.filter((file) => file.revision < maxRevision);
  const selected = newest[0];
  if (selected === undefined) {
    return;
  }

  if (newest.length > 1) {
    for (const file of newest) {
      const otherNames = newest.filter((other) => other !== file).map((other) => other.name);
      skipped.push({
        fileName: file.name,
        reason: `אותו מספר תעודה ואותו מספר העתק כמו קובץ אחר, ${otherNames.join(", ")}`,
        reasonFileNames: otherNames,
      });
    }
    for (const file of older) {
      skipped.push({
        fileName: file.name,
        reason: "מספר ההעתק הגבוה ביותר כפול, ולכן עותק זה לא נבחר",
        reasonFileNames: [],
      });
    }
    return;
  }

  try {
    chosen.push(await readChosenFile(selected));
    for (const file of older) {
      skipped.push({
        fileName: file.name,
        reason: `נבחר קובץ חדש יותר, ${selected.name}`,
        reasonFileNames: [selected.name],
      });
    }
  } catch (error) {
    failed.push({
      fileName: selected.name,
      reason: error instanceof ExcelImportFileError ? error.reason : "לא ניתן לקרוא את הקובץ",
      reasonFileNames: [],
    });
    for (const file of older) {
      skipped.push({
        fileName: file.name,
        reason: `הקובץ החדש יותר לא יובא, ולכן עותק זה לא נבחר, ${selected.name}`,
        reasonFileNames: [selected.name],
      });
    }
  }
}

async function readChosenFile(file: NamedFile): Promise<ParsedAgrolineSet> {
  if (file.bytes.byteLength > EXCEL_IMPORT_MAX_FILE_BYTES) {
    throw new ExcelImportFileError("הקובץ גדול מ-1 מ״ב");
  }
  const growerName = agrolineGrowerName(file.farmerId);
  if (growerName === undefined) {
    throw new ExcelImportFileError(`המגדל ${file.farmerId} אינו מוכר`);
  }

  const sheet = await readAgrolineSheet(file.bytes, {
    referenceNumber: file.referenceNumber,
    kind: file.kind,
  });
  return {
    fileName: file.name,
    referenceNumber: file.referenceNumber,
    revision: file.revision,
    growerName,
    kind: file.kind,
    receivedOn: sheet.receivedOn,
    pallets: sheet.pallets,
  };
}

function parseFileName(file: AgrolineImportFile): NamedFile | null {
  const match = FILE_NAME_PATTERN.exec(file.name);
  const referenceNumber = parsePositiveInt(match?.[1]);
  const revision = parsePositiveInt(match?.[2]);
  const farmerId = parsePositiveInt(match?.[3]);
  const kind = match?.[4];
  if (
    referenceNumber === null ||
    revision === null ||
    farmerId === null ||
    (kind !== "A" && kind !== "B" && kind !== "C")
  ) {
    return null;
  }
  return { ...file, referenceNumber, revision, farmerId, kind };
}

function parsePositiveInt(text: string | undefined): number | null {
  if (text === undefined || !/^[1-9]\d*$/.test(text)) {
    return null;
  }
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value > POSTGRES_INT_MAX) {
    return null;
  }
  return value;
}
