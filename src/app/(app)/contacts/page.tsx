import Link from "next/link";
import { Reveal } from "@/components/motion/reveal";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { requireSession } from "@/server/auth/session";
import { listContacts } from "@/server/services/contacts.service";

// Authenticated, per-request data: render the whole route before responding.
export const instant = false;

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const ctx = await requireSession();
  const params = await searchParams;
  const result = await listContacts(ctx.organizationId, {
    query: params.q,
    page: Number(params.page ?? "1") || 1,
  });

  const pageHref = (page: number) => {
    const search = new URLSearchParams();
    if (result.query) search.set("q", result.query);
    if (page > 1) search.set("page", String(page));
    const qs = search.toString();
    return qs ? `/contacts?${qs}` : "/contacts";
  };

  return (
    <div className="space-y-6">
      <Reveal className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Contacts</h1>
          <p className="mt-1 text-sm text-muted">
            {result.total.toLocaleString()} {result.total === 1 ? "contact" : "contacts"}
            {result.query ? ` matching “${result.query}”` : ""}
          </p>
        </div>
        <Link href="/contacts/new" className={buttonClass("primary")}>
          New contact
        </Link>
      </Reveal>

      <Reveal delay={0.05}>
        <form role="search" className="flex gap-2">
          <Input
            type="search"
            name="q"
            defaultValue={result.query}
            placeholder="Search by name, email, or company"
            aria-label="Search contacts"
            className="max-w-md"
          />
          <button type="submit" className={buttonClass("secondary")}>
            Search
          </button>
        </form>
      </Reveal>

      <Reveal delay={0.1}>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          {result.rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted">
              {result.query ? "No contacts match your search." : "No contacts yet. Add your first one."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-border text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Company</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                    <th className="px-4 py-3 font-medium">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.rows.map((contact) => (
                    <tr key={contact.id} className="transition hover:bg-surface-2">
                      <td className="px-4 py-3">
                        <Link href={`/contacts/${contact.id}`} className="font-medium hover:text-accent-2">
                          {contact.firstName} {contact.lastName ?? ""}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-muted">{contact.email ?? "—"}</td>
                      <td className="px-4 py-3 text-muted">{contact.company ?? "—"}</td>
                      <td className="px-4 py-3 text-muted">{contact.source ?? "—"}</td>
                      <td className="px-4 py-3 text-muted tabular-nums">
                        {contact.createdAt.toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {result.pageCount > 1 ? (
          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between text-sm">
            {result.page > 1 ? (
              <Link href={pageHref(result.page - 1)} className={buttonClass("secondary", "h-9 text-xs")}>
                Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-muted">
              Page {result.page} of {result.pageCount}
            </span>
            {result.page < result.pageCount ? (
              <Link href={pageHref(result.page + 1)} className={buttonClass("secondary", "h-9 text-xs")}>
                Next
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </Reveal>
    </div>
  );
}
