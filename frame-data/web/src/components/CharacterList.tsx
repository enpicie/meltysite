import type { MouseEvent } from "react";
import type { Character } from "../model.ts";

/** A plain left click navigates in place; modified clicks open the link as usual. */
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

/** The left column: real links, so each character can be opened or shared directly. */
export function CharacterList(props: {
  characters: Character[];
  selected: string;
  hrefFor: (character: Character) => string;
  onSelect: (character: Character) => void;
}) {
  return (
    <nav className="charlist" aria-label="Characters">
      <ul>
        {props.characters.map((character) => {
          const current = character.name === props.selected;
          return (
            <li key={character.name}>
              <a
                className={`char${current ? " active" : ""}`}
                href={props.hrefFor(character)}
                aria-current={current ? "true" : undefined}
                onClick={(event) => {
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  props.onSelect(character);
                }}
              >
                {character.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
