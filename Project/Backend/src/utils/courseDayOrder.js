// Keep logical day indices stable while dates are assigned to placeholders.
// Fully scheduled classes retain their existing chronological order.
module.exports = `CASE WHEN EXISTS (
  SELECT 1 FROM Course_day undated
  WHERE undated.fk_course_id = Course_day.fk_course_id AND undated.date IS NULL
) THEN Course_day.id END, Course_day.date, Course_day.start_time, Course_day.id`;
