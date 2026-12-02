import React from "react";

export type SkeletonVariant =
  | "dashboard"
  | "day"
  | "roadmap"
  | "table"
  | "workspace"
  | "profile"
  | "list"
  | "statement"
  | "fullscreen";

interface SkeletonBlockProps {
  className?: string;
}

export const WaveBlock: React.FC<SkeletonBlockProps> = ({ className = "h-4 w-full" }) => (
  <div className={`skeleton-wave rounded-lg ${className}`} aria-hidden="true" />
);

interface PageSkeletonProps {
  variant?: SkeletonVariant;
}

export const PageSkeleton: React.FC<PageSkeletonProps> = ({ variant = "list" }) => {
  if (variant === "statement") {
    return (
      <div className="space-y-4 py-2" role="status" aria-label="Loading statement">
        <WaveBlock className="h-5 w-3/4 rounded-lg" />
        <WaveBlock className="h-4 w-full" />
        <WaveBlock className="h-4 w-11/12" />
        <WaveBlock className="h-4 w-5/6" />
        <div className="rounded-xl bg-canvas p-4 space-y-2.5">
          <WaveBlock className="h-3.5 w-24" />
          <WaveBlock className="h-4 w-4/5" />
          <WaveBlock className="h-4 w-2/3" />
        </div>
        <WaveBlock className="h-4 w-full" />
        <WaveBlock className="h-4 w-4/5" />
        <span className="sr-only">Loading problem statement...</span>
      </div>
    );
  }

  if (variant === "fullscreen") {
    return (
      <div className="flex min-h-screen bg-canvas text-text-main" role="status" aria-label="Loading workspace">
        <div className="hidden w-64 shrink-0 flex-col gap-4 bg-surface/80 p-4 lg:flex">
          <div className="flex items-center gap-3 px-2 py-2">
            <WaveBlock className="h-9 w-9 rounded-xl" />
            <div className="flex-1 space-y-2">
              <WaveBlock className="h-4 w-24" />
              <WaveBlock className="h-2.5 w-20" />
            </div>
          </div>
          <div className="space-y-2.5 pt-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <WaveBlock key={i} className="h-9 w-full rounded-xl" />
            ))}
          </div>
        </div>
        <div className="flex flex-1 flex-col">
          <div className="flex h-16 items-center justify-between bg-surface/75 px-6">
            <WaveBlock className="h-8 w-64 rounded-xl" />
            <div className="flex items-center gap-3">
              <WaveBlock className="h-8 w-20 rounded-xl" />
              <WaveBlock className="h-8 w-28 rounded-xl" />
            </div>
          </div>
          <div className="mx-auto w-full max-w-6xl space-y-6 p-6 lg:p-8">
            <div className="grid gap-4 lg:grid-cols-4">
              <WaveBlock className="h-28 rounded-2xl lg:col-span-2" />
              <WaveBlock className="h-28 rounded-2xl" />
              <WaveBlock className="h-28 rounded-2xl" />
            </div>
            <WaveBlock className="h-48 w-full rounded-2xl" />
            <div className="grid gap-6 lg:grid-cols-2">
              <WaveBlock className="h-56 rounded-2xl" />
              <WaveBlock className="h-56 rounded-2xl" />
            </div>
          </div>
        </div>
        <span className="sr-only">Loading algeX...</span>
      </div>
    );
  }

  if (variant === "dashboard") {
    return (
      <div className="space-y-6" role="status" aria-label="Loading dashboard">
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="rounded-2xl bg-surface/85 p-6 space-y-3 lg:col-span-2">
            <div className="flex justify-between">
              <WaveBlock className="h-6 w-28" />
              <WaveBlock className="h-5 w-24" />
            </div>
            <WaveBlock className="h-7 w-3/4" />
            <WaveBlock className="h-4 w-1/2" />
          </div>
          <div className="rounded-2xl bg-surface/85 p-5 space-y-3">
            <WaveBlock className="h-3.5 w-24" />
            <WaveBlock className="h-9 w-20" />
            <WaveBlock className="h-2 w-full rounded-full" />
          </div>
          <div className="rounded-2xl bg-surface/85 p-5 space-y-3">
            <WaveBlock className="h-3.5 w-24" />
            <WaveBlock className="h-9 w-16" />
            <WaveBlock className="h-3.5 w-28" />
          </div>
        </div>

        <div className="rounded-2xl bg-surface/85 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <WaveBlock className="h-3.5 w-36" />
              <WaveBlock className="h-6 w-56" />
            </div>
            <WaveBlock className="h-8 w-24 rounded-xl" />
          </div>
          <WaveBlock className="h-28 w-full rounded-xl" />
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
              <WaveBlock className="h-5 w-44" />
              {Array.from({ length: 3 }).map((_, i) => (
                <WaveBlock key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
            <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
              <WaveBlock className="h-5 w-40" />
              {Array.from({ length: 3 }).map((_, i) => (
                <WaveBlock key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          </div>
          <div className="space-y-6">
            <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
              <WaveBlock className="h-5 w-36" />
              <WaveBlock className="h-20 w-full rounded-xl" />
            </div>
            <div className="rounded-2xl bg-surface/85 p-6 space-y-2.5">
              <WaveBlock className="h-5 w-32" />
              {Array.from({ length: 5 }).map((_, i) => (
                <WaveBlock key={i} className="h-10 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === "day") {
    return (
      <div className="space-y-6" role="status" aria-label="Loading roadmap day">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <WaveBlock className="h-9 w-56 rounded-xl" />
          <div className="flex gap-2">
            <WaveBlock className="h-9 w-24 rounded-xl" />
            <WaveBlock className="h-9 w-32 rounded-xl" />
            <WaveBlock className="h-9 w-24 rounded-xl" />
          </div>
        </div>

        <div className="rounded-2xl bg-surface/85 p-6 sm:p-7">
          <div className="flex flex-col justify-between gap-6 lg:flex-row">
            <div className="flex-1 space-y-3">
              <div className="flex gap-2">
                <WaveBlock className="h-6 w-20" />
                <WaveBlock className="h-6 w-16" />
                <WaveBlock className="h-6 w-24" />
              </div>
              <WaveBlock className="h-8 w-2/3" />
              <div className="flex gap-2">
                <WaveBlock className="h-7 w-40" />
                <WaveBlock className="h-7 w-32" />
              </div>
            </div>
            <WaveBlock className="h-36 w-full rounded-xl lg:w-64" />
          </div>
        </div>

        <WaveBlock className="h-11 w-96 max-w-full rounded-2xl" />

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="rounded-2xl bg-surface/85 p-6 space-y-4">
              <WaveBlock className="h-5 w-44" />
              <WaveBlock className="h-24 w-full rounded-xl" />
              <WaveBlock className="h-4 w-full" />
              <WaveBlock className="h-4 w-5/6" />
              <WaveBlock className="h-40 w-full rounded-xl" />
            </div>
            <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
              <WaveBlock className="h-5 w-48" />
              {Array.from({ length: 3 }).map((_, i) => (
                <WaveBlock key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
          </div>
          <div className="space-y-5 lg:col-span-4">
            <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
              <WaveBlock className="h-5 w-36" />
              <WaveBlock className="h-2 w-full rounded-full" />
              {Array.from({ length: 6 }).map((_, i) => (
                <WaveBlock key={i} className="h-10 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === "roadmap") {
    return (
      <div className="space-y-6" role="status" aria-label="Loading roadmap">
        <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
          <WaveBlock className="h-4 w-56" />
          <WaveBlock className="h-8 w-80 max-w-full" />
          <WaveBlock className="h-4 w-2/3" />
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <WaveBlock key={i} className="h-9 w-24 rounded-xl" />
          ))}
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-surface/85 p-5 space-y-3">
              <div className="flex justify-between">
                <WaveBlock className="h-4 w-32" />
                <WaveBlock className="h-4 w-20" />
              </div>
              <WaveBlock className="h-5 w-3/4" />
              <WaveBlock className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "table") {
    return (
      <div className="space-y-3 rounded-2xl bg-surface/85 p-5" role="status" aria-label="Loading table">
        <WaveBlock className="h-10 w-full rounded-xl" />
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 py-2">
            <WaveBlock className="h-5 w-10" />
            <WaveBlock className="h-5 flex-1" />
            <WaveBlock className="h-6 w-28" />
            <WaveBlock className="h-6 w-16" />
            <WaveBlock className="h-6 w-20" />
            <WaveBlock className="h-7 w-20" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === "workspace") {
    return (
      <div className="space-y-5" role="status" aria-label="Loading coding workspace">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-surface/90 px-6 py-4">
          <div className="space-y-2.5 flex-1">
            <div className="flex gap-2">
              <WaveBlock className="h-7 w-28" />
              <WaveBlock className="h-7 w-32" />
              <WaveBlock className="h-7 w-16" />
            </div>
            <WaveBlock className="h-7 w-72 max-w-full" />
          </div>
          <div className="flex gap-2">
            <WaveBlock className="h-9 w-36 rounded-xl" />
            <WaveBlock className="h-9 w-28 rounded-xl" />
            <WaveBlock className="h-9 w-32 rounded-xl" />
          </div>
        </div>
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-2xl bg-surface/90 p-6 space-y-4 lg:col-span-5 lg:h-[680px]">
            <div className="flex gap-2">
              <WaveBlock className="h-8 w-28 rounded-xl" />
              <WaveBlock className="h-8 w-24 rounded-xl" />
              <WaveBlock className="h-8 w-24 rounded-xl" />
            </div>
            <WaveBlock className="h-4 w-full" />
            <WaveBlock className="h-4 w-11/12" />
            <WaveBlock className="h-4 w-4/5" />
            <WaveBlock className="h-28 w-full rounded-xl" />
            <WaveBlock className="h-28 w-full rounded-xl" />
          </div>
          <div className="flex flex-col gap-5 lg:col-span-7 lg:h-[680px]">
            <div className="flex-1 rounded-2xl bg-surface/90 p-5 space-y-4">
              <div className="flex justify-between">
                <div className="flex gap-2">
                  <WaveBlock className="h-8 w-20" />
                  <WaveBlock className="h-8 w-20" />
                  <WaveBlock className="h-8 w-24" />
                </div>
                <WaveBlock className="h-8 w-28" />
              </div>
              <WaveBlock className="h-80 w-full rounded-xl" />
            </div>
            <div className="rounded-2xl bg-surface/90 p-5 space-y-3">
              <WaveBlock className="h-7 w-48" />
              <div className="grid gap-3 sm:grid-cols-2">
                <WaveBlock className="h-9 w-full" />
                <WaveBlock className="h-9 w-full" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === "profile") {
    return (
      <div className="space-y-6" role="status" aria-label="Loading profile">
        <div className="space-y-2">
          <WaveBlock className="h-8 w-56" />
          <WaveBlock className="h-4 w-80 max-w-full" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-surface/85 p-5 space-y-3">
              <WaveBlock className="h-3.5 w-24" />
              <WaveBlock className="h-8 w-20" />
              <WaveBlock className="h-3.5 w-32" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl bg-surface/85 p-6 space-y-4">
          <WaveBlock className="h-5 w-48" />
          <WaveBlock className="h-28 w-full rounded-xl" />
        </div>
        <div className="rounded-2xl bg-surface/85 p-6 space-y-3">
          <WaveBlock className="h-5 w-40" />
          <WaveBlock className="h-52 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // Default "list" skeleton
  return (
    <div className="space-y-5" role="status" aria-label="Loading content">
      <div className="space-y-2">
        <WaveBlock className="h-8 w-56" />
        <WaveBlock className="h-4 w-72 max-w-full" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-surface/85 p-5 space-y-2.5">
            <WaveBlock className="h-4 w-1/3" />
            <WaveBlock className="h-5 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
};
