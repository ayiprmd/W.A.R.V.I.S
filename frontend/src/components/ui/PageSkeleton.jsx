import * as React from 'react';
import { cn } from '@/lib/utils';

export function PageContentSkeleton({ label = 'Memuat halaman', className }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={cn('space-y-6', className)}
    >
      {/* Header Judul Halaman Skeleton */}
      <div className="flex items-center justify-between gap-2">
        <div className="h-7 w-40 max-w-full rounded-md bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
        <div className="h-4 w-24 max-w-full rounded-md bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
      </div>

      {/* 4 Kartu KPI Skeleton */}
      <div className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="min-w-0 rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-4"
          >
            <div className="h-3 w-20 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            <div className="mt-3 h-6 w-28 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            <div className="mt-2 h-3 w-24 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          </div>
        ))}
      </div>

      {/* Area Konten Utama 12 Kolom */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-5">
            <div className="h-5 w-48 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            <div className="mt-2 h-4 w-64 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            <div className="mt-4 h-12 w-full rounded-xl bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          </div>

          <div className="divide-y divide-[#E5E2DC] overflow-hidden rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF]">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-4 w-44 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
                  <div className="h-3 w-24 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
                </div>
                <div className="h-5 w-20 shrink-0 rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-3 lg:col-span-5">
          <div className="h-5 w-36 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-[#E5E2DC] bg-[#FFFFFF] p-4"
            >
              <div className="h-4 w-28 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
              <div className="mt-2.5 h-4 w-48 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
              <div className="mt-2 h-3 w-36 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AppShellSkeleton({ label = 'Memuat sesi warung', overlay = false }) {
  return (
    <div
      className={cn(
        'bg-[#FBFAF6] text-foreground',
        overlay ? 'fixed inset-0 z-50 overflow-y-auto' : 'min-h-dvh',
      )}
    >
      {/* Desktop Sidebar Skeleton */}
      <aside
        aria-hidden="true"
        className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-4 border-r border-[#E5E2DC] bg-[#FFFFFF] p-4 md:flex"
      >
        <div className="flex items-center gap-2.5 border-b border-[#E5E2DC] pb-4">
          <div className="h-8 w-8 shrink-0 rounded-md bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="h-4 w-28 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            <div className="h-3 w-20 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          </div>
        </div>
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-10 w-full rounded-xl bg-[#F2EFE9] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </div>
      </aside>

      <div className="flex min-h-dvh w-full min-w-0 flex-col md:pl-64">
        {/* Mobile Top Bar Skeleton */}
        <div
          aria-hidden="true"
          className="flex h-14 items-center justify-between border-b border-[#E5E2DC] bg-[#FFFFFF] px-4 md:hidden"
        >
          <div className="h-4 w-36 max-w-full rounded bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-md bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
            <div className="h-9 w-9 rounded-md bg-[#F2EFE9] animate-pulse motion-reduce:animate-none" />
          </div>
        </div>

        <main className="mx-auto w-full max-w-[1800px] min-w-0 flex-1 px-4 pt-4 pb-24 md:px-6 md:pt-6 md:pb-8 lg:px-8">
          <PageContentSkeleton label={label} />
        </main>
      </div>
    </div>
  );
}
