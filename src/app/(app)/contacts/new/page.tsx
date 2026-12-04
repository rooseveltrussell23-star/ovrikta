import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { ContactForm } from "@/features/contacts/contact-form";
import { createContactAction } from "@/features/contacts/actions";
import { requireSession } from "@/server/auth/session";

export const instant = false;

export default async function NewContactPage() {
  await requireSession();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Reveal>
        <Link href="/contacts" className="text-sm text-muted hover:text-foreground">
          ← Back to contacts
        </Link>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">New contact</h1>
      </Reveal>
      <Reveal delay={0.05}>
        <div className="rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <ContactForm action={createContactAction} submitLabel="Create contact" />
        </div>
      </Reveal>
    </div>
  );
}
