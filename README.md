# Dagawie Intelligence

Dagawie Intelligence is a geospatial platform for exploring African locations and environmental data. The satellite-analysis workflow compares measured spectral-index statistics from public Sentinel-2 or Landsat scenes.

## Available workflows

- Interactive map, location search, and GIS file import/export.
- A two-date satellite index comparison for a selected African area.
- Manually requested Open-Meteo weather observations and user-defined threshold checks.
- User authentication and persistence of satellite-analysis results in Supabase.
- PDF reports generated from satellite measurements and their scene provenance.

## Satellite comparison scope

The analysis service searches the Element 84 Earth Search and Microsoft Planetary Computer STAC catalogs, reads public surface-reflectance scenes, applies Sentinel-2 SCL or Landsat Collection 2 QA_PIXEL masks, and calculates NDVI, NDWI, NDMI, NBR, and NDBI statistics. Results include catalog-backed scene provenance and available platform, instrument, product/processing, tile or WRS path/row, orbit, solar-angle, projection, footprint, catalog-record timestamps, license, and input-band metadata. Missing catalog fields remain explicitly unavailable. Signed imagery asset URLs are not returned; reports link to the STAC item, collection, and license records where available.

The UI shows the scene records, acquisition dates, requested period, valid-pixel coverage, methods, scene metadata, and limitations. The PDF report includes the available scene metadata and source links.

Current constraints:

- The AOI must be a valid polygon in Africa or nearby islands and no larger than 50 km².
- The requested dates must be at least 120 days apart. For each date, the service chooses one low-cloud scene within 30 days; this is not a seasonal composite or continuous time series.
- Cloud-cover percentages come from scene catalog metadata and describe each whole scene, not just the AOI.
- The Edge Function runs the analysis synchronously and times out after 105 seconds; a large or slow request may need to be retried with a smaller area.
- Index differences are descriptive observations. They do not determine environmental cause, constitute a hazard warning, or replace ground validation.
- The results are not official UNCCD/LDN indicators or national reporting.
- A PDF export is available only for completed satellite comparisons; it is not generated from model-assisted search responses.

## Technology

- React, TypeScript, and Vite
- MapLibre GL
- Supabase Auth, Postgres, and Edge Functions
- FastAPI, Rasterio, NumPy, and STAC for raster analysis
- Cloud Run for hosting the raster service
- Open-Meteo for manually requested weather observations

## Local frontend development

Requirements: Node.js 20+, npm, and a Supabase project.

1. Install frontend dependencies with `npm install` (use the committed `package-lock.json` for reproducible installs).
2. Create a root `.env` file:

   ```env
   VITE_SUPABASE_URL=your-supabase-url
   VITE_SUPABASE_PUBLISHABLE_KEY=your-supabase-publishable-key
   ```

3. Start the frontend with `npm run dev`.

## Local satellite service and tests

Requirements: Python 3.12+.

1. Install the service dependencies:

   ```powershell
   cd services\satellite-api
   python -m pip install -r requirements.txt
   python -m pip install -r requirements-dev.txt
   ```

2. Set a local test key in the shell, then run:

   ```powershell
   $env:DAGAWIE_ANALYSIS_API_KEY = (& python -c "import secrets; print(secrets.token_urlsafe(32))")
   uvicorn main:app --reload --port 8080
   ```

3. Run focused service tests from the service directory:

   ```powershell
   python -m pytest
   ```

The `/healthz` endpoint checks service availability. Analysis requests are authenticated with the `x-dagawie-analysis-key` header and are sent through the Supabase Edge Function by the frontend.

## Hosted deployment

The production workflow requires a deployed Cloud Run service and a deployed Supabase Edge Function. No production deployment is performed by this repository's local development commands.

1. Link the Supabase CLI to the target project, apply migrations, and deploy the authenticated `analyze-satellite` Edge Function:

   ```text
   supabase db push
   supabase functions deploy analyze-satellite
   ```
2. Create an Artifact Registry Docker repository and build the service image:

   ```text
   gcloud artifacts repositories create dagawie --repository-format=docker --location=REGION
   gcloud builds submit --tag REGION-docker.pkg.dev/PROJECT_ID/dagawie/dagawie-satellite-api services/satellite-api
   ```

3. Create a high-entropy service key in Google Secret Manager. Grant the Cloud Run runtime identity access to that secret, then deploy the image with `DAGAWIE_ANALYSIS_API_KEY` mapped to the Secret Manager version:

   ```text
   gcloud run deploy dagawie-satellite-api --image REGION-docker.pkg.dev/PROJECT_ID/dagawie/dagawie-satellite-api --region REGION --allow-unauthenticated --memory 2Gi --timeout 120 --set-secrets DAGAWIE_ANALYSIS_API_KEY=dagawie-analysis-api-key:latest
   ```

   The endpoint must be reachable over HTTPS by Supabase. Cloud Run IAM authentication is not configured in this integration; access is gated by the high-entropy shared key checked by the service. Store and rotate that key using Secret Manager and Supabase secrets only.
4. Set the Supabase function secrets:

   ```text
   DAGAWIE_ANALYSIS_SERVICE_URL=https://YOUR-CLOUD-RUN-SERVICE-URL
   DAGAWIE_ANALYSIS_SERVICE_KEY=the-same-secret-value-configured-for-cloud-run
   ```

   Use `supabase secrets set` or the Supabase dashboard to configure these values. The key must match on both services and must never be added to the frontend `.env`.
5. Deploy the Edge Function and verify an authenticated request, an invalid request, and the health endpoint before using the workflow in a public demonstration.

The Edge Function authenticates the user, forwards requests using the server-side service key, and saves completed results under the authenticated user's Supabase account. Keep the Cloud Run service key private and rotate it if it is exposed.

## Other Supabase configuration

The Supabase functions use the project configuration in `supabase/config.toml`. Configure the standard Supabase function secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`) as required by the deployed functions. `LOVABLE_API_KEY` enables optional AI summaries. Never expose the service-role key in the browser or commit secrets.

## Scripts

- `npm run dev` — start Vite
- `npm run build` — create a production build
- `npm run preview` — preview a production build
- `npm run lint` — run ESLint
