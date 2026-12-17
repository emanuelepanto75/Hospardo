-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "cancel_doctor_email_at" TIMESTAMP(3),
ADD COLUMN     "cancel_doctor_seen_at" TIMESTAMP(3);
