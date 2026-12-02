import { describe, expect, it } from "vitest";

import { EXCEL_IMPORT_MAX_FILE_BYTES } from "@/lib/pallet-sets/excel-import";

import { readImportForm } from "./import-files";

describe("readImportForm", () => {
  it("rejects a body that is not the files field", async () => {
    const formData = new FormData();
    formData.set("note", "hello");

    const read = await readImportForm(formData);

    expect(read).toEqual({ ok: false, message: "הבקשה אינה מכילה קבצי אקסל" });
  });

  it("reads the files field when the action protocol adds its own fields", async () => {
    const formData = new FormData();
    formData.set("$ACTION_KEY", "action");
    formData.set("files", new File([new Uint8Array([1, 2])], "1_1_201_A.xlsx"));

    const read = await readImportForm(formData);

    expect(read.ok).toBe(true);
    if (!read.ok) {
      return;
    }
    expect(read.files[0]?.name).toBe("1_1_201_A.xlsx");
    expect([...read.files[0]?.bytes ?? []]).toEqual([1, 2]);
  });

  it("rejects a text value in the files field", async () => {
    const formData = new FormData();
    formData.set("files", "not-a-file");

    const read = await readImportForm(formData);

    expect(read.ok).toBe(false);
  });

  it("rejects more than 100 files", async () => {
    const formData = new FormData();
    for (let index = 0; index < 101; index += 1) {
      formData.append("files", new File([new Uint8Array([1])], `${index}.xlsx`));
    }

    const read = await readImportForm(formData);

    expect(read).toEqual({ ok: false, message: "אפשר לייבא עד 100 קבצים בבת אחת" });
  });

  it("does not copy a file over 1 MB", async () => {
    const formData = new FormData();
    const oversized = new Uint8Array(EXCEL_IMPORT_MAX_FILE_BYTES + 1);
    oversized[0] = 9;
    formData.set("files", new File([oversized], "1_1_201_A.xlsx"));

    const read = await readImportForm(formData);

    expect(read.ok).toBe(true);
    if (!read.ok) {
      return;
    }
    expect(read.files[0]?.bytes.byteLength).toBe(EXCEL_IMPORT_MAX_FILE_BYTES + 1);
    expect(read.files[0]?.bytes[0]).toBe(0);
  });
});
