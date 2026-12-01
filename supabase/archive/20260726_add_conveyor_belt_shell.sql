-- Keep existing selected shells valid while allowing the always-available conveyor belt.
alter table public.profiles
  drop constraint if exists profiles_selected_shell_check;

alter table public.profiles
  add constraint profiles_selected_shell_check
  check (selected_shell in ('cannon', 'conveyor', 'conveyor-belt', 'alien'));
