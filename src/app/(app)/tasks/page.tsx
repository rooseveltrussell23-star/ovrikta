import { Reveal } from "@/components/motion/reveal";
import { createTaskAction, deleteTaskAction, setTaskCompletedAction } from "@/features/tasks/actions";
import { TaskForm } from "@/features/tasks/task-form";
import { TaskList } from "@/features/tasks/task-list";
import { requireSession } from "@/server/auth/session";
import { listContactOptions } from "@/server/services/contacts.service";
import { getTaskBoard } from "@/server/services/tasks.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function TasksPage() {
  const ctx = await requireSession();
  const [board, contacts] = await Promise.all([
    getTaskBoard(ctx.organizationId),
    listContactOptions(ctx.organizationId),
  ]);

  const openCount = board.overdue.length + board.dueToday.length + board.upcoming.length + board.undated.length;

  return (
    <div className="space-y-6">
      <Reveal>
        <h1 className="text-3xl font-semibold tracking-tight">Tasks</h1>
        <p className="mt-1 text-sm text-muted">
          {openCount} open · {board.overdue.length} overdue · {board.dueToday.length} due today
        </p>
      </Reveal>

      <Reveal delay={0.05}>
        <div className="rounded-2xl border border-border bg-surface p-5">
          <TaskForm action={createTaskAction} contacts={contacts} />
        </div>
      </Reveal>

      <Reveal delay={0.1}>
        <TaskList
          groups={[
            { title: "Overdue", tone: "danger", items: board.overdue },
            { title: "Due today", tone: "accent", items: board.dueToday },
            { title: "Upcoming", tone: "muted", items: board.upcoming },
            { title: "No due date", tone: "muted", items: board.undated },
          ]}
          completed={board.completed}
          onToggle={setTaskCompletedAction}
          onDelete={deleteTaskAction}
        />
      </Reveal>
    </div>
  );
}
