"use client";

import React, { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthSubscriptionModal } from "@/components/AuthSubscriptionModal";

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mobileRedirect = searchParams.get("mobile_redirect") || undefined;
  const mobileInline = searchParams.get("mobile_inline") === "1";
  return (
    <AuthSubscriptionModal
      isOpen={true}
      onClose={() => router.push("/")}
      initialMode="login"
      initialPlan="growth"
      fullPage={true}
      mobileRedirect={mobileRedirect}
      mobileInline={mobileInline}
    />
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#070709]" />
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}
