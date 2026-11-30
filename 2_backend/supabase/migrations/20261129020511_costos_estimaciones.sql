CREATE TABLE public.cost_settings (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    filament_price_per_kg numeric(13, 6) NOT NULL CHECK (filament_price_per_kg >= 0),
    electricity_price_per_kwh numeric(13, 6) NOT NULL CHECK (electricity_price_per_kwh >= 0),
    wear_cost_per_hour numeric(13, 6) NOT NULL CHECK (wear_cost_per_hour >= 0),
    labor_cost_per_hour numeric(13, 6) NOT NULL CHECK (labor_cost_per_hour >= 0),
    effective_from timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by uuid NOT NULL REFERENCES public.profiles(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.cost_estimates (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id bigint NOT NULL REFERENCES public.products(id),
    cost_setting_id bigint REFERENCES public.cost_settings(id),
    weight_grams numeric(13, 6) NOT NULL CHECK (weight_grams >= 0),
    print_duration_minutes integer NOT NULL CHECK (print_duration_minutes >= 0),
    power_watts numeric(13, 6) NOT NULL CHECK (power_watts >= 0),
    labor_hours numeric(13, 6) NOT NULL CHECK (labor_hours >= 0),
    filament_price_per_kg numeric(13, 6) NOT NULL CHECK (filament_price_per_kg >= 0),
    electricity_price_per_kwh numeric(13, 6) NOT NULL CHECK (electricity_price_per_kwh >= 0),
    wear_cost_per_hour numeric(13, 6) NOT NULL CHECK (wear_cost_per_hour >= 0),
    labor_cost_per_hour numeric(13, 6) NOT NULL CHECK (labor_cost_per_hour >= 0),
    extra_cost numeric(13, 6) NOT NULL CHECK (extra_cost >= 0),
    material_cost numeric(12, 2) NOT NULL CHECK (material_cost >= 0),
    electricity_cost numeric(12, 2) NOT NULL CHECK (electricity_cost >= 0),
    wear_cost numeric(12, 2) NOT NULL CHECK (wear_cost >= 0),
    labor_cost numeric(12, 2) NOT NULL CHECK (labor_cost >= 0),
    extras_cost numeric(12, 2) NOT NULL CHECK (extras_cost >= 0),
    total_cost numeric(12, 2) NOT NULL CHECK (
        total_cost = material_cost + electricity_cost + wear_cost + labor_cost + extras_cost
    ),
    suggested_prices jsonb NOT NULL CHECK (jsonb_typeof(suggested_prices) = 'array'),
    is_current boolean NOT NULL DEFAULT false,
    created_by uuid NOT NULL REFERENCES public.profiles(id),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (id, product_id)
);

CREATE INDEX cost_settings_effective_idx ON public.cost_settings (effective_from DESC, id DESC);
CREATE INDEX cost_settings_created_by_idx ON public.cost_settings (created_by);
CREATE INDEX cost_estimates_history_idx ON public.cost_estimates (product_id, created_at DESC, id DESC);
CREATE INDEX cost_estimates_cost_setting_idx ON public.cost_estimates (cost_setting_id);
CREATE INDEX cost_estimates_created_by_idx ON public.cost_estimates (created_by);
CREATE UNIQUE INDEX cost_estimates_current_unique ON public.cost_estimates (product_id) WHERE is_current;

ALTER TABLE public.sale_items
    ADD COLUMN cost_estimate_id bigint,
    ADD CONSTRAINT sale_items_cost_estimate_fk FOREIGN KEY (cost_estimate_id, product_id)
        REFERENCES public.cost_estimates(id, product_id),
    DROP CONSTRAINT sale_items_cost_source_check,
    ADD CONSTRAINT sale_items_cost_source_check CHECK (
        (cost_source = 'MANUAL' AND cost_estimate_id IS NULL)
        OR (cost_source = 'ESTIMACION' AND cost_estimate_id IS NOT NULL)
    );
CREATE INDEX sale_items_cost_estimate_idx ON public.sale_items (cost_estimate_id);

ALTER TABLE public.cost_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cost_estimates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.cost_settings, public.cost_estimates FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.cost_settings_id_seq, public.cost_estimates_id_seq FROM PUBLIC, anon, authenticated;
