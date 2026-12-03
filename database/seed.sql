-- Development seed data.
-- Demo passwords:
--   admin@groundwater.local / Admin@123
--   aarav@example.com       / User@123
--   meera@example.com       / User@123
-- Generate a replacement bcrypt hash with:
--   node backend/scripts/generatePasswordHash.js "YourPassword"

INSERT INTO users (id, name, email, password_hash, phone, address, role, account_status, created_at, updated_at)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'System Administrator', 'admin@groundwater.local', '$2b$10$IHmWBCskFWQ9kfPtRcVAG.RqzyOGrHcQAJBNRnMfypfTbtwJaTlrq', '+91 98765 40000', 'Groundwater Control Office, Block A', 'admin', 'active', NOW() - INTERVAL '180 days', NOW() - INTERVAL '180 days'),
  ('22222222-2222-4222-8222-222222222222', 'Aarav Sharma', 'aarav@example.com', '$2b$10$iiXakrKr5q3EI5j6ERN6H.f2bU3jr02bePjeGXiJvqWgdhMc3MjCS', '+91 98765 40001', '12 Lake View Colony, Sector 4', 'user', 'active', NOW() - INTERVAL '120 days', NOW() - INTERVAL '120 days'),
  ('33333333-3333-4333-8333-333333333333', 'Meera Patel', 'meera@example.com', '$2b$10$iiXakrKr5q3EI5j6ERN6H.f2bU3jr02bePjeGXiJvqWgdhMc3MjCS', '+91 98765 40002', '48 Riverstone Avenue, Sector 7', 'user', 'active', NOW() - INTERVAL '110 days', NOW() - INTERVAL '110 days')
ON CONFLICT (email) DO NOTHING;

INSERT INTO devices (id, user_id, device_name, device_identifier, mqtt_client_id, connection_status, last_seen, created_at, updated_at)
VALUES
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'Aarav Household Meter', 'GW001', 'esp32-gw001', 'online', NOW() - INTERVAL '2 minutes', NOW() - INTERVAL '100 days', NOW() - INTERVAL '2 minutes'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'Meera Household Meter', 'GW002', 'esp32-gw002', 'offline', NOW() - INTERVAL '3 hours', NOW() - INTERVAL '95 days', NOW() - INTERVAL '3 hours')
ON CONFLICT (device_identifier) DO NOTHING;

INSERT INTO water_allowances (id, user_id, monthly_allowance_litres, penalty_rate_per_litre, warning_threshold_percent, effective_month, effective_year, created_at, updated_at)
VALUES
  ('a0000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 10000.00, 0.0500, 80.00, EXTRACT(MONTH FROM CURRENT_DATE)::SMALLINT, EXTRACT(YEAR FROM CURRENT_DATE)::SMALLINT, NOW() - INTERVAL '20 days', NOW() - INTERVAL '20 days'),
  ('a0000000-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333', 10000.00, 0.0500, 80.00, EXTRACT(MONTH FROM CURRENT_DATE)::SMALLINT, EXTRACT(YEAR FROM CURRENT_DATE)::SMALLINT, NOW() - INTERVAL '20 days', NOW() - INTERVAL '20 days'),
  ('a0000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222', 10000.00, 0.0500, 80.00, EXTRACT(MONTH FROM (CURRENT_DATE - INTERVAL '1 month'))::SMALLINT, EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '1 month'))::SMALLINT, NOW() - INTERVAL '50 days', NOW() - INTERVAL '50 days'),
  ('a0000000-0000-4000-8000-000000000004', '33333333-3333-4333-8333-333333333333', 10000.00, 0.0500, 80.00, EXTRACT(MONTH FROM (CURRENT_DATE - INTERVAL '1 month'))::SMALLINT, EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '1 month'))::SMALLINT, NOW() - INTERVAL '50 days', NOW() - INTERVAL '50 days'),
  ('a0000000-0000-4000-8000-000000000005', '22222222-2222-4222-8222-222222222222', 10000.00, 0.0500, 80.00, EXTRACT(MONTH FROM (CURRENT_DATE - INTERVAL '2 months'))::SMALLINT, EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '2 months'))::SMALLINT, NOW() - INTERVAL '80 days', NOW() - INTERVAL '80 days'),
  ('a0000000-0000-4000-8000-000000000006', '33333333-3333-4333-8333-333333333333', 10000.00, 0.0500, 80.00, EXTRACT(MONTH FROM (CURRENT_DATE - INTERVAL '2 months'))::SMALLINT, EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '2 months'))::SMALLINT, NOW() - INTERVAL '80 days', NOW() - INTERVAL '80 days')
ON CONFLICT (user_id, effective_year, effective_month) DO NOTHING;

INSERT INTO water_readings (device_id, user_id, event_id, sequence_number, delta_litres, cumulative_litres, device_timestamp, received_at)
VALUES
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-01', 1, 1150.000, 1150.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '3 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '3 days 8 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-02', 2, 1150.000, 2300.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '6 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '6 days 9 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-03', 3, 1150.000, 3450.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '9 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '9 days 7 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-04', 4, 1150.000, 4600.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '12 days 10 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '12 days 10 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-05', 5, 1150.000, 5750.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '15 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '15 days 8 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-06', 6, 1150.000, 6900.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '18 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '18 days 9 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-07', 7, 1150.000, 8050.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '21 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '21 days 7 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-2mo-08', 8, 1150.000, 9200.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '24 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '24 days 9 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-01', 9, 1350.000, 1350.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '2 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '2 days 8 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-02', 10, 1350.000, 2700.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '5 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '5 days 9 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-03', 11, 1350.000, 4050.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '8 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '8 days 7 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-04', 12, 1350.000, 5400.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '11 days 10 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '11 days 10 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-05', 13, 1350.000, 6750.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '14 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '14 days 8 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-06', 14, 1350.000, 8100.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '17 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '17 days 9 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-07', 15, 1350.000, 9450.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '20 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '20 days 7 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-prev-08', 16, 1350.000, 10800.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '23 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '23 days 9 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-current-01', 17, 900.000, 900.000, NOW() - INTERVAL '3 days 1 hour', NOW() - INTERVAL '3 days 1 hour'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-current-02', 18, 850.000, 1750.000, NOW() - INTERVAL '2 days 4 hours', NOW() - INTERVAL '2 days 4 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-current-03', 19, 950.000, 2700.000, NOW() - INTERVAL '1 day 2 hours', NOW() - INTERVAL '1 day 2 hours'),
  ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222', 'seed-aarav-current-04', 20, 900.000, 3600.000, NOW() - INTERVAL '6 hours', NOW() - INTERVAL '6 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-01', 1, 1312.500, 1312.500, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '4 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '4 days 7 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-02', 2, 1312.500, 2625.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '7 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '7 days 8 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-03', 3, 1312.500, 3937.500, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '10 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '10 days 9 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-04', 4, 1312.500, 5250.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '13 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '13 days 7 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-05', 5, 1312.500, 6562.500, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '16 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '16 days 8 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-06', 6, 1312.500, 7875.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '19 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '19 days 9 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-07', 7, 1312.500, 9187.500, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '22 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '22 days 7 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-2mo-08', 8, 1312.500, 10500.000, date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '25 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '2 months' + INTERVAL '25 days 8 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-01', 9, 1175.000, 1175.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '3 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '3 days 8 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-02', 10, 1175.000, 2350.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '6 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '6 days 9 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-03', 11, 1175.000, 3525.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '9 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '9 days 7 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-04', 12, 1175.000, 4700.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '12 days 10 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '12 days 10 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-05', 13, 1175.000, 5875.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '15 days 8 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '15 days 8 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-06', 14, 1175.000, 7050.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '18 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '18 days 9 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-07', 15, 1175.000, 8225.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '21 days 7 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '21 days 7 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-prev-08', 16, 1175.000, 9400.000, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '24 days 9 hours', date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '24 days 9 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-current-01', 17, 850.000, 850.000, NOW() - INTERVAL '3 days 5 hours', NOW() - INTERVAL '3 days 5 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-current-02', 18, 800.000, 1650.000, NOW() - INTERVAL '2 days 2 hours', NOW() - INTERVAL '2 days 2 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-current-03', 19, 900.000, 2550.000, NOW() - INTERVAL '1 day 3 hours', NOW() - INTERVAL '1 day 3 hours'),
  ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'seed-meera-current-04', 20, 850.000, 3400.000, NOW() - INTERVAL '7 hours', NOW() - INTERVAL '7 hours')
ON CONFLICT (event_id) DO NOTHING;

INSERT INTO penalties (id, user_id, allowance_id, billing_month, billing_year, allowed_litres, consumed_litres, excess_litres, penalty_rate, penalty_amount, payment_status, created_at, updated_at)
VALUES
  ('b0000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'a0000000-0000-4000-8000-000000000003', EXTRACT(MONTH FROM (CURRENT_DATE - INTERVAL '1 month'))::SMALLINT, EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '1 month'))::SMALLINT, 10000.00, 10800.00, 800.00, 0.0500, 40.00, 'unpaid', NOW() - INTERVAL '25 days', NOW() - INTERVAL '25 days'),
  ('b0000000-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333', 'a0000000-0000-4000-8000-000000000006', EXTRACT(MONTH FROM (CURRENT_DATE - INTERVAL '2 months'))::SMALLINT, EXTRACT(YEAR FROM (CURRENT_DATE - INTERVAL '2 months'))::SMALLINT, 10000.00, 10500.00, 500.00, 0.0500, 25.00, 'paid', NOW() - INTERVAL '55 days', NOW() - INTERVAL '40 days')
ON CONFLICT (user_id, billing_year, billing_month) DO NOTHING;

INSERT INTO payments (id, user_id, penalty_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status, signature_verified, paid_at, created_at, updated_at)
VALUES
  ('c0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'b0000000-0000-4000-8000-000000000002', 'order_seed_meera_paid_001', 'pay_seed_meera_paid_001', 25.00, 'INR', 'paid', TRUE, date_trunc('month', CURRENT_DATE) - INTERVAL '1 month' + INTERVAL '5 days', NOW() - INTERVAL '40 days', NOW() - INTERVAL '40 days'),
  ('c0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'b0000000-0000-4000-8000-000000000001', 'order_seed_aarav_failed_001', NULL, 40.00, 'INR', 'failed', FALSE, NULL, NOW() - INTERVAL '10 days', NOW() - INTERVAL '10 days')
ON CONFLICT (razorpay_order_id) DO NOTHING;

INSERT INTO pump_commands (id, device_id, command_id, authorized, reason, issued_at, expires_at, acknowledged_at, acknowledgement_status)
VALUES
  ('d0000000-0000-4000-8000-000000000001', '44444444-4444-4444-8444-444444444444', 'cmd_seed_aarav_restrict_001', FALSE, 'OUTSTANDING_PENALTY', NOW() - INTERVAL '1 hour', NOW() + INTERVAL '23 hours', NOW() - INTERVAL '50 minutes', 'acknowledged'),
  ('d0000000-0000-4000-8000-000000000002', '55555555-5555-4555-8555-555555555555', 'cmd_seed_meera_authorize_001', TRUE, 'WITHIN_ALLOWANCE', NOW() - INTERVAL '2 hours', NOW() + INTERVAL '22 hours', NOW() - INTERVAL '1 hour 50 minutes', 'acknowledged')
ON CONFLICT (command_id) DO NOTHING;

INSERT INTO audit_logs (id, user_id, action, entity_type, entity_id, details, created_at)
VALUES
  ('e0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'ALLOWANCE_ASSIGNED', 'water_allowance', 'a0000000-0000-4000-8000-000000000001', '{"source": "seed", "monthlyAllowanceLitres": 10000}'::jsonb, NOW() - INTERVAL '20 days'),
  ('e0000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'PENALTY_CREATED', 'penalty', 'b0000000-0000-4000-8000-000000000001', '{"source": "seed", "excessLitres": 800, "penaltyAmount": 40}'::jsonb, NOW() - INTERVAL '25 days'),
  ('e0000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'PUMP_COMMAND_ISSUED', 'pump_command', 'd0000000-0000-4000-8000-000000000001', '{"source": "seed", "authorized": false, "reason": "OUTSTANDING_PENALTY"}'::jsonb, NOW() - INTERVAL '1 hour')
ON CONFLICT (id) DO NOTHING;
