import { describe, expect, it } from "vitest";
import { buildDailyOwnerSummary } from "@/lib/services/owner-summary-service";

function countClient(counts: number[]) {
  let index = 0;
  return {
    from: () => ({
      select: () => {
        const result = { count: counts[index++] ?? 0 };
        const chain = {
          eq: () => chain,
          gte: () => Promise.resolve(result),
          then: (resolve: (value: typeof result) => void) => Promise.resolve(result).then(resolve),
        };
        return chain;
      },
    }),
  };
}

describe("owner daily summary", () => {
  it("keeps summary warm when there are no hot leads", async () => {
    const summary = await buildDailyOwnerSummary(countClient([3, 0, 1, 0]) as never);

    expect(summary).toMatchObject({
      temperature: "warm",
      status: "in_conversation",
      urgency: "medium",
      owner_next_action: "Проверить, есть ли лиды без телефона.",
    });
    expect(summary.client_message).toContain("новых лидов 3");
    expect(summary.client_message).toContain("горячих 0");
  });

  it("escalates owner summary when hot leads exist", async () => {
    const summary = await buildDailyOwnerSummary(countClient([4, 2, 3, 1]) as never);

    expect(summary).toMatchObject({
      temperature: "hot",
      status: "escalated",
      urgency: "high",
      owner_next_action: "Разобрать горячие лиды и подтвердить ближайшие показы.",
    });
    expect(summary.client_message).toContain("горячих 2");
    expect(summary.client_message).toContain("no-show 1");
  });
});
