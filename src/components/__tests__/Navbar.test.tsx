import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { Navbar } from "../Navbar";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
}));

const mockedUsePathname = vi.mocked(usePathname);

describe("Navbar", () => {
  beforeEach(() => {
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
});
