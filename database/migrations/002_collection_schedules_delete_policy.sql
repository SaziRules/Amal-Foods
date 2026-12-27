-- Allow authenticated users (admin/manager) to delete collection bookings
create policy "Authenticated can delete schedules"
  on collection_schedules
  for delete
  to authenticated
  using (true);
