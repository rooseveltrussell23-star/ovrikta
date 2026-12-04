import { ACTIVITY_LABELS } from "@/features/tasks/schemas";
import type { ActivityRow } from "@/server/services/activities.service";

const ICONS: Record<string, string> = { note: "✎", call: "☎", email: "✉", meeting: "◷" };

/** Read-only activity timeline, newest first. */
export function Timeline({ items }: { items: ActivityRow[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">No activity yet. Log a call, email, or note to start the history.</p>;
  }

  return (
    <ol className="relative space-y-5 border-l border-border pl-6">
      {items.map((item) => (
        <li key={item.id} className="relative">
          <span
            aria-hidden
            className="absolute -left-[2.15rem] flex size-7 items-center justify-center rounded-full border border-border bg-surface-2 text-xs text-accent"
          >
            {ICONS[item.type] ?? "•"}
          </span>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-sm font-medium">{ACTIVITY_LABELS[item.type] ?? item.type}</span>
            <time className="text-xs text-muted tabular-nums" dateTime={item.occurredAt.toISOString()}>
              {item.occurredAt.toLocaleString()}
            </time>
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/90">{item.body}</p>
        </li>
      ))}
    </ol>
  );
}
