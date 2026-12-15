import React from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import '../../styles/article-nav.css';

/**
 * 글 하단의 이전·다음 카드. 양 끝에서는 자리를 비우지 않고 첫 글·최신 글임을 알린다.
 * @param {{to: string, title: string}|null} prev
 * @param {{to: string, title: string}|null} next
 * @param {{aria: string, prev: string, next: string, start: string, end: string}} labels
 * 구조를 바꾸면 첫 HTML 조각(ci/prerender-articles.mjs 의 articleNav)도 같이 바꾼다.
 */
export default function ArticleNav({ prev, next, labels, children }) {
  return (
    <section className="article-nav" aria-label={labels.aria}>
      <div className="article-nav-grid">
        {prev ? (
          <Link to={prev.to} className="article-nav-card article-nav-prev">
            <span className="article-nav-dir"><Icon name="arrowLeft" /> {labels.prev}</span>
            <span className="article-nav-title">{prev.title}</span>
          </Link>
        ) : (
          <span className="article-nav-card article-nav-empty">
            <span className="article-nav-dir">{labels.start}</span>
          </span>
        )}
        {next ? (
          <Link to={next.to} className="article-nav-card article-nav-next">
            <span className="article-nav-dir">{labels.next} <Icon name="arrowRight" /></span>
            <span className="article-nav-title">{next.title}</span>
          </Link>
        ) : (
          <span className="article-nav-card article-nav-empty article-nav-end">
            <span className="article-nav-dir">{labels.end}</span>
          </span>
        )}
      </div>
      {children}
    </section>
  );
}
