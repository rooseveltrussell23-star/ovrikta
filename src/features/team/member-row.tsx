"use client";

import { useState, useTransition } from "react";
import { FormError, Select } from "@/components/ui/field";
import type { ActionResult } from "./actions";

type Role = "owner" | "admin" | "member";

export function MemberRow({
  userId,
  name,
  email,
  role,
  joinedAt,
  canChangeRole,
  canRemove,
  onChangeRole,
  onRemove,
}: {
  userId: string;
  name: string;
  email: string;
  role: Role;
  joinedAt: string;
  canChangeRole: boolean;
  canRemove: boolean;
  onChangeRole: (userId: string, role: Role) => Promise<ActionResult>;
  onRemove: (userId: string) => Promise<ActionResult>;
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

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate font-medium">{name}</p>
          <p className="truncate text-xs text-muted">
            {email} · joined {joinedAt}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canChangeRole ? (
            <Select
              aria-label={`Role for ${name}`}
              value={role}
              disabled={pending}
              onChange={(e) => run(() => onChangeRole(userId, e.target.value as Role))}
              className="h-9 w-32"
            >
              <option value="owner">Owner</option>
              <option value="admin">Admin</option>
              <option value="member">Member</option>
            </Select>
          ) : (
            <span className="rounded-full border border-border px-2.5 py-1 text-xs capitalize text-muted">{role}</span>
          )}
          {canRemove ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (window.confirm(`Remove ${name} from this organization? They will lose access.`)) {
                  run(() => onRemove(userId));
                }
              }}
              className="h-9 rounded-lg px-3 text-xs text-muted hover:bg-danger/10 hover:text-danger"
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-2">
        <FormError message={error} />
      </div>
    </li>
  );
}
