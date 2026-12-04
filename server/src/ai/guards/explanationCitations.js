/** Inline statutory references must resolve to a source actually cited in sourceIds. */
export function validExplanationProse(prose, citedSources) {
  if (/(https?:|\b(?:CV\d+(?::S\d+)?|K\d+)\b|www\.|\[[^\]]+\]\(|\b(?:legally valid|legally binding|enforceable)\b)/i.test(prose)) return false;
  const references = prose.matchAll(/\b(section|article)s?\s*(\d+[a-z]?(?:\([\da-z]+\))*(?:\s*(?:,|and|&|to|[-–])\s*\d+[a-z]?(?:\([\da-z]+\))*)*)/gi);
  for (const [, kind, values] of references) {
    // Ranges can imply uncited intervening provisions; require explicit references.
    if (/[-–]|\bto\b/i.test(values)) return false;
    const numbers = values.match(/\d+[a-z]?(?:\([\da-z]+\))*/gi) || [];
    for (const number of numbers) {
      const found = citedSources.some(source => {
        if (source.sourceType !== 'ACT_SECTION') return false;
        const citation = source.citation;
        const section = String(citation.sectionNo).replace(/^(?:section|article)\s*/i, '').trim().toLowerCase();
        const article = /^article/i.test(citation.sectionNo) || /constitution/i.test(citation.actName);
        return section === number.toLowerCase() && (kind.toLowerCase() === 'article' ? article : !article);
      });
      if (!found) return false;
    }
  }
  return true;
}
