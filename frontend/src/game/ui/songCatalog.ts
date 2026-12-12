import { defaultFilter } from "cmdk";
import type { GameLevel } from "../core/GameLevel";
import { creditGroups, type SongPerson } from "../core/SongCredits";

export const allModels = "all";
const normalize = (text: string) => text.normalize("NFKC").trim().toLowerCase();

export function matchesName(person: SongPerson, query: string) {
  const term = normalize(query);
  return [person.name, person.shortName, ...(person.aliases ?? [])].some(name => name && normalize(name).includes(term));
}

export function songByline(level: GameLevel) {
  const people = level.song && creditGroups(level.song)[0]?.people;
  if (!people) return { full: "未署名", text: "未署名" };
  const full = people.map(person => person.name).join("、");
  const names = people.map(person => person.shortName ?? person.name);
  const text = names.join("、");
  const compact = names.length > 2 || (names.length === 2 && text.length > 26);
  return { full, text: compact ? `${names[0]} 等 ${names.length} 人` : text };
}

export function createSongCatalog(levels: readonly GameLevel[]) {
  const people = new Map<string, SongPerson>();
  const entries = levels.map(level => {
    const ids = new Set<string>();
    for (const { people: group } of level.song ? creditGroups(level.song) : []) {
      for (const person of group) {
        people.set(person.id, person);
        ids.add(person.id);
      }
    }
    return { level, ids };
  });
  const authors = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));

  return function filterSongs(query: string, author: string, model: string) {
    const term = normalize(query);
    const matchingPeople = new Set(authors.filter(person => term && matchesName(person, term)).map(person => person.id));
    const results = term ? entries.map(entry => {
      const title = normalize(entry.level.title);
      const score = title === term ? 2 : Math.max(defaultFilter(title, term),
        [...entry.ids].some(id => matchingPeople.has(id)) ? 1 : 0);
      return { entry, score };
    }).filter(item => item.score > 0).sort((a, b) => b.score - a.score).map(item => item.entry) : entries;

    // Each menu counts levels satisfying the other controls, including every arrangement.
    const authorCounts = new Map<string, number>();
    const levelsForModelFilter: GameLevel[] = [];
    const songs: GameLevel[] = [];
    let allAuthorsCount = 0;
    for (const { level, ids } of results) {
      const matchesAuthor = !author || ids.has(author);
      if (matchesAuthor) levelsForModelFilter.push(level);
      if (model !== allModels && level.creatorModel !== model) continue;
      allAuthorsCount++;
      for (const id of ids) authorCounts.set(id, (authorCounts.get(id) ?? 0) + 1);
      if (matchesAuthor) songs.push(level);
    }
    const authorOptions = [{ id: "", name: "全部作者", count: allAuthorsCount },
      ...authors.filter(person => authorCounts.has(person.id) || person.id === author)
        .map(person => ({ ...person, count: authorCounts.get(person.id) ?? 0 }))];
    return { songs, authorOptions, levelsForModelFilter, searchCount: results.length };
  };
}
