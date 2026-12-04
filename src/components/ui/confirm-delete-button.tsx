"use client";

import { Button } from "./button";

/** Submits a server action after the user confirms. */
export function ConfirmDeleteButton({
  action,
  message,
  label = "Delete",
}: {
  action: () => Promise<void>;
  message: string;
  label?: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      <Button type="submit" variant="danger">
        {label}
      </Button>
    </form>
  );
}
