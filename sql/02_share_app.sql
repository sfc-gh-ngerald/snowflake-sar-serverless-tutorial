-- =============================================================
-- Sales Pulse tutorial: share the app with another role (optional)
-- Replace ANALYST with the role your users have.
-- =============================================================

GRANT USAGE ON DATABASE SAR_TUTORIAL_DB TO ROLE ANALYST;
GRANT USAGE ON SCHEMA SAR_TUTORIAL_DB.SALES TO ROLE ANALYST;
GRANT USAGE ON APPLICATION SERVICE SAR_TUTORIAL_DB.SALES.SALES_PULSE TO ROLE ANALYST;
