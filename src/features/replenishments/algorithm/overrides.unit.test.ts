import { deriveSourceAmounts } from "./overrides";
import type { SettlementUnitSource } from "./settlement";

// What computeMinimalUnitTransfers suggested: Eco from Activo, Continente
// split Saude + Activo, Prenda from Saude.
const suggested: SettlementUnitSource[] = [
  { unitKey: "eco", accountId: "trading", sourceAccountId: "activo", amountCents: 14000 },
  { unitKey: "continente", accountId: "trading", sourceAccountId: "saude", amountCents: 300 },
  { unitKey: "continente", accountId: "trading", sourceAccountId: "activo", amountCents: 438 },
  { unitKey: "prenda", accountId: "trade-republic", sourceAccountId: "saude", amountCents: 6415 },
];

describe("deriveSourceAmounts", () => {
  it("totals per source account sum to the units' total", () => {
    const totals = deriveSourceAmounts(suggested);
    expect(totals.get("activo")).toBe(14000 + 438);
    expect(totals.get("saude")).toBe(300 + 6415);
    expect([...totals.values()].reduce((sum, cents) => sum + cents, 0)).toBe(14000 + 738 + 6415);
  });
});
