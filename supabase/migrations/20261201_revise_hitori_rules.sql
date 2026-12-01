BEGIN;

UPDATE public.puzzle_catalog
SET status = 'test', published_at = NULL,
    summary = '숫자를 지워 남은 칸을 하나로 잇고, 각 행과 열에서 같은 숫자가 반복되지 않게 하세요'
WHERE season_id = '2026-2' AND puzzle_id = '261201_01';

DELETE FROM public.completion_submissions
WHERE season_id = '2026-2' AND puzzle_id = '261201_01';

DELETE FROM public.semester_completions
WHERE season_id = '2026-2' AND puzzle_id = '261201_01';

COMMIT;
