import type { Metadata } from "next";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <div>
      <h1 className="font-display text-3xl text-ink">Create your studio</h1>
      <p className="mb-6 mt-1 text-sm text-ink-muted">Set up an owner account and organization workspace.</p>
      <SignupForm />
    </div>
  );
}
