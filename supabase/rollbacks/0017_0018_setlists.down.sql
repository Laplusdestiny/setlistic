-- 0017_setlists.sql と 0018_setlist_functions.sql を取り消す。
-- 注意：setlists / setlist_items テーブルを削除するため、保存済みのセットリストはすべて消える。
-- アプリ側も戻す（PR を revert する）のとあわせて実行する。

DROP FUNCTION IF EXISTS public.list_setlists(boolean);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.get_setlist_items(uuid);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.create_setlist(text, text, date, uuid[]);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.add_setlist_items(uuid, uuid[]);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.reorder_setlist_items(uuid, uuid[]);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.remove_setlist_item(uuid, uuid);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.set_setlist_item_sung(uuid, uuid, boolean);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.record_setlist_sing(uuid, uuid, date, smallint, text);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.reset_setlist_sung(uuid);
--> statement-breakpoint
DROP FUNCTION IF EXISTS public.duplicate_setlist(uuid, text, date);
--> statement-breakpoint
DROP TABLE IF EXISTS public.setlist_items;
--> statement-breakpoint
DROP TABLE IF EXISTS public.setlists;
--> statement-breakpoint

-- export_data() と import_data(jsonb) を 0006_phase5_data_functions.sql の定義に戻す場合は、
-- 0006_phase5_data_functions.sql の export_data / import_data の CREATE OR REPLACE FUNCTION を再実行する。
