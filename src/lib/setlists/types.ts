export type SetlistSummary = {
  id: string;
  name: string;
  memo: string | null;
  plannedDate: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  sungCount: number;
};

export type SetlistItem = {
  itemId: string;
  position: number;
  sung: boolean;
  songId: string;
  title: string;
  artist: string;
  songKey: number | null;
  memo: string | null;
  lastSungAt: string | null;
  sungCount: number;
  lastEase: number | null;
  tags: { id: string; name: string }[];
};

export type SetlistDetail = SetlistSummary & {
  items: SetlistItem[];
};
