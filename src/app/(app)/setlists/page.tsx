import type { Metadata } from "next";
import { Suspense } from "react";
import { PageFallback } from "@/components/PageFallback";
import { todayJst } from "@/lib/format";
import { listSetlists } from "@/lib/setlists/queries";
import { requireUser } from "@/lib/supabase/user";
import { SetlistsScreen } from "./SetlistsScreen";

export const metadata: Metadata = { title: "セットリスト" };

export default function SetlistsPage() {
  return (
    <Suspense fallback={<PageFallback />}>
      <SetlistsLoader />
    </Suspense>
  );
}

async function SetlistsLoader() {
  const { supabase } = await requireUser();
  const [active, archived] = await Promise.all([
    listSetlists(supabase, false),
    listSetlists(supabase, true),
  ]);
  return <SetlistsScreen active={active} archived={archived} today={todayJst()} />;
}
