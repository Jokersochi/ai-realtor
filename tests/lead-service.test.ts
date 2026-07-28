import { describe, expect, it } from "vitest";
import { findExistingLead } from "../apps/web/lib/services/lead-service";

type LookupResult = {
  data: unknown;
  error: null;
};

function leadLookupClient(results: LookupResult[] = [{ data: null, error: null }]) {
  const queries: Array<{
    table: string;
    filters: Record<string, string>;
  }> = [];

  const sb = {
    from(table: string) {
      const query = { table, filters: {} as Record<string, string> };
      queries.push(query);

      return {
        select() {
          return this;
        },
        eq(column: string, value: string) {
          query.filters[column] = value;
          return this;
        },
        async maybeSingle() {
          return results.shift() ?? { data: null, error: null };
        },
      };
    },
  };

  return { sb, queries };
}

describe("lead service ownership scoping", () => {
  it("scopes external lead lookup to the inbound property", async () => {
    const { sb, queries } = leadLookupClient();

    await findExistingLead(sb as never, "00000000-0000-4000-8000-000000000001", {
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
      external_id: "buyer-1",
    });

    expect(queries[0]?.filters.property_id).toBe("00000000-0000-4000-8000-000000000001");
    expect(queries[0]?.filters.source).toBe("telegram");
    expect(queries[0]?.filters.external_id).toBe("buyer-1");
  });

  it("falls back to property-scoped phone lookup when no external id is provided", async () => {
    const { sb, queries } = leadLookupClient();

    await findExistingLead(sb as never, "00000000-0000-4000-8000-000000000001", {
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
      phone: "+79991234567",
    });

    expect(queries).toHaveLength(1);
    expect(queries[0]?.filters).toEqual({
      property_id: "00000000-0000-4000-8000-000000000001",
      phone: "+79991234567",
    });
  });

  it("skips phone lookup when the external id already matches a lead", async () => {
    const existingLead = { id: "lead-1" };
    const { sb, queries } = leadLookupClient([{ data: existingLead, error: null }]);

    const result = await findExistingLead(sb as never, "00000000-0000-4000-8000-000000000001", {
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
      external_id: "buyer-1",
      phone: "+79991234567",
    });

    expect(result.data).toBe(existingLead);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.filters).toMatchObject({
      property_id: "00000000-0000-4000-8000-000000000001",
      source: "telegram",
      external_id: "buyer-1",
    });
  });

  it("falls through to phone lookup after an external id miss", async () => {
    const existingLead = { id: "lead-1" };
    const { sb, queries } = leadLookupClient([
      { data: null, error: null },
      { data: existingLead, error: null },
    ]);

    const result = await findExistingLead(sb as never, "00000000-0000-4000-8000-000000000001", {
      source: "telegram",
      channel: "telegram",
      message: "Актуально?",
      external_id: "buyer-1",
      phone: "+79991234567",
    });

    expect(result.data).toBe(existingLead);
    expect(queries).toHaveLength(2);
    expect(queries[1]?.filters).toEqual({
      property_id: "00000000-0000-4000-8000-000000000001",
      phone: "+79991234567",
    });
  });
});
