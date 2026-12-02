import {
  EXCEL_IMPORT_MAX_BATCH_BYTES,
  EXCEL_IMPORT_MAX_FILE_BYTES,
  EXCEL_IMPORT_MAX_FILES,
} from "@/lib/pallet-sets/excel-import";

const FILE_FIELD = "files";

const BAD_REQUEST = "הבקשה אינה מכילה קבצי אקסל";
const NEED_FILE = "בחרו קובץ אקסל אחד לפחות";
const TOO_MANY = "אפשר לייבא עד 100 קבצים בבת אחת";
const TOO_BIG_BATCH = "אפשר לייבא עד 8 מ״ב בבת אחת";

export type ImportFormFile = {
  name: string;
  bytes: Uint8Array;
};

export type ImportFormRead =
  | { ok: false; message: string }
  | { ok: true; files: ImportFormFile[] };

/** Read only the `files` field. An oversized file is not copied into memory. */
export async function readImportForm(formData: FormData): Promise<ImportFormRead> {
  for (const key of formData.keys()) {
    // React adds `$ACTION_*` fields so the action can be called. They are not uploads.
    if (key !== FILE_FIELD && !key.startsWith("$ACTION_")) {
      return { ok: false, message: BAD_REQUEST };
    }
  }

  const selected: File[] = [];
  for (const value of formData.getAll(FILE_FIELD)) {
    if (!(value instanceof File)) {
      return { ok: false, message: BAD_REQUEST };
    }
    if (value.name === "" && value.size === 0) {
      continue;
    }
    selected.push(value);
  }

  if (selected.length === 0) {
    return { ok: false, message: NEED_FILE };
  }
  if (selected.length > EXCEL_IMPORT_MAX_FILES) {
    return { ok: false, message: TOO_MANY };
  }

  let totalBytes = 0;
  for (const file of selected) {
    if (!Number.isSafeInteger(file.size) || file.size < 0) {
      return { ok: false, message: BAD_REQUEST };
    }
    totalBytes += file.size;
    if (totalBytes > EXCEL_IMPORT_MAX_BATCH_BYTES) {
      return { ok: false, message: TOO_BIG_BATCH };
    }
  }

  const files: ImportFormFile[] = [];
  for (const file of selected) {
    if (file.size > EXCEL_IMPORT_MAX_FILE_BYTES) {
      files.push({
        name: file.name,
        bytes: new Uint8Array(EXCEL_IMPORT_MAX_FILE_BYTES + 1),
      });
      continue;
    }
    files.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
  }

  return { ok: true, files };
}
