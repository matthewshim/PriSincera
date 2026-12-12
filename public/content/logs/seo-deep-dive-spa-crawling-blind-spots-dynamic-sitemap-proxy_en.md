# Dynamic Sitemap for React SPA

## 1. New Posts Were Missing from the Sitemap

PriSincera is a single-page app built with React and Vite. We kept publishing, but the sitemap listed only four old URLs. The server already had a dynamic sitemap route, yet an outdated sitemap.xml left in the build output was answering first. Titles and descriptions, which should differ from post to post, were also the same everywhere.

This post records how we fixed both on the Express server. A sitemap tells search engines which URLs exist. It does not guarantee that they will be indexed.

---

## 2. The 3 Major SEO Barriers Discovered and Disruptive Analysis

### [Barrier 1] The Static File Counterattack: Dynamic Sitemap Intrusion (Sitemap Interception)
*   **Discovery**: The backend `server.mjs` was perfectly designed with a `/sitemap.xml` router that parsed Firestore and GCS data in real-time to provide a list of the latest publication dates.
*   **Blind Spot**: However, a static `sitemap.xml` file with only 4 main paths, manually placed in the `public/` folder at the project root, remained. The Vite build system copies files from the `public/` folder to the build output (`dist/`).
*   **Malfunctioning Flow**:
    ```
    [Googlebot's request for /sitemap.xml]
           │
           ▼
    [Express server's express.static(DIST_DIR)] ──► Physical file dist/sitemap.xml found successfully!
           │
           ▼ (Response completed and blocked before reaching dynamic sitemap.xml router)
    [Delivering the old static sitemap.xml with 4 entries]
    ```
    Consequently, crawlers had no way of discovering the dozens of newly published Daily Digest contents each day.

### [Barrier 2] Missing Indexing for Individual Builders Log Articles
*   **Discovery**: Even with the dynamic sitemap router operational, it only collected `daily` dates, completely **excluding the unique slugs of detailed technical analysis articles (e.g., `/builders-log/prisincera-web-service-security-audit-remediation-report`) from the collection target.**
*   **Blind Spot**: The most valuable content on our platform, ideal for driving organic search keyword inflow (Long-tail keywords), was fundamentally missing from the indexing queue.

### [Barrier 3] Uniform Meta Thumbnails (OG Tags) on Social Sharing
*   **Discovery**: When sharing specific technical troubleshooting articles on platforms like Facebook, LinkedIn, Slack, or KakaoTalk, the unique Korean/English titles of those articles were not displayed. Instead, only the representative landing information (`Builders Log — Record of Service Construction | PriSincera`) was consistently generated as the meta card.
*   **Blind Spot**: This issue occurred because the backend's SPA Fallback proxy did not match detailed data for sub-paths under `/builders-log` and instead returned a uniform fallback value. This was a critical factor in lowering the Click-Through Rate (CTR) for users who saw the links.

---

## 3. Engineering Solution: Breaking Down Barriers

### 1) Physical Destruction of the Static Interceptor
First, the `public/sitemap.xml` file, which was obstructing crawling robots, was **physically deleted** (`git rm`). With the static file removed, `/sitemap.xml` requests are no longer blocked at the file serving stage and naturally **fall through** to the next middleware: the **dynamic sitemap router**.

### 2) Vertical Expansion of Sitemap.xml Dynamic Collection Scope
Upon server startup, the `src/data/buildersLogMeta.json` metadata is loaded into memory and cached. `server.mjs` was refactored to **dynamically append the unique URLs of all Builders Log articles** when generating the sitemap buffer.

```javascript
// server.mjs Backend Sitemap Builder
// Add builders log chapters dynamically
for (const chapter of buildersLog) {
  if (chapter.slug) {
    xml += `  <url>\n    <loc>${baseUrl}/builders-log/${chapter.slug}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
  }
}
```

### 3) Advanced Dynamic SEO Proxy for Crawlers
Before sending the `index.html` responded by the Single Page Application (SPA), the SEO proxy logic was enhanced. The backend now "hacks" the slug of the called URL to **dynamically inject (HTML Injection) the localized actual title and description of that episode** before dispatching the response.

```javascript
// server.mjs SEO Proxy
} else if (req.originalUrl.startsWith('/builders-log')) {
  const logMatch = req.originalUrl.match(/^\/builders-log\/([a-zA-Z0-9-_]+)/);
  if (logMatch) {
    const slug = logMatch[1];
    const article = buildersLog.find(a => a.slug === slug);
    if (article) {
      const getLocaleVal = (obj) => {
        if (!obj) return '';
        return typeof obj === 'object' ? (obj[req.locale] || obj['ko'] || '') : obj;
      };
      title = `${getLocaleVal(article.title)} | Builder's Log`;
      description = getLocaleVal(article.description).substring(0, 150) + '...';
    }
  }
}
```
This allows crawlers to accurately index **perfectly complete individual meta tags** by reading raw HTML, without the need for complex JavaScript parsing and execution.

---

## 4. Results and Marketing Insights
Through this seemingly minor yet critical architectural overhaul, PriSincera gained the following business advantages:

1.  **A sitemap that updates itself**: The URLs of new posts and newsletters now enter the sitemap automatically, without manual registration. Being in the sitemap does not guarantee indexing.
2.  **Share cards per post**: When a technical post is shared on LinkedIn or Twitter, the card shows that post's own title and description.
3.  **Meta tags per language**: Since November 26, 2026, each language has its own URL (`?lang=en`, `?lang=ja`), and each URL returns the title and description in that language.

What we fixed at this point was the sitemap and the meta tags. We added the post body to the first HTML the server sends on December 7, 2026.