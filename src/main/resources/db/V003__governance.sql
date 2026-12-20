CREATE TABLE community.governance (
    id text PRIMARY KEY, ordinal int NOT NULL, payload jsonb NOT NULL
);
CREATE OR REPLACE VIEW community.catalog AS
    SELECT id,title,category,NULL::text AS url FROM community.course
    UNION ALL SELECT 'external-'||id,title,category,url FROM community.recommendation r
    WHERE NOT withdrawn AND NOT EXISTS (
      SELECT 1 FROM community.governance g WHERE g.id='source' AND g.payload ? r.id
    );
