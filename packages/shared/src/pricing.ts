import { RULES } from "./rules";

export function formatRub(amount: number): string {
  return `${amount.toLocaleString("ru-RU")} ₽`;
}

export function assertPriceAtOrAboveFloor(amount: number, floor: number = RULES.price.floorRub): void {
  if (amount < floor) {
    throw new Error(`Price offer ${formatRub(amount)} is below floor ${formatRub(floor)}`);
  }
}

export function extractRubAmounts(text: string): number[] {
  const amounts: number[] = [];
  const rubPattern = /(\d[\d\s.,]{2,})\s*(?:₽|руб|р\.|миллион|млн)?/gi;
  for (const match of text.matchAll(rubPattern)) {
    const raw = match[1]?.replace(/[^\d]/g, "");
    if (!raw) continue;
    let value = Number(raw);
    const whole = match[0].toLowerCase();
    if (/млн|миллион/.test(whole) && value < 1000) value *= 1_000_000;
    if (Number.isFinite(value) && value >= 100_000) amounts.push(value);
  }
  return amounts;
}

export function containsPriceBelowFloor(text: string, floor: number = RULES.price.floorRub): boolean {
  return extractRubAmounts(text).some((amount) => amount < floor);
}

export function assertNoPriceBelowFloor(text: string, floor: number = RULES.price.floorRub): void {
  if (containsPriceBelowFloor(text, floor)) {
    throw new Error(`AI reply contains a price below floor ${formatRub(floor)}`);
  }
}
