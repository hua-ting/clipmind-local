-- Keep the existing JSON representation, but enforce one helpful vote per user in storage.
CREATE FUNCTION community.unique_voters(voters jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT count(*) = count(DISTINCT voter)
    FROM jsonb_array_elements_text(voters) AS votes(voter)
$$;
ALTER TABLE community.note ADD CONSTRAINT unique_note_voters
    CHECK (community.unique_voters(payload->'helpfulBy'));
