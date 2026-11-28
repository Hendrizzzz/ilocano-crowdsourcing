import type { Metadata } from "next";
import Link from "next/link";

import { StageScreen } from "@/components/night/stage-screen";
import { Card } from "@/components/ui/card";
import { translatorFor } from "@/lib/i18n/copy";

export async function generateMetadata(): Promise<Metadata> {
  const t = translatorFor("en");

  return {
    // The page title and the page's own `h1` are the same approved string, so they share one
    // catalog key rather than two that could drift apart.
    title: t("ready.title"),
    description: t("ready.meta.description"),
  };
}

export default async function ReadyPage() {
  const locale = "en" as const;
  const t = translatorFor(locale);

  return (
    <>
      <StageScreen screen="status" scene="hero" />
      <div className="sd-main sd-prose">
        <section className="flex flex-col gap-6 pt-20">
          <div>
            <h1 className="text-title">{t("ready.title")}</h1>
            <p className="text-lead text-ink-muted mt-3 max-w-2xl">{t("ready.lead")}</p>
          </div>

          <Card tone="raised" className="flex flex-col gap-4 p-6">
            <p className="label-meta text-link-soft">{t("ready.starting.label")}</p>
            <ul className="text-small text-ink flex flex-col gap-3">
              <li className="flex gap-3">
                <span aria-hidden="true" className="text-link-soft">
                  01
                </span>
                <span>{t("ready.starting.item1")}</span>
              </li>
              <li className="flex gap-3">
                <span aria-hidden="true" className="text-link-soft">
                  02
                </span>
                <span>{t("ready.starting.item2")}</span>
              </li>
              <li className="flex gap-3">
                <span aria-hidden="true" className="text-link-soft">
                  03
                </span>
                <span>{t("ready.starting.item3")}</span>
              </li>
            </ul>
          </Card>

          {/*
            An honest statement about what is NOT here yet. Allocation and the
            ten-sentence batch are Phase 4; saying so is part of the deliverable
            rather than an apology for it, because a participant who expects
            sentences and gets none will assume the platform is broken.
          */}
          {/*
            A way in, for the visitor who reached this route without going through the
            screening question.

            This page used to contain no link at all, which had a stated reason: a test
            asserted "no internal href whatsoever, so it cannot link to a route that does not
            exist". That test passed trivially - a page with zero links cannot contain a
            dangling one - and in doing so it guaranteed a dead end. Someone who typed
            `/ready` was told "nothing is required of you... closing this tab is a complete
            and legitimate way to finish" and was never told they had not started.

            So softening the copy was not sufficient on its own. The claim that they may
            finish presupposes a start, and the route has to offer one. `/start` is the
            screening question, it exists, and it is the correct destination for someone with
            no enrollment: the submit-time resume check inside it recognises a participant who
            *did* answer, so their stored identity and their original screening answer are
            restored rather than replaced.

            That last sentence was originally written as "recognised rather than asked again",
            which is FALSE and contradicts the D2 amendment this change carries: a participant
            who navigates directly to `/start` **does** see the screening question again. What
            the resume check guarantees is that their original answer survives and is not
            overwritten. A returning participant sees the question, answers it, and the stored
            answer is preserved - which is a weaker and quite different promise, and stating the
            stronger one here would have been the same mistake this route was repaired for.

            Placed here, immediately after the three items it qualifies, rather than further
            down. The alternative reads badly for the participant who just answered the
            question: they were told they could close the tab and finish, and only afterwards
            found a card telling them how to begin. The section is deliberately conditional,
            so for them it reads as a fallback they can ignore.

            The link test now asserts the exact set of internal hrefs against routes that
            exist, which serves that test's original stated purpose directly instead of
            achieving it as a side effect of having no links at all.
          */}
          <Card tone="raised" className="flex flex-col gap-4 p-6">
            <p className="label-meta text-link-soft">{t("ready.notStarted.label")}</p>
            <p className="text-small text-ink-muted">{t("ready.notStarted.body")}</p>
            <Link
              href="/start"
              className="border-line bg-accent text-on-accent border-accent-press hover:bg-accent-press rounded-pill text-label inline-flex w-fit items-center gap-2 border-2 px-5 py-3"
            >
              {t("ready.notStarted.cta")}
            </Link>
          </Card>

          <Card tone="inset" className="flex flex-col gap-3 p-6">
            <p className="label-meta text-ink-muted">{t("ready.next.label")}</p>
            <p className="text-small text-ink-muted">{t("ready.next.body1")}</p>
            <p className="text-small text-ink-muted">{t("ready.next.body2")}</p>
          </Card>

          {/*
            THE ONWARD PATH, added by the validation-experience change.

            This section previously said the next part of the study "is not switched on yet" and
            told the participant that closing the tab was a complete and legitimate way to finish.
            Both statements became FALSE the moment `requestBatchAction` existed, and the module
            header's claim that "Allocation is Phase 4, so there is nothing to link to yet" was
            already false. A confirmation page that describes a state the product is no longer in is
            worse than no page: it is a page that tells a participant who came here to work that
            there is nothing for them to do.

            The destination is `/validate` and NOT `/validate/<batchId>`, because a batch
            identifier does not exist until the server has chosen one. `/validate` asks for a batch
            and then navigates, so this link has a real target that exists in the repository, and the
            href test can assert against routes rather than against a wish.

            The link is placed after the "not started yet" card rather than replacing it, because the
            two address different visitors: `/start` is for a browser that has not answered the
            screening question, and this is for one that has. Both remain reachable, and the exact
            internal href set is asserted by `tests/unit/onboarding-routes.test.tsx`.
          */}
          <Card tone="raised" className="flex flex-col gap-4 p-6">
            <p className="label-meta text-link-soft">{t("ready.begin.label")}</p>
            <p className="text-small text-ink-muted">{t("ready.begin.body")}</p>
            <Link
              href="/validate"
              className="border-line bg-accent text-on-accent border-accent-press hover:bg-accent-press rounded-pill text-label inline-flex w-fit items-center gap-2 border-2 px-5 py-3"
            >
              {t("ready.begin.cta")}
            </Link>
          </Card>

          <Card tone="inset" className="flex flex-col gap-3 p-6">
            <p className="label-meta text-ink-muted">{t("ready.stop.label")}</p>
            <p className="text-small text-ink-muted">{t("ready.stop.body")}</p>
          </Card>
        </section>
      </div>
    </>
  );
}
