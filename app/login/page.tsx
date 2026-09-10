"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [error, setError] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setLoading(true);

    const result =
      await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

    setLoading(false);

    if (!result?.ok) {
      setError(
        "Invalid email or password"
      );
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-6">
      <form
        onSubmit={handleSubmit}
        className="w-full space-y-6"
      >
        <div>
          <h1 className="text-3xl font-bold">
            Welcome back
          </h1>

          <p className="mt-2 text-muted-foreground">
            Sign in to SmartSyllabus.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="email">
            Email
          </label>

          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            className="w-full rounded-md border p-3"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="password">
            Password
          </label>

          <input
            id="password"
            type="password"
            required
            value={password}
            onChange={(event) =>
              setPassword(
                event.target.value
              )
            }
            className="w-full rounded-md border p-3"
          />
        </div>

        {error && (
          <p className="text-sm text-red-500">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-black p-3 text-white disabled:opacity-50"
        >
          {loading
            ? "Signing in..."
            : "Sign in"}
        </button>
        <p className="text-center text-sm text-slate-500">
          New to SmartSyllabus?{" "}
          <Link href="/register" className="font-medium text-slate-900 underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </form>
    </main>
  );
}