"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/field";
import type { ActionResult } from "./actions";

export function RevokeButton({
  id,
  onRevoke,
}: {
  id: string;
  onRevoke: (id: string) => Promise<ActionResult>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="ghost"
        className="h-8 text-xs"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await onRevoke(id);
            setError(result?.error);
          })
        }
      >
        Revoke
      </Button>
      <FormError message={error} />
    </div>
  );
}
