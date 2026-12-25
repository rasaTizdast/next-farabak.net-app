-- Product amount-limit inputs accept 0.01 increments. Preserve existing values
-- while widening the two nullable integer columns to PostgreSQL float8.
ALTER TABLE "support"."Product"
  ALTER COLUMN "Minimum_Amount" TYPE DOUBLE PRECISION
    USING "Minimum_Amount"::DOUBLE PRECISION,
  ALTER COLUMN "Maximum_Amount" TYPE DOUBLE PRECISION
    USING "Maximum_Amount"::DOUBLE PRECISION;
