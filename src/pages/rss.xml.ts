import rss from "@astrojs/rss";
import { getPublishedPosts } from "../utils/posts";
import type { APIContext } from "astro";
import { postToFeedHtml } from "../../scripts/lib/feed-html.js";

// Newest posts only: with every post since 2007 the feed was 1.4 MB. Older ones are on the site.
const FEED_POSTS = 20;

export async function GET(context: APIContext) {
  const posts = (await getPublishedPosts()).slice(0, FEED_POSTS);

  return rss({
    title: "Jade Rubick - Engineering Leadership",
    description: "Engineering leadership blog by Jade Rubick",
    site: context.site || "https://www.rubick.com",
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description || "",
      pubDate: new Date(post.date),
      link: `/${post.slug}/`,
      content: postToFeedHtml(post.body ?? "", post.slug),
    })),
    customData: `<language>en-us</language>`,
  });
}
