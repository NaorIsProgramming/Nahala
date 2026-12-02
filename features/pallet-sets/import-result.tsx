import Link from "next/link";
import type { ReactNode } from "react";

import { formatGramsAsKilograms } from "@/lib/kilograms";
import { PALLET_KIND_LABELS } from "@/lib/pallet-sets/kinds";

import type {
  ImportConflictView,
  ImportDoneView,
  ImportHeaderChangeView,
  ImportNoticeView,
  ImportPalletChangeView,
  ImportPalletField,
  ImportWaitingView,
} from "./import-state";

const sectionClassName = "flex flex-col gap-2 rounded-lg border border-border bg-surface p-4";

export function ImportResult({ result }: { result: ImportDoneView }): ReactNode {
  const packageNames = unique(result.waiting.flatMap((file) => file.missingPackageTypes));
  const palletNames = unique(result.waiting.flatMap((file) => file.missingPalletTypes));

  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {result.created.length > 0 ? (
        <section className={sectionClassName}>
          <h2 className="text-base font-medium text-foreground">סטים שנוצרו</h2>
          <ul className="flex flex-col gap-2">
            {result.created.map((created, index) => (
              <li key={`${created.id}-${index}`} className="flex flex-wrap items-baseline gap-2">
                <Link
                  href={`/app/pallet-sets/${created.id}/edit`}
                  className="text-base text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  תעודה <NumberText value={created.referenceNumber} />
                </Link>
                <FileName name={created.fileName} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <NoticeList title="קבצים שדולגו" notices={result.skipped} />
      <NoticeList title="קבצים שנכשלו" notices={result.failed} />
      {result.conflicts.length > 0 ? (
        <section className={sectionClassName}>
          <h2 className="text-base font-medium text-foreground">סטים ששונים מהקיים</h2>
          <ul className="flex flex-col gap-4">
            {result.conflicts.map((conflict, index) => (
              <ConflictItem key={`${conflict.fileName}-${conflict.referenceNumber}-${index}`} conflict={conflict} />
            ))}
          </ul>
        </section>
      ) : null}
      {packageNames.length > 0 ? (
        <NamedTypes title="סוגי אריזה חדשים" names={packageNames} />
      ) : null}
      {palletNames.length > 0 ? <NamedTypes title="סוגי משטח חדשים" names={palletNames} /> : null}
      {result.waiting.length > 0 ? (
        <section className={sectionClassName}>
          <h2 className="text-base font-medium text-foreground">קבצים שממתינים לסוג חדש</h2>
          <ul className="flex flex-col gap-2">
            {result.waiting.map((file, index) => (
              <WaitingFile key={`${file.fileName}-${index}`} file={file} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function NoticeList({ title, notices }: { title: string; notices: ImportNoticeView[] }): ReactNode {
  if (notices.length === 0) {
    return null;
  }
  return (
    <section className={sectionClassName}>
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <ul className="flex flex-col gap-2">
        {notices.map((notice, index) => (
          <li key={`${notice.fileName}-${index}`} className="flex flex-wrap items-baseline gap-2 text-base leading-normal text-foreground">
            <FileName name={notice.fileName} />
            <NoticeReason notice={notice} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function NoticeReason({ notice }: { notice: ImportNoticeView }): ReactNode {
  const suffix =
    notice.reasonFileNames.length === 0 ? "" : `, ${notice.reasonFileNames.join(", ")}`;
  const text =
    suffix.length > 0 && notice.reason.endsWith(suffix)
      ? notice.reason.slice(0, -suffix.length)
      : notice.reason;
  return (
    <span>
      {text}
      {notice.reasonFileNames.map((name, index) => (
        <span key={`${name}-${index}`}>
          {index === 0 ? " " : ", "}
          <FileName name={name} />
        </span>
      ))}
    </span>
  );
}

function ConflictItem({ conflict }: { conflict: ImportConflictView }): ReactNode {
  return (
    <li className="flex flex-col gap-2 border-b border-border pb-3 last:border-b-0 last:pb-0">
      <p className="text-base text-foreground">
        תעודה <NumberText value={conflict.referenceNumber} />
        <FileName name={conflict.fileName} />
      </p>
      {conflict.header.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {conflict.header.map((change) => (
            <HeaderChange key={change.field} change={change} />
          ))}
        </ul>
      ) : null}
      {conflict.pallets.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {conflict.pallets.map((change, index) => (
            <PalletChange key={`${change.palletNumber}-${change.change}-${index}`} change={change} />
          ))}
        </ul>
      ) : null}
      <p className="text-base leading-normal text-muted">
        {conflict.canUpdate
          ? "העדכון לפי הקובץ עדיין לא זמין."
          : "הסט שונה, והחשבון הזה לא יכול לעדכן אותו."}
      </p>
    </li>
  );
}

function HeaderChange({ change }: { change: ImportHeaderChangeView }): ReactNode {
  const label = change.field === "kind" ? "שלב" : change.field === "growerName" ? "מגדל" : "תאריך";
  return (
    <li className="text-base leading-normal text-foreground">
      {label}: <MixedText value={headerValue(change.field, change.from)} /> אל{" "}
      <MixedText value={headerValue(change.field, change.to)} />
    </li>
  );
}

function headerValue(field: ImportHeaderChangeView["field"], value: string): string {
  if (field === "kind" && (value === "A" || value === "B" || value === "C")) {
    return PALLET_KIND_LABELS[value];
  }
  return value;
}

function PalletChange({ change }: { change: ImportPalletChangeView }): ReactNode {
  if (change.change === "update") {
    return (
      <li className="text-base leading-normal text-foreground">
        שינוי במשטח <NumberText value={change.palletNumber} />
        <ul className="mt-1 flex flex-col gap-1 ps-4">
          {change.fields.map((field) => (
            <li key={field.field}>
              {palletFieldLabel(field.field)}: <MixedText value={palletFieldText(field.field, field.from)} /> אל{" "}
              <MixedText value={palletFieldText(field.field, field.to)} />
            </li>
          ))}
        </ul>
      </li>
    );
  }

  const verb = change.change === "add" ? "נוסף" : "הוסר";
  return (
    <li className="text-base leading-normal text-foreground">
      {verb} משטח <NumberText value={change.palletNumber} />, {change.yieldName}, {change.packageTypeName},{" "}
      {change.palletTypeName}, כמות <NumberText value={change.packageAmount} />, משקל{" "}
      <NumberText value={`${formatGramsAsKilograms(change.grossWeightGrams)} ק״ג`} />
    </li>
  );
}

function palletFieldLabel(field: ImportPalletField): string {
  switch (field) {
    case "yieldName":
      return "סוג יבול";
    case "packageTypeName":
      return "סוג אריזה";
    case "palletTypeName":
      return "סוג משטח";
    case "packageAmount":
      return "כמות אריזות";
    case "grossWeightGrams":
      return "משקל ברוטו";
  }
}

function palletFieldText(field: ImportPalletField, value: string | number): string {
  if (field === "grossWeightGrams" && typeof value === "number") {
    return `${formatGramsAsKilograms(value)} ק״ג`;
  }
  return String(value);
}

function NamedTypes({ title, names }: { title: string; names: string[] }): ReactNode {
  return (
    <section className={sectionClassName}>
      <h2 className="text-base font-medium text-foreground">{title}</h2>
      <ul className="flex flex-col gap-1">
        {names.map((name) => (
          <li key={name} className="text-base text-foreground">
            {name}
          </li>
        ))}
      </ul>
      <p className="text-base leading-normal text-muted">הסוג עדיין לא נוצר, ואין כאן שדות למילוי.</p>
    </section>
  );
}

function WaitingFile({ file }: { file: ImportWaitingView }): ReactNode {
  const names = [...file.missingPackageTypes, ...file.missingPalletTypes];
  return (
    <li className="text-base leading-normal text-foreground">
      <FileName name={file.fileName} />
      <span>
        {" "}
        תעודה <NumberText value={file.referenceNumber} />
        {names.length > 0 ? ` — ${names.join(", ")}` : null}
      </span>
    </li>
  );
}

function FileName({ name }: { name: string }): ReactNode {
  return (
    <bdi dir="ltr" className="text-foreground">
      {name}
    </bdi>
  );
}

function NumberText({ value }: { value: string | number }): ReactNode {
  return (
    <bdi dir="ltr" className="tabular-nums">
      {value}
    </bdi>
  );
}

function MixedText({ value }: { value: string }): ReactNode {
  if (/\d/.test(value)) {
    return <NumberText value={value} />;
  }
  return value;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
