import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Field } from "@/features/auth/components/field";
import { FeedList } from "@/features/events/components/feed-list";
import { getCategories, listFeed } from "@/features/events/queries";
import { dateRangeToUtc } from "@/features/events/time";

export const metadata: Metadata = { title: "Explore · CampusPulse" };

// FR-15 / US-03 (ui-design §3): keyword + category + date range, combined. Same
// visibility rules as the feed (list_events runs as the user, D-060). Dates are whole
// days in the university's time zone (America/New_York for UNC Charlotte).
const TIME_ZONE = "America/New_York";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function ExplorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 100);
  const category = one(sp.category);
  const fromDate = one(sp.from);
  const toDate = one(sp.to);
  const categoryId = /^[1-9][0-9]*$/.test(category) ? Number(category) : null;
  const range = dateRangeToUtc(fromDate, toDate, TIME_ZONE);
  const filtered = Boolean(q || categoryId || fromDate || toDate);

  const categories = await getCategories();
  const filters = { q: q || null, categoryId, from: range?.from ?? null, to: range?.to ?? null };
  const result = range ? await listFeed(filters, null) : null;
  const emptyResult = Boolean(result && !result.error && result.items.length === 0);

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Explore</h1>
      <form method="get" action="/explore" role="search" className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="q" name="q" type="search" label="Search events" maxLength={100} defaultValue={q} placeholder="e.g. AI, resume, chess" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="category">Category</Label>
          <select id="category" name="category" defaultValue={categoryId ? String(categoryId) : ""} className={selectClass}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field id="from" name="from" type="date" label="From" defaultValue={fromDate} />
          <Field id="to" name="to" type="date" label="To" defaultValue={toDate}
            errors={range ? undefined : ["The end date must be on or after the start date."]} />
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit" className="h-11 px-6 text-base">Search</Button>
          {filtered && !emptyResult && (
            <Link href="/explore" className="inline-flex min-h-11 items-center rounded-lg px-4 font-medium hover:bg-muted">
              Clear filters
            </Link>
          )}
        </div>
      </form>

      {!result ? null : result.error ? (
        <div role="alert" className="rounded-xl border p-4">
          <p>Couldn&apos;t load events. Try again.</p>
        </div>
      ) : result.items.length === 0 ? (
        <div role="status" className="flex flex-col items-start gap-2 rounded-xl border p-4">
          <p>No events match.</p>
          {filtered && (
            <Link href="/explore" className="inline-flex min-h-11 items-center rounded-lg border px-4 font-medium hover:bg-muted">
              Clear filters
            </Link>
          )}
        </div>
      ) : (
        <FeedList key={JSON.stringify(filters)} initialItems={result.items} initialCursor={result.nextCursor} filters={filters} />
      )}
    </section>
  );
}
