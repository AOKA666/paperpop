import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

/** The Paperpop app guide: it answers the "paperpop app" search — is
 *  there an app to install? — in the content's own order, then hands
 *  the reader back to the tool on the homepage. Same family as the
 *  download guide: header, hero, sections, footer. */
export default function GuidePaperpopAppPage({ content, config }: NativeRouteProps) {
  const cta = content.ctas.find((c) => c.primary) ?? content.ctas[0];
  return (
    <>
      <SiteHeader config={config} currentPath="/guides/paperpop-app/" />
      <main id="main">
        <HeroTool title={content.h1}>
          {cta ? (
            <a className="ss-primary" href={cta.href}>
              {cta.label}
            </a>
          ) : null}
        </HeroTool>
        <Section id="the-app-in-short" title="The short answer">
          {inline(content.heroText)}
        </Section>
        {content.sections.map((section) =>
          section.id === "start-now" ? null : (
            <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
              {section.items ? (
                <Points
                  items={section.items.map((item) => ({ title: item.title, text: item.body }))}
                  ordered={section.id === "step-by-step"}
                />
              ) : null}
            </Section>
          )
        )}
        {content.faq && content.faq.length > 0 ? (
          <Section id="faq" title="Frequently asked questions">
            <Faq items={content.faq} />
          </Section>
        ) : null}
        {content.sections
          .filter((section) => section.id === "start-now")
          .map((section) => (
            <Closing
              key={section.id}
              id="start-now"
              title={section.title}
              line={
                <>
                  {inline(section.body)} For what the exported GIF contains, read{" "}
                  <a href="/guides/paperpop-download/">the Paperpop download guide</a>; questions or something out of
                  date? <a href="/contact/">Tell us on the contact page</a>.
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
          ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
