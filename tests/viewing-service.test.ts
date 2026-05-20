import { describe, expect, it } from "vitest";
import { validateLeadCanBeScheduled } from "@/lib/schedule";

describe("viewing scheduling business gates", () => {
  it("blocks viewing creation until the lead has a phone", () => {
    expect(
      validateLeadCanBeScheduled({
        phone: null,
        no_show_count: 0,
        manual_confirmation_required: false,
      }),
    ).toMatch(/телефона/);
  });

  it("blocks scheduling after two no-shows when owner confirmation is required", () => {
    expect(
      validateLeadCanBeScheduled({
        phone: "+79991234567",
        no_show_count: 2,
        manual_confirmation_required: true,
      }),
    ).toMatch(/no-show/);
  });

  it("allows scheduling when the owner has manually cleared the no-show block", () => {
    expect(
      validateLeadCanBeScheduled({
        phone: "+79991234567",
        no_show_count: 2,
        manual_confirmation_required: false,
      }),
    ).toBeNull();
  });
});
