-- Messenger core tables (conversations + messages)
-- This migration intentionally keeps IDs as TEXT to match legacy Firebase IDs.

create table if not exists public.conversations (
  id text primary key,
  base_path text,
  company_id text,
  site_id text,
  subsite_id text,

  name text,
  type text,
  participants text[] default '{}'::text[],
  createdBy text,
  isPrivate boolean default false,
  isArchived boolean default false,

  categoryId text,
  departmentId text,
  roleId text,
  description text,
  avatar text,

  pinnedMessages text[] default '{}'::text[],
  settings jsonb,
  lastMessage jsonb,

  createdAt text,
  updatedAt text,

  created_at bigint default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists conversations_company_id_idx on public.conversations (company_id);
create index if not exists conversations_site_id_idx on public.conversations (site_id);
create index if not exists conversations_base_path_idx on public.conversations (base_path);

create table if not exists public.messages (
  id text primary key,
  base_path text,
  company_id text,
  site_id text,
  subsite_id text,

  chatId text not null references public.conversations(id) on delete cascade,
  text text,
  timestamp text,
  date text,
  time text,
  uid text,
  senderId text,
  firstName text,
  lastName text,
  status text,

  readBy text[] default '{}'::text[],
  attachments jsonb,
  mentions text[] default '{}'::text[],
  reactions jsonb,
  replyTo jsonb,
  forwardedFrom jsonb,

  isEdited boolean default false,
  editHistory jsonb,
  isDeleted boolean default false,
  isPinned boolean default false,
  threadId text,

  created_at bigint default (extract(epoch from now()) * 1000)::bigint,
  updated_at bigint default (extract(epoch from now()) * 1000)::bigint
);

create index if not exists messages_chat_id_idx on public.messages (chatId);
create index if not exists messages_company_id_idx on public.messages (company_id);
create index if not exists messages_base_path_idx on public.messages (base_path);

