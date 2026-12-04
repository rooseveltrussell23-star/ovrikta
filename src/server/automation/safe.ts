import { runWorkflows, type TriggerEvent } from "./engine";

/**
 * Runs automations after a user action. Automation problems must never fail
 * the action the user just took, so errors are contained here. Individual
 * failing workflow runs are already recorded in workflow_runs.
 */
export async function runWorkflowsSafely(event: TriggerEvent): Promise<void> {
  try {
    await runWorkflows(event);
  } catch {
    // Intentionally silent: the user's action has already succeeded.
  }
}
