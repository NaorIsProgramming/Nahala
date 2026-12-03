const SETS_FIELD = "sets";
const PACKAGE_PREFIX = "packageType.";
const PALLET_PREFIX = "palletType.";
const JSON_MAX_LENGTH = 1_000_000;

const BAD_REQUEST = "הבקשה אינה תקינה";

export type PostedPackageType = {
  name: string;
  tareKilograms: string;
  netWeightKilograms: string;
  recommendedPackageAmount: string;
  countsInGrowerInventory: boolean;
};

export type PostedPalletType = {
  name: string;
  tareKilograms: string;
};

export type ImportTypesFormRead =
  | { ok: false; message: string }
  | { ok: true; sets: unknown; packageTypes: PostedPackageType[]; palletTypes: PostedPalletType[] };

export function readImportTypesForm(formData: FormData): ImportTypesFormRead {
  for (const key of formData.keys()) {
    if (
      key !== SETS_FIELD &&
      !key.startsWith(PACKAGE_PREFIX) &&
      !key.startsWith(PALLET_PREFIX) &&
      !key.startsWith("$ACTION_")
    ) {
      return { ok: false, message: BAD_REQUEST };
    }
  }

  const rawSets = formData.get(SETS_FIELD);
  if (typeof rawSets !== "string" || rawSets.length > JSON_MAX_LENGTH) {
    return { ok: false, message: BAD_REQUEST };
  }
  let sets: unknown;
  try {
    sets = JSON.parse(rawSets) as unknown;
  } catch {
    return { ok: false, message: BAD_REQUEST };
  }

  const packageGroups = readGroups(formData, PACKAGE_PREFIX);
  const palletGroups = readGroups(formData, PALLET_PREFIX);
  if (packageGroups === null || palletGroups === null) {
    return { ok: false, message: BAD_REQUEST };
  }

  return {
    ok: true,
    sets,
    packageTypes: [...packageGroups.values()].map((fields) => ({
      name: fields.name ?? "",
      tareKilograms: fields.tareKilograms ?? "",
      netWeightKilograms: fields.netWeightKilograms ?? "",
      recommendedPackageAmount: fields.recommendedPackageAmount ?? "",
      countsInGrowerInventory: fields.countsInGrowerInventory === "true",
    })),
    palletTypes: [...palletGroups.values()].map((fields) => ({
      name: fields.name ?? "",
      tareKilograms: fields.tareKilograms ?? "",
    })),
  };
}

function readGroups(formData: FormData, prefix: string): Map<string, Record<string, string>> | null {
  const groups = new Map<string, Record<string, string>>();
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith(prefix)) {
      continue;
    }
    if (typeof value !== "string") {
      return null;
    }
    const rest = key.slice(prefix.length);
    const dot = rest.indexOf(".");
    if (dot <= 0) {
      return null;
    }
    const index = rest.slice(0, dot);
    const field = rest.slice(dot + 1);
    if (!/^\d+$/.test(index) || field.length === 0) {
      return null;
    }
    const group = groups.get(index) ?? {};
    group[field] = value;
    groups.set(index, group);
  }
  return groups;
}
