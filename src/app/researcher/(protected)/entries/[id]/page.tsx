import { notFound } from "next/navigation";

import { SignOutButton } from "@/app/researcher/sign-out-button";
import { EntryReviewView } from "@/app/researcher/(protected)/entries/[id]/entry-review";
import { loadEntryReview } from "@/lib/admin/dashboard";
import { requireResearcherAccess } from "@/lib/admin/require-access";
import { createSupabaseRepositories } from "@/lib/repositories/supabase";

/**
 * Per-entry inspection for researchers.
 *
 * Check authorization before data access as well as in the layout: pages and layouts can render
 * in parallel. Only an authorized request may test whether an entry exists with `notFound()`.
 */
export default async function EntryReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireResearcherAccess();
  const { id } = await params;
  const { datasetEntries, validators, validations } = createSupabaseRepositories();
  const review = await loadEntryReview({ entries: datasetEntries, validations, validators }, id);

  if (review === null) notFound();

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-title">Entry review</h1>
        <SignOutButton />
      </div>

      <EntryReviewView review={review} />
    </main>
  );
}
