-- Grade price and discount inputs accept 0.01 increments. Preserve existing
-- values while widening the integer columns to PostgreSQL float8.
ALTER TABLE "support"."ProductGrade"
  ALTER COLUMN "Price" TYPE DOUBLE PRECISION
    USING "Price"::DOUBLE PRECISION,
  ALTER COLUMN "discount" TYPE DOUBLE PRECISION
    USING "discount"::DOUBLE PRECISION;
