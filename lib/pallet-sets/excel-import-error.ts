export class ExcelImportFileError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(reason);
    this.name = "ExcelImportFileError";
    this.reason = reason;
  }
}
