import type { Metadata } from "next";
import AccountView from "@/components/account/account-view";
import InfoShell from "@/components/site/info-shell";

export const metadata: Metadata = { title: "حسابي | صحصح" };

export default function AccountPage() {
  return (
    <InfoShell page="account">
      <AccountView />
    </InfoShell>
  );
}
