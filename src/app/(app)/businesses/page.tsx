import { Reveal } from "@/components/motion/reveal";
import { createBusinessAction, switchBusinessAction } from "@/features/businesses/actions";
import { BusinessList } from "@/features/businesses/business-list";
import { NewBusinessForm } from "@/features/businesses/new-business-form";
import { requireSession } from "@/server/auth/session";
import { listBusinesses } from "@/server/services/businesses.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function BusinessesPage() {
  const ctx = await requireSession();
  const businesses = await listBusinesses(ctx.userId);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Reveal>
        <h1 className="text-3xl font-semibold tracking-tight">Businesses</h1>
        <p className="mt-1 text-sm text-muted">
          Switch between the businesses you belong to. Each one has its own contacts, pipeline, team, and automations.
        </p>
      </Reveal>

      <Reveal delay={0.05}>
        <section aria-label="Your businesses" className="rounded-2xl border border-border bg-surface p-6">
          <BusinessList
            businesses={businesses.map((b) => ({ ...b, active: b.id === ctx.organizationId }))}
            onSwitch={switchBusinessAction}
          />
        </section>
      </Reveal>

      <Reveal delay={0.1}>
        <section aria-label="Create a business" className="rounded-2xl border border-border bg-surface p-6">
          <h2 className="mb-4 text-lg font-semibold">Create a new business</h2>
          <NewBusinessForm action={createBusinessAction} />
        </section>
      </Reveal>
    </div>
  );
}
