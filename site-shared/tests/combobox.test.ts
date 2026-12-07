// @vitest-environment jsdom
/**
 * The shared character field (combobox/combobox.ts) in a DOM: opening, ordering, keys, picking,
 * leaving without a pick, and two focus cases (Tab with the list open, and
 * typing after a pick). One copy of these tests, here beside the module both tools use.
 *
 * What jsdom cannot do: it has no sequential focus navigation (a Tab key press moves nothing) and
 * no layout (a list is never "taller than its box"). So the real Tab and Shift+Tab behaviour is
 * proved with real key presses in a browser, on /frame-data/ and /sprite-viewer/; here the Tab cases check what the field itself controls: it does not swallow the key,
 * the list is out of the Tab order, and the blur that Tab causes restores the name and picks nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Combobox } from "../combobox/combobox.ts";
import type { ComboGroup } from "../combobox/filter.ts";

const groups: ComboGroup[] = [
  {
    label: "Characters",
    options: [
      { value: "sion", label: "Sion" },
      { value: "akiha", label: "Akiha" },
      { value: "hisui", label: "Hisui" },
      { value: "mech", label: "Mech-Hisui" },
      { value: "arc", label: "Arc" },
    ],
  },
  { label: "Specials", options: [{ value: "b_arc", label: "Boss Arc" }, { value: "hermes", label: "Hermes" }] },
];

let host: HTMLDivElement;
let picks: string[];
let combo: Combobox;

function setup(options: { blurAfterPick?: boolean; inOrder?: boolean } = {}) {
  document.body.replaceChildren();
  host = document.createElement("div");
  document.body.append(host);
  picks = [];
  combo = new Combobox(host, { label: "Character", onPick: (v) => picks.push(v), ...options });
  combo.setGroups(groups);
  combo.setValue("akiha");
}

const input = () => host.querySelector<HTMLInputElement>(".combo-input")!;
const list = () => host.querySelector<HTMLElement>(".combo-list")!;
const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
const labels = () => options().map((o) => o.textContent);
const active = () => document.getElementById(input().getAttribute("aria-activedescendant") ?? "")?.textContent ?? null;
const isOpen = () => input().getAttribute("aria-expanded") === "true";

/** A keydown on the field; returns the event so a test can read defaultPrevented. */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  input().dispatchEvent(e);
  return e;
}

/** Sets the field's text as typing would and fires `input`. */
function type(text: string) {
  input().value = text;
  input().dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  // jsdom has no layout, so scrollIntoView is not implemented; the field only asks for it on arrows.
  Element.prototype.scrollIntoView = vi.fn();
  setup();
});

describe("markup and ARIA", () => {
  it("is a combobox with list autocomplete, closed, showing the current name", () => {
    expect(input().getAttribute("role")).toBe("combobox");
    expect(input().getAttribute("aria-autocomplete")).toBe("list");
    expect(input().getAttribute("aria-controls")).toBe(list().id);
    expect(isOpen()).toBe(false);
    expect(list().hidden).toBe(true);
    expect(input().value).toBe("Akiha");
    expect(host.querySelector("label")!.textContent).toBe("Character");
    expect(host.querySelector("label")!.htmlFor).toBe(input().id);
    expect(list().getAttribute("role")).toBe("listbox");
  });

  it("keeps the list out of the Tab order", () => {
    // A scrolling box is a Tab stop in Chromium unless it has tabindex -1.
    expect(list().tabIndex).toBe(-1);
    expect(list().getAttribute("tabindex")).toBe("-1");
    expect((host.querySelector(".combo-toggle") as HTMLButtonElement).tabIndex).toBe(-1);
  });
});

describe("opening", () => {
  it("opens on focus with every option, alphabetical inside each group, current one marked and highlighted", () => {
    input().focus();
    expect(isOpen()).toBe(true);
    expect(list().hidden).toBe(false);
    expect(labels()).toEqual(["Akiha", "Arc", "Hisui", "Mech-Hisui", "Sion", "Boss Arc", "Hermes"]);
    expect([...host.querySelectorAll(".combo-heading")].map((h) => h.textContent)).toEqual(["Characters", "Specials"]);
    expect(options().filter((o) => o.getAttribute("aria-selected") === "true").map((o) => o.textContent)).toEqual(["Akiha"]);
    expect(active()).toBe("Akiha");
  });

  it("highlights the current option, not the first, when it is further down", () => {
    combo.setValue("sion");
    input().focus();
    expect(active()).toBe("Sion");
  });

  it("groups its options under their headings", () => {
    input().focus();
    const groupEls = [...host.querySelectorAll('[role="group"]')];
    expect(groupEls).toHaveLength(2);
    for (const g of groupEls) {
      const heading = document.getElementById(g.getAttribute("aria-labelledby")!);
      expect(heading?.textContent).toBeTruthy();
    }
  });

  it("opens on a click and on the arrow button, and the arrow closes it again", () => {
    input().click(); // jsdom's click() does not focus; the browser's does, and the focus handler opens too
    expect(isOpen()).toBe(true);
    input().focus();
    input().blur();
    expect(isOpen()).toBe(false);
    const toggle = host.querySelector<HTMLButtonElement>(".combo-toggle")!;
    toggle.click();
    expect(isOpen()).toBe(true);
    expect(document.activeElement).toBe(input());
    toggle.click();
    expect(isOpen()).toBe(false);
  });

  it("opens on Down and Up when closed", () => {
    input().focus();
    press("Escape");
    expect(isOpen()).toBe(false);
    expect(press("ArrowDown").defaultPrevented).toBe(true);
    expect(isOpen()).toBe(true);
    press("Escape");
    press("ArrowUp");
    expect(isOpen()).toBe(true);
  });

  it("does not open when disabled", () => {
    combo.setDisabled(true);
    input().click();
    expect(isOpen()).toBe(false);
  });
});

describe("typing narrows the list", () => {
  it("shows names that contain the text, those starting with it first, and highlights the first", () => {
    input().focus();
    type("arc");
    expect(labels()).toEqual(["Arc", "Boss Arc"]);
    expect(active()).toBe("Arc");
    type("his");
    expect(labels()).toEqual(["Hisui", "Mech-Hisui"]);
    expect(active()).toBe("Hisui");
  });

  it("ignores case and spaces", () => {
    input().focus();
    type("MECH hisui");
    expect(labels()).toEqual([]); // the hyphen is not a space, so "mech hisui" is not "mech-hisui"
    type("mech-hi sui");
    expect(labels()).toEqual(["Mech-Hisui"]);
  });

  it("keeps the group headings that still have matches", () => {
    input().focus();
    type("arc");
    expect([...host.querySelectorAll(".combo-heading")].map((h) => h.textContent)).toEqual(["Characters", "Specials"]);
    type("herm");
    expect([...host.querySelectorAll(".combo-heading")].map((h) => h.textContent)).toEqual(["Specials"]);
  });

  it("opens the list if the user types while it is shut", () => {
    input().focus();
    press("Escape");
    type("si");
    expect(isOpen()).toBe(true);
    expect(labels()).toEqual(["Sion"]);
  });

  it("announces the number of matches", () => {
    input().focus();
    type("arc");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("2 matches");
    type("sion");
    expect(host.querySelector('[role="status"]')!.textContent).toBe("1 match");
  });
});

// An option can carry other names it is found by.
describe("other names an option is found by (terms)", () => {
  beforeEach(() => {
    combo.setGroups([
      {
        label: null,
        options: [
          { value: "one", label: "Shown One", terms: ["Hidden Alpha", "zz1"] },
          { value: "two", label: "Another Two", terms: ["Beta Alpha", "xzz"] },
          { value: "three", label: "Third" },
        ],
      },
    ]);
  });

  it("finds an option by a term, showing only its label", () => {
    input().focus();
    type("hidden");
    expect(labels()).toEqual(["Shown One"]);
    type("zz1");
    expect(labels()).toEqual(["Shown One"]);
    expect(host.textContent).not.toContain("Hidden Alpha");
  });

  it("still finds by the label, and a term that starts with the text counts as starting with it", () => {
    input().focus();
    type("shown");
    expect(labels()).toEqual(["Shown One"]);
    type("alpha"); // inside both options' terms: alphabetical by label
    expect(labels()).toEqual(["Another Two", "Shown One"]);
    type("beta");
    expect(labels()).toEqual(["Another Two"]);
    type("zz"); // starts a term of "Shown One", only inside one of "Another Two": the start comes first
    expect(labels()).toEqual(["Shown One", "Another Two"]);
  });

  it("an option without terms matches by its label only, as before", () => {
    input().focus();
    type("hidden");
    expect(labels()).not.toContain("Third");
  });
});

describe("no match", () => {
  it("shows a plain 'No match' line, with no options, and Enter picks nothing", () => {
    input().focus();
    type("zzq");
    expect(options()).toHaveLength(0);
    expect(list().textContent).toBe("No match");
    expect(active()).toBeNull();
    expect(press("Enter").defaultPrevented).toBe(true);
    expect(picks).toEqual([]);
    expect(isOpen()).toBe(true);
    expect(host.querySelector('[role="status"]')!.textContent).toBe("No match");
  });

  it("arrows do nothing and do not throw with no options", () => {
    input().focus();
    type("zzq");
    expect(() => press("ArrowDown")).not.toThrow();
    expect(() => press("ArrowUp")).not.toThrow();
    expect(active()).toBeNull();
  });
});

describe("keys", () => {
  it("Down and Up move the highlight and wrap at both ends", () => {
    input().focus(); // current: Akiha, first
    press("ArrowDown");
    expect(active()).toBe("Arc");
    press("ArrowUp");
    press("ArrowUp");
    expect(active()).toBe("Hermes"); // wrapped to the last
    press("ArrowDown");
    expect(active()).toBe("Akiha"); // and back to the first
  });

  it("Down and Up are consumed by the field, so the page does not also act on them", () => {
    input().focus();
    expect(press("ArrowDown").defaultPrevented).toBe(true);
    expect(press("ArrowUp").defaultPrevented).toBe(true);
  });

  it("Enter picks the highlighted option, closes the list and shows its name", () => {
    input().focus();
    press("ArrowDown");
    press("ArrowDown"); // Hisui
    expect(press("Enter").defaultPrevented).toBe(true);
    expect(picks).toEqual(["hisui"]);
    expect(isOpen()).toBe(false);
    expect(input().value).toBe("Hisui");
  });

  it("Enter after typing picks the first match", () => {
    input().focus();
    type("arc");
    press("Enter");
    expect(picks).toEqual(["arc"]);
    expect(input().value).toBe("Arc");
  });

  it("picking the current option again closes the list and calls nothing", () => {
    input().focus();
    press("Enter"); // Akiha is highlighted and current
    expect(picks).toEqual([]);
    expect(isOpen()).toBe(false);
    expect(input().value).toBe("Akiha");
  });

  it("Enter with the list shut is left to the page", () => {
    input().focus();
    press("Escape");
    expect(press("Enter").defaultPrevented).toBe(false);
  });

  it("Escape closes the list, puts the current name back, and stops there", () => {
    input().focus();
    type("zzq");
    const page = vi.fn();
    document.addEventListener("keydown", page, { once: true });
    const e = press("Escape");
    expect(e.defaultPrevented).toBe(true);
    expect(page).not.toHaveBeenCalled(); // stopPropagation: the page's own Escape does not also run
    document.removeEventListener("keydown", page);
    expect(isOpen()).toBe(false);
    expect(input().value).toBe("Akiha");
    expect(document.activeElement).toBe(input());
    expect(picks).toEqual([]);
  });

  it("Escape with the list shut goes on to the page", () => {
    input().focus();
    press("Escape");
    const page = vi.fn();
    document.addEventListener("keydown", page, { once: true });
    press("Escape");
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("ignores keys while an IME composes and with Ctrl or Meta held", () => {
    input().focus();
    press("Escape");
    expect(press("ArrowDown", { isComposing: true }).defaultPrevented).toBe(false);
    expect(press("ArrowDown", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(isOpen()).toBe(false);
  });
});

describe("it only ever holds a real option", () => {
  it("leaving the field without picking puts the current name back and picks nothing", () => {
    input().focus();
    type("arc");
    input().blur();
    expect(isOpen()).toBe(false);
    expect(input().value).toBe("Akiha");
    expect(picks).toEqual([]);
  });

  it("a click on an option picks it and the mouse-down does not take focus off the field", () => {
    input().focus();
    const target = options().find((o) => o.textContent === "Boss Arc")!;
    const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    target.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true); // keeps focus (and so the open list) until the click lands
    target.click();
    expect(picks).toEqual(["b_arc"]);
    expect(input().value).toBe("Boss Arc");
    expect(isOpen()).toBe(false);
  });

  it("setValue shows the new name, and setGroups keeps it", () => {
    combo.setValue("sion");
    expect(input().value).toBe("Sion");
    combo.setGroups([{ label: null, options: [{ value: "sion", label: "Sion Atlasia" }] }]);
    expect(input().value).toBe("Sion Atlasia");
    expect(picks).toEqual([]); // setValue never calls back
  });

  it("setValue does not overwrite what the user is typing", () => {
    input().focus();
    type("ar");
    combo.setValue("hisui");
    expect(input().value).toBe("ar");
    input().blur();
    expect(input().value).toBe("Hisui");
  });
});

describe("Tab and Shift+Tab with the list open (T1)", () => {
  for (const shiftKey of [false, true]) {
    const name = shiftKey ? "Shift+Tab" : "Tab";
    it(`${name}: the field lets the browser move focus, and the blur it causes closes the list, restores the name and picks nothing`, () => {
      input().focus();
      type("hi");
      expect(isOpen()).toBe(true);
      // The key is not swallowed: no preventDefault, so the browser does its own focus move.
      expect(press("Tab", { shiftKey }).defaultPrevented).toBe(false);
      // jsdom does not move focus on Tab; this is the blur the browser then fires on the field.
      input().blur();
      expect(isOpen()).toBe(false);
      expect(list().hidden).toBe(true);
      expect(input().value).toBe("Akiha");
      expect(picks).toEqual([]);
    });
  }

  it("with the list shut, Tab is not touched either", () => {
    input().focus();
    press("Escape");
    expect(press("Tab").defaultPrevented).toBe(false);
  });
});

describe("typing after a pick replaces the name (T2)", () => {
  const selectedAll = () => input().selectionStart === 0 && input().selectionEnd === input().value.length && input().value.length > 0;

  it("selects the field's text when it takes focus", () => {
    input().focus();
    expect(selectedAll()).toBe(true);
  });

  it("selects the new name after a pick when focus stays (the frame data page)", () => {
    input().focus();
    press("ArrowDown");
    press("ArrowDown");
    press("Enter");
    expect(input().value).toBe("Hisui");
    expect(document.activeElement).toBe(input());
    expect(selectedAll()).toBe(true);
  });

  it("selects the name after picking the current option again, and after a click pick", () => {
    input().focus();
    press("Enter");
    expect(selectedAll()).toBe(true);
    input().click();
    options().find((o) => o.textContent === "Hermes")!.click();
    expect(input().value).toBe("Hermes");
    expect(selectedAll()).toBe(true);
  });

  it("selects the name after Escape", () => {
    input().focus();
    type("zz");
    press("Escape");
    expect(selectedAll()).toBe(true);
  });

  it("with blurAfterPick, focus leaves the field after a pick and nothing else changes", () => {
    setup({ blurAfterPick: true });
    input().focus();
    type("sion");
    press("Enter");
    expect(picks).toEqual(["sion"]);
    expect(input().value).toBe("Sion");
    expect(document.activeElement).not.toBe(input());
    expect(isOpen()).toBe(false);
  });
});

describe("in the order given (inOrder)", () => {
  it("lists the options as given, and narrows them keeping that order, names that start with the text first", () => {
    setup({ inOrder: true });
    input().focus();
    expect(labels()).toEqual(["Sion", "Akiha", "Hisui", "Mech-Hisui", "Arc", "Boss Arc", "Hermes"]);
    type("i");
    expect(labels()).toEqual(["Sion", "Akiha", "Hisui", "Mech-Hisui"]);
    type("h");
    expect(labels()).toEqual(["Hisui", "Akiha", "Mech-Hisui", "Hermes"]);
  });
});
