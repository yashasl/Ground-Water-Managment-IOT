# Backend

Node.js + Express.js REST API for the Groundwater Management System.

## Responsibilities

- Authentication and role-based access control.
- Household and user management.
- Water reading ingestion and usage history.
- Water allowance and penalty calculations.
- Razorpay order creation, signature verification and webhook handling.
- MQTT communication with the ESP32 through HiveMQ Cloud.
- Pump authorization after verified payment.
- Device management and admin operations.

## Structure

| Directory              | Purpose                                                    |
| ---------------------- | ---------------------------------------------------------- |
| `src/config/`          | Environment, database, Razorpay and MQTT configuration     |
| `src/controllers/`     | HTTP request handlers                                      |
| `src/models/`          | PostgreSQL data-access models                              |
| `src/routes/`          | Express route definitions                                  |
| `src/middleware/`      | Authentication, authorization, validation and errors       |
| `src/services/`        | Business logic and external integrations                   |
| `src/validators/`      | Request payload validation rules                           |
| `src/utils/`           | Logging, responses, errors and shared helpers              |
| `src/jobs/`            | Scheduled allowance, penalty and device health jobs        |
| `tests/`               | Backend test suites                                        |

## Security Notes

- Razorpay secret keys must never be exposed to the frontend.
- Payment signatures and webhooks are verified on the backend only.
- Pump authorization is emitted only after successful backend verification.
- Secrets are supplied through environment variables, never committed.

## Status

Structure and placeholders only. No application code has been implemented.
