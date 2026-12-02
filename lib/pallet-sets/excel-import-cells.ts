import "server-only";

import type { Cell, CellValue, Row } from "exceljs";

import { parseKilogramsToGrams } from "@/lib/kilograms";
import { ExcelImportFileError } from "@/lib/pallet-sets/excel-import-error";
import {
  PALLET_GROSS_WEIGHT_MAX_GRAMS,
  RECOMMENDED_PACKAGE_AMOUNT_MAX,
} from "@/lib/reference-limits";

const POSTGRES_INT_MAX = 2_147_483_647;
const LAST_COLUMN = 13;

export function assertTransit(row: Row, rowNumber: number, expected: number): void {
  const transit = requirePositiveInt(row, rowNumber, 1, "קוד טרנזיט");
  if (transit !== expected) {
    throw new ExcelImportFileError(
      `בשורה ${rowNumber} קוד הטרנזיט אינו תואם את השלב בשם הקובץ`,
    );
  }
}

export function assertReference(row: Row, rowNumber: number, referenceNumber: number): void {
  const reference = requirePositiveInt(row, rowNumber, 4, "תעודה");
  if (reference !== referenceNumber) {
    throw new ExcelImportFileError(`בשורה ${rowNumber} מספר התעודה אינו תואם את שם הקובץ`);
  }
}

export function requireWeight(row: Row, rowNumber: number): number {
  const cell = row.findCell(6);
  if (cell === undefined || isBlank(cell.value)) {
    throw new ExcelImportFileError(missing(rowNumber, "כמות/משקל"));
  }
  assertSupported(cell, rowNumber);
  if (typeof cell.value !== "number" && typeof cell.value !== "string") {
    throw new ExcelImportFileError(invalid(rowNumber, "כמות/משקל"));
  }
  const grams = parseKilogramsToGrams(cell.text, PALLET_GROSS_WEIGHT_MAX_GRAMS);
  if (grams === null) {
    throw new ExcelImportFileError(invalid(rowNumber, "כמות/משקל"));
  }
  return grams;
}

export function requirePackageAmount(row: Row, rowNumber: number): number {
  const amount = requirePositiveInt(row, rowNumber, 9, "כמות אריזות");
  if (amount > RECOMMENDED_PACKAGE_AMOUNT_MAX) {
    throw new ExcelImportFileError(invalid(rowNumber, "כמות אריזות"));
  }
  return amount;
}

export function requireName(
  row: Row,
  rowNumber: number,
  column: number,
  field: string,
  lookup: (id: number) => string | undefined,
): string {
  const id = requirePositiveInt(row, rowNumber, column, field);
  const name = lookup(id);
  if (name === undefined) {
    throw new ExcelImportFileError(`בשורה ${rowNumber} הערך בעמודה ${field} אינו מוכר`);
  }
  return name;
}

export function requireDate(row: Row, rowNumber: number): string {
  const cell = row.findCell(3);
  if (cell === undefined || isBlank(cell.value)) {
    throw new ExcelImportFileError(missing(rowNumber, "תאריך"));
  }
  assertSupported(cell, rowNumber);
  const displayed = cell.text.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(displayed)) {
    const parsed = parseDayMonthYear(displayed);
    if (parsed === null) {
      throw new ExcelImportFileError(invalid(rowNumber, "תאריך"));
    }
    return parsed;
  }
  if (cell.value instanceof Date) {
    const parsed = formatUtcDate(cell.value);
    if (parsed === null) {
      throw new ExcelImportFileError(invalid(rowNumber, "תאריך"));
    }
    return parsed;
  }
  throw new ExcelImportFileError(invalid(rowNumber, "תאריך"));
}

export function requirePositiveInt(
  row: Row,
  rowNumber: number,
  column: number,
  field: string,
): number {
  const cell = row.findCell(column);
  if (cell === undefined || isBlank(cell.value)) {
    throw new ExcelImportFileError(missing(rowNumber, field));
  }
  assertSupported(cell, rowNumber);
  const parsed = readPositiveInt(cell.value);
  if (parsed === null) {
    throw new ExcelImportFileError(invalid(rowNumber, field));
  }
  if (column === 10 && parsed !== 1) {
    throw new ExcelImportFileError(`בשורה ${rowNumber} כמות המשטחים אינה 1`);
  }
  return parsed;
}

export function assertEmpty(row: Row, rowNumber: number, column: number, field: string): void {
  const cell = row.findCell(column);
  if (cell === undefined || isBlank(cell.value)) {
    return;
  }
  assertSupported(cell, rowNumber);
  throw new ExcelImportFileError(`בשורה ${rowNumber} עמודה ${field} אינה ריקה`);
}

export function isEmptyRow(row: Row): boolean {
  for (let column = 1; column <= LAST_COLUMN; column += 1) {
    if (!isBlank(row.findCell(column)?.value)) {
      return false;
    }
  }
  return true;
}

export function hasExtraColumn(row: Row): boolean {
  let extra = false;
  row.eachCell({ includeEmpty: false }, (_cell, column) => {
    if (column > LAST_COLUMN) {
      extra = true;
    }
  });
  return extra;
}

function assertSupported(cell: Cell, rowNumber: number): void {
  if (isUnsupported(cell.value)) {
    throw new ExcelImportFileError(`בשורה ${rowNumber} יש ערך שאינו נתמך`);
  }
}

function readPositiveInt(value: CellValue): number | null {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 1 || value > POSTGRES_INT_MAX) {
      return null;
    }
    return value;
  }
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value.trim())) {
    return null;
  }
  const parsed = Number(value.trim());
  if (!Number.isSafeInteger(parsed) || parsed > POSTGRES_INT_MAX) {
    return null;
  }
  return parsed;
}

function parseDayMonthYear(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (match?.[1] === undefined || match[2] === undefined || match[3] === undefined) {
    return null;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (!isRealUtcDate(year, month, day)) {
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function formatUtcDate(date: Date): string | null {
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  if (!isRealUtcDate(year, month, day)) {
    return null;
  }
  const monthText = String(month).padStart(2, "0");
  const dayText = String(day).padStart(2, "0");
  return `${String(year)}-${monthText}-${dayText}`;
}

function isRealUtcDate(year: number, month: number, day: number): boolean {
  if (year < 1000 || year > 9999) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function isBlank(value: CellValue | undefined): boolean {
  return value === null || value === undefined || value === "";
}

export function isUnsupportedCellValue(value: CellValue | null | undefined): boolean {
  return (
    value !== null &&
    value !== undefined &&
    typeof value !== "string" &&
    typeof value !== "number" &&
    !(value instanceof Date)
  );
}

function isUnsupported(value: CellValue): boolean {
  return isUnsupportedCellValue(value);
}

function missing(rowNumber: number, field: string): string {
  return `בשורה ${rowNumber} חסר ערך בעמודה ${field}`;
}

function invalid(rowNumber: number, field: string): string {
  return `בשורה ${rowNumber} הערך בעמודה ${field} אינו תקין`;
}
