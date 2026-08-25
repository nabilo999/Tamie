-- Keep library timestamps accurate after a rename or any later document edit.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists planner_documents_set_updated_at on public.planner_documents;
create trigger planner_documents_set_updated_at
before update on public.planner_documents
for each row execute function public.set_updated_at();
