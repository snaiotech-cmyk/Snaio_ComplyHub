"use client";
/** The plan's features as on/off switches (posted as name="feature"). */
import { useState } from "react";
import { FeatureSwitches } from "@/components/feature-switches";

export function PlanFeatures({ initial }: { initial: string[] }) {
  const [on, setOn] = useState(new Set(initial));
  return <FeatureSwitches mode="plan" on={on} onChange={setOn} />;
}
