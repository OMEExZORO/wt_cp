export const SLOT_HORIZON_DAYS = 60

export const TOP_UP_SQL = `
  WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d),
  latest AS (
    SELECT s.branch_id, s.modality, max(s.slot_date) AS last_date
      FROM slots s
      JOIN branches b ON b.id = s.branch_id AND b.is_active
     GROUP BY s.branch_id, s.modality
  ),
  pattern AS (
    SELECT s.branch_id, s.modality, extract(isodow FROM s.slot_date)::int AS weekday, max(s.slot_date) AS source_date
      FROM slots s
      JOIN latest l ON l.branch_id = s.branch_id AND l.modality = s.modality
     WHERE s.slot_date > l.last_date - 14
     GROUP BY 1, 2, 3
  )
  INSERT INTO slots (branch_id, modality, slot_date, start_time, end_time, capacity)
  SELECT s.branch_id, s.modality, day::date, s.start_time, s.end_time, s.capacity
    FROM pattern p
    JOIN latest l ON l.branch_id = p.branch_id AND l.modality = p.modality
    CROSS JOIN today t
    CROSS JOIN LATERAL generate_series(greatest(l.last_date + 1, t.d)::timestamp, (t.d + $1::int)::timestamp, interval '1 day') AS day
    JOIN slots s ON s.branch_id = p.branch_id AND s.modality = p.modality AND s.slot_date = p.source_date
   WHERE extract(isodow FROM day)::int = p.weekday
  ON CONFLICT (branch_id, modality, slot_date, start_time) DO NOTHING
`

export const topUpSlots = async (db, days = SLOT_HORIZON_DAYS) => {
  const result = await db.query(TOP_UP_SQL, [days])
  return { created: result.rowCount ?? 0, horizon_days: days }
}
