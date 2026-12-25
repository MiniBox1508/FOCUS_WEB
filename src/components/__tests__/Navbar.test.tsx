import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import * as soundModule from "@/lib/sound";
import { Navbar } from "../Navbar";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
}));

const mockedUsePathname = vi.mocked(usePathname);

describe("Navbar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    mockedUsePathname.mockReset();
  });

  it("render thương hiệu FocusApp và đủ 3 liên kết điều hướng", () => {
    mockedUsePathname.mockReturnValue("/timer");
    render(<Navbar />);

    expect(screen.getByRole("link", { name: /FocusApp/i })).toHaveAttribute(
      "href",
      "/timer",
    );

    const timerLink = screen.getByRole("link", { name: "Tập trung" });
    const wheelLink = screen.getByRole("link", { name: "Vòng quay" });
    const statsLink = screen.getByRole("link", { name: "Thống kê" });

    expect(timerLink).toHaveAttribute("href", "/timer");
    expect(wheelLink).toHaveAttribute("href", "/wheel");
    expect(statsLink).toHaveAttribute("href", "/stats");
  });

  it("đánh dấu active cho liên kết Tập trung khi đang ở /timer", () => {
    mockedUsePathname.mockReturnValue("/timer");
    render(<Navbar />);

    expect(screen.getByRole("link", { name: "Tập trung" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Vòng quay" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByRole("link", { name: "Thống kê" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("đánh dấu active cho liên kết Vòng quay khi đang ở /wheel", () => {
    mockedUsePathname.mockReturnValue("/wheel");
    render(<Navbar />);

    expect(screen.getByRole("link", { name: "Vòng quay" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Tập trung" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("đánh dấu active cho liên kết Thống kê khi đang ở /stats", () => {
    mockedUsePathname.mockReturnValue("/stats");
    render(<Navbar />);

    expect(screen.getByRole("link", { name: "Thống kê" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Tập trung" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("render nút bật/tắt âm thanh mặc định bật, lưu localStorage và gọi stopAllSounds khi tắt", () => {
    mockedUsePathname.mockReturnValue("/timer");
    const stopAllSpy = vi
      .spyOn(soundModule, "stopAllSounds")
      .mockImplementation(() => {});

    render(<Navbar />);

    const toggleButton = screen.getByRole("button", { name: "Tắt âm thanh" });
    expect(toggleButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");
    expect(toggleButton).toHaveAccessibleName("Bật âm thanh");
    expect(
      window.localStorage.getItem(soundModule.SOUND_ENABLED_STORAGE_KEY),
    ).toBe("false");
    expect(stopAllSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-pressed", "true");
    expect(toggleButton).toHaveAccessibleName("Tắt âm thanh");
    expect(
      window.localStorage.getItem(soundModule.SOUND_ENABLED_STORAGE_KEY),
    ).toBe("true");
  });

  it("khôi phục trạng thái tắt âm từ localStorage khi tải lại", () => {
    window.localStorage.setItem(soundModule.SOUND_ENABLED_STORAGE_KEY, "false");
    mockedUsePathname.mockReturnValue("/wheel");

    render(<Navbar />);

    const toggleButton = screen.getByRole("button", { name: "Bật âm thanh" });
    expect(toggleButton).toHaveAttribute("aria-pressed", "false");
  });
});
