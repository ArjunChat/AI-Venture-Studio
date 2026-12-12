import { redirect } from "next/navigation";
import { getAuthContext, getSessionUser } from "@/lib/auth/current";
import { Wordmark } from "@/components/brand/logo";
import { OnboardingForm } from "./onboarding-form";
import { signOutAction } from "../(auth)/actions";

export const metadata = { title: "Create organization" };

export default async function OnboardingPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (await getAuthContext()) redirect("/");
  return (
    <div className="app-backdrop flex min-h-screen items-center justify-center px-6">
      <div className="w-full max-w-md">
        <div className="mb-8"><Wordmark /></div>
        <h1 className="font-display text-3xl text-ink">Create an organization</h1>
        <p className="mb-6 mt-1 text-sm text-ink-muted">
          Signed in as {user.email}. You are not a member of any organization yet — create one to become its owner, or ask an owner to add you.
        </p>
        <OnboardingForm />
        <form action={signOutAction} className="mt-6 text-center">
          <button className="text-xs text-ink-subtle hover:text-ink">Sign out</button>
        </form>
      </div>
    </div>
  );
}
