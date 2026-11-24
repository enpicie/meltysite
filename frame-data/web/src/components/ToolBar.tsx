import { useId, useLayoutEffect, useRef } from "react";
import { moonLabel, type Character } from "../model.ts";
import { MOON_ICONS } from "../moonIcons.ts";

/**
 * The bar across the top of the tool, as in the wireframe: title · character ·
 * moon · search. The character select is here at every width; on wide screens
 * the list column beside the moves is a second way to pick.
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

  // The bar wraps at some widths; publish its real height so the sticky list
  // column and the skip-link target sit just below it.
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
      <h1 className="tool-title">Frame data</h1>
      <div className="char-select">
        <label className="sr-only" htmlFor={`${id}-char`}>Character</label>
        <select id={`${id}-char`} value={props.character.name} onChange={(e) => props.onCharacter(e.target.value)}>
          {props.characters.map((c) => (
            <option key={c.name} value={c.name}>{c.label}</option>
          ))}
        </select>
      </div>
      <fieldset className="moons">
        <legend className="sr-only">Moon</legend>
        {props.character.items.map((item) => {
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
