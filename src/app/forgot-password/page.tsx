"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { AuthSubscriptionModal } from "@/components/AuthSubscriptionModal";

export default function ForgotPasswordPage() {
  const router = useRouter();
  return (
    <AuthSubscriptionModal
      isOpen={true}
      onClose={() => router.push("/login")}
      initialMode="login"
      initialStep="forgot"
      initialPlan="growth"
      fullPage={true}
    />
  );
}
