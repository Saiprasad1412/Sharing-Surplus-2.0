ALTER TABLE "User" ADD COLUMN "approxLat" DOUBLE PRECISION, ADD COLUMN "approxLng" DOUBLE PRECISION, ADD COLUMN "serviceRadiusKm" INTEGER NOT NULL DEFAULT 20;
ALTER TABLE "User" ADD CONSTRAINT "user_radius_check" CHECK ("serviceRadiusKm" BETWEEN 1 AND 100);
ALTER TABLE "Donation" ADD COLUMN "approxLat" DOUBLE PRECISION, ADD COLUMN "approxLng" DOUBLE PRECISION;
ALTER TABLE "User" ADD CONSTRAINT "user_coordinate_pair" CHECK (("approxLat" IS NULL AND "approxLng" IS NULL) OR ("approxLat" BETWEEN -90 AND 90 AND "approxLng" BETWEEN -180 AND 180 AND "approxLat" IS NOT NULL AND "approxLng" IS NOT NULL));
ALTER TABLE "Donation" ADD CONSTRAINT "donation_coordinate_pair" CHECK (("approxLat" IS NULL AND "approxLng" IS NULL) OR ("approxLat" BETWEEN -90 AND 90 AND "approxLng" BETWEEN -180 AND 180 AND "approxLat" IS NOT NULL AND "approxLng" IS NOT NULL));
