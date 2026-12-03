import { and, eq, inArray } from "drizzle-orm";
import { Workbook } from "exceljs";
import { describe, expect, it } from "vitest";

import type { Actor } from "@/lib/access-types";
import { isLocalDatabaseUrl } from "@/lib/database-host";
import { readOnly, referenceTaken } from "@/lib/services/pallet-set-input";

if (!isLocalDatabaseUrl(process.env.DATABASE_URL ?? "")) {
  throw new Error("Refusing to run tests: DATABASE_URL host must be localhost or 127.0.0.1.");
}

const { db } = await import("@/db");
const {
  auditEvents,
  auditSubjects,
  growers,
  packageTypes,
  palletSets,
  palletTypes,
  pallets,
  user,
  yieldTypes,
} = await import("@/db/schema");
const { importPalletSets } = await import("@/lib/services/pallet-set-import");
const { completeImportedTypes } = await import("@/lib/services/pallet-set-import-types");
const { createPalletSet, voidPalletSet } = await import("@/lib/services/pallet-sets");

const GROWER = "אסף בוגר";
const YIELD = "מיון ראשוני";
const PACKAGE = "מגש גדיד גבוה";
const OTHER_PACKAGE = "מגש גדיד נמוך";
const PALLET_TYPE = "משטח ט.ש.";
const OTHER_PALLET_TYPE = "ללא משטח";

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
  weight?: number;
  palletNumber?: number;
  packageId?: number;
  palletTypeId?: number;
};

let sequence = 700_000_000 + Math.floor(Math.random() * 100_000_000);

function nextNumber(): number {
  sequence += 1;
  return sequence;
}

async function buildFile(options: {
  reference: number;
  revision?: number;
  rows?: RowInput[];
  bytes?: Uint8Array;
}): Promise<{ name: string; bytes: Uint8Array }> {
  const revision = options.revision ?? 1;
  const name = `${options.reference}_${revision}_201_A.xlsx`;
  if (options.bytes) {
    return { name, bytes: options.bytes };
  }
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet("גיליון1");
  sheet.addRow([...HEADERS]);
  for (const row of options.rows ?? [{}]) {
    sheet.addRow([
      1,
      null,
      "02/10/2026",
      options.reference,
      null,
      row.weight ?? 20_000,
      null,
      7,
      10,
      1,
      row.palletTypeId ?? 1,
      row.packageId ?? 1,
      row.palletNumber ?? nextNumber(),
    ]);
  }
  const written = await workbook.xlsx.writeBuffer();
  return { name, bytes: new Uint8Array(written) };
}

type Owned = {
  userIds: string[];
  growerIds: string[];
  yieldIds: string[];
  packageIds: string[];
  palletTypeIds: string[];
};

async function withOwner(run: (owner: Actor, owned: Owned) => Promise<void>): Promise<void> {
  const owned: Owned = {
    userIds: [],
    growerIds: [],
    yieldIds: [],
    packageIds: [],
    palletTypeIds: [],
  };
  const userId = await insertUser(owned);
  const owner: Actor = { userId, grants: [{ scope: "global", access: "write" }] };
  try {
    await run(owner, owned);
  } finally {
    await cleanup(owned);
  }
}

async function insertUser(owned: Owned): Promise<string> {
  const userId = crypto.randomUUID();
  await db.insert(user).values({
    id: userId,
    name: "ייבוא",
    email: `${userId}@nahala.test`,
    emailVerified: false,
  });
  owned.userIds.push(userId);
  return userId;
}

async function cleanup(owned: Owned): Promise<void> {
  if (owned.userIds.length > 0) {
    const sets = await db
      .select({ id: palletSets.id })
      .from(palletSets)
      .where(inArray(palletSets.createdBy, owned.userIds));
    const setIds = sets.map((set) => set.id);
    if (setIds.length > 0) {
      await db.delete(pallets).where(inArray(pallets.setId, setIds));
      await db.delete(palletSets).where(inArray(palletSets.id, setIds));
    }
    const events = await db
      .select({ id: auditEvents.id })
      .from(auditEvents)
      .where(inArray(auditEvents.actorUserId, owned.userIds));
    const eventIds = events.map((event) => event.id);
    if (eventIds.length > 0) {
      await db.delete(auditSubjects).where(inArray(auditSubjects.eventId, eventIds));
      await db.delete(auditEvents).where(inArray(auditEvents.id, eventIds));
    }
  }
  if (owned.palletTypeIds.length > 0) {
    await db.delete(palletTypes).where(inArray(palletTypes.id, owned.palletTypeIds));
  }
  if (owned.packageIds.length > 0) {
    await db.delete(packageTypes).where(inArray(packageTypes.id, owned.packageIds));
  }
  if (owned.yieldIds.length > 0) {
    await db.delete(yieldTypes).where(inArray(yieldTypes.id, owned.yieldIds));
  }
  if (owned.growerIds.length > 0) {
    await db.delete(growers).where(inArray(growers.id, owned.growerIds));
  }
  if (owned.userIds.length > 0) {
    await db.delete(user).where(inArray(user.id, owned.userIds));
  }
}

type NameTable = typeof growers | typeof yieldTypes | typeof packageTypes | typeof palletTypes;

async function holdName(table: NameTable, name: string): Promise<() => Promise<void>> {
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(eq(table.name, name));
  for (const row of rows) {
    await db
      .update(table)
      .set({ name: `held ${row.id}`, updatedAt: new Date() })
      .where(eq(table.id, row.id));
  }
  return async () => {
    for (const row of rows) {
      await db.update(table).set({ name, updatedAt: new Date() }).where(eq(table.id, row.id));
    }
  };
}

async function ensureActive(
  table: typeof growers | typeof yieldTypes,
  name: string,
  ownedIds: string[],
): Promise<void> {
  const existing = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.name, name), eq(table.isActive, true)))
    .limit(1);
  if (existing.length > 0) {
    return;
  }
  const inserted = await db
    .insert(table)
    .values({ name, isActive: true })
    .returning({ id: table.id });
  const row = inserted[0];
  if (!row) {
    throw new Error("reference insert failed");
  }
  ownedIds.push(row.id);
}

async function ensurePackage(name: string, ownedIds: string[]): Promise<void> {
  const existing = await db
    .select({ id: packageTypes.id })
    .from(packageTypes)
    .where(and(eq(packageTypes.name, name), eq(packageTypes.isActive, true)))
    .limit(1);
  if (existing.length > 0) {
    return;
  }
  const inserted = await db
    .insert(packageTypes)
    .values({ name, tareGrams: 0, isActive: true })
    .returning({ id: packageTypes.id });
  const row = inserted[0];
  if (!row) {
    throw new Error("package insert failed");
  }
  ownedIds.push(row.id);
}

async function ensurePalletType(name: string, ownedIds: string[]): Promise<void> {
  const existing = await db
    .select({ id: palletTypes.id })
    .from(palletTypes)
    .where(and(eq(palletTypes.name, name), eq(palletTypes.isActive, true)))
    .limit(1);
  if (existing.length > 0) {
    return;
  }
  const inserted = await db
    .insert(palletTypes)
    .values({ name, tareGrams: 0, isActive: true })
    .returning({ id: palletTypes.id });
  const row = inserted[0];
  if (!row) {
    throw new Error("pallet type insert failed");
  }
  ownedIds.push(row.id);
}

async function activeCount(table: NameTable, name: string): Promise<number> {
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(and(eq(table.name, name), eq(table.isActive, true)));
  return rows.length;
}

async function setCountFor(userId: string): Promise<number> {
  const rows = await db
    .select({ id: palletSets.id })
    .from(palletSets)
    .where(eq(palletSets.createdBy, userId));
  return rows.length;
}

describe("importPalletSets", () => {
  it("creates a set and a missing grower, then skips the same file", async () => {
    await withOwner(async (owner, owned) => {
      const restoreGrower = await holdName(growers, GROWER);
      const restoreYield = await holdName(yieldTypes, YIELD);
      try {
        await ensurePackage(PACKAGE, owned.packageIds);
        await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
        const reference = nextNumber();
        const firstPallet = nextNumber();
        const secondPallet = nextNumber();
        const file = await buildFile({
          reference,
          rows: [
            { palletNumber: firstPallet, weight: 20_000 },
            { palletNumber: secondPallet, weight: 18_000 },
          ],
        });

        const created = await importPalletSets(owner, [file]);
        expect(created.ok).toBe(true);
        if (!created.ok) {
          return;
        }
        expect(created.failed).toEqual([]);
        expect(created.conflicts).toEqual([]);
        expect(created.waiting).toEqual([]);
        expect(created.created).toEqual([
          {
            fileName: file.name,
            id: created.created[0]?.id,
            referenceNumber: reference,
            revision: 1,
          },
        ]);
        expect(await activeCount(growers, GROWER)).toBe(1);
        expect(await activeCount(yieldTypes, YIELD)).toBe(1);

        const createdId = created.created[0]?.id;
        if (!createdId) {
          throw new Error("expected a created set");
        }
        const stored = await db
          .select({ grossWeightGrams: pallets.grossWeightGrams, palletNumber: pallets.palletNumber })
          .from(pallets)
          .where(eq(pallets.setId, createdId));
        stored.sort((left, right) => left.palletNumber - right.palletNumber);
        expect(stored).toEqual([
          { palletNumber: firstPallet, grossWeightGrams: 20_000_000 },
          { palletNumber: secondPallet, grossWeightGrams: 18_000_000 },
        ]);

        const again = await importPalletSets(owner, [file]);
        expect(again.ok).toBe(true);
        if (!again.ok) {
          return;
        }
        expect(again.created).toEqual([]);
        expect(again.skipped).toEqual([
          {
            fileName: file.name,
            reason: "הסט כבר קיים באותו תוכן",
            reasonFileNames: [],
          },
        ]);

        const reversed = await buildFile({
          reference,
          rows: [
            { palletNumber: secondPallet, weight: 18_000 },
            { palletNumber: firstPallet, weight: 20_000 },
          ],
        });
        const reordered = await importPalletSets(owner, [reversed]);
        expect(reordered.ok).toBe(true);
        if (!reordered.ok) {
          return;
        }
        expect(reordered.created).toEqual([]);
        expect(reordered.skipped[0]?.reason).toBe("הסט כבר קיים באותו תוכן");
        expect(await setCountFor(owner.userId)).toBe(1);
      } finally {
        await releaseHeld(owner.userId, [
          { table: yieldTypes, name: YIELD, restore: restoreYield },
          { table: growers, name: GROWER, restore: restoreGrower },
        ]);
      }
    });
  });

  it("returns a changed weight as a conflict and leaves the stored set", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const reference = nextNumber();
      const palletNumber = nextNumber();
      const original = await buildFile({
        reference,
        rows: [{ palletNumber, weight: 20_000 }],
      });
      const first = await importPalletSets(owner, [original]);
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }
      const created = first.created[0];
      if (!created) {
        throw new Error("expected a created set");
      }

      const changed = await buildFile({
        reference,
        revision: 2,
        rows: [{ palletNumber, weight: 19_000 }],
      });
      const second = await importPalletSets(owner, [changed]);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      expect(second.created).toEqual([]);
      expect(second.waiting).toEqual([]);
      expect(second.conflicts).toHaveLength(1);
      expect(second.conflicts[0]).toMatchObject({
        fileName: changed.name,
        setId: created.id,
        revision: 1,
        referenceNumber: reference,
        canUpdate: true,
        header: [],
        pallets: [
          {
            change: "update",
            palletId: expect.any(String),
            palletNumber,
            fields: [{ field: "grossWeightGrams", from: 20_000_000, to: 19_000_000 }],
          },
        ],
      });
      const stored = await db
        .select({ grossWeightGrams: pallets.grossWeightGrams })
        .from(pallets)
        .where(eq(pallets.setId, created.id));
      expect(stored).toEqual([{ grossWeightGrams: 20_000_000 }]);
    });
  });

  it("holds a missing package type or pallet type and creates neither", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      const restorePackage = await holdName(packageTypes, OTHER_PACKAGE);
      const restorePalletType = await holdName(palletTypes, OTHER_PALLET_TYPE);
      try {
        await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
        const packageReference = nextNumber();
        const packageFile = await buildFile({
          reference: packageReference,
          rows: [{ packageId: 2, palletTypeId: 1 }],
        });
        const waitingPackage = await importPalletSets(owner, [packageFile]);
        expect(waitingPackage.ok).toBe(true);
        if (!waitingPackage.ok) {
          return;
        }
        expect(waitingPackage.created).toEqual([]);
        expect(waitingPackage.waiting).toEqual([
          {
            fileName: packageFile.name,
            referenceNumber: packageReference,
            missingPackageTypes: [OTHER_PACKAGE],
            missingPalletTypes: [],
            parsed: expect.objectContaining({ fileName: packageFile.name }),
          },
        ]);
        expect(await activeCount(packageTypes, OTHER_PACKAGE)).toBe(0);
        expect(await setCountFor(owner.userId)).toBe(0);

        await ensurePackage(PACKAGE, owned.packageIds);
        const palletReference = nextNumber();
        const palletFile = await buildFile({
          reference: palletReference,
          rows: [{ packageId: 1, palletTypeId: 2 }],
        });
        const waitingPallet = await importPalletSets(owner, [palletFile]);
        expect(waitingPallet.ok).toBe(true);
        if (!waitingPallet.ok) {
          return;
        }
        expect(waitingPallet.created).toEqual([]);
        expect(waitingPallet.waiting[0]?.missingPalletTypes).toEqual([OTHER_PALLET_TYPE]);
        expect(waitingPallet.waiting[0]?.missingPackageTypes).toEqual([]);
        expect(await activeCount(palletTypes, OTHER_PALLET_TYPE)).toBe(0);
        expect(await setCountFor(owner.userId)).toBe(0);
      } finally {
        await releaseHeld(owner.userId, [
          { table: palletTypes, name: OTHER_PALLET_TYPE, restore: restorePalletType },
          { table: packageTypes, name: OTHER_PACKAGE, restore: restorePackage },
        ]);
      }
    });
  });

  it("does not create a grower or a type without that reference write", async () => {
    await withOwner(async (owner, owned) => {
      const readerId = await insertUser(owned);
      const reader: Actor = {
        userId: readerId,
        grants: [{ scope: "palletSets", access: "write", growerId: null, kind: null }],
      };
      const restoreGrower = await holdName(growers, GROWER);
      try {
        await ensureActive(yieldTypes, YIELD, owned.yieldIds);
        await ensurePackage(PACKAGE, owned.packageIds);
        await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
        const growerFile = await buildFile({ reference: nextNumber() });
        const deniedGrower = await importPalletSets(reader, [growerFile]);
        expect(deniedGrower.ok).toBe(true);
        if (!deniedGrower.ok) {
          return;
        }
        expect(deniedGrower.created).toEqual([]);
        expect(deniedGrower.waiting).toEqual([]);
        expect(deniedGrower.failed).toEqual([
          {
            fileName: growerFile.name,
            reason: `אין הרשאה ליצור מגדל: ${GROWER}`,
            reasonFileNames: [],
          },
        ]);
        expect(await activeCount(growers, GROWER)).toBe(0);
      } finally {
        await releaseHeld(reader.userId, [{ table: growers, name: GROWER, restore: restoreGrower }]);
      }

      await ensureActive(growers, GROWER, owned.growerIds);
      const restorePackage = await holdName(packageTypes, PACKAGE);
      try {
        const packageFile = await buildFile({ reference: nextNumber() });
        const deniedPackage = await importPalletSets(reader, [packageFile]);
        expect(deniedPackage.ok).toBe(true);
        if (!deniedPackage.ok) {
          return;
        }
        expect(deniedPackage.waiting).toEqual([]);
        expect(deniedPackage.created).toEqual([]);
        expect(deniedPackage.failed[0]?.reason).toBe(`אין הרשאה ליצור סוג אריזה: ${PACKAGE}`);
        expect(await activeCount(packageTypes, PACKAGE)).toBe(0);
        expect(await setCountFor(reader.userId)).toBe(0);
      } finally {
        await releaseHeld(reader.userId, [
          { table: packageTypes, name: PACKAGE, restore: restorePackage },
        ]);
      }
    });
  });

  it("skips an older revision and names the file that was kept", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const reference = nextNumber();
      const kept = await buildFile({ reference, revision: 4 });
      const older = await buildFile({
        reference,
        revision: 2,
        bytes: new Uint8Array([1, 2, 3]),
      });
      const result = await importPalletSets(owner, [older, kept]);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.created).toHaveLength(1);
      expect(result.created[0]?.fileName).toBe(kept.name);
      expect(result.skipped).toEqual([
        {
          fileName: older.name,
          reason: `נבחר קובץ חדש יותר, ${kept.name}`,
          reasonFileNames: [kept.name],
        },
      ]);
    });
  });

  it("fails an inactive grower by name and does not save the set", async () => {
    await withOwner(async (owner, owned) => {
      const restore = await holdName(growers, GROWER);
      const inserted = await db
        .insert(growers)
        .values({ name: GROWER, isActive: false })
        .returning({ id: growers.id });
      const row = inserted[0];
      if (!row) {
        throw new Error("inactive grower insert failed");
      }
      owned.growerIds.push(row.id);
      try {
        await ensureActive(yieldTypes, YIELD, owned.yieldIds);
        await ensurePackage(PACKAGE, owned.packageIds);
        await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
        const file = await buildFile({ reference: nextNumber() });
        const result = await importPalletSets(owner, [file]);
        expect(result.ok).toBe(true);
        if (!result.ok) {
          return;
        }
        expect(result.created).toEqual([]);
        expect(result.conflicts).toEqual([]);
        expect(result.failed).toEqual([
          {
            fileName: file.name,
            reason: `השם אינו פעיל: מגדל ${GROWER}`,
            reasonFileNames: [],
          },
        ]);
        expect(await setCountFor(owner.userId)).toBe(0);
      } finally {
        owned.growerIds = owned.growerIds.filter((id) => id !== row.id);
        await releaseHeld(owner.userId, [{ table: growers, name: GROWER, restore }]);
      }
    });
  });

  it("creates again when the only set with that reference is voided", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const reference = nextNumber();
      const file = await buildFile({ reference });
      const first = await importPalletSets(owner, [file]);
      expect(first.ok).toBe(true);
      if (!first.ok || !first.created[0]) {
        return;
      }
      const voided = await voidPalletSet(owner, {
        id: first.created[0].id,
        revision: first.created[0].revision,
      });
      expect(voided.ok).toBe(true);

      const second = await importPalletSets(owner, [file]);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      expect(second.created).toHaveLength(1);
      expect(second.created[0]?.id).not.toBe(first.created[0].id);
      expect(await setCountFor(owner.userId)).toBe(2);
    });
  });

  it("does not open a set the actor cannot see", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const reference = nextNumber();
      const file = await buildFile({ reference });
      const first = await importPalletSets(owner, [file]);
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }

      const outsiderId = await insertUser(owned);
      const outsider: Actor = {
        userId: outsiderId,
        grants: [
          {
            scope: "palletSets",
            access: "write",
            growerId: crypto.randomUUID(),
            kind: null,
          },
        ],
      };
      const hidden = await importPalletSets(outsider, [file]);
      expect(hidden.ok).toBe(true);
      if (!hidden.ok) {
        return;
      }
      expect(hidden.conflicts).toEqual([]);
      expect(hidden.created).toEqual([]);
      expect(hidden.failed).toEqual([
        {
          fileName: file.name,
          reason: readOnly().message,
          reasonFileNames: [],
        },
      ]);
      expect(await setCountFor(owner.userId)).toBe(1);
    });
  });

  it("fails with reference taken when a hidden set already uses the reference", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const grower = await db
        .select({ id: growers.id })
        .from(growers)
        .where(and(eq(growers.name, GROWER), eq(growers.isActive, true)))
        .limit(1);
      const yieldRow = await db
        .select({ id: yieldTypes.id })
        .from(yieldTypes)
        .where(and(eq(yieldTypes.name, YIELD), eq(yieldTypes.isActive, true)))
        .limit(1);
      const packageRow = await db
        .select({ id: packageTypes.id })
        .from(packageTypes)
        .where(and(eq(packageTypes.name, PACKAGE), eq(packageTypes.isActive, true)))
        .limit(1);
      const palletTypeRow = await db
        .select({ id: palletTypes.id })
        .from(palletTypes)
        .where(and(eq(palletTypes.name, PALLET_TYPE), eq(palletTypes.isActive, true)))
        .limit(1);
      const growerId = grower[0]?.id;
      const yieldId = yieldRow[0]?.id;
      const packageId = packageRow[0]?.id;
      const palletTypeId = palletTypeRow[0]?.id;
      if (!growerId || !yieldId || !packageId || !palletTypeId) {
        throw new Error("reference rows were not ready");
      }

      const reference = nextNumber();
      const hidden = await createPalletSet(owner, {
        kind: "B",
        referenceNumber: reference,
        growerId,
        receivedOn: "2026-10-02",
        pallets: [
          {
            palletNumber: nextNumber(),
            yieldTypeId: yieldId,
            packageTypeId: packageId,
            palletTypeId,
            packageAmount: 10,
            grossWeightGrams: 20_000_000,
          },
        ],
      });
      expect(hidden.ok).toBe(true);

      const outsiderId = await insertUser(owned);
      const outsider: Actor = {
        userId: outsiderId,
        grants: [{ scope: "palletSets", access: "write", growerId, kind: "A" }],
      };
      const file = await buildFile({ reference, rows: [{ palletNumber: nextNumber() }] });
      const result = await importPalletSets(outsider, [file]);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.conflicts).toEqual([]);
      expect(result.created).toEqual([]);
      expect(result.failed).toEqual([
        {
          fileName: file.name,
          reason: referenceTaken(reference).message,
          reasonFileNames: [],
        },
      ]);
      expect(await setCountFor(owner.userId)).toBe(1);
    });
  });

  it("fails a pallet number that belongs to another active set", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const palletNumber = nextNumber();
      const first = await importPalletSets(owner, [
        await buildFile({ reference: nextNumber(), rows: [{ palletNumber }] }),
      ]);
      expect(first.ok).toBe(true);
      if (!first.ok) {
        return;
      }

      const second = await importPalletSets(owner, [
        await buildFile({ reference: nextNumber(), rows: [{ palletNumber }] }),
      ]);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      expect(second.conflicts).toEqual([]);
      expect(second.created).toEqual([]);
      expect(second.failed[0]?.reason).toBe(
        `מספר המשטח כבר בשימוש אצל המגדל: ${palletNumber}`,
      );
      expect(await setCountFor(owner.userId)).toBe(1);
    });
  });

  it("shows a conflict and does not write when the actor cannot update the set", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const reference = nextNumber();
      const palletNumber = nextNumber();
      const original = await buildFile({
        reference,
        rows: [{ palletNumber, weight: 20_000 }],
      });
      const first = await importPalletSets(owner, [original]);
      expect(first.ok).toBe(true);
      if (!first.ok || !first.created[0]) {
        return;
      }

      const readerId = await insertUser(owned);
      const reader: Actor = { userId: readerId, grants: [{ scope: "global", access: "read" }] };
      const changed = await buildFile({
        reference,
        revision: 2,
        rows: [{ palletNumber, weight: 19_000 }],
      });
      const second = await importPalletSets(reader, [changed]);
      expect(second.ok).toBe(true);
      if (!second.ok) {
        return;
      }
      expect(second.created).toEqual([]);
      expect(second.conflicts[0]).toMatchObject({
        setId: first.created[0].id,
        canUpdate: false,
        pallets: [{ change: "update", palletNumber }],
      });
      const stored = await db
        .select({ grossWeightGrams: pallets.grossWeightGrams })
        .from(pallets)
        .where(eq(pallets.setId, first.created[0].id));
      expect(stored).toEqual([{ grossWeightGrams: 20_000_000 }]);
    });
  });

  it("rejects a batch over the file cap before writing", async () => {
    await withOwner(async (owner) => {
      const files = Array.from({ length: 101 }, (_, index) => ({
        name: `${index + 1}_1_201_A.xlsx`,
        bytes: new Uint8Array([1]),
      }));
      const result = await importPalletSets(owner, files);
      expect(result).toEqual({ ok: false, reason: "אפשר לייבא עד 100 קבצים בבת אחת" });
      expect(await setCountFor(owner.userId)).toBe(0);
    });
  });
});

describe("completeImportedTypes", () => {
  it("writes nothing when the held date is not a real day", async () => {
    await withOwner(async (owner) => {
      const completed = await completeImportedTypes(owner, {
        sets: [
          {
            fileName: "1_1_201_A.xlsx",
            referenceNumber: 1,
            revision: 1,
            growerName: GROWER,
            kind: "A",
            receivedOn: "2026-02-31",
            pallets: [
              {
                palletNumber: 1,
                yieldName: YIELD,
                packageTypeName: "אין אריזה כזאת",
                palletTypeName: "אין משטח כזה",
                packageAmount: 1,
                grossWeightGrams: 1000,
              },
            ],
          },
        ],
        packageTypes: [emptyPackage("אין אריזה כזאת")],
        palletTypes: [{ name: "אין משטח כזה", tareKilograms: "15" }],
      });
      expect(completed.ok).toBe(false);
      expect(await activeCount(packageTypes, "אין אריזה כזאת")).toBe(0);
      expect(await activeCount(palletTypes, "אין משטח כזה")).toBe(0);
    });
  });

  it("creates the pallet type with the entered tare and then the set", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      const restore = await holdName(palletTypes, OTHER_PALLET_TYPE);
      try {
        const file = await buildFile({
          reference: nextNumber(),
          rows: [{ packageId: 1, palletTypeId: 2, weight: 20_000 }],
        });
        const waiting = await importPalletSets(owner, [file]);
        expect(waiting.ok && waiting.created).toEqual([]);
        expect(await setCountFor(owner.userId)).toBe(0);

        const completed = await completeImportedTypes(owner, {
          sets: heldSets(waiting),
          packageTypes: [],
          palletTypes: [{ name: OTHER_PALLET_TYPE, tareKilograms: "15" }],
        });
        expect(completed.ok).toBe(true);
        if (!completed.ok) {
          return;
        }
        expect(completed.created).toHaveLength(1);
        const setId = completed.created[0]?.id;
        const stored = await db
          .select({ palletTareGrams: pallets.palletTareGrams })
          .from(pallets)
          .where(eq(pallets.setId, setId ?? ""));
        expect(stored).toEqual([{ palletTareGrams: 15_000 }]);
      } finally {
        await releaseHeld(owner.userId, [{ table: palletTypes, name: OTHER_PALLET_TYPE, restore }]);
      }
    });
  });

  it("creates a package type with empty measurements and a checked inventory flag", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const restore = await holdName(packageTypes, OTHER_PACKAGE);
      try {
        const first = await buildFile({
          reference: nextNumber(),
          rows: [{ packageId: 2, palletTypeId: 1 }],
        });
        const second = await buildFile({
          reference: nextNumber(),
          rows: [{ packageId: 2, palletTypeId: 1 }],
        });
        const waiting = await importPalletSets(owner, [first, second]);
        const completed = await completeImportedTypes(owner, {
          sets: heldSets(waiting),
          packageTypes: [emptyPackage(OTHER_PACKAGE)],
          palletTypes: [],
        });
        expect(completed.ok).toBe(true);
        if (!completed.ok) {
          return;
        }
        expect(completed.created).toHaveLength(2);
        const rows = await db
          .select({
            tareGrams: packageTypes.tareGrams,
            netWeightGrams: packageTypes.netWeightGrams,
            recommendedPackageAmount: packageTypes.recommendedPackageAmount,
            countsInGrowerInventory: packageTypes.countsInGrowerInventory,
          })
          .from(packageTypes)
          .where(and(eq(packageTypes.name, OTHER_PACKAGE), eq(packageTypes.isActive, true)));
        expect(rows).toEqual([
          {
            tareGrams: null,
            netWeightGrams: null,
            recommendedPackageAmount: null,
            countsInGrowerInventory: true,
          },
        ]);
      } finally {
        await releaseHeld(owner.userId, [{ table: packageTypes, name: OTHER_PACKAGE, restore }]);
      }
    });
  });

  it("writes nothing when one tare is invalid", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      const restorePackage = await holdName(packageTypes, OTHER_PACKAGE);
      const restorePallet = await holdName(palletTypes, OTHER_PALLET_TYPE);
      try {
        const file = await buildFile({
          reference: nextNumber(),
          rows: [{ packageId: 2, palletTypeId: 2 }],
        });
        const waiting = await importPalletSets(owner, [file]);
        const completed = await completeImportedTypes(owner, {
          sets: heldSets(waiting),
          packageTypes: [{ ...emptyPackage(OTHER_PACKAGE), tareKilograms: "לא" }],
          palletTypes: [{ name: OTHER_PALLET_TYPE, tareKilograms: "15" }],
        });
        expect(completed.ok).toBe(false);
        expect(await activeCount(packageTypes, OTHER_PACKAGE)).toBe(0);
        expect(await activeCount(palletTypes, OTHER_PALLET_TYPE)).toBe(0);
        expect(await setCountFor(owner.userId)).toBe(0);
      } finally {
        await releaseHeld(owner.userId, [
          { table: packageTypes, name: OTHER_PACKAGE, restore: restorePackage },
          { table: palletTypes, name: OTHER_PALLET_TYPE, restore: restorePallet },
        ]);
      }
    });
  });

  it("returns a conflict instead of saving a held set that differs", async () => {
    await withOwner(async (owner, owned) => {
      await ensureActive(growers, GROWER, owned.growerIds);
      await ensureActive(yieldTypes, YIELD, owned.yieldIds);
      await ensurePackage(PACKAGE, owned.packageIds);
      await ensurePalletType(PALLET_TYPE, owned.palletTypeIds);
      const restore = await holdName(packageTypes, OTHER_PACKAGE);
      try {
        const reference = nextNumber();
        const palletNumber = nextNumber();
        const original = await buildFile({
          reference,
          rows: [{ palletNumber, packageId: 1, palletTypeId: 1, weight: 20_000 }],
        });
        const created = await importPalletSets(owner, [original]);
        expect(created.ok && created.created).toHaveLength(1);
        const changed = await buildFile({
          reference,
          revision: 2,
          rows: [{ palletNumber, packageId: 2, palletTypeId: 1, weight: 19_000 }],
        });
        const waiting = await importPalletSets(owner, [changed]);
        const completed = await completeImportedTypes(owner, {
          sets: heldSets(waiting),
          packageTypes: [emptyPackage(OTHER_PACKAGE)],
          palletTypes: [],
        });
        expect(completed.ok).toBe(true);
        if (!completed.ok || !created.ok) {
          return;
        }
        expect(completed.created).toEqual([]);
        expect(completed.conflicts).toHaveLength(1);
        const stored = await db
          .select({ grossWeightGrams: pallets.grossWeightGrams })
          .from(pallets)
          .where(eq(pallets.setId, created.created[0]?.id ?? ""));
        expect(stored).toEqual([{ grossWeightGrams: 20_000_000 }]);
      } finally {
        await releaseHeld(owner.userId, [{ table: packageTypes, name: OTHER_PACKAGE, restore }]);
      }
    });
  });
});

function heldSets(result: Awaited<ReturnType<typeof importPalletSets>>): unknown[] {
  if (!result.ok) {
    return [];
  }
  return result.waiting.map((file) => file.parsed);
}

function emptyPackage(name: string): {
  name: string;
  tareKilograms: string;
  netWeightKilograms: string;
  recommendedPackageAmount: string;
  countsInGrowerInventory: boolean;
} {
  return {
    name,
    tareKilograms: "",
    netWeightKilograms: "",
    recommendedPackageAmount: "",
    countsInGrowerInventory: true,
  };
}

async function releaseHeld(
  userId: string,
  held: { table: NameTable; name: string; restore: () => Promise<void> }[],
): Promise<void> {
  const sets = await db
    .select({ id: palletSets.id })
    .from(palletSets)
    .where(eq(palletSets.createdBy, userId));
  const setIds = sets.map((set) => set.id);
  if (setIds.length > 0) {
    await db.delete(pallets).where(inArray(pallets.setId, setIds));
    await db.delete(palletSets).where(inArray(palletSets.id, setIds));
  }
  const events = await db
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(eq(auditEvents.actorUserId, userId));
  const eventIds = events.map((event) => event.id);
  if (eventIds.length > 0) {
    await db.delete(auditSubjects).where(inArray(auditSubjects.eventId, eventIds));
    await db.delete(auditEvents).where(inArray(auditEvents.id, eventIds));
  }
  for (const item of held) {
    await db.delete(item.table).where(eq(item.table.name, item.name));
    await item.restore();
  }
}
