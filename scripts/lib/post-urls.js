/**
 * A post's images and links as absolute URLs, for outputs read away from the site: the RSS feed
 * (feed-html.js) and Kit emails (kit-mdx-to-html.js). copy-post-images.js publishes each post's
 * images at /<slug>/<file>, so those URLs stay valid across builds, unlike Astro's hashed ones.
 */

import { mapImageSrcs, SITE_URL } from './email-image-links.js';

/** `slug`'s images by the name the post imports them under: { myImage: 'my-image.jpg' }. */
function importedImages(mdx) {
  const imports = mdx.matchAll(/^import\s+(\w+)\s+from\s+['"]\.\/([^'"]+)['"]/gm);
  return new Map([...imports].map(([, name, file]) => [name, file]));
}

/**
 * `mdx` with each `<Image src={name} ... />` as a plain <img> tag with an absolute URL. One
 * whose name isn't imported is dropped, since there is no file to point at.
 */
export function replaceImageComponents(mdx, slug) {
  const images = importedImages(mdx);
  return mdx.replace(/<Image\s([^>]*?)\/?>(?:<\/Image>)?/g, (_match, attrs) => {
    const file = images.get(attrs.match(/src=\{(\w+)\}/)?.[1]);
    if (!file) return '';
    const alt = attrs.match(/alt=(["'])(.*?)\1/s)?.[2] ?? '';
    const width = attrs.match(/width=[{"'](\d+)/)?.[1];
    const quoted = alt.replace(/"/g, '&quot;');
    return `<img src="${SITE_URL}/${slug}/${file}" alt="${quoted}"${width ? ` width="${width}"` : ''} />`;
  });
}

/** `html` with relative <img> srcs (from `![alt](file.png)`) pointing at the post's images. */
export function absoluteImageSrcs(html, slug) {
  return mapImageSrcs(html, (src) =>
    /^(https?:\/)?\//.test(src) ? src : `${SITE_URL}/${slug}/${src}`
  );
}

/** `html` with root-relative links given the domain, and relative ones the post's own folder. */
export function absoluteLinkHrefs(html, slug) {
  return html.replace(/<a([^>]*?)\shref="([^"]+)"/g, (match, before, href) => {
    if (/^((https?:)?\/\/|mailto:|tel:|#)/.test(href)) return match;
    const path = href.startsWith('/') ? href : `/${slug}/${href}`;
    return `<a${before} href="${SITE_URL}${path}"`;
  });
}
