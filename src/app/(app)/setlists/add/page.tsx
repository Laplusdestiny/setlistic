import type { Metadata } from "next";
import { Suspense } from "react";
import { PageFallback } from "@/components/PageFallback";
import { EMPTY_CONDITIONS } from "@/lib/search/conditions";
import { searchSongs } from "@/lib/songs/queries";
import { DEFAULT_SORT } from "@/lib/songs/sort";
import { requireUser } from "@/lib/supabase/user";
import { BulkEditScreen } from "../../bulk/BulkEditScreen";

export const metadata: Metadata = { title: "曲をまとめて追加" };

/** レパートリーから曲をまとめて選び、セットリストに追加する（画面はタグの一括変更と共通） */
export default function SetlistAddPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <SetlistAddLoader />
    </Suspense>
  );
}

async function SetlistAddLoader() {
  const { supabase } = await requireUser();
  const songs = await searchSongs(supabase, EMPTY_CONDITIONS, DEFAULT_SORT);
  return (
    <BulkEditScreen
      purpose="setlist"
      songs={songs.map((s) => ({ id: s.id, title: s.title, artist: s.artist, tags: s.tags }))}
      tags={[]}
      groups={[]}
      preselectedIds={[]}
    />
  );
}
