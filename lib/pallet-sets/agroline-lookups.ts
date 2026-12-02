/**
 * Hebrew names for the Agroline ids stored in a pallet workbook.
 * The sheet has ids, not names. An id that is not in these lists is unknown.
 */

const GROWERS: ReadonlyMap<number, string> = names([
  [201, "אסף בוגר"],
  [62, "שאול אביטל"],
  [204, "אסף תומר"],
  [83, "אסף ישראל ארנון דוולנסה."],
  [202, "אסף צעיר"],
  [77, "ארנה"],
  [203, "אסף אלימלך"],
  [205, "אסף ורד יריחו"],
  [54, "אסף ישראל מיכאל פצאל"],
  [207, "אסף משה"],
  [206, "אסף חמו"],
  [13, "אסף ישראל ניר טל"],
  [41, "פדידה-ענבר פ.א שיווק"],
  [44, "ניסים חזק"],
  [2, "אבישי גמליאל"],
  [78, "נווה אור"],
  [65, "דב גלד"],
  [93, "דולנסה יוחנן"],
  [208, "ניר טל תומר"],
]);

const YIELD_TYPES: ReadonlyMap<number, string> = names([
  [1, "יבש"],
  [2, "רטוב"],
  [3, "בונבון"],
  [4, "צהוב בונבון"],
  [6, "ציפס"],
  [7, "מיון ראשוני"],
  [8, "זבל"],
  [9, "מעשרות"],
  [10, "כבוש"],
  [41, "333BIG"],
  [42, "333"],
  [53, "צהוב 100%"],
  [55, "ראשלבן"],
  [386, "ללא גר"],
  [422, "זבל כבוש"],
]);

const PALLET_TYPES: ReadonlyMap<number, string> = names([
  [1, "משטח ט.ש."],
  [2, "ללא משטח"],
  [5, "משטח 20 קילו"],
]);

const PACKAGE_TYPES: ReadonlyMap<number, string> = names([
  [1, "מגש גדיד גבוה"],
  [2, "מגש גדיד נמוך"],
  [3, "מיכל"],
  [5, 'תחתית 5 ק"ג'],
  [213, "שק שקדים"],
  [238, "ארגז מפעל"],
]);

export function agrolineGrowerName(id: number): string | undefined {
  return GROWERS.get(id);
}

export function agrolineYieldName(id: number): string | undefined {
  return YIELD_TYPES.get(id);
}

export function agrolinePalletTypeName(id: number): string | undefined {
  return PALLET_TYPES.get(id);
}

export function agrolinePackageTypeName(id: number): string | undefined {
  return PACKAGE_TYPES.get(id);
}

function names(rows: readonly (readonly [number, string])[]): ReadonlyMap<number, string> {
  const map = new Map<number, string>();
  for (const [id, name] of rows) {
    if (map.has(id)) {
      throw new Error(`Duplicate Agroline id ${id}`);
    }
    map.set(id, name);
  }
  return map;
}
