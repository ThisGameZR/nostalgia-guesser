import type { Metadata } from "next";
import { getViewer } from "@/lib/auth";
import { safeNextPath } from "@/lib/redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  missing_code: "That sign-in link was incomplete. Try again.",
  exchange_failed: "We could not complete that sign-in. Try again.",
  expired_link: "That link has expired. Request a fresh one.",
  invalid_link: "That link was not valid.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const nextParam = Array.isArray(params.next) ? params.next[0] : params.next;
  const errorParam = Array.isArray(params.error) ? params.error[0] : params.error;
  const viewer = await getViewer();

  return (
    <div className="mx-auto max-w-md animate-rise-in pt-12">
      <p className="eyebrow">Account</p>
      <h1 className="heading-gradient mt-2 text-3xl font-bold sm:text-4xl">
        {viewer.isAnonymous ? "Save your progress" : "Sign in"}
      </h1>
      <p className="mt-2 text-sm text-muted">
        {viewer.isAnonymous
          ? "You are playing as a guest. Add an email to keep your streak, stats and leaderboard place on every device."
          : "An account keeps your streak alive across devices and puts you on the leaderboard."}
      </p>

      {errorParam && (
        <p className="mt-4 rounded-xl border border-bust/40 bg-bust/10 px-4 py-3 text-sm text-bust">
          {ERRORS[errorParam] ?? "Something went wrong. Try again."}
        </p>
      )}

      <LoginForm
        next={safeNextPath(nextParam)}
        isAnonymous={viewer.isAnonymous}
        signedIn={viewer.userId !== null}
      />
    </div>
  );
}
