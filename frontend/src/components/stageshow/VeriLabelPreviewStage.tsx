"use client";

import {
  Stage,
  Window,
  Row,
  Badge,
  Button,
  Check,
  Divider,
  type Script,
} from "./kit";

type PreviewPhase = "pending" | "checking" | "verified" | "credited";

interface PreviewState {
  phase: PreviewPhase;
  meteredLabels: number;
  upcomingAmount: string;
  creditNote: string | null;
}

const INITIAL_STATE: PreviewState = {
  phase: "pending",
  meteredLabels: 0,
  upcomingAmount: "$0.00",
  creditNote: null,
};

const script: Script<PreviewState> = async (a) => {
  await a.wait(900);
  await a.click("submit-batch");
  await a.set({ phase: "checking" });
  await a.wait(900);
  await a.set({
    phase: "verified",
    meteredLabels: 18,
    upcomingAmount: "$9.00",
  });
  await a.wait(1600);
  await a.click("reject-batch");
  await a.set({
    phase: "credited",
    creditNote: "cn_1Q9x... (-$9.00)",
  });
  await a.wait(2200);
  await a.move("submit-batch");
  await a.snap(INITIAL_STATE);
  await a.wait(60);
};

export function VeriLabelPreviewStage() {
  return (
    <div className="w-full overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs">
      <Stage<PreviewState>
        width={680}
        height={320}
        initial={INITIAL_STATE}
        script={script}
        play="loop"
        theme="light"
        accent="#0f766e"
        fidelity="realistic"
        cursor={{ at: "submit-batch", ripple: true }}
      >
        {(s) => (
          <Window
            title="NovaVoice AI · Quality-Gated Billing"
            chrome="native"
            toolbar={
              <div className="flex items-center gap-2">
                <Badge
                  tone={
                    s.phase === "verified"
                      ? "success"
                      : s.phase === "credited"
                        ? "warning"
                        : "neutral"
                  }
                  dot
                >
                  {s.phase === "pending" && "Batch Ready"}
                  {s.phase === "checking" && "Gold QA Check"}
                  {s.phase === "verified" && "Meter +18 Labels"}
                  {s.phase === "credited" && "Credit Note Issued"}
                </Badge>
              </div>
            }
          >
            <div className="flex flex-col gap-3 p-4">
              <Row
                pad={12}
                lead={<Check on={s.phase === "verified" || s.phase === "credited"} pending={s.phase === "checking"} />}
                title="Batch #104 · Hindi Voice Intent (20 items)"
                subtitle={
                  s.phase === "pending"
                    ? "Includes 2 hidden Gold benchmark items"
                    : s.phase === "checking"
                      ? "Evaluating Gold benchmark accuracy..."
                      : s.phase === "verified"
                        ? "Gold accuracy 100% · Meter event sent"
                        : "Post-delivery audit rejected · Credit Note issued"
                }
                meta={
                  <span className="font-mono text-xs text-zinc-600">
                    {s.upcomingAmount}
                  </span>
                }
              />

              <Row
                pad={12}
                lead={<Check on={false} />}
                title="Batch #103 · Support Sentiment (15 items)"
                subtitle="Gold accuracy 0% · Hard-blocked at QA gate ($0.00 billed)"
                meta={<Badge tone="danger">Blocked $0</Badge>}
              />

              <Divider />

              <div className="flex items-center justify-between px-1 pt-1">
                <div className="flex items-center gap-3 text-xs text-zinc-600">
                  <span>
                    Stripe Meter:{" "}
                    <strong className="font-mono text-zinc-900">
                      {s.meteredLabels} labels
                    </strong>
                  </span>
                  {s.creditNote && (
                    <Badge tone="warning">{s.creditNote}</Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    data-target="submit-batch"
                    variant="primary"
                    size="small"
                  >
                    {s.phase === "verified" ? "Submitted" : "Submit Batch"}
                  </Button>
                  <Button
                    data-target="reject-batch"
                    variant="secondary"
                    size="small"
                  >
                    Reject Batch
                  </Button>
                </div>
              </div>
            </div>
          </Window>
        )}
      </Stage>
    </div>
  );
}
