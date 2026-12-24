import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityView } from "@/components/activity-view";

export const metadata: Metadata = { title: "Activity · Idle" };

export default function ActivityPage() {
  return (
    // useSearchParams (filters live in the URL) requires a Suspense boundary
    // for prerendering; the view renders its own skeleton until hydration.
    <Suspense fallback={null}>
      <ActivityView />
    </Suspense>
  );
}
