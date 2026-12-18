import { Redirect, useLocalSearchParams } from "expo-router";

/** A link to one transaction: the Transactions screen opens its edit dialog. */
export default function TransactionLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={`/(protected)/(tabs)/transactions?edit=${encodeURIComponent(id ?? "")}`} />;
}
