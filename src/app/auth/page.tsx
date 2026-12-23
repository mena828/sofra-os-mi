"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { AuthSubscriptionModal } from "@/components/AuthSubscriptionModal";

export default function AuthPage() {
  const router = useRouter();
  return (
    <div className="min-h-screen bg-[#070709]">
      <AuthSubscriptionModal
        isOpen={true}
        onClose={() => router.push("/")}
        initialMode="register"
        initialPlan="growth"
      />
    </div>
  );
}
