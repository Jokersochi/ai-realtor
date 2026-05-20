import { describe, expect, it } from "vitest";
import { leadInboundSchema } from "./schemas";

describe("inbound lead validation", () => {
  it("normalizes Russian phone numbers", () => {
    const parsed = leadInboundSchema.parse({
      source: "telegram",
      channel: "telegram",
      message: "Хочу посмотреть, мой номер 8 (999) 123-45-67",
      phone: "8 (999) 123-45-67",
    });

    expect(parsed.phone).toBe("+79991234567");
  });

  it("rejects empty inbound messages", () => {
    const parsed = leadInboundSchema.safeParse({
      source: "telegram",
      channel: "telegram",
      message: "",
    });

    expect(parsed.success).toBe(false);
  });

  it("requires property_id to be a uuid when provided", () => {
    const parsed = leadInboundSchema.safeParse({
      property_id: "pilot-property",
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
    });

    expect(parsed.success).toBe(false);
  });
});
