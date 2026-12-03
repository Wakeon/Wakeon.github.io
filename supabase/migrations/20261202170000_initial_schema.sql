create extension if not exists pgcrypto with schema extensions;

create table if not exists public.gallery_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.gallery_admins enable row level security;
revoke all on public.gallery_admins from anon, authenticated;

create or replace function public.is_gallery_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.gallery_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_gallery_admin() from public;
grant execute on function public.is_gallery_admin() to anon, authenticated;

create table if not exists public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  alt_text text not null check (char_length(btrim(alt_text)) between 1 and 160),
  category text not null check (category in ('infographie', 'programmation', 'securite', 'entrepreneuriat', 'it')),
  storage_path text not null unique,
  is_published boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

alter table public.gallery_images enable row level security;
grant select on public.gallery_images to anon, authenticated;
grant insert, update, delete on public.gallery_images to authenticated;

create policy "Published gallery images are public"
  on public.gallery_images for select
  using (is_published or (select public.is_gallery_admin()));

create policy "Admins can add gallery images"
  on public.gallery_images for insert to authenticated
  with check ((select public.is_gallery_admin()) and created_by = (select auth.uid()));

create policy "Admins can update gallery images"
  on public.gallery_images for update to authenticated
  using ((select public.is_gallery_admin()))
  with check ((select public.is_gallery_admin()));

create policy "Admins can delete gallery images"
  on public.gallery_images for delete to authenticated
  using ((select public.is_gallery_admin()));

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create index if not exists chat_conversations_owner_last_message_idx
  on public.chat_conversations (owner_id, last_message_at desc);

alter table public.chat_conversations enable row level security;
grant select on public.chat_conversations to authenticated;
grant insert on public.chat_conversations to authenticated;

create policy "Visitors and admins can read their conversations"
  on public.chat_conversations for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_gallery_admin()));

create policy "Visitors can start their own conversations"
  on public.chat_conversations for insert to authenticated
  with check (owner_id = (select auth.uid()) and not (select public.is_gallery_admin()));

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  content text not null default '' check (char_length(content) <= 2000),
  media_path text,
  created_at timestamptz not null default now(),
  constraint chat_messages_content_or_media check (
    char_length(btrim(content)) > 0 or media_path is not null
  ),
  constraint chat_media_matches_sender_and_conversation check (
    media_path is null
    or media_path like sender_id::text || '/' || conversation_id::text || '/%'
  )
);

create index if not exists chat_messages_conversation_created_idx
  on public.chat_messages (conversation_id, created_at);

alter table public.chat_messages enable row level security;
grant select, insert on public.chat_messages to authenticated;

create policy "Conversation participants can read messages"
  on public.chat_messages for select to authenticated
  using (
    exists (
      select 1
      from public.chat_conversations conversation
      where conversation.id = conversation_id
        and (conversation.owner_id = (select auth.uid()) or (select public.is_gallery_admin()))
    )
  );

create policy "Conversation owners and admins can send messages"
  on public.chat_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1
      from public.chat_conversations conversation
      where conversation.id = conversation_id
        and (conversation.owner_id = (select auth.uid()) or (select public.is_gallery_admin()))
    )
  );

create or replace function public.update_chat_conversation_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.chat_conversations
  set last_message_at = new.created_at
  where id = new.conversation_id;
  return new;
end;
$$;

create trigger chat_messages_update_conversation_activity
  after insert on public.chat_messages
  for each row execute function public.update_chat_conversation_activity();

revoke all on function public.update_chat_conversation_activity() from public;

create or replace function public.enforce_chat_message_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.sender_id::text, 1));
  if not (select public.is_gallery_admin()) and (
    select count(*)
    from public.chat_messages
    where sender_id = new.sender_id
      and created_at > now() - interval '1 minute'
  ) >= 10 then
    raise exception 'Too many messages. Please wait before sending another one.';
  end if;
  return new;
end;
$$;

create trigger chat_messages_enforce_rate_limit
  before insert on public.chat_messages
  for each row execute function public.enforce_chat_message_rate_limit();

revoke all on function public.enforce_chat_message_rate_limit() from public;

create table if not exists public.call_requests (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  room_name text not null unique,
  room_url text not null,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'ended', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists call_requests_owner_created_idx
  on public.call_requests (owner_id, created_at desc);

alter table public.call_requests enable row level security;
grant select on public.call_requests to authenticated;

create policy "Visitors and admins can read their call requests"
  on public.call_requests for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_gallery_admin()));

create or replace function public.reserve_call_request(
  p_conversation_id uuid,
  p_owner_id uuid,
  p_call_type text,
  p_room_name text,
  p_room_url text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_request_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 2));

  if p_conversation_id is null
    or p_owner_id is null
    or p_call_type is null
    or p_call_type not in ('audio', 'video')
    or p_room_url is null
    or p_room_url not like 'https://%'
    or not exists (
      select 1
      from public.chat_conversations
      where id = p_conversation_id
        and owner_id = p_owner_id
  ) then
    raise exception 'Invalid call request.' using errcode = '22023';
  end if;

  if (
    select count(*)
    from public.call_requests
    where owner_id = p_owner_id
      and status in ('waiting', 'active')
      and created_at > now() - interval '10 minutes'
  ) >= 2 then
    raise exception 'Please wait before requesting another call.' using errcode = 'P0002';
  end if;

  insert into public.call_requests (conversation_id, owner_id, call_type, room_name, room_url, expires_at)
  values (p_conversation_id, p_owner_id, p_call_type, p_room_name, p_room_url, p_expires_at)
  returning id into new_request_id;

  return new_request_id;
end;
$$;

revoke all on function public.reserve_call_request(uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.reserve_call_request(uuid, uuid, text, text, text, timestamptz) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portfolio-gallery',
  'portfolio-gallery',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-attachments',
  'chat-attachments',
  false,
  10485760,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Admins can upload gallery images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio-gallery' and (select public.is_gallery_admin()));

create policy "Admins can update gallery images"
  on storage.objects for update to authenticated
  using (bucket_id = 'portfolio-gallery' and (select public.is_gallery_admin()))
  with check (bucket_id = 'portfolio-gallery' and (select public.is_gallery_admin()));

create policy "Admins can delete gallery images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio-gallery' and (select public.is_gallery_admin()));

create policy "Visitors can upload audio to their conversations"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.chat_conversations conversation
      where conversation.id::text = (storage.foldername(name))[2]
        and conversation.owner_id = (select auth.uid())
    )
  );

create policy "Conversation owners and admins can read audio"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'chat-attachments'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_gallery_admin())
      or exists (
        select 1
        from public.chat_conversations conversation
        where conversation.id::text = (storage.foldername(name))[2]
          and conversation.owner_id = (select auth.uid())
      )
    )
  );

create policy "Admins can upload audio replies"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and (select public.is_gallery_admin())
  );

create policy "Admins can delete audio attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'chat-attachments'
    and (select public.is_gallery_admin())
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'call_requests'
  ) then
    alter publication supabase_realtime add table public.call_requests;
  end if;
end;
$$;
