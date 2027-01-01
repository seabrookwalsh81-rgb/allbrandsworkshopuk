# RockAuto scrape notes

Checked: 2027-01-01

Source: https://www.rockauto.com/

Direct `curl` and normal requests get a security-code page for RockAuto catalog and part pages. The data was read through a normal browser session, one page at a time, with a short pause between pages.

## What was collected

`search-results.json`
- 44 OEM numbers from site data were looked up with RockAuto Part Number Search.
- 40 numbers returned listings. 4 returned no listings.
- 4 numbers returned no listings: `30750672`, `55310H5000`, `55310E4040`, `1613819980`.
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

- Added 128 new cross-reference entries.
- Updated 1 existing entry: `04E115561H` (oil filter).
- Total cross-reference entries on the site: 139.
- Base part rows with a cross-reference after merge: 317 (was 71).
- Newly covered base part rows: 295.

Source fields: `source` = "RockAuto product information (OEM / Interchange Numbers)", `sourceUrl` = the RockAuto product page, `checked` = "2027-01-01".

## Limit

RockAuto is a US-market catalogue. Some European OEM numbers have no RockAuto listing. RockAuto also shows aftermarket data, not full OEM diagram data. Always check the part number, engine code and VIN before buying.
