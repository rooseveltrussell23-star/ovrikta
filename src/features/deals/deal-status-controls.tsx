"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import type { ActionResult } from "./actions";
import type { DealStatus } from "@/server/services/deals.service";

/** Won / lost / reopen controls for the deal detail page. */
export function DealStatusControls({
  status,
  onChange,
}: {
  status: DealStatus;
  onChange: (next: DealStatus) => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function set(next: DealStatus) {
    setError(undefined);
    startTransition(async () => {
      const result = await onChange(next);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {status === "open" ? (
          <>
            <Button variant="secondary" disabled={pending} onClick={() => set("won")}>
              Mark as won
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => set("lost")}>
              Mark as lost
            </Button>
          </>
        ) : (
          <Button variant="secondary" disabled={pending} onClick={() => set("open")}>
            Reopen deal
          </Button>
        )}
      </div>
      <FormError message={error} />
    </div>
  );
}
