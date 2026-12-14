"use client";

type DeckWithFolder = { id: string; folderPath?: string | null };

/** Quick "pick a whole folder" buttons for deck dropdowns (includes subfolders). */
export function FolderPicks({
  decks,
  onPick,
}: {
  decks: DeckWithFolder[];
  onPick: (deckIds: string[], folderName: string) => void;
}) {
  const paths = Array.from(
    new Set(
      decks.flatMap((d) => {
        if (!d.folderPath) return [];
        const parts = d.folderPath.split(" / ");
        return parts.map((_, i) => parts.slice(0, i + 1).join(" / "));
      })
    )
  ).sort();
  if (paths.length === 0) return null;
  return (
    <div className="px-3 py-2 border-t">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1.5">Folders</div>
      <div className="flex flex-wrap gap-1.5">
        {paths.map((path) => {
          const ids = decks
            .filter((d) => d.folderPath === path || d.folderPath?.startsWith(`${path} / `))
            .map((d) => d.id);
          const name = path.split(" / ").slice(-1)[0];
          return (
            <button
              key={path}
              type="button"
              title={path}
              onClick={() => onPick(ids, name)}
              className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {name} <span className="opacity-60">· {ids.length}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
