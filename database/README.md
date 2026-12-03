# Database

PostgreSQL database assets for the Groundwater Management System.

## Files

| Path                    | Purpose                                              |
| ----------------------- | ---------------------------------------------------- |
| `schema.sql`            | Full database schema                                 |
| `seed.sql`              | Development and demo seed data                       |
| `migrations/`           | Ordered, repeatable schema migrations                |

## Planned Migration Order

1. `001_create_users.sql`
2. `002_create_devices.sql`
3. `003_create_water_readings.sql`
4. `004_create_payments.sql`
5. `005_create_water_allowances.sql`

## Notes

- The backend is the only application layer allowed to access PostgreSQL.
- The frontend never connects directly to the database.
- Migrations should be additive and safe to run in order.

## Status

Placeholder files only. No schema or queries have been implemented.
