import { Redirect } from "expo-router";

// The centre ＋ tab never shows this screen: its press opens the add sheet
// (see ProtectedTabsLayout). A direct visit to /new goes there too.
export default function NewTab() {
  return <Redirect href={"/(protected)/add" as any} />;
}
