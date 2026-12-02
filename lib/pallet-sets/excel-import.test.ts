import { deflateRawSync } from "node:zlib";

import { Workbook } from "exceljs";
import { describe, expect, it } from "vitest";

import {
  readExcelImportBatch,
  type ExcelImportBatchResult,
} from "@/lib/pallet-sets/excel-import";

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

type RowInput = {
  weight?: number | string | null;
  yieldId?: number | null;
  palletNumber?: number | null;
};

async function buildFile(options: {
  reference?: number;
  revision?: number;
  farmerId?: number;
  kind?: "A" | "B" | "C";
  header?: readonly string[];
  rows?: RowInput[];
  excelDate?: boolean;
  definedName?: boolean;
  name?: string;
}): Promise<{ name: string; bytes: Uint8Array }> {
  const reference = options.reference ?? 1;
  const revision = options.revision ?? 1;
  const farmerId = options.farmerId ?? 201;
  const kind = options.kind ?? "A";
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet("גיליון1");
  sheet.addRow([...(options.header ?? HEADERS)]);
  const rows = options.rows ?? [{}];
  for (const [index, row] of rows.entries()) {
    sheet.addRow([
      kind === "A" ? 1 : 2,
      null,
      "02/10/2026",
      reference,
      null,
      row.weight === undefined ? 831 : row.weight,
      null,
      row.yieldId === undefined ? (kind === "A" ? 7 : 1) : row.yieldId,
      100,
      1,
      1,
      1,
      row.palletNumber === undefined ? 51 + index : row.palletNumber,
    ]);
  }
  if (options.excelDate) {
    const cell = sheet.getRow(2).getCell(3);
    cell.value = new Date(Date.UTC(2026, 9, 2));
    cell.numFmt = "dd/mm/yyyy";
  }
  if (options.definedName) {
    workbook.definedNames.add("'גיליון1'!$A$1", "Label");
  }
  sheet.getColumn(1).width = 12;
  const written = await workbook.xlsx.writeBuffer();
  return {
    name: options.name ?? `${reference}_${revision}_${farmerId}_${kind}.xlsx`,
    bytes: new Uint8Array(written),
  };
}

function assertBatch(
  result: ExcelImportBatchResult,
): asserts result is Extract<ExcelImportBatchResult, { ok: true }> {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(result.reason);
  }
}

describe("readExcelImportBatch", () => {
  it("reads a valid A file", async () => {
    const file = await buildFile({});
    const result = await readExcelImportBatch([file]);
    assertBatch(result);

    expect(result.skipped).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.chosen).toEqual([
      {
        fileName: "1_1_201_A.xlsx",
        referenceNumber: 1,
        revision: 1,
        growerName: "אסף בוגר",
        kind: "A",
        receivedOn: "2026-10-02",
        pallets: [
          {
            palletNumber: 51,
            yieldName: "מיון ראשוני",
            packageTypeName: "מגש גדיד גבוה",
            palletTypeName: "משטח ט.ש.",
            packageAmount: 100,
            grossWeightGrams: 831_000,
          },
        ],
      },
    ]);
  });

  it("reads an Excel date cell as the UTC calendar day", async () => {
    const file = await buildFile({ excelDate: true });
    const result = await readExcelImportBatch([file]);
    assertBatch(result);
    expect(result.chosen[0]?.receivedOn).toBe("2026-10-02");
  });

  it("accepts transit code 2 for B and C", async () => {
    const finalEntry = await buildFile({
      reference: 401,
      farmerId: 204,
      kind: "B",
      rows: [{ yieldId: 2 }],
    });
    const transfer = await buildFile({
      reference: 1205,
      farmerId: 203,
      kind: "C",
    });
    const result = await readExcelImportBatch([finalEntry, transfer]);
    assertBatch(result);

    expect(result.failed).toEqual([]);
    expect(result.chosen.map((set) => [set.kind, set.growerName, set.pallets[0]?.yieldName])).toEqual([
      ["B", "אסף תומר", "רטוב"],
      ["C", "אסף אלימלך", "יבש"],
    ]);
  });

  it("fails a blank weight and names the row and the field", async () => {
    const file = await buildFile({ rows: [{ weight: null }] });
    const result = await readExcelImportBatch([file]);
    assertBatch(result);

    expect(result.chosen).toEqual([]);
    expect(result.failed).toEqual([
      {
        fileName: file.name,
        reason: "בשורה 2 חסר ערך בעמודה כמות/משקל",
        reasonFileNames: [],
      },
    ]);
  });

  it("fails a bad header", async () => {
    const file = await buildFile({ header: ["לא", ...HEADERS.slice(1)] });
    const result = await readExcelImportBatch([file]);
    assertBatch(result);

    expect(result.failed[0]?.reason).toBe("שורת הכותרות אינה תואמת");
  });

  it("fails an unknown id", async () => {
    const file = await buildFile({ rows: [{ yieldId: 99 }] });
    const result = await readExcelImportBatch([file]);
    assertBatch(result);

    expect(result.failed[0]?.reason).toBe("בשורה 2 הערך בעמודה ברקוד אינו מוכר");
  });

  it("fails a row past 500", async () => {
    const rows = Array.from({ length: 501 }, (_, index) => ({ palletNumber: index + 1 }));
    const file = await buildFile({ rows });
    const result = await readExcelImportBatch([file]);
    assertBatch(result);

    expect(result.chosen).toEqual([]);
    expect(result.failed[0]?.reason).toBe("בקובץ יש יותר מ-500 משטחים");
  });

  it("skips an older generate number and names the kept file", async () => {
    const older = {
      name: "12_1_201_A.xlsx",
      bytes: new Uint8Array([1, 2, 3]),
    };
    const kept = await buildFile({ reference: 12, revision: 2, rows: [{ weight: 10 }] });
    const result = await readExcelImportBatch([older, kept]);
    assertBatch(result);

    expect(result.failed).toEqual([]);
    expect(result.chosen.map((set) => set.fileName)).toEqual([kept.name]);
    expect(result.chosen[0]?.pallets[0]?.grossWeightGrams).toBe(10_000);
    expect(result.skipped).toEqual([
      {
        fileName: older.name,
        reason: `נבחר קובץ חדש יותר, ${kept.name}`,
        reasonFileNames: [kept.name],
      },
    ]);
  });

  it("skips both files in a tie and an older file beside that tie", async () => {
    const older = { name: "10_1_201_A.xlsx", bytes: new Uint8Array([1]) };
    const first = { name: "10_2_201_A.xlsx", bytes: new Uint8Array([2]) };
    const second = { name: "10_2_201_B.xlsx", bytes: new Uint8Array([3]) };
    const result = await readExcelImportBatch([older, first, second]);
    assertBatch(result);

    expect(result.chosen).toEqual([]);
    expect(result.failed).toEqual([]);
    expect(result.skipped).toEqual([
      {
        fileName: first.name,
        reason: `אותו מספר תעודה ואותו מספר העתק כמו קובץ אחר, ${second.name}`,
        reasonFileNames: [second.name],
      },
      {
        fileName: second.name,
        reason: `אותו מספר תעודה ואותו מספר העתק כמו קובץ אחר, ${first.name}`,
        reasonFileNames: [first.name],
      },
      {
        fileName: older.name,
        reason: "מספר ההעתק הגבוה ביותר כפול, ולכן עותק זה לא נבחר",
        reasonFileNames: [],
      },
    ]);
  });

  it("does not fall back when the newest file is invalid", async () => {
    const older = await buildFile({ reference: 11, revision: 1, rows: [{ weight: 4 }] });
    const newest = await buildFile({
      reference: 11,
      revision: 2,
      header: ["לא", ...HEADERS.slice(1)],
    });
    const result = await readExcelImportBatch([older, newest]);
    assertBatch(result);

    expect(result.chosen).toEqual([]);
    expect(result.failed).toEqual([
      {
        fileName: newest.name,
        reason: "שורת הכותרות אינה תואמת",
        reasonFileNames: [],
      },
    ]);
    expect(result.skipped).toEqual([
      {
        fileName: older.name,
        reason: `הקובץ החדש יותר לא יובא, ולכן עותק זה לא נבחר, ${newest.name}`,
        reasonFileNames: [newest.name],
      },
    ]);
  });

  it("rejects a workbook that defines a name", async () => {
    const file = await buildFile({ definedName: true });
    const result = await readExcelImportBatch([file]);
    assertBatch(result);
    expect(result.chosen).toEqual([]);
    expect(result.failed[0]?.reason).toBe("הקובץ אינו קובץ אקסל תקין");
  });

  it("rejects a zip that does not end on its directory record", async () => {
    const file = await buildFile({});
    const bytes = new Uint8Array(file.bytes.byteLength + 8);
    bytes.set(file.bytes, 0);
    const result = await readExcelImportBatch([{ name: file.name, bytes }]);
    assertBatch(result);
    expect(result.failed[0]?.reason).toBe("הקובץ אינו קובץ אקסל תקין");
  });

  it("does not return a file name longer than 255 characters", async () => {
    const result = await readExcelImportBatch([
      { name: `${"a".repeat(400)}.xlsx`, bytes: new Uint8Array([1]) },
    ]);
    assertBatch(result);
    expect(result.failed[0]?.fileName).toHaveLength(255);
    expect(result.failed[0]?.reason).toBe("שם הקובץ אינו בפורמט תעודה_העתק_מגדל_שלב.xlsx");
  });

  it("rejects a per-disk entry count that does not match the directory", async () => {
    const file = await buildFile({});
    const bytes = Buffer.from(file.bytes);
    bytes.writeUInt16LE(0xffff, bytes.length - 22 + 8);
    const result = await readExcelImportBatch([{ name: file.name, bytes: new Uint8Array(bytes) }]);
    assertBatch(result);
    expect(result.chosen).toEqual([]);
    expect(result.failed[0]?.reason).toBe("הקובץ אינו קובץ אקסל תקין");
  });

  it("rejects a deflated entry that expands past its declared size", async () => {
    const compressed = deflateRawSync(Buffer.alloc(9 * 1024 * 1024));
    const file = {
      name: "8_1_201_A.xlsx",
      bytes: buildZip([
        {
          name: "xl/workbook.xml",
          method: 8,
          compressed,
          uncompressedSize: 1000,
        },
      ]),
    };
    const result = await readExcelImportBatch([file]);
    assertBatch(result);
    expect(result.failed[0]?.reason).toBe("הקובץ אינו קובץ אקסל תקין");
  });
});

function buildZip(
  entries: readonly {
    name: string;
    method: number;
    compressed: Buffer;
    uncompressedSize: number;
  }[],
): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(entry.method, 8);
    local.writeUInt32LE(entry.compressed.length, 18);
    local.writeUInt32LE(entry.uncompressedSize, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    const localBytes = Buffer.concat([local, entry.compressed]);
    locals.push(localBytes);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(entry.method, 10);
    central.writeUInt32LE(entry.compressed.length, 20);
    central.writeUInt32LE(entry.uncompressedSize, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += localBytes.length;
  }

  const directory = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(directory.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, eocd]));
}
