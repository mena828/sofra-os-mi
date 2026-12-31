"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { AuthSubscriptionModal } from "@/components/AuthSubscriptionModal";

export default function LoginPage() {
  const router = useRouter();
  return (
    <AuthSubscriptionModal
      isOpen={true}
      onClose={() => router.push("/")}
      initialMode="login"
      initialPlan="growth"
      fullPage={true}
    />
  );
}
