-- Republish Hitori after the user approved the revised rules.
BEGIN;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.puzzle_catalog
    WHERE season_id = '2026-2' AND puzzle_id = '261201_01'
      AND summary = '숫자를 지워 남은 칸을 하나로 잇고, 각 행과 열에서 같은 숫자가 반복되지 않게 하세요'
  ) THEN
    RAISE EXCEPTION 'Revised Hitori catalog entry is missing';
  END IF;

  UPDATE public.puzzle_catalog
  SET status = 'published', published_at = now()
  WHERE season_id = '2026-2' AND puzzle_id = '261201_01'
    AND (status <> 'published' OR published_at IS NULL OR published_at > now());
END $$;
COMMIT;
