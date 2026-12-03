# Frontend

React.js + Vite single-page application for household users and administrators.

## Responsibilities

- User authentication screens (login and registration).
- User dashboard showing live and historical water usage.
- Allowance status and penalty information.
- Razorpay penalty payment interface.
- Admin dashboard for monitoring households, devices and payments.
- REST API communication with the backend only.

## Structure

| Directory              | Purpose                                                  |
| ---------------------- | -------------------------------------------------------- |
| `src/assets/`          | Images, icons and static assets                          |
| `src/components/`      | Reusable UI components                                   |
| `src/components/common/`    | Shared components such as navbar and loaders         |
| `src/components/dashboard/` | Dashboard widgets and charts                         |
| `src/components/payment/`   | Razorpay and payment UI components                   |
| `src/pages/auth/`      | Login and registration pages                             |
| `src/pages/user/`      | User dashboard, history, profile and payments            |
| `src/pages/admin/`     | Admin dashboard and management pages                     |
| `src/services/`        | REST API client and backend service wrappers             |
| `src/context/`         | React context providers such as authentication           |
| `src/hooks/`           | Reusable React hooks                                     |
| `src/utils/`           | Formatting, validation and constant helpers              |
| `src/styles/`          | Global and shared CSS                                    |

## Security Notes

Only the public Razorpay key may be used in the frontend. Razorpay secret credentials and payment verification logic must remain on the backend.

## Status

Structure and placeholders only. No application code has been implemented.
