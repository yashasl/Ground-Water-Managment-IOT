# Groundwater Management System

IoT-based household groundwater monitoring and management platform.

## Overview

The system monitors household water consumption through an ESP32 and water flow sensor, displays usage to users and administrators, enforces a predefined water allowance, calculates penalties for excess usage, and processes penalty payments through Razorpay. The pump runs by default while the device is online and healthy; the backend locks it at the allowance limit and unlocks it after a verified payment or allowance reset. Device communication is handled through HiveMQ Cloud MQTT.

## Technology Stack

| Layer      | Technology                              |
| ---------- | --------------------------------------- |
| Frontend   | React.js, Vite, JavaScript, CSS         |
| Backend    | Node.js, Express.js, REST APIs          |
| Database   | PostgreSQL                              |
| Payments   | Razorpay (Test Mode)                    |
| IoT        | HiveMQ Cloud MQTT                       |
| Hardware   | ESP32, water flow sensor, relay, pump   |

## Repository Layout

```text
groundwater-management-system/
├── frontend/      React + Vite user and admin interface
├── backend/       Express REST API, MQTT and Razorpay integration
├── database/      PostgreSQL schema, seeds and migrations
├── embedded-c/    ESP-IDF ESP32 firmware (see embedded-c/README.md)
└── docs/          Architecture and integration documentation
```

## Architecture Rules

- The frontend communicates with the backend only through REST APIs.
- The frontend never connects directly to PostgreSQL.
- The backend owns all database operations.
- The backend communicates with the ESP32 through HiveMQ Cloud MQTT.
- Razorpay payment verification happens only on the backend.
- Pump lock/unlock is decided only by the backend; the pump runs by default while the device is online, healthy and unlocked.
- Embedded C firmware is developed and integrated separately.

## Current Status

The ESP32 firmware is implemented under `embedded-c/` and builds with ESP-IDF 5.x;
its build, configuration, MQTT contract and hardware tests are documented in
`embedded-c/README.md`. The backend, frontend and database remain scaffolds and
must be implemented and integrated with the documented MQTT contract.

## Next Stages

1. Define the PostgreSQL schema and migration strategy.
2. Design the REST API contracts and implement the documented MQTT contract.
3. Implement backend authentication, allowance, water usage and payment modules.
4. Implement frontend authentication, dashboards and Razorpay payment flow.
5. Integrate the implemented ESP32 firmware with the backend MQTT contract.
6. Add automated tests, CI checks and deployment configuration.
