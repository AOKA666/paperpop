// The selling funnel's watcher (platform-owned: the builder rewrites this file on every build, like
// lib/shipsite-events.ts and components/SiteEvents.tsx, so an edit here never ships). It reports
// paywall_shown when an element marked data-shipsite-paywall appears in the page, and cta_click when
// a control marked data-shipsite-cta is pressed — each carrying the product, moment and offer the
// marks name — and keeps a checkout reference (?sfr=, first-party) so a purchase can be linked to
// the visit that made it. A site without selling mounts no marks, so this watches and stays quiet.
type Props = Record<string, string | number | boolean>;
type Report = (name: string, props: Props) => void;
type Allowed = () => boolean;

/** Older names a site's own helper may still report, mapped onto the canonical ones. */
export const eventAliases: Record<string, string> = {
  click_cta: "cta_click",
  cta: "cta_click",
  buy_click: "cta_click",
  checkout_click: "cta_click",
  paywall: "paywall_shown",
  paywall_view: "paywall_shown",
  price_shown: "price_view",
  pricing_view: "price_view",
  upgrade_click: "cta_click",
};

const MARK_FIELDS = ["product", "moment", "offer", "variant", "where", "reason", "plan"] as const;

function markProps(el: Element): Props {
  const props: Props = {};
  for (const field of MARK_FIELDS) {
    const value =
      el.getAttribute(`data-shipsite-${field}`) ??
      (field === "product" ? el.getAttribute("data-product") : null);
    if (value) props[field] = value;
  }
  return props;
}

/** True when this element (or an ancestor) already reported the same moment once this page load. */
function alreadySeen(w: any, key: string): boolean {
  w.__shipsiteFunnelSeen ||= new Set<string>();
  if (w.__shipsiteFunnelSeen.has(key)) return true;
  w.__shipsiteFunnelSeen.add(key);
  return false;
}

function readRef(): string {
  try {
    const value = new URLSearchParams(window.location.search).get("sfr") || "";
    return /^[0-9a-f]{16}$/.test(value) ? value : "";
  } catch {
    return "";
  }
}

/**
 * Installs the funnel's click and appearance watchers. `report` receives paywall_shown and
 * cta_click; `allowed` gates every report on the site's measurement consent. Returns nothing and
 * never throws: a page without selling keeps working exactly as before.
 */
export function installShipsiteFunnel(report: Report, allowed: Allowed): void {
  if (typeof window === "undefined") return;
  const w = window as any;
  if (w.__shipsiteFunnelInstalled) return;
  w.__shipsiteFunnelInstalled = true;

  const funnel = {
    ref: "",
    refresh() {
      funnel.ref = readRef();
      scanPaywalls();
    },
  };
  funnel.ref = readRef();
  w.__shipsiteFunnel = funnel;

  // paywall_shown: a marked element entering the DOM is the paywall becoming visible to the visitor.
  function scanPaywalls(): void {
    if (!allowed()) return;
    document.querySelectorAll("[data-shipsite-paywall]").forEach((el) => {
      const key = ["paywall_shown", el.getAttribute("data-shipsite-moment") || "", el.getAttribute("data-shipsite-offer") || ""].join("|");
      if (!alreadySeen(w, key)) report("paywall_shown", markProps(el));
    });
  }
  const observer = new MutationObserver(() => scanPaywalls());
  try {
    observer.observe(document.documentElement, { subtree: true, childList: true });
  } catch {
    /* a page without a document element keeps its clicks */
  }
  scanPaywalls();

  // cta_click: the press itself, before navigation can discard the page.
  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const control = target?.closest?.("[data-shipsite-cta]");
    if (!control || !allowed()) return;
    const props = markProps(control);
    // The pressed control's destination, so the click can be told from a shown paywall.
    const href = control instanceof HTMLAnchorElement ? control.getAttribute("href") : null;
    if (href) props.href = href;
    report("cta_click", props);
  }, true);
}
