export type SongPerson = {
  id: string;
  name: string;
  shortName?: string;
  aliases?: readonly string[];
};

export type SongCredits = {
  id: string;
  artists?: readonly SongPerson[];
  composers?: readonly SongPerson[];
  lyricists?: readonly SongPerson[];
  /** Use for joint songwriting credits without a separate music/lyrics split. */
  writers?: readonly SongPerson[];
};

export const songRoles = {
  artists: "艺人", composers: "作曲", lyricists: "作词", writers: "词曲",
} as const;

export function creditGroups(song: SongCredits) {
  return (Object.keys(songRoles) as (keyof typeof songRoles)[]).flatMap(role => {
    const people = song[role];
    return people?.length ? [{ label: songRoles[role], people }] : [];
  });
}
