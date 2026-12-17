-- Sprint 4: URL da arte gerada pelo Bannerbear.

alter table public.posts
  add column if not exists image_url text;
