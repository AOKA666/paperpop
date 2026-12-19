import { HeroTool, inline, Points, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import ContactForm from "@/components/site/ContactForm";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";

/** Contact: the form sits where the eye lands, the message fields say
 *  what to include, and the sections below explain what this site can
 *  and cannot help with. */
export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SiteHeader config={config} currentPath="/contact/" />
      <main id="main">
        <HeroTool title={content.h1} intro={inline(content.heroText)}>
          <ContactForm t={t} />
        </HeroTool>
        {content.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={inline(section.body)}>
            {section.items ? (
              <Points
                items={section.items.map((item) => ({ title: item.title, text: item.body }))}
              />
            ) : null}
          </Section>
        ))}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
