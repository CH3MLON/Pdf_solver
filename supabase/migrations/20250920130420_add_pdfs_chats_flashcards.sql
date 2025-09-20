BEGIN;

-- PDFs table to store uploaded files metadata and storage reference
CREATE TABLE IF NOT EXISTS public.pdfs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL,
  filename text NOT NULL,
  size_bytes bigint NOT NULL,
  storage_path text NOT NULL,
  pages int NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Chat sessions per PDF (optional grouping)
CREATE TABLE IF NOT EXISTS public.chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL,
  pdf_id uuid NOT NULL REFERENCES public.pdfs(id) ON DELETE CASCADE,
  title text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Chat messages
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant','system')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Flashcards generated for a PDF (and optionally session)
CREATE TABLE IF NOT EXISTS public.flashcards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pdf_id uuid NOT NULL REFERENCES public.pdfs(id) ON DELETE CASCADE,
  session_id uuid NULL REFERENCES public.chat_sessions(id) ON DELETE SET NULL,
  front text NOT NULL,
  back text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_chat_sessions_pdf ON public.chat_sessions(pdf_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON public.chat_messages(session_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_pdf ON public.flashcards(pdf_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_session ON public.flashcards(session_id);

COMMIT;