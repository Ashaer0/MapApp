// articles: TypeScript types/interfaces.

export type ArticleStatus = 'draft' | 'published';
export type ArticleLang = 'en' | 'ar';

// One article in the list on the site (no body: the list only needs the card)
export interface ArticleSummary {
  id: number;
  title: string;
  summary: string;
  lang: ArticleLang;
  cover_image_id: number | null;
  published_at: Date | null;
}

// One article with its text
export interface Article extends ArticleSummary {
  body: string;
  updated_at: Date;
}

// What the admin sees: the status too
export interface AdminArticle extends Article {
  status: ArticleStatus;
  created_at: Date;
}

// What the admin sends to write or change an article (already checked)
export interface ArticleInput {
  title: string;
  summary: string;
  body: string;
  lang: ArticleLang;
  coverImageId: number | null;
  status: ArticleStatus;
}
