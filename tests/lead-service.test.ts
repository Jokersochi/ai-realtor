import { describe, expect, it } from "vitest";
import { findExistingLead } from "../apps/web/lib/services/lead-service";

describe("lead service ownership scoping", () => {
  it("scopes external lead lookup to the inbound property", async () => {
    const filters: Record<string, string> = {};
    const sb = {
      from() {
        return {
          select() {
            return this;
          },
          eq(column: string, value: string) {
            filters[column] = value;
            return this;
          },
          async maybeSingle() {
            return { data: null, error: null };
          },
        };
      },
    };

    await findExistingLead(sb as never, "00000000-0000-4000-8000-000000000001", {
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
      external_id: "buyer-1",
    });

    expect(filters.property_id).toBe("00000000-0000-4000-8000-000000000001");
    expect(filters.source).toBe("telegram");
    expect(filters.external_id).toBe("buyer-1");
  });
});
