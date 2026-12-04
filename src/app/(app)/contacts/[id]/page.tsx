import Link from "next/link";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { DeleteContactButton } from "@/features/contacts/delete-contact-button";
import { ContactForm } from "@/features/contacts/contact-form";
import { deleteContactAction, updateContactAction } from "@/features/contacts/actions";
import { ActivityForm } from "@/features/activities/activity-form";
import { Timeline } from "@/features/activities/timeline";
import { logActivityAction } from "@/features/tasks/actions";
import { sendMessageAction } from "@/features/messages/actions";
import { ComposeForm } from "@/features/messages/compose-form";
import { MessageList } from "@/features/messages/message-list";
import { listMessages } from "@/server/services/messaging.service";
import { requireSession } from "@/server/auth/session";
import { listActivities } from "@/server/services/activities.service";
import { getContact } from "@/server/services/contacts.service";

export const instant = false;

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireSession();
  const contact = await getContact(ctx.organizationId, id);
  if (!contact) notFound();
  const activities = await listActivities(ctx.organizationId, { kind: "contact", id: contact.id });
  const messageHistory = await listMessages(ctx.organizationId, contact.id);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Reveal>
        <Link href="/contacts" className="text-sm text-muted hover:text-foreground">
          ← Back to contacts
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          {contact.firstName} {contact.lastName ?? ""}
        </h1>
        <p className="mt-1 text-sm text-muted">Added {contact.createdAt.toLocaleDateString()}</p>
      </Reveal>

      <Reveal delay={0.05}>
        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <ContactForm
            action={updateContactAction.bind(null, contact.id)}
            defaults={contact}
            submitLabel="Save changes"
          />
        </div>
      </Reveal>

      <Reveal delay={0.08}>
        <section aria-label="Activity" className="space-y-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <h2 className="text-lg font-semibold">Activity</h2>
          <ActivityForm action={logActivityAction.bind(null, { kind: "contact", id: contact.id })} />
          <Timeline items={activities} />
        </section>
      </Reveal>

      <Reveal delay={0.09}>
        <section aria-label="Messages" className="space-y-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <div>
            <h2 className="text-lg font-semibold">Messages</h2>
            <p className="mt-1 text-xs text-muted">
              Messages are delivered through the configured provider. Local builds record them without sending.
            </p>
          </div>
          <ComposeForm
            action={sendMessageAction.bind(null, contact.id)}
            hasPhone={Boolean(contact.phone)}
            hasEmail={Boolean(contact.email)}
          />
          <MessageList items={messageHistory} />
        </section>
      </Reveal>

      <Reveal delay={0.1}>
        <div className="flex items-center justify-between rounded-2xl border border-border bg-surface p-6">
          <div>
            <p className="font-medium">Delete contact</p>
            <p className="text-sm text-muted">Removes this contact from your lists. The record is kept for audit.</p>
          </div>
          <DeleteContactButton action={deleteContactAction.bind(null, contact.id)} />
        </div>
      </Reveal>
    </div>
  );
}
