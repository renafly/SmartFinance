type LabelledAccount = { id: string; name: string; owner_profile_id?: string | null; type?: string | null };

/**
 * Account id -> label for pickers: the plain name, except where several accounts share a
 * name (each member's "Trading 212"), which then get their owner ("Trading 212 · Ana"), and
 * where name and owner still repeat, their type too ("Trading 212 · Ana · Savings").
 * `alwaysOwner` names the owner of every account that is not shared, repeated name or not.
 */
export function accountLabels(
  accounts: LabelledAccount[],
  ownerLabel: (ownerProfileId: string | null) => string,
  typeLabel?: (type: string) => string,
  alwaysOwner = false,
): Map<string, string> {
  const count = (key: (a: LabelledAccount) => string) => {
    const counts = new Map<string, number>();
    for (const account of accounts) counts.set(key(account), (counts.get(key(account)) ?? 0) + 1);
    return (account: LabelledAccount) => counts.get(key(account)) ?? 0;
  };
  const byName = count((a) => a.name);
  const byNameOwner = count((a) => `${a.name}|${a.owner_profile_id ?? ''}`);
  return new Map(
    accounts.map((account) => {
      if (byName(account) <= 1 && !(alwaysOwner && account.owner_profile_id)) return [account.id, account.name];
      const withOwner = `${account.name} · ${ownerLabel(account.owner_profile_id ?? null)}`;
      return [account.id, byNameOwner(account) > 1 && typeLabel && account.type ? `${withOwner} · ${typeLabel(account.type)}` : withOwner];
    }),
  );
}
