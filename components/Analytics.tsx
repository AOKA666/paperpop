"use client";

import { useEffect } from "react";
import siteConfig from "@/lib/site-config.json";

type Tags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src: string; domain: string };
};

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
    clarity: ((...args: unknown[]) => void) & { q?: IArguments[] };
  }
}

export default function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = (siteConfig as { analyticsTags?: Tags }).analyticsTags;
    if (!tags) return;

    function load(src: string, prepare: (script: HTMLScriptElement) => void) {
      const script = document.createElement("script");
      script.src = src;
      if (Array.from(document.scripts).some(existing => existing.src === script.src)) return;
      script.async = true;
      prepare(script);
      document.head.appendChild(script);
    }

    const { ga4, gtm, clarity, cloudflare, plausible } = tags;
    if (ga4) {
      load(`https://www.googletagmanager.com/gtag/js?id=${ga4}`, () => {
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag("js", new Date());
        window.gtag("config", ga4);
      });
    }
    if (gtm) {
      load(`https://www.googletagmanager.com/gtm.js?id=${gtm}`, () => {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      });
    }
    if (clarity) {
      load(`https://www.clarity.ms/tag/${clarity}`, () => {
        window.clarity = window.clarity || function () {
          (window.clarity.q = window.clarity.q || []).push(arguments);
        };
      });
    }
    if (cloudflare) {
      load("https://static.cloudflareinsights.com/beacon.min.js", script => {
        script.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflare }));
      });
    }
    if (plausible?.src && plausible.domain) {
      load(plausible.src, script => script.setAttribute("data-domain", plausible.domain));
    }
  }, []);
  return null;
}
