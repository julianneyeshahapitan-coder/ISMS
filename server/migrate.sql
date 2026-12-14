-- ISMS database update: product choices (variants), cart, order details.
-- Safe to run more than once. Open phpMyAdmin > isms > Import, or run: npm run migrate
USE isms;

-- 1. Choices for a listing (for example "Notebook 1", "Notebook 2", ...), each with its own stock and optional photo.
CREATE TABLE IF NOT EXISTS product_variants (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id INT UNSIGNED NOT NULL,
  name       VARCHAR(60) NOT NULL,
  stock      INT UNSIGNED NOT NULL DEFAULT 1,
  photo_url  VARCHAR(255) NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_active  TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_variant_name (product_id, name),
  CONSTRAINT fk_variants_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- For databases that already have an older version of the table
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS photo_url VARCHAR(255) NULL AFTER stock;
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS is_active TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE product_variants MODIFY sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0;

-- 2. What the buyer ordered
ALTER TABLE orders ADD COLUMN IF NOT EXISTS variant_id  INT UNSIGNED NULL AFTER product_id;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS quantity    INT UNSIGNED NOT NULL DEFAULT 1 AFTER variant_id;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS fulfillment ENUM('meetup','delivery') NOT NULL DEFAULT 'meetup' AFTER payment_method;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS note        VARCHAR(255) NULL AFTER fulfillment;
ALTER TABLE orders ADD FOREIGN KEY IF NOT EXISTS fk_orders_variant (variant_id) REFERENCES product_variants(id);

-- 3. Shopping cart
CREATE TABLE IF NOT EXISTS cart_items (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NOT NULL,
  variant_id INT UNSIGNED NOT NULL,
  quantity   INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cart_user_variant (user_id, variant_id),
  CONSTRAINT fk_cart_user    FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Your existing notebooks listing gets its five designs (only if it has no choices yet)
INSERT INTO product_variants (product_id, name, stock, sort_order)
SELECT p.id, d.name, 5, d.sort_order
  FROM products p
  JOIN (SELECT 'Folk Bloom' AS name, 0 AS sort_order UNION ALL SELECT 'Mid-Century Balance', 1
        UNION ALL SELECT 'Botanical Notes', 2 UNION ALL SELECT 'Celestial Guide', 3
        UNION ALL SELECT 'Abstract Ochre', 4) d
 WHERE p.id = 1 AND p.title = 'notebooks'
   AND NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id);

-- 5. Any other listing gets one "Standard" choice with 1 in stock
INSERT INTO product_variants (product_id, name, stock, sort_order)
SELECT p.id, 'Standard', 1, 0
  FROM products p
 WHERE NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id);
