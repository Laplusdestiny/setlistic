// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderDayImage } from "@/lib/stats/day-image";
import { summarizeDay } from "@/lib/stats/day-summary";
import { DayShareScreen } from "./DayShareScreen";

vi.mock("@/lib/stats/day-image", () => ({
  COMMENT_MAX: 56,
  IMAGE_WIDTH: 1080,
  IMAGE_HEIGHT: 1350,
  renderDayImage: vi.fn(),
}));

const TODAY = "2027-01-02";
const make = (ease: number | null) =>
  summarizeDay(TODAY, [
    {
      id: "s1",
      title: "群青",
      artist: "YOASOBI",
      genre: null,
      duration_ms: null,
      tags: [],
      day: [{ ease }],
      prev: [],
    },
  ]);
const day = make(2);
const show = (d = day) =>
  render(<DayShareScreen day={d} days={["2027-01-02", "2026-12-25"]} today={TODAY} />);

const share = vi.fn();
const canShare = vi.fn();

beforeEach(() => {
  vi.mocked(renderDayImage)
    .mockReset()
    .mockResolvedValue(new Blob(["png"]));
  share.mockReset().mockResolvedValue(undefined);
  canShare.mockReset().mockReturnValue(true);
  Object.assign(navigator, { share, canShare });
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "canShare");
});

describe("DayShareScreen", () => {
  it("画像を表示し、保存と共有ができる", async () => {
    show();
    expect(screen.getByRole("status")).toHaveTextContent("画像を作っています");
    const img = await screen.findByRole("img", { name: /2027年1月2日（土）.*群青/ });
    expect(img).toHaveAttribute("src", "blob:1");
    expect(screen.getByRole("link", { name: "画像を保存" })).toHaveAttribute(
      "download",
      "setlistic-2027-01-02.png",
    );
    await userEvent.click(screen.getByRole("button", { name: "画像を共有" }));
    const file = share.mock.calls[0][0].files[0] as File;
    expect([file.name, file.type]).toEqual(["setlistic-2027-01-02.png", "image/png"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("画像を共有できない端末では、保存だけを出す", async () => {
    Reflect.deleteProperty(navigator, "canShare");
    show();
    expect(await screen.findByRole("link", { name: "画像を保存" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "画像を共有" })).toBeNull();
  });

  it("共有メニューを閉じただけなら何も出さず、失敗したら保存を案内する", async () => {
    share.mockRejectedValueOnce(new DOMException("", "AbortError"));
    show();
    const button = await screen.findByRole("button", { name: "画像を共有" });
    await userEvent.click(button);
    expect(screen.queryByRole("alert")).toBeNull();
    share.mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("画像を保存");
  });

  it("共有メニューが開いている間にもう一度押しても、失敗とは出さない", async () => {
    share.mockRejectedValueOnce(new DOMException("", "InvalidStateError"));
    show();
    await userEvent.click(await screen.findByRole("button", { name: "画像を共有" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // cacheComponents では画面が Activity で隠されるだけで state が残る
  it("別の画面から戻ったら、捨てた画像は使わずに作り直す。一言は残す", async () => {
    const view = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <DayShareScreen day={day} days={[]} today={TODAY} />
      </Activity>
    );
    const { rerender } = render(view("visible"));
    fireEvent.change(screen.getByRole("textbox", { name: /一言/ }), {
      target: { value: "楽しい" },
    });
    await screen.findByRole("link", { name: "画像を保存" });
    rerender(view("hidden"));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
    rerender(view("visible"));
    expect(screen.queryByRole("link", { name: "画像を保存" })).toBeNull();
    expect(screen.getByRole("textbox", { name: /一言/ })).toHaveValue("楽しい");
    expect(await screen.findByRole("link", { name: "画像を保存" })).toHaveAttribute(
      "href",
      "blob:2",
    );
  });

  it("歌いやすさを外すと作り直し、前の画像は捨てる", async () => {
    show();
    await screen.findByRole("img");
    await userEvent.click(screen.getByRole("checkbox", { name: "歌いやすさを画像に載せる" }));
    await waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", "blob:2"));
    expect(vi.mocked(renderDayImage).mock.calls.map((c) => c[1].showEase)).toEqual([true, false]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
  });

  it("一言は入力が止まってから1回だけ画像に入れる。作り直す間は前の画像を見せ、共有はさせない", async () => {
    show();
    await screen.findByRole("link", { name: "画像を保存" });
    const input = screen.getByRole("textbox", { name: /一言/ });
    expect(input).toHaveAttribute("maxlength", "56");
    fireEvent.change(input, { target: { value: "楽し" } });
    fireEvent.change(input, { target: { value: "楽しかった" } });
    expect(screen.getByRole("img")).toHaveAttribute("src", "blob:1");
    expect(screen.queryByRole("link", { name: "画像を保存" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("img")).toHaveAttribute("src", "blob:2"));
    expect(screen.getByRole("link", { name: "画像を保存" })).toHaveAttribute("href", "blob:2");
    expect(vi.mocked(renderDayImage).mock.calls.map((c) => c[1].comment)).toEqual([
      "",
      "楽しかった",
    ]);
  });

  it("作っている間に画面を離れたら、結果は使わない", async () => {
    for (const end of [
      (ok: (b: Blob) => void) => ok(new Blob(["png"])),
      (_: unknown, ng: (e: Error) => void) => ng(new Error("x")),
    ]) {
      let finish = () => {};
      vi.mocked(renderDayImage)
        .mockClear()
        .mockReturnValueOnce(new Promise((ok, ng) => (finish = () => end(ok, ng))));
      const { unmount } = show();
      await waitFor(() => expect(renderDayImage).toHaveBeenCalled());
      unmount();
      finish();
      await new Promise((r) => setTimeout(r));
    }
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("歌いやすさの記録がない日は、選択肢を出さない", async () => {
    show(make(null));
    await screen.findByRole("img");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("画像を作れなかったら知らせる", async () => {
    vi.mocked(renderDayImage).mockRejectedValue(new Error("x"));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("画像を作れませんでした");
    expect(screen.queryByRole("link", { name: "画像を保存" })).toBeNull();
  });

  it("記録のない日は画像を作らない。最近歌った日へ移れる", () => {
    show(summarizeDay("2026-12-31", []));
    expect(screen.getByText(/2026年12月31日（木）\s*の歌唱記録はありません/)).toBeInTheDocument();
    expect(renderDayImage).not.toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "2026/12/25" })).toHaveAttribute(
      "href",
      "/stats/day?date=2026-12-25",
    );
  });

  it("歌唱記録が1件もなければ、最近の日を出さない", () => {
    render(<DayShareScreen day={summarizeDay(TODAY, [])} days={[]} today={TODAY} />);
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
