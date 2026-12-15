// @vitest-environment jsdom
import type { ExperimentalSidebarNavigationItem } from "@get-bb/plugin-sdk/app";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DotShortcutRow } from "./DotShortcutRow";
import { renderSlot } from "./test-slot";

afterEach(cleanup);

function makeDotItem(overrides: Partial<ExperimentalSidebarNavigationItem> = {}): ExperimentalSidebarNavigationItem {
  return {
    id: "chief-of-staff/dot",
    label: "Dot",
    icon: { kind: "plugin", pluginId: "chief-of-staff", icon: "chief-of-staff/dot" },
    action: { kind: "open-plugin-panel", pluginId: "chief-of-staff", panelId: "dot" },
    isDisabled: false,
    isVisible: false,
    isLoading: false,
    pluginId: "chief-of-staff",
    shortcut: null,
    badge: null,
    ...overrides,
  };
}

describe("DotShortcutRow", () => {
  it("renders nothing when the Dot navigation panel is absent", () => {
    const { container } = renderSlot({ component: DotShortcutRow }, {});
    expect(container.querySelector("[data-bb-sidebar-dot-row]")).toBeNull();
  });

  it("renders Dot even when hidden from the rail and activates current or split on click", () => {
    const dot = makeDotItem({ isVisible: false });
    const { inspection } = renderSlot(
      { component: DotShortcutRow },
      {},
      { sidebarNavigation: { items: [dot], activeItemId: null } },
    );

    const button = screen.getByRole("button", { name: "Dot" });
    expect(button.getAttribute("data-bb-sidebar-dot-row")).toBe("chief-of-staff/dot");
    expect(button.getAttribute("aria-current")).toBeNull();

    fireEvent.click(button);
    fireEvent.click(button, { metaKey: true });
    fireEvent.click(button, { ctrlKey: true });

    expect(inspection.sidebarNavigationCalls).toEqual([
      { method: "activate", itemId: "chief-of-staff/dot", target: "current" },
      { method: "activate", itemId: "chief-of-staff/dot", target: "split" },
      { method: "activate", itemId: "chief-of-staff/dot", target: "split" },
    ]);
  });

  it("marks the row active when Dot is the current navigation item", () => {
    renderSlot(
      { component: DotShortcutRow },
      {},
      { sidebarNavigation: { items: [makeDotItem()], activeItemId: "chief-of-staff/dot" } },
    );

    const button = screen.getByRole("button", { name: "Dot" });
    expect(button.getAttribute("aria-current")).toBe("page");
    expect(button.className).toContain("bb-sidebar-selected-row");
  });

  it("disables interaction while loading or disabled", () => {
    const { inspection } = renderSlot(
      { component: DotShortcutRow },
      {},
      { sidebarNavigation: { items: [makeDotItem({ isLoading: true })], activeItemId: null } },
    );

    const button = screen.getByRole("button", { name: "Dot" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(button);
    expect(inspection.sidebarNavigationCalls).toEqual([]);
  });
});
