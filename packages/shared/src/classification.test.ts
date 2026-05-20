import { describe, expect, it } from "vitest";
import { classifyByRules } from "./rules";

describe("classification fixtures", () => {
  it.each([
    {
      name: "keeps availability-only leads warm",
      message: "Актуально?",
      expected: {
        temperature: "warm",
        status: "in_conversation",
        should_escalate_to_owner: false,
        reasons: ["availability_question_only"],
      },
    },
    {
      name: "requests phone before scheduling a viewing",
      message: "Можно завтра посмотреть квартиру?",
      expected: {
        temperature: "hot",
        status: "awaiting_phone",
        should_escalate_to_owner: true,
        reasons: ["client_requests_viewing"],
      },
    },
    {
      name: "marks viewing requests with a known phone as ready",
      message: "Хочу сегодня подъехать на показ, телефон +7 999 123-45-67",
      expected: {
        temperature: "hot",
        status: "viewing_requested",
        should_escalate_to_owner: true,
        reasons: ["client_requests_viewing"],
      },
    },
    {
      name: "escalates document and deal-readiness questions",
      message: "Готов внести задаток, покажите документы и ЕГРН",
      expected: {
        temperature: "hot",
        status: "escalated",
        should_escalate_to_owner: true,
        reasons: ["client_asks_documents_or_deal_readiness", "client_asks_booking_deposit_or_fast_close"],
      },
    },
    {
      name: "keeps discount-only negotiation warm",
      message: "Дорого, уступите миллион?",
      expected: {
        temperature: "warm",
        status: "in_conversation",
        should_escalate_to_owner: false,
        reasons: ["discount_without_viewing_intent"],
      },
    },
    {
      name: "escalates offers below the price floor",
      message: "Предлагаю 8 000 000 руб, готов быстро выйти на сделку",
      expected: {
        temperature: "hot",
        status: "escalated",
        should_escalate_to_owner: true,
        reasons: ["client_asks_documents_or_deal_readiness", "client_asks_booking_deposit_or_fast_close", "client_negotiates_below_price_floor"],
      },
    },
  ])("$name", ({ message, expected }) => {
    expect(classifyByRules(message)).toEqual(expected);
  });
});
