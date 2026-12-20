CREATE TABLE community.revision (section text PRIMARY KEY, generation bigint NOT NULL DEFAULT 0);
CREATE TABLE community.course (
    id text PRIMARY KEY, title text NOT NULL, category text NOT NULL, content jsonb NOT NULL
);
CREATE TABLE community.account (
    id text PRIMARY KEY CHECK (id ~ '^[a-z0-9_]{3,24}$'), ordinal int NOT NULL,
    payload jsonb NOT NULL CHECK (payload->>'username' = id AND payload ?& ARRAY['salt','hash'])
);
CREATE TABLE community.recommendation (
    id text PRIMARY KEY, ordinal int NOT NULL, payload jsonb NOT NULL,
    title text GENERATED ALWAYS AS (payload->>'title') STORED NOT NULL,
    url text GENERATED ALWAYS AS (payload->>'url') STORED NOT NULL,
    contributor text GENERATED ALWAYS AS (payload->>'contributor') STORED REFERENCES community.account(id),
    category text GENERATED ALWAYS AS (payload->>'category') STORED,
    withdrawn boolean GENERATED ALWAYS AS (coalesce((payload->>'withdrawn')::boolean,false)) STORED
);
CREATE INDEX recommendation_catalog ON community.recommendation(category,title) WHERE NOT withdrawn;
CREATE VIEW community.catalog AS
    SELECT id,title,category,NULL::text AS url FROM community.course
    UNION ALL SELECT 'external-'||id,title,category,url FROM community.recommendation WHERE NOT withdrawn;
CREATE TABLE community.note (
    id text PRIMARY KEY, ordinal int NOT NULL, payload jsonb NOT NULL,
    owner_id text GENERATED ALWAYS AS (nullif(payload->>'owner','')) STORED REFERENCES community.account(id),
    course_id text GENERATED ALWAYS AS (payload->>'course') STORED NOT NULL,
    withdrawn boolean GENERATED ALWAYS AS (coalesce((payload->>'withdrawn')::boolean,false)) STORED
);
CREATE INDEX note_by_course ON community.note(course_id,ordinal) WHERE NOT withdrawn;
CREATE INDEX note_by_owner ON community.note(owner_id);
CREATE TABLE community.route (
    id text PRIMARY KEY, ordinal int NOT NULL, payload jsonb NOT NULL,
    owner_id text GENERATED ALWAYS AS (payload->>'owner') STORED NOT NULL REFERENCES community.account(id),
    title text GENERATED ALWAYS AS (payload->>'title') STORED NOT NULL,
    listed boolean GENERATED ALWAYS AS ((payload->>'listed')::boolean) STORED
);
CREATE INDEX route_by_owner ON community.route(owner_id);
CREATE INDEX route_plaza ON community.route(title) WHERE listed;
CREATE TABLE community.route_step (
    parent text REFERENCES community.route(id) ON DELETE CASCADE, item text, ordinal int NOT NULL,
    payload jsonb NOT NULL, kind text GENERATED ALWAYS AS (payload->>'kind') STORED NOT NULL,
    target text GENERATED ALWAYS AS (payload->>'id') STORED NOT NULL, PRIMARY KEY(parent,item)
);
CREATE TABLE community.route_favorite (
    parent text REFERENCES community.account(id), item text REFERENCES community.route(id),
    ordinal int NOT NULL, payload jsonb NOT NULL, PRIMARY KEY(parent,item)
);
CREATE INDEX favorite_count ON community.route_favorite(item);
CREATE TABLE community.progress (
    parent text REFERENCES community.account(id), item text, ordinal int NOT NULL, payload jsonb NOT NULL,
    kind text GENERATED ALWAYS AS (split_part(item,'/',1)) STORED,
    target text GENERATED ALWAYS AS (substr(item,strpos(item,'/')+1)) STORED,
    PRIMARY KEY(parent,item)
);
CREATE INDEX progress_by_type ON community.progress(parent,kind,target);
CREATE TABLE community.pack (
    id text PRIMARY KEY, ordinal int NOT NULL, payload jsonb NOT NULL,
    owner_id text GENERATED ALWAYS AS (payload->>'owner') STORED NOT NULL REFERENCES community.account(id),
    course_id text GENERATED ALWAYS AS (payload->>'course') STORED NOT NULL,
    published boolean GENERATED ALWAYS AS (coalesce((payload->>'published')::boolean,false)
      AND NOT coalesce((payload->>'blocked')::boolean,false)) STORED
);
CREATE INDEX pack_author ON community.pack(owner_id);
CREATE INDEX pack_catalog ON community.pack(course_id) WHERE published;
CREATE TABLE community.pack_version (
    parent text REFERENCES community.pack(id) ON DELETE CASCADE, item text, ordinal int NOT NULL,
    payload jsonb NOT NULL, title text GENERATED ALWAYS AS (payload->>'title') STORED NOT NULL,
    PRIMARY KEY(parent,item), UNIQUE(parent,ordinal)
);
CREATE TABLE community.learner (
    id text PRIMARY KEY REFERENCES community.account(id), ordinal int NOT NULL, payload jsonb NOT NULL
);
CREATE TABLE community.activity (
    parent text REFERENCES community.learner(id) ON DELETE CASCADE, item text, ordinal int NOT NULL,
    payload jsonb NOT NULL, kind text GENERATED ALWAYS AS (split_part(item,'/',1)) STORED,
    PRIMARY KEY(parent,item)
);
CREATE INDEX learner_activity ON community.activity(parent,kind);
