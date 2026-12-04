"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FormError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { ActionResult } from "./actions";
import type { TaskListItem } from "@/server/services/tasks.service";

type Group = { title: string; tone: "danger" | "accent" | "muted"; items: TaskListItem[] };

export function TaskList({
  groups,
  completed,
  onToggle,
  onDelete,
}: {
  groups: Group[];
  completed: TaskListItem[];
  onToggle: (id: string, completed: boolean) => Promise<ActionResult>;
  onDelete: (id: string) => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function run(task: () => Promise<ActionResult>) {
    setError(undefined);
    startTransition(async () => {
      const result = await task();
      if (result?.error) setError(result.error);
    });
  }

  const row = (item: TaskListItem, done: boolean, tone?: Group["tone"]) => (
    <li key={item.id} className="flex items-start gap-3 py-3">
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => onToggle(item.id, !done))}
        aria-label={done ? `Reopen ${item.title}` : `Complete ${item.title}`}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition",
          done ? "border-success bg-success/20 text-success" : "border-border-strong hover:border-accent",
        )}
      >
        {done ? "✓" : ""}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium leading-snug", done && "text-muted line-through")}>{item.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {item.dueOn ? (
            <span
              className={cn(
                "tabular-nums",
                tone === "danger" && "text-danger",
                tone === "accent" && "text-accent-2",
              )}
            >
              {done ? `Due ${item.dueOn}` : item.dueOn}
            </span>
          ) : null}
          {item.contactId ? (
            <Link href={`/contacts/${item.contactId}`} className="hover:text-foreground">
              {item.contactName}
            </Link>
          ) : null}
          {item.dealId ? (
            <Link href={`/deals/${item.dealId}`} className="hover:text-foreground">
              {item.dealTitle}
            </Link>
          ) : null}
        </p>
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (window.confirm(`Delete “${item.title}”?`)) run(() => onDelete(item.id));
        }}
        className="rounded-lg px-2 py-1 text-xs text-muted hover:bg-danger/10 hover:text-danger"
      >
        Delete
      </button>
    </li>
  );

  const hasOpen = groups.some((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <FormError message={error} />

      {!hasOpen ? (
        <div className="rounded-2xl border border-dashed border-border-strong p-10 text-center text-sm text-muted">
          Nothing open. Add a task above to plan your next follow-up.
        </div>
      ) : null}

      {groups
        .filter((g) => g.items.length > 0)
        .map((group) => (
          <section key={group.title} aria-label={group.title} className="rounded-2xl border border-border bg-surface p-5">
            <header className="flex items-center justify-between pb-2">
              <h2
                className={cn(
                  "text-sm font-semibold",
                  group.tone === "danger" && "text-danger",
                  group.tone === "accent" && "text-accent-2",
                )}
              >
                {group.title}
              </h2>
              <span className="text-xs tabular-nums text-muted">{group.items.length}</span>
            </header>
            <ul className="divide-y divide-border">{group.items.map((item) => row(item, false, group.tone))}</ul>
          </section>
        ))}

      {completed.length > 0 ? (
        <section aria-label="Completed" className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="pb-2 text-sm font-semibold text-muted">Recently completed</h2>
          <ul className="divide-y divide-border">{completed.map((item) => row(item, true))}</ul>
        </section>
      ) : null}
    </div>
  );
}
