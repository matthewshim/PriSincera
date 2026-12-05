import { useEffect } from 'react';
import { brandTitle, DEFAULT_OG_IMAGE } from '../data/seoMeta.mjs';

export default function useSEO({ title, description, keywords, ogImage, ogUrl, noindex = false }) {
  useEffect(() => {
    // 1. Title (SSOT 포맷)
    const fullTitle = brandTitle(title);
    document.title = fullTitle;

    // Helper to safely set meta tags
    const setMeta = (name, property, content) => {
      let selector = name ? `meta[name="${name}"]` : `meta[property="${property}"]`;
      let tag = document.querySelector(selector);
      
      if (!tag) {
        tag = document.createElement('meta');
        if (name) tag.setAttribute('name', name);
        if (property) tag.setAttribute('property', property);
        document.head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };

    const setLink = (rel, href) => {
      let tag = document.querySelector(`link[rel="${rel}"]`);
      if (!tag) {
        tag = document.createElement('link');
        tag.setAttribute('rel', rel);
        document.head.appendChild(tag);
      }
      tag.setAttribute('href', href);
    };

    // 2. Standard Meta Tags
    if (description) {
      setMeta('description', null, description);
      setMeta(null, 'og:description', description);
      setMeta('twitter:description', null, description);
    }
    
    // 3. Open Graph & Twitter Title
    setMeta(null, 'og:title', fullTitle);
    setMeta('twitter:title', null, fullTitle);

    // 4. Keywords
    if (keywords) {
      setMeta('keywords', null, keywords);
    }

    // 5. Open Graph Image (SSOT 단일 폴백)
    const finalOgImage = ogImage || DEFAULT_OG_IMAGE;
    
    setMeta(null, 'og:image', finalOgImage);
    setMeta('twitter:image', null, finalOgImage);
    setMeta('twitter:card', null, 'summary_large_image');

    // 6. Canonical URL
    if (ogUrl) {
      setMeta(null, 'og:url', ogUrl);
      setLink('canonical', ogUrl);
    }

    // 7. 색인 제외 — SSR(server.mjs)이 같은 지면에 내보내는 robots 태그와 일치시킨다.
    //    SPA 이동으로 다른 지면에 넘어가면 지운다. 정적 index.html 에는 robots 태그가 없으므로
    //    여기서 보이는 robots 는 SSR 이 noindex 지면에 넣었거나 이 훅이 넣은 것뿐이다.
    const robots = document.querySelector('meta[name="robots"]');
    if (noindex) setMeta('robots', null, 'noindex, follow');
    else if (robots) robots.remove();

    // useSEO 를 쓰지 않는 지면(예: Waymark 앱)으로 SPA 이동해도 robots 가 남지 않도록 언마운트 때 걷는다.
    return () => {
      if (noindex) document.querySelector('meta[name="robots"]')?.remove();
    };
  }, [title, description, keywords, ogImage, ogUrl, noindex]);
}
