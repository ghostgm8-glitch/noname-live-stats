-- Only for svssdeyckznvmhkeynkc. Outside all Production migration paths.
create schema preview_access;
revoke all on schema preview_access from public, anon, authenticated;
create table preview_access.sessions (
 digest text primary key, subject uuid not null references auth.users(id) on delete cascade,
 expires timestamptz not null
);
alter table preview_access.sessions enable row level security;
revoke all on preview_access.sessions from public, anon, authenticated;
create function preview_access.control(sid text, expected uuid, action text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
 if sid is null or sid !~ '^[a-f0-9]{64}$' or expected is null then return false; end if;
 if action = 'close' then
   delete from preview_access.sessions where digest=sid and subject=expected;
   return true;
 end if;
 if not exists (select from public.app_admins a join auth.users u on u.id=a.user_id
    where a.user_id=expected and u.email_confirmed_at is not null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now())) then return false; end if;
 if action='open' and auth.uid()=expected then
   delete from preview_access.sessions where expires<=now();
   insert into preview_access.sessions values(sid,expected,now()+interval '15 minutes');
   return true;
 end if;
 return action='read' and exists(select from preview_access.sessions
   where digest=sid and subject=expected and expires>now());
end;
$$;
revoke all on function preview_access.control(text,uuid,text) from public;
grant usage on schema preview_access to anon,authenticated;
grant execute on function preview_access.control(text,uuid,text) to anon,authenticated;
create function public.preview_web_session(sid text, expected uuid, action text)
returns boolean language sql security invoker set search_path = '' as $$
 select preview_access.control(sid,expected,action);
$$;
revoke all on function public.preview_web_session(text,uuid,text) from public;
grant execute on function public.preview_web_session(text,uuid,text) to anon,authenticated;
