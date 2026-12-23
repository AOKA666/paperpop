import { Closing, Faq, HeroTool, inline, Points, Section } from "@/components/Layout";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import PencilTestBench from "./PencilTestBench";

/** The bouncing-ball example's own frames, ghosted over each other — the
 *  onion-skin check the timing section describes, drawn from the real
 *  frames the tool loads. */
function OnionFigure({ alt, caption }: { alt: string; caption: string }) {
  return (
    <figure className="pp-figure">
      <svg viewBox="0 0 560 220" role="img" aria-label={alt}>
        <rect x="1" y="1" width="558" height="218" rx="10" fill="#fffdf8" stroke="var(--line)" />
        <line x1="28" y1="180" x2="532" y2="180" stroke="var(--line)" strokeWidth="2" />
        <g fill="none" stroke="var(--text)" strokeWidth="2.5" strokeLinecap="round">
          <g opacity="0.22">
            <circle cx="88" cy="56" r="25" />
            <path d="M63 56 q25 13 50 0" opacity="0.6" />
            <path d="M76 46 l4 4 M84 44 l2 5" strokeWidth="1.1" opacity="0.5" />
          </g>
          <g opacity="0.38">
            <circle cx="198" cy="94" r="27" />
            <path d="M171 94 q27 14 54 0" opacity="0.6" />
            <path d="M186 84 l4 4 M194 81 l3 6" strokeWidth="1.1" opacity="0.5" />
          </g>
          <g opacity="0.58">
            <circle cx="312" cy="132" r="28" />
            <path d="M284 132 q28 15 56 0" opacity="0.6" />
            <path d="M300 122 l4 4 M308 118 l3 6" strokeWidth="1.1" opacity="0.5" />
          </g>
        </g>
        <g fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round">
          <ellipse cx="428" cy="152" rx="31" ry="26" />
          <path d="M397 152 q31 15 62 0" />
          <path d="M412 121 l16 13 16 -13" opacity="0.7" />
          <path d="M400 140 l6 5 M446 138 l-5 6" strokeWidth="1.3" opacity="0.55" />
        </g>
        <g fontSize="13" fill="var(--text-muted)" fontFamily="var(--font-text)">
          <text x="82" y="26">1</text>
          <text x="192" y="26">2</text>
          <text x="306" y="26">3</text>
          <text x="422" y="26">4 — contact</text>
        </g>
      </svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/** Paperpop's home: the bench fills the first screen, the questions a
 *  drawing visitor asks follow in the content's order, and the page ends
 *  back at the tool. */
export default function HomePage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const closing = content.sections[content.sections.length - 1];
  const body = content.sections.slice(0, -1);
  const cta = content.ctas.find((c) => c.primary) ?? content.ctas[0];

  const render = (s: (typeof content.sections)[number]) => (
    <Section key={s.id} id={s.id} title={s.title} lead={inline(s.body)} className="pp-narrow">
      {s.steps ? (
        <>
          <Points items={s.steps.map((step) => ({ title: step.title, text: step.body }))} ordered />
          {s.id === "timing-example" ? <OnionFigure alt={t.figureOnionAlt} caption={t.figureOnionCaption} /> : null}
        </>
      ) : s.items ? (
        <Points items={s.items.map((item) => ({ title: item.title, text: item.body }))} />
      ) : null}
      {s.id === "export-limits" ? (
        <figure className="pp-figure">
          {/* The page's one planned image: overlapping pencil frames, the
              onion-skin read the exported GIF preserves. */}
          <img
            src="/images/pencil-frames.png"
            alt="Several pencil frame outlines overlapping like onion-skin layers"
            width={420}
            height={420}
            loading="lazy"
          />
          <figcaption>
            Neighbouring frames ghosted over each other, the way a pencil test lets you check for a missing drawing.
          </figcaption>
        </figure>
      ) : null}
    </Section>
  );

  return (
    <>
      <SiteHeader config={config} currentPath="/" />
      <main id="main">
        <HeroTool title={content.h1} intro={inline(content.heroText)}>
          <PencilTestBench t={t} />
        </HeroTool>
        <p className="pp-updated">
          Last updated:{" "}
          {new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(new Date())}
        </p>
        {body.map(render)}
        {content.faq && content.faq.length > 0 ? (
          <Section id="faq" title={t.faqTitle}>
            <Faq items={content.faq} />
          </Section>
        ) : null}
        <Closing
          id={closing.id}
          title={closing.title}
          line={inline(closing.body)}
          action={
            cta ? (
              <a className="ss-primary" href="#tool">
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
