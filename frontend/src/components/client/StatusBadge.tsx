interface BadgeConfig {
  label: string;
  classes: string;
  dot: string;
}

const STATUS_MAP: Record<string, BadgeConfig> = {
  pending: {
    label: "Pending Labelling",
    classes: "bg-zinc-100 text-zinc-700",
    dot: "bg-zinc-400",
  },
  verified_billed: {
    label: "QA Passed · Billed",
    classes: "bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  qa_failed_blocked: {
    label: "QA Failed · Blocked $0",
    classes: "bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
  client_rejected_credited: {
    label: "Rejected · Credited",
    classes: "bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
  },
  active: {
    label: "Subscription Active",
    classes: "bg-emerald-50 text-emerald-700",
    dot: "bg-emerald-500",
  },
  inactive: {
    label: "Not Subscribed",
    classes: "bg-zinc-100 text-zinc-700",
    dot: "bg-zinc-400",
  },
  past_due: {
    label: "Payment Failed (Past Due)",
    classes: "bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
  canceled: {
    label: "Canceled",
    classes: "bg-zinc-100 text-zinc-600",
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
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}
