import type { ReactNode } from "react";
import { Brand, Footer, Header } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import type { SiteConfig } from "@/lib/site-config";

/** The site's shared header. Every page renders it at the top; the kit's
 *  Header carries the phone drawer and mounts SiteEvents on every page. */
export function SiteHeader({ config, path }: { config: SiteConfig; path: string }) {
  const t = uiStringsFor(config.language);
  const links: ReactNode[] = [
    ...config.nav.map((item) => (
      <a key={item.href} href={item.href} aria-current={path === item.href ? "page" : undefined}>
        {item.label}
      </a>
    )),
    <a key="contact" href="/contact/">
      {t.contactLink}
    </a>,
  ];
  return (
    <Header
      menuLabel={t.menuLabel}
      brand={
        <Brand
          name={config.brandName}
          logo={config.brandLogo ? <img src={config.brandLogo} width={30} height={30} alt="" /> : null}
          href="/"
        />
      }
      links={links}
    />
  );
}

/** The site's shared footer: the config's groups, its note, nothing else. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  return (
    <Footer smallprint={config.footerNote}>
      <div className="pp-footgrid">
        {(config.footerGroups ?? []).map((group) => (
          <div key={group.title} className="pp-footgroup">
            <h3>{group.title}</h3>
            <ul>
              {group.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Footer>
  );
}
