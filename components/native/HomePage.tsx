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
      <svg viewBox="0 0 640 272" role="img" aria-label={alt}>
        <defs>
          <clipPath id="pp-ball-1">
            <circle cx="96" cy="86" r="28" />
          </clipPath>
          <clipPath id="pp-ball-2">
            <ellipse cx="212" cy="100" rx="25" ry="31" transform="rotate(-24 212 100)" />
          </clipPath>
          <clipPath id="pp-ball-3">
            <ellipse cx="338" cy="136" rx="23" ry="34" transform="rotate(-20 338 136)" />
          </clipPath>
          <clipPath id="pp-ball-4">
            <ellipse cx="484" cy="204" rx="44" ry="22" />
          </clipPath>
        </defs>

        {/* Warm animation sheet */}
        <rect x="1" y="1" width="638" height="270" rx="12" fill="#fffdf8" stroke="var(--line)" />
        <rect x="12" y="12" width="616" height="248" rx="6" fill="none" stroke="rgba(120,118,108,0.18)" />

        {/* Classic ACME 3-hole peg bar */}
        <g fill="#f1efe7" stroke="rgba(53,81,74,0.34)" strokeWidth="1.2">
          <circle cx="320" cy="24" r="5" />
          <rect x="242" y="20" width="24" height="8" rx="4" />
          <rect x="374" y="20" width="24" height="8" rx="4" />
        </g>

        {/* Ground plane & subtle cross-hatching */}
        <line x1="36" y1="226" x2="604" y2="226" stroke="var(--text)" strokeWidth="2.4" strokeLinecap="round" />
        <g stroke="rgba(38,49,44,0.15)" strokeWidth="1.2" strokeLinecap="round">
          <path d="M52 227 l-7 10 M76 227 l-7 10 M100 227 l-7 10 M124 227 l-7 10 M148 227 l-7 10 M172 227 l-7 10 M196 227 l-7 10 M220 227 l-7 10 M244 227 l-7 10 M268 227 l-7 10 M292 227 l-7 10 M316 227 l-7 10 M340 227 l-7 10 M364 227 l-7 10 M388 227 l-7 10 M412 227 l-7 10 M436 227 l-7 10 M460 227 l-7 10 M484 227 l-7 10 M508 227 l-7 10 M532 227 l-7 10 M556 227 l-7 10 M580 227 l-7 10" />
        </g>

        {/* Non-photo blue parabolic motion arc passing cleanly through every pose */}
        <path
          d="M 96 86 Q 290 86 484 204"
          fill="none"
          stroke="rgba(74,118,164,0.48)"
          strokeWidth="2.1"
          strokeDasharray="6 6"
        />
        <g fill="#fffdf8" stroke="rgba(74,118,164,0.65)" strokeWidth="1.6">
          <circle cx="96" cy="86" r="3.5" />
          <circle cx="212" cy="100" r="3.5" />
          <circle cx="338" cy="136" r="3.5" />
        </g>

        {/* Ground shadows */}
        <ellipse cx="96" cy="228" rx="14" ry="3.2" fill="rgba(38,49,44,0.1)" />
        <ellipse cx="212" cy="228" rx="18" ry="3.5" fill="rgba(38,49,44,0.16)" />
        <ellipse cx="338" cy="228" rx="26" ry="4" fill="rgba(38,49,44,0.26)" />
        <ellipse cx="484" cy="228" rx="48" ry="5" fill="rgba(38,49,44,0.34)" />

        {/* Frame 1: ghosted pale slate-blue */}
        <g opacity="0.32">
          <circle cx="96" cy="86" r="28" fill="#faf8f2" />
          <g clipPath="url(#pp-ball-1)">
            <path d="M62 80 Q96 94 130 80 L130 96 Q96 110 62 96 Z" fill="rgba(74,118,164,0.34)" />
            <path d="M62 80 Q96 94 130 80 M62 96 Q96 110 130 96" fill="none" stroke="#4a76a4" strokeWidth="1.8" />
          </g>
          <circle cx="96" cy="86" r="28" fill="none" stroke="#4a76a4" strokeWidth="2.4" />
        </g>

        {/* Frame 2: ghosted soft graphite, starting to stretch */}
        <g opacity="0.5">
          <g transform="rotate(-24 212 100)">
            <ellipse cx="212" cy="100" rx="25" ry="31" fill="#faf8f2" />
          </g>
          <g clipPath="url(#pp-ball-2)">
            <path d="M180 94 Q212 108 244 92 L244 108 Q212 124 180 110 Z" fill="rgba(53,81,74,0.22)" />
            <path d="M180 94 Q212 108 244 92 M180 110 Q212 124 244 108" fill="none" stroke="var(--text)" strokeWidth="1.8" />
          </g>
          <ellipse cx="212" cy="100" rx="25" ry="31" transform="rotate(-24 212 100)" fill="none" stroke="var(--text)" strokeWidth="2.4" />
          <path d="M188 70 l-12 -10 M200 65 l-10 -14" stroke="var(--text)" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Frame 3: darker graphite, fast stretched fall */}
        <g opacity="0.76">
          <g transform="rotate(-20 338 136)">
            <ellipse cx="338" cy="136" rx="23" ry="34" fill="#faf8f2" />
          </g>
          <g clipPath="url(#pp-ball-3)">
            <path d="M306 128 Q338 144 370 126 L370 144 Q338 160 306 144 Z" fill="rgba(53,81,74,0.24)" />
            <path d="M306 128 Q338 144 370 126 M306 144 Q338 160 370 144" fill="none" stroke="var(--text)" strokeWidth="1.9" />
          </g>
          <ellipse cx="338" cy="136" rx="23" ry="34" transform="rotate(-20 338 136)" fill="none" stroke="var(--text)" strokeWidth="2.5" />
          <path d="M312 102 l-14 -14 M325 96 l-10 -18 M338 98 l-7 -12" stroke="var(--text)" strokeWidth="1.7" strokeLinecap="round" />
        </g>

        {/* Frame 4: contact squash in solid vermilion red pencil */}
        <g>
          <ellipse cx="484" cy="204" rx="44" ry="22" fill="#fff7f5" />
          <g clipPath="url(#pp-ball-4)">
            <path d="M436 198 Q484 214 532 198 L532 214 Q484 230 436 214 Z" fill="rgba(201,52,42,0.2)" />
            <path d="M436 198 Q484 214 532 198 M436 214 Q484 230 532 214" fill="none" stroke="var(--accent)" strokeWidth="2.2" />
            <ellipse cx="468" cy="193" rx="10" ry="4.5" transform="rotate(-18 468 193)" fill="#fffdf8" opacity="0.9" />
          </g>
          <ellipse cx="484" cy="204" rx="44" ry="22" fill="none" stroke="var(--accent)" strokeWidth="3.2" />
          {/* Impact bursts & dust puffs */}
          <g stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round">
            <path d="M430 212 l-14 -4 M434 196 l-11 -7 M538 212 l14 -4 M534 196 l11 -7" />
            <path d="M484 156 v18 M478 168 l6 6 6 -6" fill="none" />
          </g>
          <g stroke="rgba(38,49,44,0.45)" strokeWidth="1.6" fill="none" strokeLinecap="round">
            <path d="M428 224 q-6 -10 -14 -4" />
            <path d="M540 224 q6 -10 14 -4" />
          </g>
        </g>

        {/* Frame labels (minimum legible size, original wording preserved) */}
        <g fontSize="16" fontWeight="600" fill="var(--text-muted)" fontFamily="var(--font-display)">
          <text x="96" y="46" textAnchor="middle">1</text>
          <text x="212" y="54" textAnchor="middle">2</text>
          <text x="338" y="74" textAnchor="middle">3</text>
          <text x="484" y="142" textAnchor="middle" fill="var(--accent)">4 — contact</text>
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
        <p className="pp-updated">
          Searched for a &ldquo;Paperpop download&rdquo;? There is nothing to install —{" "}
          <a href="/guides/paperpop-download/">read what you actually get and how the GIF export works</a>.
        </p>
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
