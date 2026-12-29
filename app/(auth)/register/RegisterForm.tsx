"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { normalizeIndianMobile, MOBILE_ERROR } from "@/lib/phone";

const schema = z.object({
  businessName: z.string().min(1, "Business name is required"),
  ownerName: z.string().min(1, "Your name is required"),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email, or leave it empty")]),
  phone: z.string().min(1, "Mobile number is required").refine((v) => !!normalizeIndianMobile(v), MOBILE_ERROR),
  password: z.string().min(6, "Password must be at least 6 characters"),
});
type FormValues = z.infer<typeof schema>;

export function RegisterForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Number/email already has a Billo account → show "Log in to my shop" instead of making a second shop.
  const [existsFor, setExistsFor] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    setServerError(null);
    setExistsFor(null);
    const phoneDigits = (normalizeIndianMobile(values.phone) ?? values.phone).replace(/^\+91/, "");

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (body.code === "account-exists") {
        setExistsFor(phoneDigits);
        setSubmitting(false);
        return;
      }
      setServerError(body.error ?? "Unable to create your account. Please try again.");
      setSubmitting(false);
      return;
    }

    const result = await signIn("credentials", {
      email: phoneDigits,
      password: values.password,
      redirect: false,
    });
    setSubmitting(false);

    if (result?.error) {
      setServerError("Account created — please sign in.");
      router.push("/login");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 border border-border bg-surface rounded-2xl shadow-sm p-5">
      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-soft">Business name</label>
        <input
          {...register("businessName")}
          className="w-full touch-target border border-border px-3 py-3 text-base outline-none focus:border-brand"
          placeholder="Sri Balaji Tiffin Center"
        />
        {errors.businessName && <p className="mt-1 text-xs text-danger">{errors.businessName.message}</p>}
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-soft">Your name</label>
        <input
          {...register("ownerName")}
          className="w-full touch-target border border-border px-3 py-3 text-base outline-none focus:border-brand"
          placeholder="Ramesh Kumar"
        />
        {errors.ownerName && <p className="mt-1 text-xs text-danger">{errors.ownerName.message}</p>}
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-soft">Mobile number (you will log in with this)</label>
        <div className="flex">
          <span className="flex items-center border border-r-0 border-border bg-paper px-3 text-base font-semibold text-ink-soft">+91</span>
          <input
            {...register("phone")}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            maxLength={14}
            className={`w-full touch-target border px-3 py-3 text-base outline-none focus:border-brand ${errors.phone ? "border-danger" : "border-border"}`}
            placeholder="98765 43210"
          />
        </div>
        {errors.phone && <p className="mt-1 text-sm font-semibold text-danger">{errors.phone.message}</p>}
      </div>
      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-soft">Password</label>
        <input
          type="password"
          {...register("password")}
          className="w-full touch-target border border-border px-3 py-3 text-base outline-none focus:border-brand"
          placeholder="At least 6 characters"
        />
        {errors.password && <p className="mt-1 text-xs text-danger">{errors.password.message}</p>}
      </div>

      <div>
        <label className="mb-1 block text-xs font-semibold text-ink-soft">
          Email <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          type="email"
          {...register("email")}
          className="w-full touch-target border border-border px-3 py-3 text-base outline-none focus:border-brand"
          placeholder="owner@shop.com"
        />
        <p className="mt-1 text-xs text-muted">Only used if you forget your password.</p>
        {errors.email && <p className="mt-1 text-xs text-danger">{errors.email.message}</p>}
      </div>

      {existsFor && (
        <div style={{ borderRadius: 12, padding: 12, background: "#FFF6DC", border: "1px solid #f0dc9a", color: "#6b5100" }}>
          <p className="text-sm font-bold">You already have a Billo account</p>
          <p className="mt-1 text-sm">This number already has a shop on Billo. Your bills and items are safe there, so log in to it instead of making a new shop.</p>
          <a href={`/login?id=${encodeURIComponent(existsFor)}`} className="mt-3 flex min-h-12 w-full items-center justify-center rounded-xl bg-brand text-base font-bold text-white">
            Log in to my shop
          </a>
          <a href={`/forgot-password?id=${encodeURIComponent(existsFor)}`} className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-brand bg-white text-base font-bold text-brand">
            Forgot password
          </a>
        </div>
      )}

      {serverError && (
        <p className="border border-danger bg-danger-soft px-3 py-2 text-sm font-medium text-danger rounded-xl">{serverError}</p>
      )}

      <Button type="submit" className="w-full" size="lg" disabled={submitting}>
        {submitting ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-center text-xs text-muted">
        Already have an account?{" "}
        <a href="/login" className="font-semibold text-brand">
          Log in
        </a>
      </p>
    </form>
  );
}
