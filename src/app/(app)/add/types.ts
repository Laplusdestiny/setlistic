import type { LookupResult } from "@/lib/songs/register";
import type { SimilarSong } from "@/lib/songs/similar";
import type { SongDraft } from "@/lib/songs/types";

export type {
  Candidate,
  DuplicateInfo,
  ExternalInfo,
  LookupError,
  LookupResult,
  SaveResult,
} from "@/lib/songs/register";

export type { SimilarSong } from "@/lib/songs/similar";

/** 曲名で探した結果の1件（duplicate・similar の意味は Candidate と同じ） */
export type SearchItem = SongDraft & { duplicate: boolean; similar: SimilarSong[] };

export type SearchResult =
  { status: "ok"; results: SearchItem[] } | { status: "error"; reason: "network" | "too_short" };

export type BulkItem = {
  input: string;
  result: LookupResult;
  /** 同じ貼り付け内で既に出てきた曲 */
  repeated?: boolean;
  /** 同じ貼り付けの上の行に、同じ曲かもしれない曲がある（別アルバムの URL など） */
  similarAbove?: SongDraft;
};

export type BulkSaveItem = {
  title: string;
  status: "ok" | "duplicate" | "error" | "limit";
  /** 登録できた曲のID（一括変更画面へ進むため） */
  id?: string;
};

export type { GroupOption, TagOption } from "@/lib/tags/types";
