# SEO planning and keyword management

Open **Content Plan → SEO** or **Keywords** in the sidebar. SEO opens with **ALL** projects the user can access. Select a project to limit the article list or open its SEO settings. Starting a new article from **ALL** prompts for a project the user can edit.

## Articles and approvals

The SEO plan tracks article ideas and website publications. Select an article title to open its details. Users with editing access can choose **Edit** and return to the details with **Save article** or **Cancel**. The article form and list omit production deadlines. Existing deadlines remain available in the Marketing Calendar.

An editor starts an article at **Idea** (Keyword Research) or **Content brief**, selects a primary keyword and any secondary keywords, and saves the brief and outline. Managers can also choose **Publish** to record an article already live using its actual publication date in WIB and its published URL. Managers assign the writer and can assign an SEO reviewer when editing an existing article. The assigned writer or article owner can advance early editorial stages. Managers or the assigned reviewer can request revision, and managers can approve. Revision returns to SEO Review after changes.

Managers set a WIB publish time when moving Approved to Scheduled. Recording Published requires an actual WIB publish time at or before the current time and an HTTP(S) publication URL. Idea and Content brief saves ignore actual publication details. Monitoring and Content Update follow publication. Content Update can return to Writing while the existing website publication remains in history. Indexing is manually recorded and initially displays Unverified.

Managers edit the project’s topic clusters and checklist in **SEO settings**. The supplied OTOMEDIA clusters and the 16 checklist items appear in a project before it saves custom settings. Checklist IDs remain stable when labels change. The score divides checked applicable items by configured applicable items. Schema markup is included only when the article marks it applicable. Removing an item from the configuration removes it from the denominator.

## Keywords and observations

Managers add or edit keywords, group terms, assign specialists, and link keywords to related articles. The Keywords list links directly to the articles using each keyword and indicates whether the keyword is primary or secondary. Choose an article’s primary keyword in its editor. Archiving hides records while preserving attribution.

A possible cannibalization signal appears when a keyword maps to multiple articles or has multiple observed ranking URLs on the latest matching day for either source. These are signals for review. A content gap appears when a keyword lacks a mapped article or has an explicit gap note.

Keyword volume, difficulty and rankings are optional user observations. Empty cells represent missing data. Existing location, tags, CPC, and preferred target URLs remain available in CSV.

| Source | Position field | Traffic fields |
| --- | --- | --- |
| Manual rank | Positive integer rank | Leave impressions and clicks blank |
| Google Search Console | Average position, including decimals | Optional observed impressions and clicks, with CTR calculated as clicks divided by impressions |

Choose a device for the keyword and each observation. Manually recorded observations inherit the keyword’s saved location scope, if any. Its previous value comes from the latest earlier day with the same source, location, device, and ranking URL. A positive change means a smaller position number. With zero or unknown impressions, CTR displays as unavailable. Older observations remain visible under Ranking history, including observations from other search scopes.

## CSV

Download the template from **Keywords** in the chosen project. CSV accepts UTF-8, a header row, and 1–500 new keywords, up to 750 KB. The `term` column is required. `locale` defaults to `id-ID`. The default status is `tracked`, with `paused` available. Separate tags with semicolons. Dates use `YYYY-MM-DD` in WIB. Leave optional values empty when unknown.

An optional observation can accompany each keyword. Set `source` to `manual` or `gsc` and supply `observed_on`. Use `position` for manual rank and `average_position`, `impressions`, or `clicks` for Search Console. CSV observations take location and device from the keyword row. Record additional observations in the keyword’s ranking form. CSV export preserves the current keyword filters and includes the latest observation for the selected ranking source. The import rejects a duplicate keyword and locale or invalid row atomically.

## Local verification

- Run `node --test supabase/tests/seo_model.test.mjs` for CSV, checklist and ranking calculations.
- Apply the migration on the local Supabase stack, then run `supabase/tests/seo_workflow.sql` through an owner PostgreSQL connection. Its data is rolled back.
- Run `npm run typecheck` followed by `npm run build`.
- With the local CLI publishable and secret keys set in `OTOMEDIA_TEST_PUBLISHABLE_KEY` and `OTOMEDIA_TEST_SERVICE_KEY`, run `node supabase/tests/seo_http_smoke.mjs` to verify authenticated writes, a reload, CSV import and export. The smoke test uses a disposable local workspace.
