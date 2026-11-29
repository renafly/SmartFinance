import { PlannedItemsRepository } from "./planned-items.repository";

function setup(rpcResult: { error: unknown } = { error: null }) {
  const client = {
    rpc: jest.fn(() => Promise.resolve({ data: null, error: rpcResult.error })),
    from: jest.fn(() => {
      throw new Error("updateWithDestinations must not issue table requests");
    }),
  };
  const repository = new PlannedItemsRepository(client as any);
  const fetched = { id: "item-1", amount: 5000, planned_item_destinations: [] };
  const getWithDestinations = jest
    .spyOn(repository, "getWithDestinations")
    .mockResolvedValue({ data: fetched as any, error: null });
  return { client, repository, fetched, getWithDestinations };
}

describe("PlannedItemsRepository.updateWithDestinations", () => {
  const destinations = [
    { destination_account_id: "a", amount: 1250, percent: null, category_id: null, sort_order: 0 },
    { destination_account_id: "b", amount: 3750, percent: null, category_id: null, sort_order: 1 },
  ];

  it("saves the item and its destinations in one atomic RPC call", async () => {
    const { client, repository, fetched } = setup();

    await expect(
      repository.updateWithDestinations("item-1", { amount: 5000, allocation_mode: "custom_amount" }, destinations),
    ).resolves.toEqual({ data: fetched, error: null });

    expect(client.rpc).toHaveBeenCalledTimes(1);
    expect(client.rpc).toHaveBeenCalledWith("update_planned_item_with_destinations", {
      p_item_id: "item-1",
      p_item: { amount: 5000, allocation_mode: "custom_amount" },
      p_destinations: destinations,
    });
    expect(client.from).not.toHaveBeenCalled();
  });

  it("leaves destinations untouched when none are given", async () => {
    const { client, repository } = setup();

    await repository.updateWithDestinations("item-1", { name: "Renamed" }, undefined);

    expect(client.rpc).toHaveBeenCalledWith("update_planned_item_with_destinations", {
      p_item_id: "item-1",
      p_item: { name: "Renamed" },
      p_destinations: null,
    });
  });

  it("returns the RPC error without reloading the item", async () => {
    const error = { message: "Destination amounts (4000.00) must sum exactly to the planned item amount (5000.00)" };
    const { repository, getWithDestinations } = setup({ error });

    await expect(repository.updateWithDestinations("item-1", { amount: 5000 }, destinations)).resolves.toEqual({
      data: null,
      error,
    });
    expect(getWithDestinations).not.toHaveBeenCalled();
  });
});
