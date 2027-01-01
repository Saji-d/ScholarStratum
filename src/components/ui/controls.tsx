import type { ComponentProps, ReactNode } from "react";

export const buttonClass =
  "inline-flex min-h-9 items-center justify-center gap-1 rounded-md border border-rule px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-paper-sunken disabled:opacity-60";

export function Button({ className = "", type = "button", ...props }: ComponentProps<"button">) {
  return <button type={type} className={`${buttonClass} ${className}`} {...props} />;
}

export function Chip({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" }) {
  const color = { neutral: "text-ink-soft", good: "text-moss", warn: "text-clay" }[tone];
  return (
    <span className={`bg-paper-sunken inline-flex rounded-md px-2 py-1 font-mono text-[0.6875rem] ${color}`}>
      {children}
    </span>
  );
}

export function InlineStatus({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <p role={error ? "alert" : "status"} className={`text-xs ${error ? "text-clay" : "text-ink-faint"}`}>
      {children}
    </p>
  );
}

export function Skeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading papers"
      className="border-rule bg-paper-raised animate-pulse space-y-3 rounded-xl border p-5"
    >
      <div className="bg-paper-sunken h-3 w-28 rounded" />
      <div className="bg-paper-sunken h-6 w-3/4 rounded" />
      <div className="bg-paper-sunken h-3 w-full rounded" />
    </div>
  );
}
