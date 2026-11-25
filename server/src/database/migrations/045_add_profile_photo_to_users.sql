-- Migration 045: Add profile_photo_url column to users table
-- Stores the relative path to the uploaded avatar file (e.g. /uploads/avatars/42.jpg)
-- NULL means no photo uploaded; the frontend falls back to initials.

ALTER TABLE users
  ADD COLUMN profile_photo_url VARCHAR(512) NULL DEFAULT NULL
  AFTER name;
