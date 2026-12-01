ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sale_price numeric(12, 2);

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS unit_sale_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS unit_cost_price numeric(12, 2);
