import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageFallback } from "@/components/PageFallback";
import { isValidDate, todayJst } from "@/lib/format";
import { getDaySummary, listSingDays } from "@/lib/stats/day-summary";
import { requireUser } from "@/lib/supabase/user";
import { DayShareScreen } from "./DayShareScreen";

export const metadata: Metadata = { title: "1日のまとめ" };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default function DaySharePage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<PageFallback />}>
      <DayShareLoader searchParams={searchParams} />
    </Suspense>
  );
}

/** ?date= の日。なければ（読めない・未来の日付も）最後に歌った日 */
async function DayShareLoader({ searchParams }: { searchParams: Search }) {
  const { date } = await searchParams;
  // 現在時刻を事前描画の中で使わない
  await connection();
  const today = todayJst();
  const { supabase } = await requireUser();
  const days = await listSingDays(supabase);
  const target = isValidDate(date) && date <= today ? date : (days[0] ?? today);
  const day = await getDaySummary(supabase, target);
  // 日付を変えたら、一言などの入力は最初に戻す
  return <DayShareScreen key={day.date} day={day} days={days} today={today} />;
}
