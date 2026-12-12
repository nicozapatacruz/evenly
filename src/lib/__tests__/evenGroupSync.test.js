import { describe, it, expect } from "vitest";
import { groupLendOffsetPeriods, computeDesiredTransactions } from "../evenGroupSync.js";

// Mismo motivo que en creditCard.test.js: hora ≠ medianoche a propósito.
const at = (y, m, d, h = 12) => new Date(y, m, d, h, 0, 0);

// Regresión 2026-12-12 (reportado por Nicolas): al crear un gasto con una
// cuenta DISTINTA a la default del vínculo, el saldo de la cuenta default
// bajaba un instante y después "se corregía" solo -- causa real: el
// guardado en EvenGroupTab.jsx reconciliaba ANTES de guardar la elección
// de cuenta en `sl_mm_expense_choices`, así que la primera reconciliación
// no tenía de dónde leer la elección y usaba el default como aproximación.
// El fix fue reordenar el guardado (elegir cuenta -> reconciliar), nunca al
// revés -- pero ESO solo es seguro si `computeDesiredTransactions` sigue
// respetando siempre la elección guardada por sobre el default. Estos
// tests fijan ese contrato para que no se rompa sin querer más adelante.
describe("computeDesiredTransactions — la elección guardada le gana al default", () => {
  const link = { default_other_account_id: "cuenta-default", pseudo_account_id: "cuenta-pseudo" };
  const ctx = (expenses, payments = []) => ({ expenses, payments, memberId: "yo", groupName: "Grupo" });
  const expense = { id: "e1", shares: { yo: 10 }, payers: { yo: 10 }, currency: "EUR", description: "Test", date: Date.now() };
  const payment = { id: "p1", from_member_id: "yo", to_member_id: "otro", amount: 10, currency: "EUR", date: Date.now() };

  it("usa la cuenta default del vínculo mientras no exista una elección guardada para ese gasto", () => {
    const [desired] = computeDesiredTransactions(link, ctx([expense]), new Map());
    expect(desired.role).toBe("share");
    expect(desired.account_id).toBe("cuenta-default");
  });

  it("usa la cuenta elegida (sl_mm_expense_choices) en vez de la default, para un gasto", () => {
    const choices = new Map([["expense:e1", { account_id: "cuenta-elegida", loan_account_id: null, category_id: null }]]);
    const [desired] = computeDesiredTransactions(link, ctx([expense]), choices);
    expect(desired.account_id).toBe("cuenta-elegida");
    expect(desired.account_id).not.toBe("cuenta-default");
  });

  it("usa la cuenta elegida (sl_mm_expense_choices) en vez de la default, para un pago", () => {
    const choices = new Map([["payment:p1", { account_id: "cuenta-elegida", loan_account_id: null }]]);
    const [desired] = computeDesiredTransactions(link, ctx([], [payment]), choices);
    expect(desired.role).toBe("loan");
    expect(desired.account_id).toBe("cuenta-elegida");
    expect(desired.account_id).not.toBe("cuenta-default");
  });
});

const leg = (accountId, amount, date, currency = "EUR") => ({
  role: "loan", account_id: accountId, amount, currency, date: date.getTime(),
});

describe("groupLendOffsetPeriods", () => {
  const CARD = "card-1";
  const accountsById = new Map([
    [CARD, { is_credit_card: true, statement_day: 10, payment_account_id: "pay-1" }],
  ]);

  it("agrupa y suma los legs de un mismo ciclo ya cerrado", () => {
    const legs = [
      leg(CARD, 30, at(2026, 8, 20)), // 20 sep, ciclo que cierra el 10 oct
      leg(CARD, 20, at(2026, 9, 1)),  // 1 oct, mismo ciclo
    ];
    const periods = groupLendOffsetPeriods(legs, accountsById, at(2026, 10, 15)); // hoy: 15 nov, ciclo ya cerró
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({ lendAccountId: CARD, currency: "EUR", total: 50 });
    expect(periods[0].cycleStart).toEqual(new Date(2026, 8, 10));
  });

  it("no compensa un ciclo todavía abierto", () => {
    const legs = [leg(CARD, 30, at(2026, 9, 15))]; // 15 oct, ciclo abierto (cierra el 10 nov)
    const periods = groupLendOffsetPeriods(legs, accountsById, at(2026, 9, 20)); // hoy: 20 oct, mismo ciclo
    expect(periods).toHaveLength(0);
  });

  it("separa 2 tarjetas distintas aunque el vínculo haya cambiado de cuál es 'actual'", () => {
    const CARD_B = "card-2";
    const accounts = new Map([
      ...accountsById,
      [CARD_B, { is_credit_card: true, statement_day: 5, payment_account_id: "pay-2" }],
    ]);
    const legs = [
      leg(CARD, 30, at(2026, 8, 20)),   // tarjeta vieja, ciclo cerrado
      leg(CARD_B, 15, at(2026, 9, 12)), // tarjeta nueva, ciclo cerrado (cierre día 5)
    ];
    const periods = groupLendOffsetPeriods(legs, accounts, at(2026, 10, 15));
    expect(periods).toHaveLength(2);
    expect(periods.find((p) => p.lendAccountId === CARD)?.total).toBe(30);
    expect(periods.find((p) => p.lendAccountId === CARD_B)?.total).toBe(15);
  });

  it("no mezcla monedas distintas dentro del mismo ciclo", () => {
    const legs = [
      leg(CARD, 30, at(2026, 8, 20), "EUR"),
      leg(CARD, 40, at(2026, 8, 22), "USD"),
    ];
    const periods = groupLendOffsetPeriods(legs, accountsById, at(2026, 10, 15));
    expect(periods).toHaveLength(2);
    expect(periods.find((p) => p.currency === "EUR")?.total).toBe(30);
    expect(periods.find((p) => p.currency === "USD")?.total).toBe(40);
  });

  it("ignora una cuenta que no es tarjeta de crédito, sin reventar", () => {
    const notACard = new Map([["acc-1", { is_credit_card: false }]]);
    const legs = [leg("acc-1", 30, at(2026, 8, 20))];
    const periods = groupLendOffsetPeriods(legs, notACard, at(2026, 10, 15));
    expect(periods).toHaveLength(0);
  });

  it("ignora una tarjeta sin día de corte configurado", () => {
    const noStatementDay = new Map([[CARD, { is_credit_card: true, statement_day: null }]]);
    const legs = [leg(CARD, 30, at(2026, 8, 20))];
    const periods = groupLendOffsetPeriods(legs, noStatementDay, at(2026, 10, 15));
    expect(periods).toHaveLength(0);
  });

  it("descarta un período cuyo total neto quedó en 0 (préstamo y devolución del mismo monto)", () => {
    const legs = [
      leg(CARD, 30, at(2026, 8, 20)),
      leg(CARD, -30, at(2026, 8, 21)),
    ];
    const periods = groupLendOffsetPeriods(legs, accountsById, at(2026, 10, 15));
    expect(periods).toHaveLength(0);
  });
});
