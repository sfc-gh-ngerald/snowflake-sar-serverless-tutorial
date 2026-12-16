-- =============================================================
-- Sales Pulse tutorial: clean up
-- CLI path: run from the sales-pulse folder first:   snow app teardown --force
-- Workspaces path: drop the app you deployed (use the name from your app.yml):
-- =============================================================

DROP APPLICATION SERVICE IF EXISTS SAR_TUTORIAL_DB.SALES.SALES_PULSE_WS;

-- Then remove the dataset.
DROP DATABASE IF EXISTS SAR_TUTORIAL_DB;
