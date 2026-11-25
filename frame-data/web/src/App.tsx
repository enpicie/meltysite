/**
 * The frame data page: loads every item once, then picks a character and moon
 * from the URL (?char=akiha&moon=crescent&q=5a) so any view can be linked.
 * Read-only: nothing here writes anywhere.
 */
import { SITE_NAME } from "meltysite-site-shared/config";
import { SiteNav } from "meltysite-site-shared/SiteNav";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FrameDataResponse } from "../../shared/types.ts";
import { fetchFrameData } from "./api.ts";
import { CharacterList } from "./components/CharacterList.tsx";
import { MoveCard } from "./components/MoveCard.tsx";
import { ToolBar } from "./components/ToolBar.tsx";
import {
  displayName,
  groupCharacters,
  moonLabel,
  moonSlug,
  moveLabels,
  moveMatches,
  parseViewState,
  resolveSelection,
  viewStateSearch,
  wikiPage,
  type Character,
  type ViewState,
} from "./model.ts";

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: FrameDataResponse };

export function App() {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<ViewState>(() => parseViewState(window.location.search));

  useEffect(() => {
    const controller = new AbortController();
    setLoad({ status: "loading" });
    fetchFrameData(controller.signal)
      .then((data) => setLoad({ status: "ready", data }))
      .catch((error: Error) => {
        if (error.name !== "AbortError") setLoad({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [attempt]);

  // Back/forward restores the character, moon and search in the URL.
  useEffect(() => {
    const onPop = () => setView(parseViewState(window.location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback((next: ViewState, mode: "push" | "replace") => {
    const url = `${window.location.pathname}${viewStateSearch(next)}${window.location.hash}`;
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
    setView(next);
  }, []);

  const characters = useMemo(() => (load.status === "ready" ? groupCharacters(load.data.items) : []), [load]);
  const selection = useMemo(() => resolveSelection(characters, view), [characters, view]);

  // Rewrite a missing or unknown char/moon to what is actually shown, so the URL is always shareable.
  useEffect(() => {
    if (!selection) return;
    const char = selection.character.slug;
    const moon = moonSlug(selection.item.moon);
    if (view.char !== char || view.moon !== moon) navigate({ ...view, char, moon }, "replace");
  }, [selection, view, navigate]);

  useEffect(() => {
    document.title = selection
      ? `${selection.character.label} · ${moonLabel(selection.item.moon)} · Frame data · ${SITE_NAME}`
      : `Frame data · ${SITE_NAME}`;
  }, [selection]);

  const hrefFor = useCallback(
    (character: Character) => {
      const moon = selection && character.items.some((it) => it.moon === selection.item.moon) ? moonSlug(selection.item.moon) : null;
      return viewStateSearch({ char: character.slug, moon, q: view.q }) || "?";
    },
    [selection, view.q],
  );

  // Switching character keeps the moon when that character has it.
  const selectCharacter = (character: Character) => {
    const keep = selection && character.items.some((it) => it.moon === selection.item.moon);
    navigate({ ...view, char: character.slug, moon: keep ? moonSlug(selection!.item.moon) : null }, "push");
  };

  return (
    <>
      <a className="skip-link" href="#moves">Skip to moves</a>
      <div className="shell">
      <SiteNav current="frame-data" />
      <div className="view">
      {load.status === "loading" && (
        <main className="state gutter" role="status">
          <p>Loading frame data…</p>
        </main>
      )}
      {load.status === "error" && (
        <main className="state gutter">
          <div role="alert">
            <h1>Frame data couldn't load</h1>
            <p className="muted">{load.message}</p>
          </div>
          <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </main>
      )}
      {load.status === "ready" && !selection && (
        <main className="state gutter">
          <h1>No frame data yet</h1>
          <p className="muted">The table is empty. Check back soon.</p>
        </main>
      )}
      {load.status === "ready" && selection && (
        <main className="tool">
          <ToolBar
            characters={characters}
            character={selection.character}
            moon={selection.item.moon}
            query={view.q}
            onCharacter={(name) => selectCharacter(characters.find((c) => c.name === name)!)}
            onMoon={(moon) => navigate({ ...view, moon: moonSlug(moon) }, "push")}
            onQuery={(q) => navigate({ ...view, q }, "replace")}
          />
          <CharacterList
            characters={characters}
            selected={selection.character.name}
            hrefFor={hrefFor}
            onSelect={selectCharacter}
          />
          <MovesPane
            characterName={selection.character.name}
            moon={selection.item.moon}
            moves={selection.item.moves}
            query={view.q}
            generatedAt={load.data.generatedAt}
          />
        </main>
      )}
      </div>
      </div>
    </>
  );
}

function MovesPane(props: { characterName: string; moon: string; moves: FrameDataResponse["items"][number]["moves"]; query: string; generatedAt: string }) {
  const { moves, query } = props;
  const labels = useMemo(() => moveLabels(moves), [moves]);
  const shown = useMemo(
    () => moves.map((move, index) => ({ move, index })).filter(({ move }) => moveMatches(move, query)),
    [moves, query],
  );
  const updated = props.generatedAt ? new Date(props.generatedAt) : null;
  return (
    <section className="moves-pane gutter" id="moves" tabIndex={-1} aria-labelledby="moves-heading">
      <div className="moves-head">
        <h2 id="moves-heading">
          {displayName(props.characterName)} <span className="moon-name">{moonLabel(props.moon)}</span>
        </h2>
        <p className="count muted" aria-live="polite">
          {query.trim()
            ? `${shown.length} of ${moves.length} moves match “${query.trim()}”`
            : `${moves.length} moves`}
        </p>
      </div>
      {shown.length > 0 ? (
        <div className="moves">
          {shown.map(({ move, index }) => (
            <MoveCard key={index} id={`move-${index}`} move={move} label={labels[index]!} />
          ))}
        </div>
      ) : (
        <p className="no-match">{moves.length ? "No moves match. Try fewer characters, or clear the search." : "No moves recorded for this moon."}</p>
      )}
      <p className="source muted">
        Frame data and hitbox images from the{" "}
        <a href={wikiPage(props.characterName, props.moon)} target="_blank" rel="noopener noreferrer">Mizuumi wiki</a>
        {updated && !Number.isNaN(updated.getTime()) && <>. Read {updated.toLocaleString()}</>}.
      </p>
    </section>
  );
}
