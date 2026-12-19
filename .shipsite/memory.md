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
_(none yet)_

## Open issues
- 2026-12-19 · 可读文字最小字号按 14px 设计（render 测量会把 13px 正文判 design-tell）；render_draft 的 h1 必须携带主关键词 "paperpop"，逐字用批准标题。 — why: 首页首屏 render 实测三处阻断中的两处。 (from run_38cf5ad7-243-design)

## Lessons
- 2026-12-19 · check_design 的 components 检查做小写子串匹配且主要扫 prose：控件名必须以小写英文原词出现在 prose 里（"primary button"、"secondary button"、"text input"、"upload area"、"select"、"slider"），variant_defaults 里的条目不起作用。 — why: 三次改 variant_defaults 均无效，改 prose 后立即通过。 (from run_38cf5ad7-243-design)
