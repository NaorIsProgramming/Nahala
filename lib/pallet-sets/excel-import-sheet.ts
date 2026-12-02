import "server-only";

import { Workbook, type Worksheet } from "exceljs";

import type { PalletKind } from "@/lib/access-types";
import {
  agrolinePackageTypeName,
  agrolinePalletTypeName,
  agrolineYieldName,
} from "@/lib/pallet-sets/agroline-lookups";
import {
  assertEmpty,
  assertReference,
  assertTransit,
  hasExtraColumn,
  isEmptyRow,
  isUnsupportedCellValue,
  requireDate,
  requireName,
  requirePackageAmount,
  requirePositiveInt,
  requireWeight,
} from "@/lib/pallet-sets/excel-import-cells";
import { ExcelImportFileError } from "@/lib/pallet-sets/excel-import-error";
import { xlsxZipFailure } from "@/lib/pallet-sets/excel-import-zip";

const HEADER_ROW = 1;
const MAX_DATA_ROWS = 500;

const HEADERS = [
  "קוד טרנזיט",
  "תאור טרנזיט",
  "תאריך",
  "תעודה",
  "תאור מוצר",
  "כמות/משקל",
  "מחיר ליחידה",
  "ברקוד",
  "כמות אריזות",
  "כמות משטחים",
  "סוג משטח",
  "סוג אריזה",
  "מספר חיצוני",
] as const;

const IGNORE_NODES = [
  "hyperlinks",
  "picture",
  "drawing",
  "mergeCells",
  "dataValidations",
  "conditionalFormatting",
  "sheetProtection",
  "headerFooter",
  "pageSetup",
  "printOptions",
  "autoFilter",
  "tableParts",
  "extLst",
  "cols",
];

export type ParsedAgrolinePallet = {
  palletNumber: number;
  yieldName: string;
  packageTypeName: string;
  palletTypeName: string;
  packageAmount: number;
  grossWeightGrams: number;
};

export async function readAgrolineSheet(
  bytes: Uint8Array,
  source: { referenceNumber: number; kind: PalletKind },
): Promise<{ receivedOn: string; pallets: ParsedAgrolinePallet[] }> {
  const zipFailure = xlsxZipFailure(bytes);
  if (zipFailure) {
    throw new ExcelImportFileError(zipFailure);
  }

  const workbook = new Workbook();
  try {
    // exceljs 4.4.0 declares its own Buffer interface, which does not match
    // Node's generic Buffer.from result.
    const body = Buffer.from(bytes) as unknown as Parameters<Workbook["xlsx"]["load"]>[0];
    await workbook.xlsx.load(body, { ignoreNodes: IGNORE_NODES });
  } catch (error) {
    if (error instanceof ExcelImportFileError) {
      throw error;
    }
    throw new ExcelImportFileError("לא ניתן לקרוא את הקובץ");
  }

  const sheet = workbook.worksheets[0];
  if (workbook.worksheets.length !== 1 || sheet === undefined || sheet.name !== "גיליון1") {
    throw new ExcelImportFileError("הגיליון חייב להיקרא גיליון1");
  }
  if (sheet.rowCount > HEADER_ROW + MAX_DATA_ROWS) {
    throw new ExcelImportFileError("בקובץ יש יותר מ-500 משטחים");
  }

  assertHeader(sheet);
  return readRows(sheet, source);
}

function assertHeader(sheet: Worksheet): void {
  const header = sheet.getRow(HEADER_ROW);
  if (hasExtraColumn(header)) {
    throw new ExcelImportFileError("שורת הכותרות אינה תואמת");
  }
  for (const [index, expected] of HEADERS.entries()) {
    const cell = header.findCell(index + 1);
    if (cell === undefined || isUnsupportedCellValue(cell.value)) {
      throw new ExcelImportFileError("שורת הכותרות אינה תואמת");
    }
    const text = typeof cell.value === "string" ? cell.value : cell.text;
    if (text !== expected) {
      throw new ExcelImportFileError("שורת הכותרות אינה תואמת");
    }
  }
}

function readRows(
  sheet: Worksheet,
  source: { referenceNumber: number; kind: PalletKind },
): { receivedOn: string; pallets: ParsedAgrolinePallet[] } {
  const pallets: ParsedAgrolinePallet[] = [];
  const seenPalletNumbers = new Set<number>();
  let receivedOn: string | null = null;
  const transitCode = source.kind === "A" ? 1 : 2;

  for (let rowNumber = HEADER_ROW + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    if (hasExtraColumn(row)) {
      throw new ExcelImportFileError(`בשורה ${rowNumber} יש עמודה עודפת`);
    }
    if (isEmptyRow(row)) {
      throw new ExcelImportFileError(`שורה ${rowNumber} ריקה`);
    }

    assertEmpty(row, rowNumber, 2, "תאור טרנזיט");
    assertEmpty(row, rowNumber, 5, "תאור מוצר");
    assertEmpty(row, rowNumber, 7, "מחיר ליחידה");
    requirePositiveInt(row, rowNumber, 10, "כמות משטחים");
    assertTransit(row, rowNumber, transitCode);
    assertReference(row, rowNumber, source.referenceNumber);

    const rowDate = requireDate(row, rowNumber);
    if (receivedOn === null) {
      receivedOn = rowDate;
    } else if (rowDate !== receivedOn) {
      throw new ExcelImportFileError(`בשורה ${rowNumber} הערך בעמודה תאריך שונה משאר השורות`);
    }

    const palletNumber = requirePositiveInt(row, rowNumber, 13, "מספר חיצוני");
    if (seenPalletNumbers.has(palletNumber)) {
      throw new ExcelImportFileError(`מספר משטח ${palletNumber} מופיע יותר מפעם אחת`);
    }
    seenPalletNumbers.add(palletNumber);

    pallets.push({
      palletNumber,
      yieldName: requireName(row, rowNumber, 8, "ברקוד", agrolineYieldName),
      palletTypeName: requireName(row, rowNumber, 11, "סוג משטח", agrolinePalletTypeName),
      packageTypeName: requireName(row, rowNumber, 12, "סוג אריזה", agrolinePackageTypeName),
      packageAmount: requirePackageAmount(row, rowNumber),
      grossWeightGrams: requireWeight(row, rowNumber),
    });
  }

  if (receivedOn === null) {
    throw new ExcelImportFileError("בקובץ אין משטחים");
  }
  return { receivedOn, pallets };
}
