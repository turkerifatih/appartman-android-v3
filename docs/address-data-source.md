# APPartman address catalog source

APPartman 3.3.1 uses the public dataset from:

- Repository: https://github.com/onurusluca/turkey-geo-api
- Pinned source commit: `e44ca84316a8b3d6ff3d9b898b806b1c3d853449`
- Dataset label in the source README: October 2026
- Repository software license: MIT (retain the original copyright/license notice when redistributing the software).

The source publishes JSONL files under `data/jsonl/province-{plate-code}/`:
- `districts.jsonl`
- `neighborhoods.jsonl`
- `streets.jsonl`

## Import behavior

The Supabase `address-catalog` Edge Function reads only the province file needed for the selected address level. It imports/upserts the requested records when the user selects:
1. Province -> districts
2. District -> neighborhoods
3. Neighborhood -> streets

Street files are filtered by the selected source neighborhood ID; the full nationwide road dataset is not downloaded to the mobile device. The function requires an authenticated Supabase session and uses its server-side service key for catalog writes.

## Compatibility

The existing `address_districts` and `address_neighborhoods` tables remain the application-facing ID layer because `register_building_v2` and the `buildings` foreign keys reference those IDs. UAVT source IDs are stored in their existing `source_id` columns. The parallel `address_*_uavt` tables retain canonical source IDs for streets and cross-checking.

The old catalog rows are not deleted. The new source is pinned to a commit so a future source update can be reviewed and deliberately adopted.

## Important limitation

The repository describes its data as aligned with NVI address inquiry and TÜİK/HGM sources, but the dataset is not a live official NVI API. Verify address changes against the official NVI address inquiry before treating a record as legally authoritative. The source dataset and its software license are separate matters; confirm any upstream data redistribution conditions before commercial distribution.
