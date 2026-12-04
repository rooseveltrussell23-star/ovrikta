"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import type { BusinessActionResult } from "./actions";

export function BusinessList({
  businesses,
  onSwitch,
}: {
  businesses: { id: string; name: string; role: string; active: boolean }[];
  onSwitch: (organizationId: string) => Promise<BusinessActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  return (
    <div className="space-y-3">
      <FormError message={error} />
      <ul className="divide-y divide-border">
        {businesses.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="min-w-0">
              <p className="truncate font-medium">{b.name}</p>
              <p className="text-xs capitalize text-muted">{b.role}</p>
            </div>
            {b.active ? (
              <span className={cn("rounded-full border border-success/30 bg-success/10 px-3 py-1 text-xs text-success")}>
                Current
              </span>
            ) : (
              <Button
                variant="secondary"
                className="h-9"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await onSwitch(b.id);
                    setError(result?.error);
                  })
                }
              >
                Switch
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
