-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "location_id" INTEGER;

-- AlterTable
ALTER TABLE "booking_requests" ADD COLUMN     "location_id" INTEGER;

-- AlterTable
ALTER TABLE "schedule_exceptions" ADD COLUMN     "location_id" INTEGER;

-- AlterTable
ALTER TABLE "working_hours" ADD COLUMN     "location_id" INTEGER;

-- CreateTable
CREATE TABLE "locations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "color" TEXT NOT NULL DEFAULT '#0e7490',
    "is_main" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "doctor_locations" (
    "doctor_id" INTEGER NOT NULL,
    "location_id" INTEGER NOT NULL,

    CONSTRAINT "doctor_locations_pkey" PRIMARY KEY ("doctor_id","location_id")
);

-- AddForeignKey
ALTER TABLE "doctor_locations" ADD CONSTRAINT "doctor_locations_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "doctor_locations" ADD CONSTRAINT "doctor_locations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "working_hours" ADD CONSTRAINT "working_hours_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_exceptions" ADD CONSTRAINT "schedule_exceptions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Sede principale: tutti i medici, le fasce orarie e gli appuntamenti esistenti vi vengono collegati.
-- Nome e indirizzo si completano dalla pagina Studi (se l'indirizzo è vuoto si usa CLINIC_ADDRESS).
INSERT INTO "locations" ("name", "address", "is_main") VALUES ('Sede principale', '', true);
INSERT INTO "doctor_locations" ("doctor_id", "location_id") SELECT "id", (SELECT "id" FROM "locations" WHERE "is_main" LIMIT 1) FROM "doctors";
UPDATE "appointments" SET "location_id" = (SELECT "id" FROM "locations" WHERE "is_main" LIMIT 1);
