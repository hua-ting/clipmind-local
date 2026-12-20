CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS clipmind;
CREATE TABLE IF NOT EXISTS clipmind.media (
 id text PRIMARY KEY CHECK (length(id)=64),
 title text NOT NULL, duration double precision NOT NULL, language text NOT NULL,
 fingerprint text NOT NULL, model text NOT NULL, segment_count integer NOT NULL,
 indexed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS clipmind.subtitle (
 media_id text REFERENCES clipmind.media ON DELETE CASCADE,
 seq integer NOT NULL, start_s double precision NOT NULL, end_s double precision NOT NULL,
 content text NOT NULL, PRIMARY KEY(media_id,seq)
);
CREATE TABLE IF NOT EXISTS clipmind.frame (
 media_id text REFERENCES clipmind.media ON DELETE CASCADE,
 at_s integer NOT NULL, PRIMARY KEY(media_id,at_s)
);
CREATE TABLE IF NOT EXISTS clipmind.segment (
 media_id text REFERENCES clipmind.media ON DELETE CASCADE,
 seq integer NOT NULL, start_s double precision NOT NULL, end_s double precision NOT NULL,
 content text NOT NULL, terms text[] NOT NULL, embedding vector(384) NOT NULL,
 PRIMARY KEY(media_id,seq)
);

-- Streams carries wake-ups only. The durable state and retry schedule live here.
CREATE TABLE IF NOT EXISTS clipmind.job (
 media_id text PRIMARY KEY CHECK(length(media_id)=64),
 state text NOT NULL DEFAULT 'WAIT' CHECK (state IN ('WAIT','RUN','DONE','DEAD')),
 attempt integer NOT NULL DEFAULT 0, lease uuid, expires timestamptz,
 updated timestamptz NOT NULL DEFAULT now(), available timestamptz NOT NULL DEFAULT now(),
 error text
);
CREATE TABLE IF NOT EXISTS clipmind.outbox (
 media_id text PRIMARY KEY REFERENCES clipmind.job ON DELETE CASCADE,
 due timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outbox_due ON clipmind.outbox(due);
CREATE TABLE IF NOT EXISTS clipmind.screen (
 media_id text REFERENCES clipmind.media ON DELETE CASCADE,
 at_s integer NOT NULL, content text NOT NULL, normalized text NOT NULL,
 PRIMARY KEY(media_id,at_s)
);
