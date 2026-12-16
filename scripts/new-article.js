#!/usr/bin/env node
const { saveArticle, VALID_SECTIONS } = require('../src/lib/content');

const [, , sectionArg, ...titleParts] = process.argv;
const title = titleParts.join(' ').trim();

if (!VALID_SECTIONS.includes(sectionArg) || !title) {
  console.log('Usage: npm run new -- <guides|traeleksikon|faq> "Article Title"');
  process.exit(1);
}

const created = saveArticle({
  section: sectionArg,
  title,
  description: `Kort SEO-beskrivelse af ${title}.`,
  category: sectionArg === 'traeleksikon' ? 'Træsorter' : 'Vejledning',
  keywords: [title.toLowerCase()],
  markdown: `## Hvad skal du vide om ${title}?\n\nSkriv dit indhold her.\n\n## Opsummering\n\n- Vigtigt punkt 1\n- Vigtigt punkt 2`,
  draft: false,
});

console.log(`Created ${created.url} -> content/${sectionArg}/${created.slug}.md`);
