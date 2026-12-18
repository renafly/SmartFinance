import { Redirect } from "expo-router";

// Transfers live in the Transactions screen; old /transfers links land there.
export default function TransfersRedirect() {
  return <Redirect href="/(protected)/(tabs)/transactions" />;
}
