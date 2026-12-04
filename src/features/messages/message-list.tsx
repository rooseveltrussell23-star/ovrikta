import type { MessageRow } from "@/server/services/messaging.service";

const STATUS_STYLE: Record<string, string> = {
  queued: "border-border-strong text-muted",
  sent: "border-success/30 bg-success/10 text-success",
  failed: "border-danger/30 bg-danger/10 text-danger",
};

/** Sent messages to a contact, newest first. */
export function MessageList({ items }: { items: MessageRow[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">No messages sent yet.</p>;
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((item) => (
        <li key={item.id} className="py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="rounded-full border border-border px-2 py-0.5 uppercase tracking-wide">
              {item.channel}
            </span>
            <span className={`rounded-full border px-2 py-0.5 ${STATUS_STYLE[item.status] ?? ""}`}>
              {item.status}
            </span>
            <time className="tabular-nums" dateTime={item.createdAt.toISOString()}>
              {item.createdAt.toLocaleString()}
            </time>
            <span className="truncate">to {maskAddress(item.toAddress, item.channel)}</span>
          </div>
          {item.subject ? <p className="mt-2 text-sm font-medium">{item.subject}</p> : null}
          <p className="mt-1 whitespace-pre-wrap text-sm text-foreground/90">{item.body}</p>
          {item.errorMessage ? <p className="mt-2 text-xs text-danger">{item.errorMessage}</p> : null}
        </li>
      ))}
    </ul>
  );
}

/** Shows only enough of an address to recognise it on screen. */
function maskAddress(value: string, channel: string): string {
  if (channel === "email") {
    const [name, domain] = value.split("@");
    return domain ? `${name.slice(0, 2)}•••@${domain}` : value;
  }
  return `••••${value.slice(-4)}`;
}
