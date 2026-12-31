"use client";

import React, { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthSubscriptionModal } from "@/components/AuthSubscriptionModal";
import { normalizePlanTier } from "@/lib/types";

function SignupContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const plan = normalizePlanTier(searchParams.get("plan") || "free");
  const billingParam = searchParams.get("billing") === "yearly" ? "yearly" : "monthly";

  return (
    <AuthSubscriptionModal
      isOpen={true}
      onClose={() => router.push("/")}
      initialMode="register"
      initialPlan={plan}
      initialBilling={billingParam}
      fullPage={true}
    />
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070709]" />}>
      <SignupContent />
    </Suspense>
  );
}
