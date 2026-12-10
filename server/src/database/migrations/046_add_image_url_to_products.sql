-- Migration 046: Add image_url column to products table
ALTER TABLE products
  ADD COLUMN image_url VARCHAR(500) NULL DEFAULT NULL
  AFTER description;
