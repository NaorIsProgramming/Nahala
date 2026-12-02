import "server-only";

import { inflateRawSync } from "node:zlib";

const BAD_XLSX = "הקובץ אינו קובץ אקסל תקין";
const MAX_ENTRIES = 64;
const MAX_UNCOMPRESSED_BYTES = 8 * 1024 * 1024;
const MAX_NAME_LENGTH = 200;

/**
 * Rejects a zip that is not a small xlsx, or that would expand past the cap.
 * ExcelJS then reads the same bytes in memory. This does not write the file.
 */
export function xlsxZipFailure(bytes: Uint8Array): string | null {
  try {
    return scanZip(bytes);
  } catch {
    return BAD_XLSX;
  }
}

function scanZip(bytes: Uint8Array): string | null {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return BAD_XLSX;
  }

  const eocd = findEocd(bytes);
  if (eocd < 0 || u16(bytes, eocd + 4) !== 0 || u16(bytes, eocd + 6) !== 0) {
    return BAD_XLSX;
  }

  const entriesOnDisk = u16(bytes, eocd + 8);
  const entryCount = u16(bytes, eocd + 10);
  const directorySize = u32(bytes, eocd + 12);
  const directoryOffset = u32(bytes, eocd + 16);
  // 65535 in the per-disk count sends JSZip to a ZIP64 directory this scan does not read.
  if (entriesOnDisk !== entryCount || entryCount === 0 || entryCount > MAX_ENTRIES) {
    return BAD_XLSX;
  }
  if (
    directoryOffset > bytes.length ||
    directorySize > bytes.length - directoryOffset ||
    directoryOffset + directorySize !== eocd
  ) {
    return BAD_XLSX;
  }

  let offset = directoryOffset;
  let declaredTotal = 0;
  let sawWorkbook = false;
  let sawSheet = false;

  for (let index = 0; index < entryCount; index += 1) {
    const entry = readCentralEntry(bytes, offset, directoryOffset + directorySize);
    if (entry === null) {
      return BAD_XLSX;
    }
    offset = entry.nextOffset;
    if (entry.name.endsWith("/")) {
      continue;
    }
    if (!isSafeName(entry.name) || isBlockedPart(entry.name)) {
      return BAD_XLSX;
    }
    if ((entry.flags & 0x1) !== 0 || (entry.method !== 0 && entry.method !== 8)) {
      return BAD_XLSX;
    }
    if (entry.uncompressedSize > MAX_UNCOMPRESSED_BYTES) {
      return BAD_XLSX;
    }
    declaredTotal += entry.uncompressedSize;
    if (declaredTotal > MAX_UNCOMPRESSED_BYTES) {
      return BAD_XLSX;
    }

    const inflated = readEntry(bytes, entry);
    if (inflated === null || looksDangerous(inflated)) {
      return BAD_XLSX;
    }
    if (entry.name === "xl/workbook.xml") {
      sawWorkbook = true;
    }
    if (/^xl\/worksheets\/[^/]+\.xml$/.test(entry.name)) {
      sawSheet = true;
    }
  }

  if (offset !== directoryOffset + directorySize || !sawWorkbook || !sawSheet) {
    return BAD_XLSX;
  }
  return null;
}

type CentralEntry = {
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  name: string;
  nextOffset: number;
};

function readCentralEntry(
  bytes: Uint8Array,
  offset: number,
  end: number,
): CentralEntry | null {
  if (offset + 46 > end || u32(bytes, offset) !== 0x02014b50) {
    return null;
  }

  const compressedSize = u32(bytes, offset + 20);
  const uncompressedSize = u32(bytes, offset + 24);
  const nameLength = u16(bytes, offset + 28);
  const extraLength = u16(bytes, offset + 30);
  const commentLength = u16(bytes, offset + 32);
  const localOffset = u32(bytes, offset + 42);
  if (
    compressedSize === 0xffffffff ||
    uncompressedSize === 0xffffffff ||
    localOffset === 0xffffffff
  ) {
    return null;
  }

  const nameEnd = offset + 46 + nameLength;
  const nextOffset = nameEnd + extraLength + commentLength;
  if (nameEnd > end || nextOffset > end) {
    return null;
  }

  const name = decodeName(bytes.subarray(offset + 46, nameEnd));
  if (name === null) {
    return null;
  }

  return {
    flags: u16(bytes, offset + 8),
    method: u16(bytes, offset + 10),
    compressedSize,
    uncompressedSize,
    localOffset,
    name,
    nextOffset,
  };
}

function readEntry(bytes: Uint8Array, entry: CentralEntry): Uint8Array | null {
  const { localOffset, compressedSize, uncompressedSize, method } = entry;
  if (localOffset + 30 > bytes.length || u32(bytes, localOffset) !== 0x04034b50) {
    return null;
  }

  const dataStart = localOffset + 30 + u16(bytes, localOffset + 26) + u16(bytes, localOffset + 28);
  const dataEnd = dataStart + compressedSize;
  if (dataStart > bytes.length || dataEnd > bytes.length) {
    return null;
  }

  const compressed = bytes.subarray(dataStart, dataEnd);
  if (method === 0) {
    return compressedSize === uncompressedSize ? compressed : null;
  }

  try {
    const inflated = inflateRawSync(compressed, { maxOutputLength: uncompressedSize + 1 });
    return inflated.length === uncompressedSize ? inflated : null;
  } catch {
    return null;
  }
}

function findEocd(bytes: Uint8Array): number {
  // ExcelJS reads the zip with JSZip, which uses the last end-of-central-directory
  // signature. A non-empty comment can hide a second directory after the one we
  // checked. An empty comment keeps that signature at the last 22 bytes.
  if (bytes.length < 22) {
    return -1;
  }
  const offset = bytes.length - 22;
  if (u32(bytes, offset) !== 0x06054b50 || u16(bytes, offset + 20) !== 0) {
    return -1;
  }
  return offset;
}

function isSafeName(name: string): boolean {
  if (name.length === 0 || name.length > MAX_NAME_LENGTH || name.includes("\\") || name.includes("\0")) {
    return false;
  }
  return name.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

function isBlockedPart(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.includes("externallink") ||
    lower.includes("embedding") ||
    lower.includes("vbaproject") ||
    lower.includes("oleobject") ||
    lower.includes("activex") ||
    lower.includes("/media/") ||
    lower.includes("macrosheet")
  );
}

function looksDangerous(bytes: Uint8Array): boolean {
  const text = Buffer.from(bytes).toString("utf8").toLowerCase();
  return (
    text.includes("<!doctype") ||
    text.includes("<!entity") ||
    text.includes("<definedname") ||
    text.includes('targetmode="external"') ||
    text.includes("targetmode='external'")
  );
}

function decodeName(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function u16(bytes: Uint8Array, offset: number): number {
  const first = bytes[offset];
  const second = bytes[offset + 1];
  if (first === undefined || second === undefined) {
    throw new RangeError("zip truncated");
  }
  return first | (second << 8);
}

function u32(bytes: Uint8Array, offset: number): number {
  const first = bytes[offset];
  const second = bytes[offset + 1];
  const third = bytes[offset + 2];
  const fourth = bytes[offset + 3];
  if (
    first === undefined ||
    second === undefined ||
    third === undefined ||
    fourth === undefined
  ) {
    throw new RangeError("zip truncated");
  }
  return (first | (second << 8) | (third << 16) | (fourth << 24)) >>> 0;
}
