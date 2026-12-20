DROP POLICY IF EXISTS "Public can view specific shared report by share_id"
ON public.shared_reports;

CREATE POLICY "Users can view own shared reports"
ON public.shared_reports
FOR SELECT
TO authenticated
USING (auth.uid() = created_by);

CREATE OR REPLACE FUNCTION public.get_shared_report(p_share_id text)
RETURNS TABLE (
  id uuid,
  share_id text,
  report_type text,
  title text,
  location_name text,
  event_type text,
  report_data jsonb,
  created_at timestamptz,
  view_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    report.id,
    report.share_id,
    report.report_type,
    report.title,
    report.location_name,
    report.event_type,
    report.report_data,
    report.created_at,
    report.view_count
  FROM public.shared_reports AS report
  WHERE report.share_id = p_share_id
    AND report.is_active = true
    AND (report.expires_at IS NULL OR report.expires_at > now())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_shared_report(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_report(text) TO anon, authenticated;
