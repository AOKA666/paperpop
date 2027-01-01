import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

/** The Paperpop download guide: it answers the "paperpop download"
 *  search in the content's own order — the flow, a worked example,
 *  timing rules, fixes — then hands the reader back to the tool on the
 *  homepage. Same family as /contact/: header, hero, sections, footer. */
export default function GuidePaperpopDownloadPage({ content, config }: NativeRouteProps) {
  const cta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  return (
    <>
      <SiteHeader config={config} currentPath="/guides/paperpop-download/" />
      <main id="main">
        <HeroTool title={content.h1} intro={inline(content.heroText)}>
          {cta ? (
            <a className="ss-primary" href={cta.href}>
              {cta.label}
            </a>
          ) : null}
        </HeroTool>
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
            {section.items ? (
              <Points
                items={section.items.map((item) => ({ title: item.title, text: item.body }))}
                ordered={section.id === "the-real-flow" || section.id === "worked-example-steps"}
              />
            ) : null}
          </Section>
        ))}
        {content.faq && content.faq.length > 0 ? (
          <Section id="faq" title="Frequently asked questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}
        <Closing
          id="try-the-tool"
          title="Open the tool and try the flow"
          line={
            <>
              Everything this guide describes happens on the homepage — no install, no account, nothing leaves your
              device. Wondering whether Paperpop is an app you install?{" "}
              <a href="/guides/paperpop-app/">Read the Paperpop app guide</a>. Questions about your exported GIF, or
              something here out of date?{" "}
              <a href="/contact/">Tell us on the contact page</a>.
            </>
          }
          action={
            cta ? (
              <a className="ss-primary" href={cta.href}>
                {cta.label}
              </a>
            ) : null
          }
        />
      </main>
      <SiteFooter config={config} />
    </>
  );
}
