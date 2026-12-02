import "server-only";

import { eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { growers, packageTypes, palletTypes, yieldTypes } from "@/db/schema";
import { canWriteReference, type Actor } from "@/lib/access";
import type { ReferenceTable } from "@/lib/access-types";
import type { ParsedAgrolinePallet, ParsedAgrolineSet } from "@/lib/pallet-sets/excel-import";

import { createReference } from "./reference-data";

type NameHit = { id: string; isActive: boolean };

export type NameCatalog = {
  growers: Map<string, NameHit[]>;
  yieldTypes: Map<string, NameHit[]>;
  packageTypes: Map<string, NameHit[]>;
  palletTypes: Map<string, NameHit[]>;
};

export type ResolvedName =
  | { status: "active"; id: string; name: string }
  | { status: "inactive"; name: string }
  | { status: "missing"; name: string };

type NamedItem = { label: string; name: string };

export type ResolvedFile = {
  grower: ResolvedName;
  yields: ResolvedName[];
  packages: ResolvedName[];
  palletTypes: ResolvedName[];
};

export async function loadCatalog(sets: readonly ParsedAgrolineSet[]): Promise<NameCatalog> {
  const [growerRows, yieldRows, packageRows, palletTypeRows] = await Promise.all([
    selectNames(
      growers,
      uniqueTexts(sets.map((set) => set.growerName)),
    ),
    selectNames(
      yieldTypes,
      uniqueTexts(sets.flatMap((set) => set.pallets.map((pallet) => pallet.yieldName))),
    ),
    selectNames(
      packageTypes,
      uniqueTexts(sets.flatMap((set) => set.pallets.map((pallet) => pallet.packageTypeName))),
    ),
    selectNames(
      palletTypes,
      uniqueTexts(sets.flatMap((set) => set.pallets.map((pallet) => pallet.palletTypeName))),
    ),
  ]);
  return {
    growers: groupNames(growerRows),
    yieldTypes: groupNames(yieldRows),
    packageTypes: groupNames(packageRows),
    palletTypes: groupNames(palletTypeRows),
  };
}

export function resolveFile(parsed: ParsedAgrolineSet, catalog: NameCatalog): ResolvedFile {
  return {
    grower: resolveName(catalog.growers, parsed.growerName),
    yields: uniquePalletNames(parsed.pallets, (pallet) => pallet.yieldName).map((name) =>
      resolveName(catalog.yieldTypes, name),
    ),
    packages: uniquePalletNames(parsed.pallets, (pallet) => pallet.packageTypeName).map((name) =>
      resolveName(catalog.packageTypes, name),
    ),
    palletTypes: uniquePalletNames(parsed.pallets, (pallet) => pallet.palletTypeName).map((name) =>
      resolveName(catalog.palletTypes, name),
    ),
  };
}

export function inactiveItems(resolved: ResolvedFile): NamedItem[] {
  const items: NamedItem[] = [];
  if (resolved.grower.status === "inactive") {
    items.push({ label: "מגדל", name: resolved.grower.name });
  }
  for (const yieldName of resolved.yields) {
    if (yieldName.status === "inactive") {
      items.push({ label: "סוג יבול", name: yieldName.name });
    }
  }
  for (const packageName of resolved.packages) {
    if (packageName.status === "inactive") {
      items.push({ label: "סוג אריזה", name: packageName.name });
    }
  }
  for (const palletType of resolved.palletTypes) {
    if (palletType.status === "inactive") {
      items.push({ label: "סוג משטח", name: palletType.name });
    }
  }
  return items;
}

export function blockedCreates(actor: Actor, resolved: ResolvedFile): NamedItem[] {
  const blocked: NamedItem[] = [];
  if (resolved.grower.status === "missing" && !canWriteReference(actor, "growers")) {
    blocked.push({ label: "מגדל", name: resolved.grower.name });
  }
  for (const yieldName of resolved.yields) {
    if (yieldName.status === "missing" && !canWriteReference(actor, "yield_types")) {
      blocked.push({ label: "סוג יבול", name: yieldName.name });
    }
  }
  for (const packageName of resolved.packages) {
    if (packageName.status === "missing" && !canWriteReference(actor, "package_types")) {
      blocked.push({ label: "סוג אריזה", name: packageName.name });
    }
  }
  for (const palletType of resolved.palletTypes) {
    if (palletType.status === "missing" && !canWriteReference(actor, "pallet_types")) {
      blocked.push({ label: "סוג משטח", name: palletType.name });
    }
  }
  return blocked;
}

export function missingNames(names: readonly ResolvedName[]): string[] {
  return names.filter((name) => name.status === "missing").map((name) => name.name);
}

export function activeIds(names: readonly ResolvedName[]): Map<string, string> {
  const ids = new Map<string, string>();
  for (const name of names) {
    if (name.status === "active") {
      ids.set(name.name, name.id);
    }
  }
  return ids;
}

export function requiredId(ids: Map<string, string>, name: string): string {
  const id = ids.get(name);
  if (id === undefined) {
    throw new Error("import name was not resolved before save");
  }
  return id;
}

export async function ensureNamed(
  actor: Actor,
  table: "growers" | "yield_types",
  name: string,
  resolved: ResolvedName,
  catalog: Map<string, NameHit[]>,
): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
  if (resolved.status === "active") {
    return { ok: true, id: resolved.id };
  }
  if (resolved.status === "inactive") {
    return { ok: false, reason: inactiveReason([{ label: tableLabel(table), name }]) };
  }
  const created = await createReference(actor, { table, name });
  if (created.ok) {
    remember(catalog, name, created.data.id);
    return { ok: true, id: created.data.id };
  }
  if (created.code === "NAME_TAKEN") {
    const id = await reloadActive(table, name, catalog);
    if (id !== null) {
      return { ok: true, id };
    }
  }
  return { ok: false, reason: created.message };
}

export function inactiveReason(items: readonly NamedItem[]): string {
  return `השם אינו פעיל: ${items.map((item) => `${item.label} ${item.name}`).join(", ")}`;
}

export function permissionReason(items: readonly NamedItem[]): string {
  return `אין הרשאה ליצור ${items.map((item) => `${item.label}: ${item.name}`).join(", ")}`;
}

function resolveName(hits: Map<string, NameHit[]>, name: string): ResolvedName {
  const matches = hits.get(name) ?? [];
  const active = matches.find((match) => match.isActive);
  if (active) {
    return { status: "active", id: active.id, name };
  }
  if (matches.length > 0) {
    return { status: "inactive", name };
  }
  return { status: "missing", name };
}

function uniquePalletNames(
  rows: readonly ParsedAgrolinePallet[],
  readName: (pallet: ParsedAgrolinePallet) => string,
): string[] {
  return [...new Set(rows.map(readName))];
}

async function selectNames(
  table: typeof growers | typeof yieldTypes | typeof packageTypes | typeof palletTypes,
  names: readonly string[],
): Promise<{ id: string; name: string; isActive: boolean }[]> {
  if (names.length === 0) {
    return [];
  }
  return db
    .select({ id: table.id, name: table.name, isActive: table.isActive })
    .from(table)
    .where(inArray(table.name, [...names]));
}

function groupNames(
  rows: readonly { id: string; name: string; isActive: boolean }[],
): Map<string, NameHit[]> {
  const grouped = new Map<string, NameHit[]>();
  for (const row of rows) {
    const hit = { id: row.id, isActive: row.isActive };
    const hits = grouped.get(row.name);
    if (hits) {
      hits.push(hit);
    } else {
      grouped.set(row.name, [hit]);
    }
  }
  return grouped;
}

async function reloadActive(
  table: "growers" | "yield_types",
  name: string,
  catalog: Map<string, NameHit[]>,
): Promise<string | null> {
  const source = table === "growers" ? growers : yieldTypes;
  const rows = await db
    .select({ id: source.id, isActive: source.isActive })
    .from(source)
    .where(eq(source.name, name));
  catalog.set(
    name,
    rows.map((row) => ({ id: row.id, isActive: row.isActive })),
  );
  return rows.find((row) => row.isActive)?.id ?? null;
}

function remember(catalog: Map<string, NameHit[]>, name: string, id: string): void {
  const hits = catalog.get(name) ?? [];
  hits.push({ id, isActive: true });
  catalog.set(name, hits);
}

function uniqueTexts(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function tableLabel(table: ReferenceTable): string {
  if (table === "growers") {
    return "מגדל";
  }
  if (table === "yield_types") {
    return "סוג יבול";
  }
  if (table === "package_types") {
    return "סוג אריזה";
  }
  return "סוג משטח";
}
