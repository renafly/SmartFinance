import { accountLabels } from "./account-labels";

describe("accountLabels", () => {
  it("adds the owner only where names repeat", () => {
    const labels = accountLabels(
      [
        { id: "a", name: "Trading 212", owner_profile_id: "u1" },
        { id: "b", name: "Trading 212", owner_profile_id: "u2" },
        { id: "c", name: "Trading 212", owner_profile_id: null },
        { id: "d", name: "Activo Bank", owner_profile_id: "u1" },
      ],
      (owner) => (owner === "u1" ? "Ana" : owner === "u2" ? "Rui" : "Shared"),
    );
    expect([...labels.values()]).toEqual(["Trading 212 · Ana", "Trading 212 · Rui", "Trading 212 · Shared", "Activo Bank"]);
  });

  it("can name the owner of every account that is not shared", () => {
    const labels = accountLabels(
      [
        { id: "a", name: "XTB", owner_profile_id: "u1" },
        { id: "b", name: "Natal", owner_profile_id: null },
      ],
      () => "Ana",
      undefined,
      true,
    );
    expect([...labels.values()]).toEqual(["XTB · Ana", "Natal"]);
  });

  it("adds the type where the same person has two accounts with one name", () => {
    const labels = accountLabels(
      [
        { id: "s", name: "Trading 212", owner_profile_id: "u1", type: "savings" },
        { id: "i", name: "Trading 212", owner_profile_id: "u1", type: "investment" },
      ],
      () => "Ana",
      (type) => (type === "savings" ? "Savings" : "Investment"),
    );
    expect([...labels.values()]).toEqual(["Trading 212 · Ana · Savings", "Trading 212 · Ana · Investment"]);
  });
});
