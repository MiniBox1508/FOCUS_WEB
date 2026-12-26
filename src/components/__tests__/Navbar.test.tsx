import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import * as soundModule from "@/lib/sound";
import { AuthProvider } from "../AuthProvider";
import { Navbar } from "../Navbar";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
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

  it("ẩn thanh trượt âm lượng mặc định, mở popover khi bấm nút âm thanh và chỉnh âm lượng kéo thả", () => {
    mockedUsePathname.mockReturnValue("/timer");
    const stopAllSpy = vi
      .spyOn(soundModule, "stopAllSounds")
      .mockImplementation(() => {});
    const setMasterVolumeSpy = vi
      .spyOn(soundModule, "setMasterVolume")
      .mockImplementation(() => {});

    render(<Navbar />);

    // Mặc định ẩn hoàn toàn thanh trượt âm lượng
    const soundButton = screen.getByRole("button", {
      name: "Điều chỉnh âm thanh",
    });
    expect(soundButton).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("slider", { name: "Âm lượng" }),
    ).not.toBeInTheDocument();

    // Bấm mở popover -> thấy slider ngang mặc định 80%
    fireEvent.click(soundButton);
    expect(soundButton).toHaveAttribute("aria-expanded", "true");
    const slider = screen.getByRole("slider", { name: "Âm lượng" });
    expect(slider).toHaveValue("80");
    expect(screen.getByText("80%")).toBeInTheDocument();

    // Kéo thanh âm lượng sang 45%
    fireEvent.change(slider, { target: { value: "45" } });
    expect(slider).toHaveValue("45");
    expect(screen.getByText("45%")).toBeInTheDocument();
    expect(setMasterVolumeSpy).toHaveBeenLastCalledWith(45);
    expect(
      window.localStorage.getItem(soundModule.SOUND_VOLUME_STORAGE_KEY),
    ).toBe("45");

    // Kéo về 0 -> tắt âm thanh & gọi stopAllSounds
    fireEvent.change(slider, { target: { value: "0" } });
    expect(slider).toHaveValue("0");
    expect(screen.getByText("0%")).toBeInTheDocument();
    expect(
      window.localStorage.getItem(soundModule.SOUND_ENABLED_STORAGE_KEY),
    ).toBe("false");
    expect(stopAllSpy).toHaveBeenCalledTimes(1);

    // Kéo lên 60 -> tự động bật lại âm thanh
    fireEvent.change(slider, { target: { value: "60" } });
    expect(slider).toHaveValue("60");
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(
      window.localStorage.getItem(soundModule.SOUND_ENABLED_STORAGE_KEY),
    ).toBe("true");
    expect(setMasterVolumeSpy).toHaveBeenLastCalledWith(60);

    // Nút tắt/bật nhanh trong popover giữ nguyên mức 60%
    const muteToggle = screen.getByRole("button", { name: "Tắt âm thanh" });
    fireEvent.click(muteToggle);
    expect(muteToggle).toHaveAccessibleName("Bật âm thanh");
    expect(slider).toHaveValue("0");
    expect(stopAllSpy).toHaveBeenCalledTimes(2);

    fireEvent.click(muteToggle);
    expect(muteToggle).toHaveAccessibleName("Tắt âm thanh");
    expect(slider).toHaveValue("60");
    expect(setMasterVolumeSpy).toHaveBeenLastCalledWith(60);
  });

  it("đóng popover khi bấm lại nút, click ra ngoài hoặc nhấn phím Escape", () => {
    mockedUsePathname.mockReturnValue("/timer");
    render(<Navbar />);

    const soundButton = screen.getByRole("button", {
      name: "Điều chỉnh âm thanh",
    });

    // Bấm mở rồi bấm lại để đóng
    fireEvent.click(soundButton);
    expect(
      screen.getByRole("slider", { name: "Âm lượng" }),
    ).toBeInTheDocument();
    fireEvent.click(soundButton);
    expect(
      screen.queryByRole("slider", { name: "Âm lượng" }),
    ).not.toBeInTheDocument();

    // Bấm mở rồi click ra ngoài để đóng
    fireEvent.click(soundButton);
    expect(
      screen.getByRole("slider", { name: "Âm lượng" }),
    ).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(
      screen.queryByRole("slider", { name: "Âm lượng" }),
    ).not.toBeInTheDocument();

    // Bấm mở rồi nhấn Escape để đóng
    fireEvent.click(soundButton);
    expect(
      screen.getByRole("slider", { name: "Âm lượng" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("slider", { name: "Âm lượng" }),
    ).not.toBeInTheDocument();
  });

  it("khôi phục trạng thái tắt âm và mức âm lượng từ localStorage khi tải lại", () => {
    window.localStorage.setItem(soundModule.SOUND_ENABLED_STORAGE_KEY, "false");
    window.localStorage.setItem(soundModule.SOUND_VOLUME_STORAGE_KEY, "35");
    mockedUsePathname.mockReturnValue("/wheel");

    render(<Navbar />);

    fireEvent.click(
      screen.getByRole("button", { name: "Điều chỉnh âm thanh" }),
    );
    const muteToggle = screen.getByRole("button", { name: "Bật âm thanh" });
    expect(muteToggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("slider", { name: "Âm lượng" })).toHaveValue("0");

    // Bật lại -> khôi phục mức âm lượng 35%
    fireEvent.click(muteToggle);
    expect(muteToggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("slider", { name: "Âm lượng" })).toHaveValue("35");
    expect(screen.getByText("35%")).toBeInTheDocument();
  });
});

describe("Navbar role-based rendering", () => {
  it("hiển thị nút Đăng nhập và Đăng ký khi là khách (guest)", () => {
    mockedUsePathname.mockReturnValue("/timer");
    render(
      <AuthProvider initialUser={null}>
        <Navbar />
      </AuthProvider>,
    );

    expect(screen.getByRole("link", { name: "Đăng nhập" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("link", { name: "Đăng ký" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(
      screen.queryByRole("link", { name: "Thống kê quản trị" }),
    ).not.toBeInTheDocument();
  });

  it("chỉ hiển thị trang Thống kê quản trị cho Admin (ẩn Tập trung, Vòng quay, Thống kê)", () => {
    mockedUsePathname.mockReturnValue("/admin");
    render(
      <AuthProvider
        initialUser={{
          id: "admin-1",
          username: "imnothung",
          email: null,
          role: "ADMIN",
        }}
      >
        <Navbar />
      </AuthProvider>,
    );

    expect(screen.getByRole("link", { name: /FocusApp/i })).toHaveAttribute(
      "href",
      "/admin",
    );
    expect(
      screen.getByRole("link", { name: "Thống kê quản trị" }),
    ).toHaveAttribute("href", "/admin");
    expect(
      screen.queryByRole("link", { name: "Tập trung" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Vòng quay" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Thống kê" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đăng xuất" })).toBeInTheDocument();
  });
});
