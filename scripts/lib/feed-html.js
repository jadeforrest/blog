/** A post's MDX body as the HTML that goes in the RSS feed. */

import { marked } from 'marked';
import { absoluteImageSrcs, replaceImageComponents } from './post-images.js';

export function postToFeedHtml(body, slug) {
  const markdown = replaceImageComponents(body, slug)
    .replace(/^import\s+.*?from\s+['"].*?['"];?\s*$/gm, '')
    // Other JSX/HTML tags go, but their content stays.
    .replace(/<(?!img\b)\/?\w+[^>]*>/g, '');
  return absoluteImageSrcs(marked.parse(markdown), slug);
}
