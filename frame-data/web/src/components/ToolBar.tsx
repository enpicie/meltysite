import { Combobox } from "meltysite-site-shared/combobox";
import { useId, useLayoutEffect, useRef } from "react";
import { moonLabel, moonsForBar, type Character } from "../model.ts";
import { MOON_ICONS } from "../moonIcons.ts";

/**
 * The bar across the top of the tool: character · moon · search. The page's h1 sits
 * here for assistive technology only (visually hidden since 2026-11-25: the sidebar
 * already marks the page). The character field is the one way to pick a character:
 * the shared combobox from site-shared, mounted into the host div below.
 */
export function ToolBar(props: {
  characters: Character[];
  character: Character;
  moon: string;
  query: string;
  onCharacter: (name: string) => void;
  onMoon: (moon: string) => void;
  onQuery: (query: string) => void;
}) {
  const id = useId();
  const bar = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<Combobox | null>(null);
  // The combobox calls whatever this holds at pick time, so it never needs rebuilding.
  const onCharacter = useRef(props.onCharacter);
  onCharacter.current = props.onCharacter;

  // The field owns the DOM inside `host`; React renders nothing there. Mount it once, then
  // keep its options and current value in step with the props (options first: the value is
  // shown by looking up its label).
  useLayoutEffect(() => {
    const combobox = new Combobox(host.current!, { label: "Character", onPick: (name) => onCharacter.current(name) });
    field.current = combobox;
    return () => {
      combobox.destroy();
      field.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    field.current?.setGroups([{ label: null, options: props.characters.map((c) => ({ value: c.name, label: c.label })) }]);
  }, [props.characters]);
  useLayoutEffect(() => {
    field.current?.setValue(props.character.name);
  }, [props.character.name, props.characters]);

  // The bar wraps at some widths; publish its real height so the skip-link target
  // (the moves pane) scrolls to just below it.
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--toolbar-h", `${Math.ceil(element.getBoundingClientRect().height)}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--toolbar-h");
    };
  }, []);

  return (
    <div className="toolbar gutter" ref={bar}>
      <h1 className="sr-only">Frame data</h1>
      <div className="char-select" ref={host} />
      <fieldset className="moons">
        <legend className="sr-only">Moon</legend>
        {moonsForBar(props.character.items).map((item) => {
          const name = moonLabel(item.moon);
          const icon = MOON_ICONS[item.moon];
          return (
            <label key={item.moon} className="moon" title={name}>
              <input
                type="radio"
                name={`${id}-moon`}
                value={item.moon}
                aria-label={name}
                checked={item.moon === props.moon}
                onChange={() => props.onMoon(item.moon)}
              />
              {/* Visual only: the radio's accessible name is the full moon name. */}
              <span className="moon-face" aria-hidden="true">
                {icon ? (
                  <>
                    <img className="moon-icon" src={icon.src} alt="" width={20} height={20} />
                    <span className="moon-letter">{icon.letter}</span>
                  </>
                ) : (
                  <span className="moon-letter">{name}</span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="search">
        <label className="sr-only" htmlFor={`${id}-search`}>Search moves by input</label>
        <input
          id={`${id}-search`}
          type="search"
          placeholder="Search moves (5A, 236C…)"
          value={props.query}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => props.onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && props.query) {
              e.preventDefault();
              props.onQuery("");
            }
          }}
        />
      </div>
    </div>
  );
}
