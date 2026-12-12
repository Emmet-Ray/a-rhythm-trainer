import { isDeepStrictEqual } from 'node:util';

export function validateSongCredits(levels, roles) {
  const people = new Map(), songs = new Map(), errors = [];
  const validText = value => typeof value === 'string' && value.length && value === value.trim();
  const validId = value => validText(value) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
  for (const { id, category, song } of levels) {
    if (category === 'rhythm') continue;
    if (!validId(song?.id)) {
      errors.push(`${id}: missing or invalid song.id`);
      continue;
    }
    if (songs.has(song.id) && !isDeepStrictEqual(songs.get(song.id), song)) {
      errors.push(`${id}: conflicting credits for song ${song.id}`);
    }
    songs.set(song.id, song);
    if (!roles.some(role => song[role]?.length)) errors.push(`${id}: missing song credits`);
    for (const role of roles) {
      const group = song[role];
      if (group === undefined) continue;
      if (!Array.isArray(group) || !group.length) {
        errors.push(`${id}: song.${role} must be a non-empty array`);
        continue;
      }
      const seen = new Set();
      for (const person of group) {
        if (!validId(person?.id) || !validText(person.name) ||
            (person.shortName !== undefined && !validText(person.shortName)) ||
            (person.aliases !== undefined && (!Array.isArray(person.aliases) || !person.aliases.every(validText)))) {
          errors.push(`${id}: invalid id, name, shortName or aliases in song.${role}`);
          continue;
        }
        if (seen.has(person.id)) errors.push(`${id}: duplicate ${person.id} in song.${role}`);
        seen.add(person.id);
        if (people.has(person.id) && !isDeepStrictEqual(people.get(person.id), person)) {
          errors.push(`${id}: conflicting name, shortName or aliases for ${person.id}`);
        }
        people.set(person.id, person);
      }
    }
  }
  return errors;
}
