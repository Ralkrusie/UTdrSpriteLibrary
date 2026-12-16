// Match the desktop encoder's nearest-even rounding, including half-pixels.
export function scaledPixels(pixels, scale) {
  const value = pixels * scale, whole = Math.floor(value);
  return Math.max(1, value - whole === .5 ? whole + whole % 2 : Math.round(value));
}

export function outputSize(sprite, scale) {
  return {width: scaledPixels(sprite.width, scale), height: scaledPixels(sprite.height, scale)};
}

const names = new Intl.Collator(undefined, {numeric: true, sensitivity: 'base'});
const order = {
  name: (a,b) => names.compare(a.name,b.name),
  area: (a,b) => a.width*a.height - b.width*b.height,
  frames: (a,b) => a.count - b.count,
};

export function matchingSprites(all, {search, chapter, multi, different, favorites, ranges, sort}) {
  const include = [], exclude = [];
  for (const term of search.trim().toLowerCase().split(/\s+/)) {
    if (term.startsWith('-') && term.length > 1) exclude.push(term.slice(1));
    else if (term) include.push(term);
  }
  const counts = new Map();
  if (different) {
    for (const item of all) counts.set(item.name, (counts.get(item.name) || 0) + 1);
  }
  const result = all.filter(item => {
    if (chapter && !item.chapters.includes(chapter)) return false;
    if (multi && item.count <= 1) return false;
    if (different && counts.get(item.name) <= 1) return false;
    if (favorites && !favorites.has(item.id)) return false;
    for (const {key,min,max} of ranges) {
      if (item[key] < min || item[key] > max) return false;
    }
    if (!include.length && !exclude.length) return true;
    const name = item.name.toLowerCase();
    return include.every(term => name.includes(term)) && !exclude.some(term => name.includes(term));
  });
  if (sort !== 'catalog') {
    const [key,direction] = sort.split('-'), compare = order[key];
    result.sort(direction === 'desc' ? (a,b) => compare(b,a) : compare);
  }
  return result;
}
