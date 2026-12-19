import { Faq, inline, Points, Section } from "@/components/Layout";
import { resolveHref } from "@/lib/content";
import type { PageContent } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

/** A legal page: the document on one reading column, sections in the
 *  content's order, its own links live, and nothing sold or
 *  re-explained. Privacy policy, terms of use and cookie policy. */
export default function LegalDoc({
  content,
  config,
  path,
}: {
  content: PageContent;
  config: SiteConfig;
  path: string;
}) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} currentPath={path} />
      <main id="main" className="ss-container pp-doc">
        <h1>{content.h1}</h1>
        <p className="pp-doc-lead">{inline(content.heroText)}</p>
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
            {section.items ? (
              <Points items={section.items.map((item) => ({ title: item.title, text: item.body }))} />
            ) : null}
          </Section>
        ))}
        {content.faq && content.faq.length > 0 ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={content.faq} />
          </Section>
        ) : null}
        {content.ctas.length > 0 ? (
          <p className="pp-doc-ctas">
            {content.ctas.map((cta) => (
              <a
                key={cta.href}
                className={cta.primary ? "ss-primary" : "ss-secondary"}
                href={resolveHref(cta.href, config.routes)}
              >
                {cta.label}
              </a>
            ))}
          </p>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
