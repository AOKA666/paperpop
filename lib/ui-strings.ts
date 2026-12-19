// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // Chrome
  skipLink: "Skip to the tool",
  menuLabel: "Menu",
  contactLink: "Contact Paperpop",
  faqTitle: "Questions about the pencil test",

  // Pencil test bench
  benchLabel: "Pencil test bench",
  importLabel: "Import drawings",
  importHint: "PNG or JPEG, up to 48 frames. Your drawings never leave this browser tab.",
  chooseFiles: "Choose files",
  exampleLabel: "Try an example",
  exampleNone: "None",
  exampleBounce: "Bouncing ball (6 frames)",
  exampleBlink: "Blink (4 frames)",
  framesLabel: "Frames",
  frameThumb: "Frame {n}, hold {ms} ms",
  contactNote: "Frame 4 is the contact frame — hold it longer so the bounce reads heavy.",
  stageLabel: "Loop preview",
  touchUpLabel: "Touch-up tool",
  touchUpHint: "Pen adds graphite, eraser rubs back to paper, fill floods a region with paper.",
  pen: "Pen",
  eraser: "Eraser",
  fill: "Fill",
  brushLabel: "Brush size",
  brushSmaller: "Make the brush smaller",
  brushBigger: "Make the brush bigger",
  pxValue: "{v} px",
  holdLabel: "Hold on selected frame",
  holdShorter: "Hold the selected frame shorter",
  holdLonger: "Hold the selected frame longer",
  msValue: "{v} ms",
  pause: "Pause",
  play: "Play",
  pauseAria: "Pause the loop",
  playAria: "Play the loop",
  download: "Download GIF",
  downloadHint: "Load the example or import drawings first.",
  encodingFrame: "Encoding frame {i} of {n}…",
  addBlank: "Add blank frame",
  clearFrame: "Clear frame",
  framesSummary: "{n} frames, {s} s loop. No watermark on the file. Gradients and photos may lose colour in GIF.",
  imported: "{n} drawings imported — drag the frames to reorder them.",
  replacedExample: "Your drawings replace the example frames.",
  errorTooMany: "The bench holds 48 frames at most — that selection has {n}. Choose 48 or fewer files.",
  errorNoImages: "No PNG or JPEG drawings in that selection — choose image files.",
  errorDecodeSome: "{n} files did not open and were left out: {names}. Choose them again or pick others.",
  errorDecodeOne: "{name} did not open — choose it again or pick another file.",

  // The timing example's figure (drawn in code from the real example frames)
  figureOnionAlt: "Four ghosted frames of the bouncing-ball example, drawn one over another, ending on the long-held contact pose.",
  figureOnionCaption: "Neighbouring frames of the bouncing-ball example ghosted over each other — the check for a missing drawing before the loop is exported.",

  // Contact form
  contactMessageLabel: "Your message",
  contactMessageHint: "What happened, what you expected, and how many frames and holds you set.",
  contactEmailLabel: "Your email",
  contactEmailHint: "For the reply. Nothing else is stored with the message.",
  contactSend: "Send a message",
  contactSending: "Sending…",
  contactStored: "Thanks — your message is stored. A reply goes to this email within a few days.",
  contactErrEmail: "That email address doesn't look right — check it and send again.",
  contactErrRate: "Several messages arrived from here just now — try again in an hour.",
  contactErrTry: "The message didn't send — check your connection and try again.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
