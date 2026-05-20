import { describe, expect, it } from "vitest";
import {
  assertNoPriceBelowFloor,
  assertPriceAtOrAboveFloor,
  containsPriceBelowFloor,
  extractRubAmounts,
} from "./pricing";
import { RULES } from "./rules";

describe("price guard", () => {
  it("extracts ruble amounts from common listing text", () => {
    expect(extractRubAmounts("Цена 9 000 000 ₽, возможен разговор от 8 500 000 руб.")).toEqual([
      9_000_000,
      8_500_000,
    ]);
  });

  it("allows prices at or above the configured floor", () => {
    expect(() => assertPriceAtOrAboveFloor(RULES.price.floorRub)).not.toThrow();
    expect(containsPriceBelowFloor("Ниже 8 500 000 руб не опускаемся.")).toBe(false);
    expect(() => assertNoPriceBelowFloor("Предложение 8 700 000 руб можно обсудить.")).not.toThrow();
  });

  it("rejects prices below the configured floor", () => {
    expect(() => assertPriceAtOrAboveFloor(RULES.price.floorRub - 1)).toThrow(/below floor/);
    expect(containsPriceBelowFloor("Клиент предлагает 8 000 000 руб.")).toBe(true);
    expect(() => assertNoPriceBelowFloor("Можно ответить 8 000 000 руб?")).toThrow(/below floor/);
  });
});
