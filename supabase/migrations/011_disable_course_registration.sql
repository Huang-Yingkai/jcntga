-- Retire public course registration while retaining existing records.
revoke execute on function public.book_course_seat(uuid, uuid, jsonb)
  from public, anon, authenticated;
