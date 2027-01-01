# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-31 · Paperpop 是全免费工具：无付费卡挂载、无 /pricing 路由、无定价合约，billing 关闭（publicSalesAllowed: false）。涉及付费卡统计或套餐信任展示的转化检查条目不适用，需待站主决定收费并接入收款后再做。 — why: 避免以后重复尝试给一个未收费站点补付费转化埋点或套餐展示。 (from dijiang:turn_06527a8526264e09a7e4)

## Open issues
- 2026-12-27 · 生产 Worker paperpop 缺 DB 绑定导致 /api/_site/events 写不进 shipsite_events；wrangler.toml 已声明 [env.production] DB→paperpop-prod(64da52d1-1fde-4b78-9d63-056a7a225131)，绑定随业主批准的下次生产部署生效，部署后需核验 settings 里出现 DB 且有真实 page_view 落库。 — why: 2026-12-19 修复：preview/dev 已验证 204 且恰好落一行；生产 Worker settings 仅有 ASSETS/NEXT_PUBLIC_SITE_URL/SHIPSITE_ENVIRONMENT，prod 库已有表结构（181 条旧事件），非缺库非 schema 缺陷。 (from run_00d1983b-2e9)
- 2026-12-19 · 可读文字最小字号按 14px 设计（render 测量会把 13px 正文判 design-tell）；render_draft 的 h1 必须携带主关键词 "paperpop"，逐字用批准标题。 — why: 首页首屏 render 实测三处阻断中的两处。 (from run_38cf5ad7-243-design)

## Lessons
- 2026-12-19 · check_design 的 components 检查做小写子串匹配且主要扫 prose：控件名必须以小写英文原词出现在 prose 里（"primary button"、"secondary button"、"text input"、"upload area"、"select"、"slider"），variant_defaults 里的条目不起作用。 — why: 三次改 variant_defaults 均无效，改 prose 后立即通过。 (from run_38cf5ad7-243-design)
