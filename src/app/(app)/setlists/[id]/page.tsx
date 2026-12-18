import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageFallback } from "@/components/PageFallback";
import { todayJst } from "@/lib/format";
import { EMPTY_CONDITIONS } from "@/lib/search/conditions";
import { getSetlist } from "@/lib/setlists/queries";
import { listTagsWithCount, searchSongs } from "@/lib/songs/queries";
import { UUID_PATTERN } from "@/lib/songs/validate";
import { requireUser } from "@/lib/supabase/user";
import { SetlistDetailScreen } from "./SetlistDetailScreen";

export const metadata: Metadata = { title: "セットリスト" };

type Params = Promise<{ id: string }>;

export default function SetlistDetailPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<PageFallback />}>
      <SetlistLoader params={params} />
    </Suspense>
  );
}

async function SetlistLoader({ params }: { params: Params }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const { supabase } = await requireUser();
  const setlist = await getSetlist(supabase, id);
  if (!setlist) notFound();

  const [allSongs, allTags] = await Promise.all([
    searchSongs(supabase, EMPTY_CONDITIONS, "created_desc"),
    listTagsWithCount(supabase),
  ]);

  return (
    <SetlistDetailScreen
      setlist={setlist}
      allSongs={allSongs}
      allTags={allTags}
      today={todayJst()}
    />
  );
}
