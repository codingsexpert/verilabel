interface BadgeConfig {
  label: string;
  classes: string;
  dot: string;
}

const STATUS_MAP: Record<string, BadgeConfig> = {
  pending: {
    label: "Ready to Label",
    classes: "border border-zinc-200 bg-zinc-50 text-zinc-600",
    dot: "bg-zinc-400",
  },
  verified_billed: {
    label: "Verified & Billed",
    classes: "border border-zinc-200 bg-white text-zinc-700",
    dot: "bg-emerald-500",
  },
  qa_failed_blocked: {
    label: "Blocked ($0)",
    classes: "border border-zinc-200 bg-white text-zinc-700",
    dot: "bg-rose-500",
  },
  client_rejected_credited: {
    label: "Credited Back",
    classes: "border border-zinc-200 bg-white text-zinc-700",
    dot: "bg-amber-500",
  },
  active: {
    label: "Active Plan",
    classes: "border border-zinc-200 bg-white text-zinc-700",
    dot: "bg-emerald-500",
  },
  inactive: {
    label: "Not Subscribed",
    classes: "border border-zinc-200 bg-zinc-50 text-zinc-600",
    dot: "bg-zinc-400",
  },
  past_due: {
    label: "Payment Failed",
    classes: "border border-zinc-200 bg-white text-zinc-700",
    dot: "bg-rose-500",
  },
  canceled: {
    label: "Canceled",
    classes: "border border-zinc-200 bg-zinc-50 text-zinc-600",
    dot: "bg-zinc-400",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    classes: "bg-zinc-100 text-zinc-700",
    dot: "bg-zinc-400",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}
