-- ───────── セットリスト一覧 ─────────
-- p_archived: false=アクティブのみ、true=アーカイブ済みのみ、NULL=全件
CREATE OR REPLACE FUNCTION public.list_setlists(p_archived boolean DEFAULT false)
RETURNS TABLE (
  id uuid,
  name text,
  memo text,
  planned_date date,
  archived_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  item_count integer,
  sung_count integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    sl.id,
    sl.name,
    sl.memo,
    sl.planned_date,
    sl.archived_at,
    sl.created_at,
    sl.updated_at,
    coalesce(st.item_count, 0)::integer AS item_count,
    coalesce(st.sung_count, 0)::integer AS sung_count
  FROM public.setlists sl
  LEFT JOIN LATERAL (
    SELECT
      count(*) AS item_count,
      count(*) FILTER (WHERE si.sung) AS sung_count
    FROM public.setlist_items si
    WHERE si.setlist_id = sl.id
  ) st ON true
  WHERE sl.user_id = auth.uid()
    AND (
      p_archived IS NULL
      OR (p_archived = false AND sl.archived_at IS NULL)
      OR (p_archived = true AND sl.archived_at IS NOT NULL)
    )
  ORDER BY
    CASE WHEN p_archived IS TRUE THEN sl.archived_at END DESC NULLS LAST,
    CASE WHEN p_archived IS NOT TRUE THEN sl.planned_date END DESC NULLS LAST,
    sl.updated_at DESC,
    sl.created_at DESC;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.list_setlists(boolean) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.list_setlists(boolean) TO authenticated;
--> statement-breakpoint

-- ───────── セットリスト内の曲一覧（曲順・直近の歌いやすさ・タグ付き） ─────────
-- artwork_url は曲の詳細画面だけに出すルールのため含めない。
CREATE OR REPLACE FUNCTION public.get_setlist_items(p_setlist_id uuid)
RETURNS TABLE (
  item_id uuid,
  "position" integer,
  sung boolean,
  song_id uuid,
  title text,
  artist text,
  song_key smallint,
  memo text,
  last_sung_at date,
  sung_count integer,
  last_ease smallint,
  tags jsonb
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    si.id AS item_id,
    si.position,
    si.sung,
    s.id AS song_id,
    s.title,
    s.artist,
    s.song_key,
    s.memo,
    s.last_sung_at,
    s.sung_count,
    le.ease AS last_ease,
    coalesce(
      (SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) ORDER BY t.name)
       FROM public.song_tags st JOIN public.tags t ON t.id = st.tag_id
       WHERE st.song_id = s.id),
      '[]'::jsonb
    ) AS tags
  FROM public.setlist_items si
  JOIN public.songs s ON s.id = si.song_id
  LEFT JOIN LATERAL (
    SELECT l.ease
    FROM public.sing_logs l
    WHERE l.song_id = s.id AND l.ease IS NOT NULL
    ORDER BY l.sung_at DESC, l.id DESC
    LIMIT 1
  ) le ON true
  WHERE si.setlist_id = p_setlist_id
    AND si.user_id = auth.uid()
  ORDER BY si.position ASC, si.created_at ASC, si.id ASC;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.get_setlist_items(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.get_setlist_items(uuid) TO authenticated;
--> statement-breakpoint

-- ───────── セットリスト作成（初期曲リスト付き） ─────────
CREATE OR REPLACE FUNCTION public.create_setlist(
  p_name text,
  p_memo text DEFAULT NULL,
  p_planned_date date DEFAULT NULL,
  p_song_ids uuid[] DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_memo text := nullif(left(btrim(coalesce(p_memo, '')), 500), '');
  v_id uuid;
  v_song_id uuid;
  v_pos integer := 0;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF v_name = '' THEN
    RAISE EXCEPTION 'name is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.setlists (user_id, name, memo, planned_date)
  VALUES (v_user, v_name, v_memo, p_planned_date)
  RETURNING id INTO v_id;

  FOR v_song_id IN
    SELECT song_id
    FROM (
      SELECT DISTINCT ON (song_id) song_id, ord
      FROM unnest(coalesce(p_song_ids, '{}')) WITH ORDINALITY AS t(song_id, ord)
      WHERE song_id IS NOT NULL
      ORDER BY song_id, ord
    ) dedup
    ORDER BY ord
  LOOP
    INSERT INTO public.setlist_items (setlist_id, song_id, user_id, position)
    VALUES (v_id, v_song_id, v_user, v_pos);
    v_pos := v_pos + 1;
  END LOOP;

  RETURN v_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.create_setlist(text, text, date, uuid[]) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.create_setlist(text, text, date, uuid[]) TO authenticated;
--> statement-breakpoint

-- ───────── セットリストへ曲をまとめて追加（末尾に追加・重複は無視） ─────────
CREATE OR REPLACE FUNCTION public.add_setlist_items(
  p_setlist_id uuid,
  p_song_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_pos integer;
  v_song_id uuid;
  v_added integer := 0;
  v_inserted uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.setlists WHERE id = p_setlist_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'setlist not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT coalesce(max(position), -1) + 1 INTO v_pos
  FROM public.setlist_items
  WHERE setlist_id = p_setlist_id AND user_id = v_user;

  FOR v_song_id IN
    SELECT song_id
    FROM (
      SELECT DISTINCT ON (song_id) song_id, ord
      FROM unnest(coalesce(p_song_ids, '{}')) WITH ORDINALITY AS t(song_id, ord)
      WHERE song_id IS NOT NULL
      ORDER BY song_id, ord
    ) dedup
    ORDER BY ord
  LOOP
    v_inserted := NULL;
    INSERT INTO public.setlist_items (setlist_id, song_id, user_id, position)
    VALUES (p_setlist_id, v_song_id, v_user, v_pos)
    ON CONFLICT (setlist_id, song_id) DO NOTHING
    RETURNING id INTO v_inserted;
    IF v_inserted IS NOT NULL THEN
      v_pos := v_pos + 1;
      v_added := v_added + 1;
    END IF;
  END LOOP;

  IF v_added > 0 THEN
    UPDATE public.setlists SET updated_at = now() WHERE id = p_setlist_id AND user_id = v_user;
  END IF;

  RETURN v_added;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.add_setlist_items(uuid, uuid[]) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.add_setlist_items(uuid, uuid[]) TO authenticated;
--> statement-breakpoint

-- ───────── セットリスト内の曲順を並べ替え ─────────
CREATE OR REPLACE FUNCTION public.reorder_setlist_items(
  p_setlist_id uuid,
  p_item_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_len integer := coalesce(array_length(p_item_ids, 1), 0);
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.setlists WHERE id = p_setlist_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'setlist not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.setlist_items si
  SET position = o.ord - 1
  FROM unnest(coalesce(p_item_ids, '{}')) WITH ORDINALITY AS o(id, ord)
  WHERE si.setlist_id = p_setlist_id AND si.id = o.id AND si.user_id = v_user;

  -- 渡されなかった行があれば後ろに並べて 0..N-1 に詰め直す
  UPDATE public.setlist_items si
  SET position = ranked.new_pos
  FROM (
    SELECT
      id,
      (row_number() OVER (
        ORDER BY
          CASE WHEN id = ANY (coalesce(p_item_ids, '{}')) THEN 0 ELSE 1 END,
          position,
          created_at,
          id
      ) - 1)::integer AS new_pos
    FROM public.setlist_items
    WHERE setlist_id = p_setlist_id AND user_id = v_user
  ) ranked
  WHERE si.id = ranked.id AND si.user_id = v_user AND (v_len > 0 OR si.position <> ranked.new_pos);

  UPDATE public.setlists SET updated_at = now() WHERE id = p_setlist_id AND user_id = v_user;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reorder_setlist_items(uuid, uuid[]) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.reorder_setlist_items(uuid, uuid[]) TO authenticated;
--> statement-breakpoint

-- ───────── セットリストから曲を1件外す（残りの順番を詰め直す） ─────────
CREATE OR REPLACE FUNCTION public.remove_setlist_item(
  p_setlist_id uuid,
  p_item_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.setlist_items
  WHERE id = p_item_id AND setlist_id = p_setlist_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'setlist item not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.setlist_items si
  SET position = ranked.new_pos
  FROM (
    SELECT id, (row_number() OVER (ORDER BY position, created_at, id) - 1)::integer AS new_pos
    FROM public.setlist_items
    WHERE setlist_id = p_setlist_id AND user_id = v_user
  ) ranked
  WHERE si.id = ranked.id AND si.user_id = v_user;

  UPDATE public.setlists SET updated_at = now() WHERE id = p_setlist_id AND user_id = v_user;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.remove_setlist_item(uuid, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.remove_setlist_item(uuid, uuid) TO authenticated;
--> statement-breakpoint

-- ───────── 歌い済みチェックの切り替え ─────────
CREATE OR REPLACE FUNCTION public.set_setlist_item_sung(
  p_setlist_id uuid,
  p_item_id uuid,
  p_sung boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.setlist_items
  SET sung = coalesce(p_sung, false)
  WHERE id = p_item_id AND setlist_id = p_setlist_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'setlist item not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.setlists SET updated_at = now() WHERE id = p_setlist_id AND user_id = v_user;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_setlist_item_sung(uuid, uuid, boolean) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_setlist_item_sung(uuid, uuid, boolean) TO authenticated;
--> statement-breakpoint

-- ───────── セットリストから「今日歌った！」を記録し、歌い済みチェックも自動で付ける ─────────
CREATE OR REPLACE FUNCTION public.record_setlist_sing(
  p_setlist_id uuid,
  p_item_id uuid,
  p_sung_at date,
  p_ease smallint DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_song_id uuid;
  v_log_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT song_id INTO v_song_id
  FROM public.setlist_items
  WHERE id = p_item_id AND setlist_id = p_setlist_id AND user_id = v_user;
  IF v_song_id IS NULL THEN
    RAISE EXCEPTION 'setlist item not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.sing_logs (user_id, song_id, sung_at, ease, note)
  VALUES (v_user, v_song_id, p_sung_at, p_ease, nullif(left(btrim(coalesce(p_note, '')), 200), ''))
  RETURNING id INTO v_log_id;

  UPDATE public.setlist_items
  SET sung = true
  WHERE id = p_item_id AND user_id = v_user;

  UPDATE public.setlists
  SET updated_at = now()
  WHERE id = p_setlist_id AND user_id = v_user;

  RETURN v_log_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.record_setlist_sing(uuid, uuid, date, smallint, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.record_setlist_sing(uuid, uuid, date, smallint, text) TO authenticated;
--> statement-breakpoint

-- ───────── 歌い済みチェックをすべて外す ─────────
CREATE OR REPLACE FUNCTION public.reset_setlist_sung(p_setlist_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.setlists WHERE id = p_setlist_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'setlist not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.setlist_items
  SET sung = false
  WHERE setlist_id = p_setlist_id AND user_id = v_user;

  UPDATE public.setlists
  SET updated_at = now()
  WHERE id = p_setlist_id AND user_id = v_user;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.reset_setlist_sung(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.reset_setlist_sung(uuid) TO authenticated;
--> statement-breakpoint

-- ───────── セットリストを複製（曲順を保ち、歌い済みチェックはリセット・アクティブで作成） ─────────
CREATE OR REPLACE FUNCTION public.duplicate_setlist(
  p_setlist_id uuid,
  p_name text DEFAULT NULL,
  p_planned_date date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_src public.setlists%ROWTYPE;
  v_name text;
  v_new_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_src FROM public.setlists WHERE id = p_setlist_id AND user_id = v_user;
  IF v_src.id IS NULL THEN
    RAISE EXCEPTION 'setlist not found' USING ERRCODE = 'P0002';
  END IF;

  v_name := left(btrim(coalesce(p_name, '')), 80);
  IF v_name = '' THEN
    v_name := left(v_src.name, 75) || ' のコピー';
  END IF;

  INSERT INTO public.setlists (user_id, name, memo, planned_date)
  VALUES (v_user, v_name, v_src.memo, p_planned_date)
  RETURNING id INTO v_new_id;

  INSERT INTO public.setlist_items (setlist_id, song_id, user_id, position, sung)
  SELECT
    v_new_id,
    si.song_id,
    v_user,
    (row_number() OVER (ORDER BY si.position, si.created_at, si.id) - 1)::integer,
    false
  FROM public.setlist_items si
  WHERE si.setlist_id = p_setlist_id AND si.user_id = v_user;

  RETURN v_new_id;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.duplicate_setlist(uuid, text, date) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.duplicate_setlist(uuid, text, date) TO authenticated;
--> statement-breakpoint

-- ───────── エクスポート（JSON）：setlists を含める ─────────
CREATE OR REPLACE FUNCTION public.export_data()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'app', 'setlistic',
    'version', 1,
    'exported_at', now(),
    'settings', coalesce(
      (SELECT jsonb_build_object(
          'list_sort', us.list_sort,
          'list_columns', us.list_columns,
          'default_tags', coalesce(
            (SELECT jsonb_agg(t.name ORDER BY t.name) FROM public.tags t WHERE t.id = ANY (us.default_tag_ids)),
            '[]'::jsonb))
       FROM public.user_settings us WHERE us.user_id = auth.uid()),
      '{}'::jsonb),
    'tag_groups', coalesce(
      (SELECT jsonb_agg(jsonb_build_object('name', g.name, 'sort_order', g.sort_order) ORDER BY g.sort_order, g.name)
       FROM public.tag_groups g WHERE g.user_id = auth.uid()),
      '[]'::jsonb),
    'tags', coalesce(
      (SELECT jsonb_agg(
          jsonb_build_object(
            'name', t.name,
            'group', g.name,
            'sort_order', t.sort_order,
            'aliases', coalesce((SELECT jsonb_agg(a.alias ORDER BY a.alias) FROM public.tag_aliases a WHERE a.tag_id = t.id), '[]'::jsonb))
          ORDER BY g.sort_order NULLS LAST, t.sort_order, t.name)
       FROM public.tags t LEFT JOIN public.tag_groups g ON g.id = t.group_id
       WHERE t.user_id = auth.uid()),
      '[]'::jsonb),
    'custom_fields', coalesce(
      (SELECT jsonb_agg(
          jsonb_build_object(
            'name', f.name, 'field_type', f.field_type, 'options', f.options,
            'sort_order', f.sort_order, 'show_in_list', f.show_in_list, 'hidden', f.hidden)
          ORDER BY f.sort_order, f.name)
       FROM public.custom_fields f WHERE f.user_id = auth.uid()),
      '[]'::jsonb),
    'songs', coalesce(
      (SELECT jsonb_agg(
          jsonb_build_object(
            'apple_track_id', s.apple_track_id,
            'title', s.title, 'artist', s.artist, 'album', s.album, 'genre', s.genre,
            'artwork_url', s.artwork_url, 'duration_ms', s.duration_ms, 'release_date', s.release_date,
            'apple_url', s.apple_url, 'source_service', s.source_service, 'source_url', s.source_url,
            'song_key', s.song_key, 'memo', s.memo, 'created_at', s.created_at,
            'tags', coalesce(
              (SELECT jsonb_agg(t.name ORDER BY t.name)
               FROM public.song_tags st JOIN public.tags t ON t.id = st.tag_id WHERE st.song_id = s.id),
              '[]'::jsonb),
            'fields', coalesce(
              (SELECT jsonb_object_agg(f.name, v.value)
               FROM public.song_field_values v JOIN public.custom_fields f ON f.id = v.field_id
               WHERE v.song_id = s.id),
              '{}'::jsonb),
            'sing_logs', coalesce(
              (SELECT jsonb_agg(jsonb_build_object('sung_at', l.sung_at, 'ease', l.ease, 'note', l.note)
                                ORDER BY l.sung_at, l.id)
               FROM public.sing_logs l WHERE l.song_id = s.id),
              '[]'::jsonb))
          ORDER BY s.created_at, s.id)
       FROM public.songs s WHERE s.user_id = auth.uid()),
      '[]'::jsonb),
    'setlists', coalesce(
      (SELECT jsonb_agg(
          jsonb_build_object(
            'name', sl.name,
            'memo', sl.memo,
            'planned_date', sl.planned_date,
            'archived_at', sl.archived_at,
            'created_at', sl.created_at,
            'items', coalesce(
              (SELECT jsonb_agg(
                  jsonb_build_object(
                    'apple_track_id', s.apple_track_id,
                    'title', s.title,
                    'artist', s.artist,
                    'sung', si.sung
                  )
                  ORDER BY si.position, si.created_at, si.id)
               FROM public.setlist_items si
               JOIN public.songs s ON s.id = si.song_id
               WHERE si.setlist_id = sl.id),
              '[]'::jsonb))
          ORDER BY sl.created_at, sl.id)
       FROM public.setlists sl WHERE sl.user_id = auth.uid()),
      '[]'::jsonb)
  );
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.export_data() FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.export_data() TO authenticated;
--> statement-breakpoint

-- ───────── インポート（JSON）：setlists を取り込む ─────────
CREATE OR REPLACE FUNCTION public.import_data(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_item jsonb;
  v_sub jsonb;
  v_name text;
  v_val jsonb;
  v_group uuid;
  v_tag uuid;
  v_song uuid;
  v_setlist uuid;
  v_tid bigint;
  v_type text;
  v_fid uuid;
  v_existing text[];
  v_tags_before int;
  v_fields_before int;
  v_added int := 0;
  v_skipped int := 0;
  v_setlists_added int := 0;
  v_pos int;
  v_planned date;
  v_created timestamptz;
  v_dup boolean;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO v_tags_before FROM public.tags WHERE user_id = v_user;
  SELECT count(*) INTO v_fields_before FROM public.custom_fields WHERE user_id = v_user;
  -- 手動登録の曲は「取り込み前から持っていたもの」だけを重複扱いにする（同名の曲を複数持てるため）
  SELECT coalesce(array_agg(title || E'\n' || artist), '{}') INTO v_existing
  FROM public.songs WHERE user_id = v_user AND apple_track_id IS NULL;

  -- タググループ
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p->'tag_groups', '[]'::jsonb)) LOOP
    INSERT INTO public.tag_groups (user_id, name, sort_order)
    VALUES (v_user, v_item->>'name', coalesce((v_item->>'sort_order')::int, 0))
    ON CONFLICT (user_id, name) DO NOTHING;
  END LOOP;

  -- タグ（グループ・別名つき）
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p->'tags', '[]'::jsonb)) LOOP
    v_group := NULL;
    IF nullif(v_item->>'group', '') IS NOT NULL THEN
      SELECT id INTO v_group FROM public.tag_groups WHERE user_id = v_user AND name = v_item->>'group';
    END IF;
    v_tag := public.ensure_tag_by_name(v_item->>'name', v_group);
    FOR v_name IN SELECT jsonb_array_elements_text(coalesce(v_item->'aliases', '[]'::jsonb)) LOOP
      INSERT INTO public.tag_aliases (tag_id, user_id, alias, normalized_alias)
      VALUES (v_tag, v_user, btrim(v_name), lower(regexp_replace(btrim(normalize(v_name, NFKC)), '\s+', ' ', 'g')))
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  -- カスタム項目
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p->'custom_fields', '[]'::jsonb)) LOOP
    INSERT INTO public.custom_fields (user_id, name, field_type, options, sort_order, show_in_list, hidden)
    VALUES (
      v_user, v_item->>'name', v_item->>'field_type',
      CASE WHEN jsonb_typeof(v_item->'options') = 'array' THEN v_item->'options' END,
      coalesce((v_item->>'sort_order')::int, 0),
      coalesce((v_item->>'show_in_list')::boolean, false),
      coalesce((v_item->>'hidden')::boolean, false)
    )
    ON CONFLICT (user_id, name) DO NOTHING;
  END LOOP;

  -- 曲
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p->'songs', '[]'::jsonb)) LOOP
    v_tid := (v_item->>'apple_track_id')::bigint;
    v_song := NULL;

    IF v_tid IS NULL AND (v_item->>'title') || E'\n' || (v_item->>'artist') = ANY (v_existing) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.songs (
      user_id, apple_track_id, title, artist, album, genre, artwork_url, duration_ms,
      release_date, apple_url, source_service, source_url, song_key, memo, created_at
    ) VALUES (
      v_user, v_tid, v_item->>'title', v_item->>'artist',
      nullif(v_item->>'album', ''), nullif(v_item->>'genre', ''), nullif(v_item->>'artwork_url', ''),
      (v_item->>'duration_ms')::integer, (v_item->>'release_date')::date,
      nullif(v_item->>'apple_url', ''), nullif(v_item->>'source_service', ''), nullif(v_item->>'source_url', ''),
      (v_item->>'song_key')::smallint, nullif(v_item->>'memo', ''),
      coalesce((v_item->>'created_at')::timestamptz, now())
    )
    ON CONFLICT (user_id, apple_track_id) DO NOTHING
    RETURNING id INTO v_song;

    IF v_song IS NULL THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;
    v_added := v_added + 1;

    FOR v_name IN SELECT jsonb_array_elements_text(coalesce(v_item->'tags', '[]'::jsonb)) LOOP
      INSERT INTO public.song_tags (song_id, tag_id, user_id)
      VALUES (v_song, public.ensure_tag_by_name(v_name), v_user)
      ON CONFLICT DO NOTHING;
    END LOOP;

    FOR v_name, v_val IN SELECT * FROM jsonb_each(coalesce(v_item->'fields', '{}'::jsonb)) LOOP
      SELECT id, field_type INTO v_fid, v_type FROM public.custom_fields WHERE user_id = v_user AND name = v_name;
      IF v_fid IS NOT NULL AND (
           (v_type IN ('text', 'select', 'date') AND jsonb_typeof(v_val) = 'string')
        OR (v_type = 'number' AND jsonb_typeof(v_val) = 'number')
        OR (v_type = 'multi_select' AND jsonb_typeof(v_val) = 'array')
        OR (v_type = 'checkbox' AND jsonb_typeof(v_val) = 'boolean')
      ) THEN
        INSERT INTO public.song_field_values (song_id, field_id, user_id, value)
        VALUES (v_song, v_fid, v_user, v_val)
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;

    -- 歌唱記録（last_sung_at / sung_count はトリガーが再計算する）
    INSERT INTO public.sing_logs (user_id, song_id, sung_at, ease, note)
    SELECT v_user, v_song, (l->>'sung_at')::date, (l->>'ease')::smallint, nullif(l->>'note', '')
    FROM jsonb_array_elements(coalesce(v_item->'sing_logs', '[]'::jsonb)) l;
  END LOOP;

  -- セットリスト
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p->'setlists', '[]'::jsonb)) LOOP
    v_name := left(btrim(coalesce(v_item->>'name', '')), 80);
    IF v_name = '' THEN
      CONTINUE;
    END IF;
    v_planned := (v_item->>'planned_date')::date;
    v_created := (v_item->>'created_at')::timestamptz;

    SELECT EXISTS (
      SELECT 1 FROM public.setlists sl
      WHERE sl.user_id = v_user
        AND sl.name = v_name
        AND sl.planned_date IS NOT DISTINCT FROM v_planned
        AND (v_created IS NULL OR sl.created_at = v_created)
    ) INTO v_dup;
    IF v_dup THEN
      CONTINUE;
    END IF;

    INSERT INTO public.setlists (user_id, name, memo, planned_date, archived_at, created_at)
    VALUES (
      v_user,
      v_name,
      nullif(left(btrim(coalesce(v_item->>'memo', '')), 500), ''),
      v_planned,
      (v_item->>'archived_at')::timestamptz,
      coalesce(v_created, now())
    )
    RETURNING id INTO v_setlist;
    v_setlists_added := v_setlists_added + 1;

    v_pos := 0;
    FOR v_sub IN SELECT * FROM jsonb_array_elements(coalesce(v_item->'items', '[]'::jsonb)) LOOP
      v_tid := (v_sub->>'apple_track_id')::bigint;
      v_song := NULL;
      IF v_tid IS NOT NULL THEN
        SELECT id INTO v_song FROM public.songs WHERE user_id = v_user AND apple_track_id = v_tid LIMIT 1;
      END IF;
      IF v_song IS NULL AND nullif(v_sub->>'title', '') IS NOT NULL AND nullif(v_sub->>'artist', '') IS NOT NULL THEN
        SELECT id INTO v_song FROM public.songs
        WHERE user_id = v_user AND title = v_sub->>'title' AND artist = v_sub->>'artist'
        ORDER BY created_at ASC, id ASC LIMIT 1;
      END IF;
      IF v_song IS NOT NULL THEN
        INSERT INTO public.setlist_items (setlist_id, song_id, user_id, position, sung)
        VALUES (v_setlist, v_song, v_user, v_pos, coalesce((v_sub->>'sung')::boolean, false))
        ON CONFLICT (setlist_id, song_id) DO NOTHING;
        IF FOUND THEN
          v_pos := v_pos + 1;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  -- 表示設定（並び順・一覧の項目・登録時に付けるタグ）
  IF jsonb_typeof(p->'settings') = 'object' THEN
    UPDATE public.user_settings
    SET list_sort = coalesce(nullif(p->'settings'->>'list_sort', ''), list_sort),
        list_columns = CASE WHEN jsonb_typeof(p->'settings'->'list_columns') = 'array'
                            THEN p->'settings'->'list_columns' ELSE list_columns END,
        default_tag_ids = CASE WHEN jsonb_typeof(p->'settings'->'default_tags') = 'array'
                               THEN coalesce(
                                 (SELECT array_agg(t.id) FROM public.tags t
                                  WHERE t.user_id = v_user AND t.name IN
                                    (SELECT jsonb_array_elements_text(p->'settings'->'default_tags'))),
                                 '{}')
                               ELSE default_tag_ids END,
        updated_at = now()
    WHERE user_id = v_user;
  END IF;

  RETURN jsonb_build_object(
    'songs_added', v_added,
    'songs_skipped', v_skipped,
    'tags_added', (SELECT count(*) FROM public.tags WHERE user_id = v_user) - v_tags_before,
    'fields_added', (SELECT count(*) FROM public.custom_fields WHERE user_id = v_user) - v_fields_before,
    'setlists_added', v_setlists_added
  );
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.import_data(jsonb) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.import_data(jsonb) TO authenticated;
