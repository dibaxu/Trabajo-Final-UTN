CREATE TABLE public.expense_categories (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL UNIQUE CHECK (btrim(name) <> '' AND char_length(name) <= 60),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.expenses (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id bigint NOT NULL REFERENCES public.expense_categories(id),
    incurred_on date NOT NULL CHECK (incurred_on BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
    amount numeric(12, 2) NOT NULL CHECK (amount > 0),
    description text CHECK (char_length(description) <= 200),
    status text NOT NULL DEFAULT 'ACTIVO' CHECK (status IN ('ACTIVO', 'ANULADO')),
    created_by uuid NOT NULL REFERENCES public.profiles(id),
    voided_by uuid REFERENCES public.profiles(id),
    voided_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT expenses_void_state CHECK (
        (status = 'ACTIVO' AND voided_by IS NULL AND voided_at IS NULL)
        OR (status = 'ANULADO' AND voided_by IS NOT NULL AND voided_at IS NOT NULL)
    )
);

CREATE INDEX expenses_category_history_idx ON public.expenses (category_id, incurred_on DESC, id DESC);
CREATE INDEX expenses_history_idx ON public.expenses (incurred_on DESC, id DESC);
CREATE INDEX expenses_created_by_idx ON public.expenses (created_by);
CREATE INDEX expenses_voided_by_idx ON public.expenses (voided_by);

INSERT INTO public.expense_categories (name)
VALUES ('Insumos'), ('Servicios'), ('Transporte'), ('Feria'), ('Otros');

ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.expense_categories, public.expenses FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.expense_categories_id_seq, public.expenses_id_seq FROM PUBLIC, anon, authenticated;
