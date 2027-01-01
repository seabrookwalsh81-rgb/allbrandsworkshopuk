# RockAuto scrape notes

Checked: 2027-01-01

Source: https://www.rockauto.com/

Direct `curl` and normal requests get a security-code page for RockAuto catalog and part pages. The data is read through a normal browser session, one page at a time, with a short pause between pages.

## Hourly update job

`.github/workflows/rockauto-hourly.yml` runs at minute 17 of every hour. It runs `scripts/rockauto/scrape.mjs`, then `scripts/build-rockauto-crossrefs.mjs`.

Each hourly run:
- Picks up to 6 new OEM numbers from the site part data that have no cross-reference yet and were not searched before.
- Searches each number with RockAuto Part Number Search.
- Reads up to 3 product info pages per search and saves the visible OEM / Interchange Numbers and Alternate Inventory Numbers.
- Appends to `search-results.json`, `moreinfo-results.json` and `moreinfo-queue.json`, and writes the last run result to `status.json`.
- Rebuilds `rockauto-crossrefs.json` and merges new aftermarket links into `data/oem-crossrefs.json`.
- Commits the data to `main`. Cloudflare redeploys the static site from `main`.

If RockAuto shows a security-code or CAPTCHA page, the run stops and saves only the pages read before the block. It does not try to bypass the check. A blocked run that read no new pages makes no commit.

The script checks the base OEM parts list first. When that list has no unsearched numbers left, it moves on to `data/oem-parts-extra/`.

Local test:

```
ROCK_DRY_RUN=1 node scripts/rockauto/scrape.mjs
```

Optional settings: `ROCK_SEARCH_LIMIT` (default 6), `ROCK_INFO_PER_SEARCH` (default 3), `ROCK_DELAY_MS` (default 1000).

## First manual scrape (2027-01-01)

`search-results.json`
- 44 OEM numbers from site data were looked up with RockAuto Part Number Search.
- 40 numbers returned listings. 4 returned no listings: `30750672`, `55310H5000`, `55310E4040`, `1613819980`.
- 517 listing rows were saved. Each row has brand, part number, note, price text and the More Info link.

`moreinfo-results.json`
- The first 5 unique listings for each search (190 product pages) were opened.
- Every page listed OEM / Interchange Numbers.
- 530 unique OEM numbers and 1,204 OEM-to-aftermarket links were recorded.
- Some RockAuto pages cut long OEM lists with "... Show All". Only the OEM numbers shown on the page were saved.

`rockauto-crossrefs.json`
- 129 OEM numbers match part rows already on the site (base or extra parts).
- These 129 numbers have 12 or fewer aftermarket listings each.

## Site merge

`scripts/build-rockauto-crossrefs.mjs` merges the RockAuto aftermarket links into `data/oem-crossrefs.json`.

First merge result:
- Added 128 new cross-reference entries.
- Updated 1 existing entry: `04E115561H` (oil filter).
- Total cross-reference entries on the site: 139.
- Base part rows with a cross-reference after merge: 317 (was 71).
- Newly covered base part rows: 295.

Source fields: `source` = "RockAuto product information (OEM / Interchange Numbers)", `sourceUrl` = the RockAuto product page, `checked` = date of the product page read.

## Limit

RockAuto is a US-market catalogue. Some European OEM numbers have no RockAuto listing. RockAuto also shows aftermarket data, not full OEM diagram data. Always check the part number, engine code and VIN before buying.
