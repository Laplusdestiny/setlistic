import type { LookupResult } from "@/lib/songs/register";
import type { SongDraft } from "@/lib/songs/types";

export type {
  Candidate,
  DuplicateInfo,
  ExternalInfo,
  LookupError,
  LookupResult,
  SaveResult,
} from "@/lib/songs/register";

export type SearchResult =
  | { status: "ok"; results: (SongDraft & { duplicate: boolean })[] }
  | { status: "error"; reason: "network" | "too_short" };

export type BulkItem = {
  input: string;
  result: LookupResult;
  /** 同じ貼り付け内で既に出てきた曲 */
  repeated?: boolean;
};

export type BulkSaveItem = {
  title: string;
  status: "ok" | "duplicate" | "error" | "limit";
  /** 登録できた曲のID（一括変更画面へ進むため） */
  id?: string;
};

export type { GroupOption, TagOption } from "@/lib/tags/types";
