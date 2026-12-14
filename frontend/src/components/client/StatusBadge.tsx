interface BadgeConfig {
  label: string;
  classes: string;
  dot: string;
}

const STATUS_MAP: Record<string, BadgeConfig> = {
  pending: {
    label: "Ready to Label",
    classes: "bg-[#f1f2f4] text-[#44546f]",
    dot: "bg-[#626f86]",
  },
  verified_billed: {
    label: "Verified & Billed",
    classes: "bg-[#dcfff1] text-[#216e4e]",
    dot: "bg-[#1f845a]",
  },
  qa_failed_blocked: {
    label: "Blocked ($0)",
    classes: "bg-[#ffeceb] text-[#ae2e24]",
    dot: "bg-[#c9372c]",
  },
  client_rejected_credited: {
    label: "Credited Back",
    classes: "bg-[#fff7d6] text-[#7f5f01]",
    dot: "bg-[#cf9f02]",
  },
  active: {
    label: "Active Plan",
    classes: "bg-[#dcfff1] text-[#216e4e]",
    dot: "bg-[#1f845a]",
  },
  inactive: {
    label: "Not Subscribed",
    classes: "bg-[#f1f2f4] text-[#44546f]",
    dot: "bg-[#626f86]",
  },
  past_due: {
    label: "Payment Failed",
    classes: "bg-[#ffeceb] text-[#ae2e24]",
    dot: "bg-[#c9372c]",
  },
  canceled: {
    label: "Canceled",
    classes: "bg-[#f1f2f4] text-[#44546f]",
    dot: "bg-[#626f86]",
  },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_MAP[status] || {
    label: status,
    classes: "bg-[#f1f2f4] text-[#44546f]",
    dot: "bg-[#626f86]",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-[11px] font-semibold ${cfg.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}
