"use client";

import { Button } from "@/components/ui/button";

/** Confirms before submitting the delete form. The action itself is passed in from the server. */
export function DeleteContactButton({ action }: { action: () => Promise<void> }) {
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!window.confirm("Delete this contact? It will be removed from your lists.")) {
          event.preventDefault();
        }
      }}
    >
      <Button type="submit" variant="danger">
        Delete contact
      </Button>
    </form>
  );
}
