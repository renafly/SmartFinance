import { Redirect, useLocalSearchParams } from "expo-router";

/** A link to one account: the Accounts screen opens its history and forecast. */
export default function AccountLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={`/(protected)/(tabs)/accounts?account=${encodeURIComponent(id ?? "")}`} />;
}
