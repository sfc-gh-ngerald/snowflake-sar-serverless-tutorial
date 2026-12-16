-- =============================================================
-- Sales Pulse tutorial: synthetic dataset
-- Creates SAR_TUTORIAL_DB.SALES.SALES_ORDERS with 5,000 random orders.
-- Run as the same role you will deploy the app with.
-- =============================================================

CREATE DATABASE IF NOT EXISTS SAR_TUTORIAL_DB;
CREATE SCHEMA IF NOT EXISTS SAR_TUTORIAL_DB.SALES;
USE SCHEMA SAR_TUTORIAL_DB.SALES;

CREATE OR REPLACE TABLE SALES_ORDERS AS
SELECT
    SEQ4() + 1                                                          AS ORDER_ID,
    DATEADD(day, -UNIFORM(0, 364, RANDOM()), CURRENT_DATE())            AS ORDER_DATE,
    ARRAY_CONSTRUCT('North','South','East','West')[UNIFORM(0,3,RANDOM())]::STRING           AS REGION,
    ARRAY_CONSTRUCT('Laptop','Monitor','Keyboard','Mouse','Headset')[UNIFORM(0,4,RANDOM())]::STRING AS PRODUCT,
    UNIFORM(1, 10, RANDOM())                                            AS QUANTITY,
    ROUND(UNIFORM(20, 1500, RANDOM()) + UNIFORM(0, 99, RANDOM()) / 100, 2) AS UNIT_PRICE,
    QUANTITY * UNIT_PRICE                                               AS AMOUNT
FROM TABLE(GENERATOR(ROWCOUNT => 5000));

-- Sanity check: this is the same query the app runs.
SELECT REGION, COUNT(*) AS ORDERS, ROUND(SUM(AMOUNT), 0) AS REVENUE
FROM SALES_ORDERS
GROUP BY REGION
ORDER BY REVENUE DESC;
