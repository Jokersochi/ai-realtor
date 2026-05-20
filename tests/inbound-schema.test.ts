import { describe, expect, it } from "vitest";
import { leadInboundSchema } from "@ai-realtor/shared";

describe("inbound lead payload validation", () => {
  it("normalizes a buyer phone number", () => {
    const parsed = leadInboundSchema.parse({
      source: "telegram",
      channel: "telegram",
      message: "Хочу посмотреть, мой телефон +7 999 123-45-67",
      phone: "+7 999 123-45-67",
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

  it("requires property_id to be a valid uuid when provided", () => {
    const parsed = leadInboundSchema.safeParse({
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
      property_id: "not-a-uuid",
    });

    expect(parsed.success).toBe(false);
  });
});
