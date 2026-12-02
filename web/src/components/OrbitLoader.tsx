import React from "react";
import { PageSkeleton, WaveBlock } from "./PageSkeleton";

interface OrbitLoaderProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  fullScreen?: boolean;
}

/** Left-to-right continuous wave loading indicator (replaces spinning icons). */
export const OrbitLoader: React.FC<OrbitLoaderProps> = ({
  size = "md",
  label,
  fullScreen = false,
}) => {
  if (fullScreen) {
    return <PageSkeleton variant="fullscreen" />;
  }

  if (size === "sm") {
    return (
      <span className="inline-flex items-center gap-1.5" role="status" aria-live="polite">
        <span className="skeleton-wave inline-block h-2.5 w-10 rounded-full" aria-hidden="true" />
        <span className="sr-only">{label || "Loading..."}</span>
      </span>
    );
  }

  if (size === "lg") {
    return <PageSkeleton variant="list" />;
  }

  return (
    <div className="w-full space-y-3 py-4" role="status" aria-live="polite">
      <WaveBlock className="h-4 w-1/2" />
      <WaveBlock className="h-4 w-5/6" />
      <WaveBlock className="h-4 w-2/3" />
      <span className="sr-only">{label || "Loading..."}</span>
    </div>
  );
};
