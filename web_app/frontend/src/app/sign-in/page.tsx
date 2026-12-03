import type { Metadata } from "next";
import SignInView from "@/components/sign-in/sign-in-view";
import { signInDestination } from "@/lib/safe-link";

export const metadata: Metadata = { title: "سجّل دخول | صحصح", robots: { index: false } };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next } = await searchParams;
  return <SignInView next={signInDestination(typeof next === "string" ? next : undefined)} />;
}
