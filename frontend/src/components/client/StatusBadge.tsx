interface BadgeConfig {
  label: string;
  classes: string;
}

const STATUS_MAP: Record<string, BadgeConfig> = {
  pending: {
    label: "Ready to Label",
    classes: "border border-zinc-950/12 bg-white/75 text-zinc-700",
  },
  verified_billed: {
    label: "Verified & Billed",
    classes: "border border-emerald-800/20 bg-emerald-50/85 text-emerald-900",
  },
  qa_failed_blocked: {
    label: "Blocked ($0)",
    classes: "border border-rose-800/20 bg-rose-50/85 text-rose-900",
  },
  client_rejected_credited: {
    label: "Credited Back",
    classes: "border border-amber-800/20 bg-amber-50/85 text-amber-900",
  },
  active: {
    label: "Active Plan",
    classes: "border border-emerald-800/20 bg-emerald-50/85 text-emerald-900",
  },
  inactive: {
    label: "Not Subscribed",
    classes: "border border-zinc-950/12 bg-white/75 text-zinc-700",
  },
  past_due: {
    label: "Payment Failed",
    classes: "border border-rose-800/20 bg-rose-50/85 text-rose-900",
  },
  canceled: {
    label: "Canceled",
    classes: "border border-zinc-950/12 bg-white/75 text-zinc-700",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    classes: "border border-zinc-950/12 bg-white/75 text-zinc-700",
  };

  return (
    <span
      className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-[11px] font-medium ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}
