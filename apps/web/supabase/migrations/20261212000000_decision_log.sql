-- Orvex decision log v1 (Part 4).
-- A decision row keeps what the owner changed, when, and the simulation's prediction exactly as it
-- was shown, pinned to the engine version and the fact versions it used. The prediction can never be
-- edited afterwards, so "predicted vs actual" stays honest. Actual results are stored twice on
-- purpose: as user_provided facts about the business (so later runs can learn from them) and as a
-- snapshot on the decision (so the comparison is reproducible).

alter table public.decision
  add column kind          text check (kind ~ '^[a-z][a-z0-9_]*$'),
  add column starts_on     date,
  add column check_in_on   date,
  -- The change as the owner set it up (screen draft) and as the engine ran it.
  add column scenario      jsonb,
  -- { metrics: { <metric>: { baseline, scenario, delta } }, verdict, headline } — all "simulated".
  add column prediction    jsonb,
  -- The assumptions the engine used, each with value, unit, source and basis.
  add column assumptions   jsonb,
  -- { id, version, economicModel, seed, runs, inputDigest }
  add column engine        jsonb,
  -- [{ key, version, id }]: the exact fact versions the run read.
  add column facts_used    jsonb,
  -- { periodStart, periodEnd, weeks, actual: { <metric>: number }, factIds: [...] }
  add column outcome       jsonb,
  add column outcome_recorded_at timestamptz,
  add constraint decision_check_in_after_start check (check_in_on is null or starts_on is null or check_in_on > starts_on),
  add constraint decision_prediction_complete check (
    prediction is null or (scenario is not null and assumptions is not null and engine is not null and facts_used is not null)
  ),
  add constraint decision_outcome_stamped check ((outcome is null) = (outcome_recorded_at is null));

create index decision_check_in_idx on public.decision (business_id, check_in_on) where outcome is null;

-- What the simulation said is frozen once recorded: no edits after seeing how things turned out.
-- The check-in (outcome) may be corrected; the facts it wrote are versioned, so nothing is lost.
create function public.decision_guard_update() returns trigger language plpgsql as $$
begin
  if old.prediction is not null and (new.kind, new.scenario, new.prediction, new.assumptions, new.engine, new.facts_used, new.business_id)
     is distinct from (old.kind, old.scenario, old.prediction, old.assumptions, old.engine, old.facts_used, old.business_id) then
    raise exception 'the prediction of decision % is pinned and cannot change', old.id;
  end if;
  return new;
end $$;
create trigger decision_guard_update before update on public.decision
  for each row execute function public.decision_guard_update();
