# Groundwater Management System

IoT-based household groundwater monitoring and management platform.

## Overview

The system monitors household water consumption through an ESP32 and water flow sensor, displays usage to users and administrators, enforces a predefined water allowance, calculates penalties for excess usage, and processes penalty payments through Razorpay. Once a payment is verified on the backend, the system authorizes the ESP32 to restore the household water supply. Device communication is handled through HiveMQ Cloud MQTT.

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
├── embedded-c/    Firmware integration placeholder (separate team)
└── docs/          Architecture and integration documentation
```

## Architecture Rules

- The frontend communicates with the backend only through REST APIs.
- The frontend never connects directly to PostgreSQL.
- The backend owns all database operations.
- The backend communicates with the ESP32 through HiveMQ Cloud MQTT.
- Razorpay payment verification happens only on the backend.
- Pump authorization is granted only after backend-verified payment.
- Embedded C firmware is developed and integrated separately.

## Current Status

This repository currently contains the project folder and file structure only. No application code, API implementation, database logic, or firmware has been written yet.

## Next Stages

1. Define the PostgreSQL schema and migration strategy.
2. Design and document REST API contracts and MQTT topic conventions.
3. Implement backend authentication, allowance, water usage and payment modules.
4. Implement frontend authentication, dashboards and Razorpay payment flow.
5. Integrate the separately developed ESP32 firmware.
6. Add automated tests, CI checks and deployment configuration.
